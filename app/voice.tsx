"use client";
import { useEffect, useRef, useState, type RefObject } from "react";
import {
  canDictate,
  dictationError,
  installLocalPack,
  joinDictation,
  localPack,
  speechCtor,
  speechLangs,
  spokenFrom,
  type LocalPack,
  type SpeechRec,
} from "../lib/speech";

const MIC =
  "M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z M19 10v2a7 7 0 0 1-14 0v-2 M12 19v3";

let active: SpeechRec | null = null;
let pack: LocalPack = "unknown";
let packAsked = false;

export function stopDictation() {
  const rec = active;
  active = null;
  try {
    rec?.abort();
  } catch {}
}

function askPack() {
  if (packAsked) return;
  packAsked = true;
  localPack().then((status) => {
    pack = status;
  });
}

type DictateOpts = {
  read: () => string;
  write: (text: string) => void;
  onListen: (on: boolean) => void;
  onError: (msg: string) => void;
};

/** Start or stop dictation into one field. Recognition runs in this window, never in the decision-page iframe. */
export async function toggleDictation(opts: DictateOpts): Promise<void> {
  if (active) {
    stopDictation();
    opts.onListen(false);
    return;
  }
  const Ctor = speechCtor();
  if (!Ctor || !canDictate()) {
    opts.onError("This browser cannot dictate.");
    return;
  }
  askPack();
  if (pack === "unknown") pack = await localPack();
  if (pack === "downloadable" || pack === "downloading") {
    opts.onError("Installing the language pack…");
    const ok = await installLocalPack();
    pack = ok ? "available" : await localPack();
    opts.onError(ok ? "Language pack installed. Press Dictate again." : "Could not install the language pack.");
    return;
  }
  const rec = new Ctor();
  rec.continuous = true;
  rec.interimResults = true;
  rec.lang = speechLangs()[0];
  if (pack === "available") rec.processLocally = true;
  const base = opts.read();
  rec.onresult = (event) => {
    opts.write(joinDictation(base, spokenFrom(event.results)));
  };
  rec.onerror = (event) => {
    const msg = dictationError(event.error);
    if (msg) opts.onError(msg);
  };
  rec.onend = () => {
    if (active === rec) active = null;
    opts.onListen(false);
  };
  try {
    rec.start();
    active = rec;
    opts.onListen(true);
    opts.onError("");
  } catch {
    opts.onError("Could not start dictation.");
    opts.onListen(false);
  }
}

export function useCanDictate() {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const yes = canDictate();
    setOk(yes);
    if (yes) askPack();
    return () => stopDictation();
  }, []);
  return ok;
}

/** Label, optional mic, and the answer box. Typing still edits the same field. */
export function AnswerBox({
  id,
  label,
  value,
  placeholder,
  rows = 3,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  rows?: number;
  onChange: (text: string) => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const writing = useRef(false);
  const ok = useCanDictate();
  const [listening, setListening] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => () => {
    if (listening) stopDictation();
  }, [listening]);

  function typed(text: string) {
    if (listening && !writing.current) {
      stopDictation();
      setListening(false);
    }
    onChange(text);
  }

  return (
    <>
      <div className="answer-label">
        <label htmlFor={id}>{label}</label>
        {ok && (
          <button
            type="button"
            className="icon-btn dictate"
            aria-pressed={listening}
            aria-label={listening ? "Stop dictation" : "Dictate"}
            title={listening ? "Stop dictation" : "Dictate"}
            onClick={() =>
              toggleDictation({
                read: () => field.current?.value ?? value,
                write: (text) => {
                  writing.current = true;
                  onChange(text);
                  writing.current = false;
                },
                onListen: setListening,
                onError: setErr,
              })
            }
          >
            <MicIcon />
          </button>
        )}
      </div>
      <textarea
        ref={field}
        id={id}
        placeholder={placeholder}
        rows={rows}
        value={value}
        onChange={(e) => typed(e.target.value)}
      />
      {err && (
        <p className="err" role="alert">
          {err}
        </p>
      )}
      {listening && (
        <p className="dictate-live" role="status">
          Listening…
        </p>
      )}
    </>
  );
}

function MicIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={MIC} />
    </svg>
  );
}

const NOTE = "Note (optional)";
const OWN = "Your own answer";

function fieldLabel(box: HTMLTextAreaElement) {
  const n = box.id.match(/-(\d+)$/)?.[1];
  const kind = box.hasAttribute("data-note") ? NOTE : OWN;
  return n ? `${kind}, question ${n}` : kind;
}

/** Decision pages cannot run speech: hashed scripts and no microphone. Dictate from this window into those boxes. */
export function attachDecisionDictation(frame: HTMLIFrameElement): () => void {
  const doc = frame.contentDocument;
  if (!doc || !canDictate()) return () => {};
  askPack();
  const added: HTMLElement[] = [];
  const cleanups: (() => void)[] = [];

  for (const box of doc.querySelectorAll<HTMLTextAreaElement>("textarea[data-note], textarea[data-own]")) {
    if (box.dataset.dictate) continue;
    box.dataset.dictate = "1";
    const btn = doc.createElement("button");
    btn.type = "button";
    btn.className = "icon-btn dictate";
    btn.setAttribute("aria-pressed", "false");
    const name = fieldLabel(box);
    btn.setAttribute("aria-label", `Dictate ${name}`);
    btn.title = `Dictate ${name}`;
    btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${MIC}"/></svg>`;
    btn.style.cssText =
      "display:grid;place-items:center;width:44px;height:44px;margin:0 0 4px auto;padding:0;border:0;border-radius:999px;background:transparent;color:inherit;cursor:pointer";
    const live = doc.createElement("p");
    live.hidden = true;
    live.setAttribute("role", "status");
    live.style.cssText = "margin:4px 0 0;font:inherit";
    const label = box.previousElementSibling;
    let row: HTMLElement | null = null;
    if (label?.tagName === "LABEL") {
      row = doc.createElement("div");
      row.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px";
      label.replaceWith(row);
      row.append(label, btn);
    } else box.before(btn);
    box.after(live);
    added.push(btn, live);
    if (row) added.push(row);

    let listening = false;
    let err = "";
    const showLive = () => {
      const text = err || (listening ? "Listening…" : "");
      live.hidden = !text;
      live.textContent = text;
      live.setAttribute("role", err ? "alert" : "status");
    };
    const paint = (on: boolean) => {
      listening = on;
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.setAttribute("aria-label", on ? `Stop dictation, ${name}` : `Dictate ${name}`);
      btn.title = on ? "Stop dictation" : `Dictate ${name}`;
      showLive();
    };
    const onType = (event: Event) => {
      if (listening && event.isTrusted) {
        stopDictation();
        paint(false);
      }
    };
    const onClick = (event: Event) => {
      event.preventDefault();
      toggleDictation({
        read: () => box.value,
        write: (text) => {
          box.value = text;
          box.dispatchEvent(new Event("input", { bubbles: true }));
        },
        onListen: paint,
        onError: (msg) => {
          err = msg;
          showLive();
        },
      });
    };
    box.addEventListener("input", onType);
    btn.addEventListener("click", onClick);
    cleanups.push(() => {
      box.removeEventListener("input", onType);
      btn.removeEventListener("click", onClick);
      delete box.dataset.dictate;
    });
  }

  return () => {
    stopDictation();
    cleanups.forEach((fn) => fn());
    for (const el of added) {
      if (el.firstElementChild?.tagName === "LABEL") el.replaceWith(el.firstElementChild);
      else el.remove();
    }
  };
}

export function useDecisionDictation(frame: RefObject<HTMLIFrameElement | null>, open: boolean) {
  useEffect(() => {
    if (!open) return;
    const el = frame.current;
    if (!el) return;
    let detach = () => {};
    const ready = () => {
      detach();
      detach = attachDecisionDictation(el);
    };
    el.addEventListener("load", ready);
    if (el.contentDocument?.readyState === "complete") ready();
    return () => {
      el.removeEventListener("load", ready);
      detach();
    };
  }, [frame, open]);
}
