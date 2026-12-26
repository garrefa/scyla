"use client";

import { useEffect, useState } from "react";
import type { Card } from "../lib/store";
import { type LayoutItem, mergeLayout, moveTo, resize, setHidden, step } from "../lib/layout";
import { widgetDefs } from "../widgets";
import { Icon } from "./parts";

const defs = new Map(widgetDefs.map((d) => [d.id, d]));
const defaults = () => mergeLayout(null, widgetDefs);

/** The widget row as a grid. In edit mode (key only) each widget can move, change width, hide, and hidden ones come back. */
export function WidgetGrid({ apiKey, workspace, cards, editing }: { apiKey: string; workspace: string; cards: Card[]; editing: boolean }) {
  const [items, setItems] = useState<LayoutItem[] | null>(null);
  const [err, setErr] = useState("");
  const [drag, setDrag] = useState("");
  const [over, setOver] = useState("");

  useEffect(() => {
    fetch("/api/layout", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setItems(mergeLayout(j.items, widgetDefs)))
      .catch(() => setItems(defaults()));
  }, []);

  const save = (next: LayoutItem[]) => {
    setItems(next);
    setErr("");
    fetch("/api/layout", { method: "POST", headers: { "content-type": "application/json", "x-dashboard-key": apiKey }, body: JSON.stringify({ items: next }) })
      .then((r) => (r.ok ? null : r.json().then((j) => setErr(`Not saved: ${j.error ?? r.status}`))))
      .catch(() => setErr("Not saved: the server didn't answer."));
  };

  // held until the saved layout arrives, so the row doesn't jump from the default order
  if (!items || widgetDefs.length === 0) return null;
  const shown = items.filter((x) => !x.hidden);
  const hidden = items.filter((x) => x.hidden);

  const drop = (target: string) => {
    if (drag && drag !== target) save(moveTo(items, drag, items.findIndex((x) => x.id === target)));
    setDrag("");
    setOver("");
  };

  return (
    <section className="widgets" aria-label="Widgets">
      {editing && (
        <div className="wedit" role="toolbar" aria-label="Edit widgets">
          {hidden.map((x) => (
            <button key={x.id} className="chip" onClick={() => save(moveTo(setHidden(items, x.id, false), x.id, items.length))}>
              <Icon name="plus" /> {defs.get(x.id)?.title}
            </button>
          ))}
          {hidden.length === 0 && <span className="wnote">Every widget is shown. Remove one to hide it.</span>}
          <button className="chip" onClick={() => save(defaults())}>
            <Icon name="undo" /> Reset layout
          </button>
          {err && <span className="wnote warn" role="alert">{err}</span>}
        </div>
      )}
      <div className="stats">
        {shown.map((x, i) => {
          const d = defs.get(x.id)!;
          if (!editing)
            return (
              <div key={x.id} className="wcell" data-span={x.span}>
                <d.W apiKey={apiKey} workspace={workspace} cards={cards} />
              </div>
            );
          return (
            <div
              key={x.id}
              className="wcell editing"
              data-span={x.span}
              data-over={over === x.id && drag !== x.id ? "" : undefined}
              draggable
              onDragStart={(e) => {
                setDrag(x.id);
                e.dataTransfer.setData("text/plain", x.id);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(e) => {
                if (!drag) return;
                e.preventDefault();
                setOver(x.id);
              }}
              onDragLeave={() => setOver((o) => (o === x.id ? "" : o))}
              onDrop={(e) => {
                e.preventDefault();
                drop(x.id);
              }}
              onDragEnd={() => {
                setDrag("");
                setOver("");
              }}
            >
              <div className="wtools">
                <span className="wgrip" title="Drag to move" aria-hidden="true"><Icon name="grip" /></span>
                <b>{d.title}</b>
                <button className="icon-btn small" disabled={i === 0} onClick={() => save(step(items, x.id, -1))} aria-label={`Move ${d.title} earlier`} title="Move earlier">
                  <Icon name="left" />
                </button>
                <button className="icon-btn small" disabled={i === shown.length - 1} onClick={() => save(step(items, x.id, 1))} aria-label={`Move ${d.title} later`} title="Move later">
                  <Icon name="right" />
                </button>
                <button className="icon-btn small" disabled={x.span <= 1} onClick={() => save(resize(items, x.id, -1))} aria-label={`Make ${d.title} narrower, now ${x.span} columns`} title="Narrower">
                  <Icon name="minus" />
                </button>
                <button className="icon-btn small" disabled={x.span >= 6} onClick={() => save(resize(items, x.id, 1))} aria-label={`Make ${d.title} wider, now ${x.span} columns`} title="Wider">
                  <Icon name="plus" />
                </button>
                <button className="icon-btn small" onClick={() => save(setHidden(items, x.id, true))} aria-label={`Remove ${d.title}`} title="Remove">
                  <Icon name="x" />
                </button>
              </div>
              <div className="wbody" inert>
                <d.W apiKey={apiKey} workspace={workspace} cards={cards} />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
