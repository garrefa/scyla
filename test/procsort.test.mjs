import assert from "node:assert/strict";
import { test } from "node:test";
import { sortProcs } from "../lib/procsort.ts";

const p = (pid, cpu, netIn) => ({ pid, ppid: 1, name: "x", command: "x", cpu, mem: 0, read: 0, written: 0, netIn, netOut: null });

test("processes sort low to high, with no value last, and no key keeps the read order", () => {
  const procs = [p(1, 5, null), p(2, 0.5, 300), p(3, 2, 10)];
  assert.deepEqual(sortProcs(procs, "cpu").map((x) => x.pid), [2, 3, 1]);
  assert.deepEqual(sortProcs(procs, "netIn").map((x) => x.pid), [3, 2, 1]);
  assert.equal(sortProcs(procs, null), procs);
  assert.deepEqual(procs.map((x) => x.pid), [1, 2, 3], "the list read from the server is not changed");
});
