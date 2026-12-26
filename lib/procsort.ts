import type { Proc } from "./procs";

export type SortKey = "cpu" | "mem" | "read" | "written" | "netIn" | "netOut";

/** Processes from high to low on one value; ones without the value (null) go last. */
export function sortProcs(procs: Proc[], key: SortKey): Proc[] {
  return [...procs].sort((a, b) => (a[key] === null ? 1 : b[key] === null ? -1 : b[key]! - a[key]!));
}
