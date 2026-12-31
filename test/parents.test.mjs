import assert from "node:assert/strict";
import { test } from "node:test";
import { groupCards, parentsOf } from "../lib/parents.ts";

const card = (session, issue) => ({ session, issue });
const under = (map) => Object.fromEntries(Object.entries(map).map(([k, issue]) => [k, { issue, title: `Title ${issue}` }]));
// "  b" is card b one level in; "#A-1" is the heading of a parent without a card in the column
const show = (cards, map) => groupCards(cards, under(map)).map((r) => "  ".repeat(r.depth) + (r.card ? r.card.session : `#${r.parent.issue}`));

test("sub-issues go under their parent, and a group stands where its newest card was", () => {
  const cards = [card("other", "A-9"), card("kid", "A-2"), card("loose", ""), card("top", "A-1"), card("kid2", "A-3")];
  assert.deepEqual(show(cards, { "A-2": "A-1", "A-3": "A-1" }), ["other", "top", "  kid", "  kid2", "loose"]);
  assert.deepEqual(show(cards, {}), ["other", "kid", "loose", "top", "kid2"]);
});

test("a parent without a card in the column gets one heading", () => {
  const cards = [card("a", "A-2"), card("b", "A-7"), card("c", "A-3")];
  assert.deepEqual(show(cards, { "A-2": "A-1", "A-3": "A-1" }), ["#A-1", "  a", "  c", "b"]);
  assert.equal(groupCards(cards, under({ "A-2": "A-1" }))[0].parent.title, "Title A-1");
});

test("three levels, and several cards on one issue", () => {
  const cards = [card("leaf", "A-3"), card("top", "A-1"), card("mid", "A-2"), card("top2", "A-1")];
  assert.deepEqual(show(cards, { "A-3": "A-2", "A-2": "A-1" }), ["top", "top2", "  mid", "    leaf"]);
});

test("a loop or an issue that is its own parent loses no card", () => {
  const cards = [card("a", "A-1"), card("b", "A-2"), card("c", "A-3")];
  const got = groupCards(cards, under({ "A-1": "A-2", "A-2": "A-1", "A-3": "A-3" }));
  assert.deepEqual(got.map((r) => r.card?.session).sort(), ["a", "b", "c"]);
});

test("parents are asked once in 5 minutes, and kept when Linear fails", async () => {
  const asked = [];
  const ask = async (ids) => {
    asked.push(ids);
    return [{ identifier: "P-2", parent: { identifier: "P-1", title: "Top" } }, { identifier: "P-1", parent: null }];
  };
  const want = { "P-2": { issue: "P-1", title: "Top" } };
  const t = 1e12, issues = ["P-2", "P-1", "P-2", "", "not a code"];
  assert.deepEqual(await parentsOf(issues, ask, t), { parents: want, error: undefined });
  await parentsOf(issues, ask, t + 60_000);
  assert.deepEqual(asked, [["P-2", "P-1"]]);
  const down = async () => { throw new Error("offline"); };
  assert.deepEqual(await parentsOf(issues, down, t + 600_000), { parents: want, error: "offline" });
  assert.deepEqual((await parentsOf(["P-2"], async () => [{ identifier: "P-2", parent: null }], t + 600_000)).parents, {}, "a removed parent goes away");
});
