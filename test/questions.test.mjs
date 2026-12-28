import assert from "node:assert/strict";
import test from "node:test";
import { answerText, editDraft, questionsOf } from "../lib/questions.ts";

const q = (question) => ({ question, options: [] });

test("one question sends the bare answer, with the note under it", () => {
  assert.equal(answerText("T", [q("A?")], [{ pick: "Yes" }]), "Yes");
  assert.equal(answerText("T", [q("A?")], [{ pick: "Yes", text: " but later " }]), "Yes\nNote: but later");
  assert.equal(answerText("T", [q("A?")], [{ text: "my own" }]), "my own");
});

test("several questions send one numbered list and say which have no answer", () => {
  assert.equal(
    answerText("T", [q("A?"), q("B?"), q("C?")], [{ pick: "Yes", text: "a\nb" }, undefined, { text: "own" }]),
    "T\n\n1. A?\n   Answer: Yes\n   Note: a\n   b\n\n2. B?\n   Answer: No answer yet.\n\n3. C?\n   Answer: own",
  );
});

test("cards written before `questions` still give one", () => {
  assert.deepEqual(questionsOf({ session: "s", needs: "A?", options: ["x"], recommend: 0, why: "w" }), [
    { question: "A?", options: [{ answer: "x", means: "" }], recommend: 0, why: "w" },
  ]);
  assert.deepEqual(questionsOf({ session: "s", needs: "A?" }), []);
});

test("dictated text keeps a pick made after the dictation started, and clearing a pick keeps the text", () => {
  let all = editDraft({ other: { text: "x" } }, "q", { text: "hello" });
  all = editDraft(all, "q", { pick: "Yes" });
  all = editDraft(all, "q", { text: "hello world" });
  assert.deepEqual(all, { other: { text: "x" }, q: { pick: "Yes", text: "hello world" } });
  assert.deepEqual(editDraft(all, "q", { pick: undefined }).q, { pick: undefined, text: "hello world" });
});
