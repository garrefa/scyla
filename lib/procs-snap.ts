// Shared process-snapshot types and the session id kept from a process environment.
export type Proc = { pid: number; ppid: number; name: string; command: string; cpu: number; mem: number; read: number | null; written: number | null; netIn: number | null; netOut: number | null };
export type Run = (file: string, args: string[]) => Promise<string>;
export type Snap = { procs: Proc[]; sessions: Map<number, string> };

const SESSION_VAR = /(?:^|\s)(?:CLAUDE_CODE_HOST_SESSION_ID=(local_[0-9a-f-]{36})|CODEX_THREAD_ID=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}))(?=\s|$)/;

/** Hides what looks like a secret in a command line, and keeps it short. */
export function redact(command: string): string {
  return command
    .replace(/((?:token|key|secret|password|passwd|auth|bearer)[\w-]*[=:\s]+)\S+/gi, "$1•••")
    .replace(/\b[A-Za-z0-9_\-+/]{32,}={0,2}/g, "•••")
    .slice(0, 300);
}

/** The Claude or Codex session id in this text, if it names one. Nothing else is kept. */
export function sessionIdOf(text: string): string | undefined {
  const m = text.match(SESSION_VAR);
  return m ? (m[1] ?? m[2]) : undefined;
}
