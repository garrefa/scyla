import type { Card, Option, Question } from "./store";

export type Draft = { pick?: string; text?: string };

/** The card's questions; a card written before `questions` holds one in its own fields. */
export function questionsOf(c: Card): Question[] {
  if (c.questions?.length) return c.questions;
  if (!c.options?.length) return [];
  const options: Option[] = c.options.map((o) => (typeof o === "string" ? { answer: o, means: "" } : o));
  return [{ question: c.needs ?? "", options, recommend: c.recommend, why: c.why }];
}

/** Changes one draft and keeps the fields the change doesn't name, so dictated text can't undo a pick made while it runs. */
export const editDraft = (all: Record<string, Draft>, key: string, change: Draft): Record<string, Draft> => ({ ...all, [key]: { ...all[key], ...change } });

export const isSet = (d?: Draft) => !!(d?.pick || d?.text?.trim());

/** What the session receives: the bare answer for one question, a numbered list for more. */
export function answerText(title: string, questions: Question[], drafts: (Draft | undefined)[]): string {
  const one = (d?: Draft) => {
    const text = d?.text?.trim() ?? "";
    return d?.pick ? [d.pick, text && `Note: ${text}`].filter(Boolean).join("\n") : text;
  };
  if (questions.length < 2) return one(drafts[0]);
  const list = questions.map((q, i) => `${i + 1}. ${q.question}\n   Answer: ${(one(drafts[i]) || "No answer yet.").replace(/\n/g, "\n   ")}`);
  return [title, ...list].join("\n\n");
}

/** Sent when the owner dismisses a waiting card they already answered elsewhere: it wakes `dashboard wait` like any answer. */
export const NUDGE =
  "I already replied to this outside the dashboard, in our conversation in the Claude or Codex app. Read my latest message there and continue from it. If you can't find a reply, update this card and ask again.";
