import { test } from "node:test";
import assert from "node:assert/strict";

const { canDictate, dictationError, joinDictation, speechCtor, speechLangs, spokenFrom } = await import("../lib/speech.ts");

test("dictation keeps the text already in the box", () => {
  assert.equal(joinDictation("", "  ship it  "), "ship it");
  assert.equal(joinDictation("Yes", "but later"), "Yes but later");
  assert.equal(joinDictation("Yes ", "but later"), "Yes but later");
  assert.equal(joinDictation("Yes", "   "), "Yes");
});

test("spoken results join every phrase the recognizer returned", () => {
  assert.equal(spokenFrom([{ 0: { transcript: "one " } }, { 0: { transcript: "two" } }]), "one two");
  assert.equal(spokenFrom([]), "");
});

test("the mic stays hidden when the browser has no speech recognition", () => {
  assert.equal(speechCtor({}), null);
  assert.equal(canDictate({ isSecureContext: true }), false);
  assert.equal(canDictate({ isSecureContext: false, SpeechRecognition: function () {} }), false);
  assert.equal(canDictate({ isSecureContext: true, webkitSpeechRecognition: function () {} }), true);
});

test("English without a region uses en-US", () => {
  assert.deepEqual(speechLangs({ navigator: { language: "en" } }), ["en-US"]);
  assert.deepEqual(speechLangs({ navigator: { languages: ["pt-BR"], language: "en-US" } }), ["pt-BR"]);
});

test("recognition errors stay short and aborted is silent", () => {
  assert.equal(dictationError("not-allowed"), "Microphone is blocked.");
  assert.equal(dictationError("aborted"), "");
});
