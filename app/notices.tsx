"use client";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ago, dismissNotices, notices, type Dismissed } from "../lib/notices";
import type { Card } from "../lib/store";
import { Icon } from "./parts";

const DISMISSED = "dashboard-notices-dismissed";
const PANEL = "dashboard-notices"; // app/layout.tsx reads it before the first paint
const PHONE = "(width < 768px)";

type Feed = { cards: Card[]; loaded: boolean; live: "connecting" | "live" | "lost" };
const FeedContext = createContext<Feed>({ cards: [], loaded: false, live: "connecting" });
export const useFeed = () => useContext(FeedContext);

/** Every page; the Flow page has the notifications on its right. Page and panel read one stream: on plain http a browser allows six connections in all. */
export function Shell({ children }: { children: ReactNode }) {
  const flow = usePathname() === "/metrics"; // the Cards page has its Needs you column
  const [feed, setFeed] = useState<Feed>({ cards: [], loaded: false, live: "connecting" });
  useEffect(() => {
    const es = new EventSource("/api/events");
    es.onopen = () => setFeed((f) => ({ ...f, live: "live" }));
    es.onmessage = (e) => setFeed({ cards: JSON.parse(e.data), loaded: true, live: "live" });
    es.onerror = () => setFeed((f) => ({ ...f, live: "lost" })); // EventSource reconnects by itself
    return () => es.close();
  }, []);
  return (
    <FeedContext.Provider value={feed}>
      <div className="shell">
        <div className="shell-main">{children}</div>
        {flow && <Notices />}
      </div>
    </FeedContext.Provider>
  );
}

function Notices() {
  const { cards, loaded } = useFeed();
  const [open, setOpen] = useState(true);
  const [dismissed, setDismissed] = useState<Dismissed>({});
  const [now, setNow] = useState(() => Date.now());
  const toggle = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);

  function show(on: boolean) {
    document.documentElement.dataset.notices = on ? "open" : "closed"; // the width follows this attribute
    setOpen(on);
  }

  useEffect(() => {
    setOpen(document.documentElement.dataset.notices !== "closed");
    try {
      setDismissed(JSON.parse(localStorage.getItem(DISMISSED) ?? "{}"));
    } catch {}
    const t = setInterval(() => setNow(Date.now()), 30_000);
    const phone = matchMedia(PHONE);
    const narrowed = () => show(!phone.matches && localStorage.getItem(PANEL) !== "closed");
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || !phone.matches || document.querySelector("dialog[open]") || document.documentElement.dataset.notices === "closed") return;
      show(false);
      toggle.current?.focus();
    };
    phone.addEventListener("change", narrowed);
    addEventListener("keydown", escape);
    return () => {
      clearInterval(t);
      phone.removeEventListener("change", narrowed);
      removeEventListener("keydown", escape);
    };
  }, []);

  const items = notices(cards, dismissed);

  function dismiss(sessions: string[]) {
    const next = dismissNotices(cards, dismissed, sessions);
    setDismissed(next);
    localStorage.setItem(DISMISSED, JSON.stringify(next));
  }

  function dismissOne(session: string, i: number) {
    dismiss([session]);
    // the pressed button goes away: focus the next one, or the panel's button when none is left
    const buttons = list.current?.querySelectorAll("button");
    (buttons?.[i + 1] ?? buttons?.[i - 1] ?? toggle.current)?.focus();
  }

  const count = loaded && <em className={`tag ${items.length ? "human" : ""}`}>{items.length}</em>;
  const name = `${open ? "Collapse" : "Expand"} notifications${!open && items.length ? `, ${items.length} need you` : ""}`;
  return (
    <aside className="notices" aria-labelledby="notices-title">
      <div className="notices-head">
        <h2 id="notices-title">
          <Icon name="bell" />
          Notifications
          {count}
        </h2>
        <button
          ref={toggle} type="button" className="icon-btn" aria-label={name} title={name} aria-expanded={open} aria-controls="notices"
          onClick={() => {
            show(!open);
            if (!matchMedia(PHONE).matches) localStorage.setItem(PANEL, open ? "closed" : "open");
          }}
        >
          <Icon name={open ? "panelClose" : "bell"} />
          {!open && count}
        </button>
      </div>
      <div id="notices" className="notices-body">
        {loaded && !items.length && <p className="notices-empty">No notifications</p>}
        {items.length > 0 && (
          <button
            type="button" className="btn quiet"
            onClick={() => {
              dismiss(items.map((c) => c.session));
              toggle.current?.focus();
            }}
          >
            Dismiss all
          </button>
        )}
        <ul ref={list}>
          {items.map((c, i) => (
            <li key={c.session}>
              <a href={`/#card=${c.session}`} onClick={() => matchMedia(PHONE).matches && show(false)}>
                <span className="notices-text">{c.needs || c.title || c.session}</span>
                <span className="meta">{c.app?.title || c.session}</span>
                <span className="meta">
                  {c.issue && <span>{c.issue}</span>}
                  <time dateTime={c.updated}>{ago(c.updated, now)}</time>
                </span>
              </a>
              <button type="button" className="icon-btn" aria-label={`Dismiss notification: ${c.needs || c.title || c.session}`} title="Dismiss notification" onClick={() => dismissOne(c.session, i)}>
                <Icon name="x" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
