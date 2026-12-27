# Windows process snapshot for the usage graphs. Prints one JSON array; environment values other than the session id are dropped.
import ctypes
import json
import sys
from ctypes import wintypes

k32 = ctypes.WinDLL("kernel32", use_last_error=True)
psapi = ctypes.WinDLL("psapi", use_last_error=True)
ntdll = ctypes.WinDLL("ntdll", use_last_error=True)

TH32CS_SNAPPROCESS = 0x2
PROCESS_QUERY_INFORMATION = 0x0400
PROCESS_VM_READ = 0x0010
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000

class PROCESSENTRY32W(ctypes.Structure):
    _fields_ = [
        ("dwSize", wintypes.DWORD),
        ("cntUsage", wintypes.DWORD),
        ("th32ProcessID", wintypes.DWORD),
        ("th32DefaultHeapID", ctypes.c_size_t),
        ("th32ModuleID", wintypes.DWORD),
        ("cntThreads", wintypes.DWORD),
        ("th32ParentProcessID", wintypes.DWORD),
        ("pcPriClassBase", ctypes.c_long),
        ("dwFlags", wintypes.DWORD),
        ("szExeFile", wintypes.WCHAR * 260),
    ]

class FILETIME(ctypes.Structure):
    _fields_ = [("dwLowDateTime", wintypes.DWORD), ("dwHighDateTime", wintypes.DWORD)]

class PROCESS_MEMORY_COUNTERS(ctypes.Structure):
    _fields_ = [
        ("cb", wintypes.DWORD),
        ("PageFaultCount", wintypes.DWORD),
        ("PeakWorkingSetSize", ctypes.c_size_t),
        ("WorkingSetSize", ctypes.c_size_t),
        ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
        ("QuotaPagedPoolUsage", ctypes.c_size_t),
        ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
        ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
        ("PagefileUsage", ctypes.c_size_t),
        ("PeakPagefileUsage", ctypes.c_size_t),
    ]

class IO_COUNTERS(ctypes.Structure):
    _fields_ = [
        ("ReadOperationCount", ctypes.c_ulonglong),
        ("WriteOperationCount", ctypes.c_ulonglong),
        ("OtherOperationCount", ctypes.c_ulonglong),
        ("ReadTransferCount", ctypes.c_ulonglong),
        ("WriteTransferCount", ctypes.c_ulonglong),
        ("OtherTransferCount", ctypes.c_ulonglong),
    ]

class PROCESS_BASIC_INFORMATION(ctypes.Structure):
    _fields_ = [
        ("Reserved1", ctypes.c_void_p),
        ("PebBaseAddress", ctypes.c_void_p),
        ("Reserved2", ctypes.c_void_p * 2),
        ("UniqueProcessId", ctypes.c_void_p),
        ("Reserved3", ctypes.c_void_p),
    ]

k32.CreateToolhelp32Snapshot.restype = wintypes.HANDLE
k32.Process32FirstW.argtypes = [wintypes.HANDLE, ctypes.POINTER(PROCESSENTRY32W)]
k32.Process32NextW.argtypes = [wintypes.HANDLE, ctypes.POINTER(PROCESSENTRY32W)]
k32.OpenProcess.restype = wintypes.HANDLE
k32.ReadProcessMemory.argtypes = [wintypes.HANDLE, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t, ctypes.POINTER(ctypes.c_size_t)]
ntdll.NtQueryInformationProcess.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, ctypes.c_ulong, ctypes.POINTER(ctypes.c_ulong)]

def filetime_s(ft):
    return ((ft.dwHighDateTime << 32) | ft.dwLowDateTime) / 10_000_000

def read_mem(handle, addr, size):
    buf = (ctypes.c_char * size)()
    got = ctypes.c_size_t()
    if not addr or not k32.ReadProcessMemory(handle, ctypes.c_void_p(addr), buf, size, ctypes.byref(got)):
        return None
    return buf.raw[: got.value]

