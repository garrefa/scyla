import type { Card } from "./store";

export const isAnswered = (c: Card) => !!c.answered && String(c.answered) >= String(c.updated);
export const needsYou = (c: Card) => c.status === "waiting" && !isAnswered(c);

/** Dismissed notifications as session -> the card's `updated`, so a card its session rewrites notifies again. */
export type Dismissed = Record<string, string>;

/** Cards that need the owner and aren't dismissed, newest first. */
export const notices = (cards: Card[], dismissed: Dismissed) =>
  cards.filter((c) => needsYou(c) && dismissed[c.session] !== String(c.updated)).sort((a, b) => String(b.updated).localeCompare(String(a.updated)));

/** Adds the cards of these sessions, and drops the entries whose card is gone, answered or rewritten. */
export const dismissNotices = (cards: Card[], dismissed: Dismissed, sessions: string[]): Dismissed =>
  Object.fromEntries(cards.filter((c) => needsYou(c) && (sessions.includes(c.session) || dismissed[c.session] === String(c.updated))).map((c) => [c.session, String(c.updated)]));

export function ago(iso: string | undefined, now: number) {
  const m = Math.round((now - new Date(iso ?? "").getTime()) / 60000);
  if (Number.isNaN(m)) return "";
  return m < 1 ? "now" : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
}
