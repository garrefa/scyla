import { test } from "node:test";
import assert from "node:assert/strict";

const { notices, dismissNotices } = await import("../lib/notices.ts");

const card = (session, updated, more = {}) => ({ session, updated, status: "waiting", ...more });
const names = (cards, dismissed = {}) => notices(cards, dismissed).map((c) => c.session);

test("only cards that need the owner notify, newest first", () => {
  assert.deepEqual(names([card("a", "1"), card("b", "3"), card("c", "4", { status: "working" }), card("d", "5", { status: "done" }), card("e", "2", { answered: "2" })]), ["b", "a"]);
});

test("a dismissed notification comes back when its session rewrites the card", () => {
  const cards = [card("a", "1"), card("b", "1")];
  const dismissed = dismissNotices(cards, {}, ["a"]);
  assert.deepEqual(names(cards, dismissed), ["b"]);
  assert.deepEqual(names([card("a", "2"), card("b", "1")], dismissed), ["a", "b"]);
});

test("a dismiss keeps the other dismissed cards and drops the entries nothing needs", () => {
  const cards = [card("a", "1"), card("b", "1"), card("c", "2"), card("d", "1", { answered: "1" })];
  assert.deepEqual(dismissNotices(cards, { b: "1", c: "1", d: "1", gone: "1" }, ["a"]), { a: "1", b: "1" });
});

test("dismiss all hides every notification, and a card that comes later still notifies", () => {
  const cards = [card("a", "1"), card("b", "1")];
  const dismissed = dismissNotices(cards, {}, names(cards));
  assert.deepEqual(names(cards, dismissed), []);
  assert.deepEqual(names([...cards, card("c", "2")], dismissed), ["c"]);
});