def read_ptr(handle, addr):
    raw = read_mem(handle, addr, 8)
    return int.from_bytes(raw, "little") if raw and len(raw) == 8 else 0

def read_unicode(handle, addr):
    head = read_mem(handle, addr, 16)
    if not head:
        return ""
    length = int.from_bytes(head[0:2], "little")
    buf = int.from_bytes(head[8:16], "little")
    raw = read_mem(handle, buf, length) if length and buf else None
    return raw.decode("utf-16le", "replace") if raw else ""

def session_of(env):
    claude = codex = None
    for part in env.split("\0"):
        if part.startswith("CLAUDE_CODE_HOST_SESSION_ID="):
            claude = part.split("=", 1)[1]
        elif part.startswith("CODEX_THREAD_ID="):
            codex = part.split("=", 1)[1]
    return claude, codex

def read_peb(handle):
    info = PROCESS_BASIC_INFORMATION()
    got = ctypes.c_ulong()
    if ntdll.NtQueryInformationProcess(handle, 0, ctypes.byref(info), ctypes.sizeof(info), ctypes.byref(got)):
        return "", None, None
    params = read_ptr(handle, info.PebBaseAddress + 0x20) if info.PebBaseAddress else 0
    if not params:
        return "", None, None
    command = read_unicode(handle, params + 0x70)
    env_ptr = read_ptr(handle, params + 0x80)
    env_len = 32768
    raw = read_mem(handle, env_ptr, env_len) if env_ptr else None
    env = raw.decode("utf-16le", "replace") if raw else ""
    claude, codex = session_of(env)
    return command, claude, codex

def processes():
    snap = k32.CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)
    if snap == wintypes.HANDLE(-1).value:
        raise OSError("CreateToolhelp32Snapshot failed")
    entry = PROCESSENTRY32W()
    entry.dwSize = ctypes.sizeof(PROCESSENTRY32W)
    rows = []
    ok = k32.Process32FirstW(snap, ctypes.byref(entry))
    while ok:
        rows.append((entry.th32ProcessID, entry.th32ParentProcessID, entry.szExeFile))
        ok = k32.Process32NextW(snap, ctypes.byref(entry))
    k32.CloseHandle(snap)
    return rows

def measure(pid, ppid, name):
    out = {"pid": pid, "ppid": ppid, "name": name, "command": name, "cpuTime": 0, "mem": 0, "read": None, "written": None, "claude": None, "codex": None}
    handle = k32.OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, False, pid)
    limited = False
    if not handle:
        handle = k32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
        limited = True
    if not handle:
        return out
    try:
        create, exit_, kernel, user = FILETIME(), FILETIME(), FILETIME(), FILETIME()
        if k32.GetProcessTimes(handle, ctypes.byref(create), ctypes.byref(exit_), ctypes.byref(kernel), ctypes.byref(user)):
            out["cpuTime"] = filetime_s(kernel) + filetime_s(user)
        mem = PROCESS_MEMORY_COUNTERS()
        mem.cb = ctypes.sizeof(PROCESS_MEMORY_COUNTERS)
        if psapi.GetProcessMemoryInfo(handle, ctypes.byref(mem), mem.cb):
            out["mem"] = int(mem.WorkingSetSize)
        io = IO_COUNTERS()
        if k32.GetProcessIoCounters(handle, ctypes.byref(io)):
            out["read"] = int(io.ReadTransferCount)
            out["written"] = int(io.WriteTransferCount)
        if not limited and sys.maxsize > 2**32:
            command, claude, codex = read_peb(handle)
            if command:
                out["command"] = command
            out["claude"] = claude
            out["codex"] = codex
    finally:
        k32.CloseHandle(handle)
    return out

def main():
    print(json.dumps([measure(pid, ppid, name) for pid, ppid, name in processes()]))

if __name__ == "__main__":
    main()
