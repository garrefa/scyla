import type { Proc } from "./procs";

export type SortKey = "cpu" | "mem" | "read" | "written" | "netIn" | "netOut";

/** Processes from low to high on one value; ones without the value (null) go last. No key keeps the order as read. */
export function sortProcs(procs: Proc[], key: SortKey | null): Proc[] {
  if (!key) return procs;
  return [...procs].sort((a, b) => (a[key] === null ? 1 : b[key] === null ? -1 : a[key]! - b[key]!));
}
