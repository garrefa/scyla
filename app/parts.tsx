"use client";
import type { MenuItem } from "../menu/types";
import { createContext, useContext, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { copyMark, copyText, markCopied, wasCopied } from "../lib/copy";
import { groupLines } from "../lib/blocks";
import { isSet, type Draft } from "../lib/questions";
import type { Card, Option, Question } from "../lib/store";
import { AnswerBox } from "./voice";

// Lucide icons
const ICONS = {
  chevron: "m6 9 6 6 6-6",
  down: "M12 5v14m7-7-7 7-7-7",
  check: "M20 6 9 17l-5-5",
  x: "M18 6 6 18M6 6l12 12",
  rocket: "M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09zM12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2zM9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5",
  copy: "M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2",
  warning: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4m0 4h.01",
  circle: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20",
  chosen: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M16 9l-5.500 5.500L8 12",
  clock: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M12 6v6l4 2",
  error: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M12 8v4m0 4h.01",
  person: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8",
  external: "M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",
  bell: "M10.268 21a2 2 0 0 0 3.464 0M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326",
  panelClose: "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2M15 3v18M8 9l3 3-3 3",
  pause: "M6 4h4v16H6zM14 4h4v16h-4z",
  play: "M7 4.500v15a1 1 0 0 0 1.500.860l12.500-7.500a1 1 0 0 0 0-1.720L8.500 3.640A1 1 0 0 0 7 4.500z",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2m0 16v2M4.900 4.900l1.400 1.400m11.400 11.400 1.400 1.400M2 12h2m16 0h2M4.900 19.100l1.400-1.400M17.700 6.300l1.400-1.400",
  moon: "M20.500 14.500A8.500 8.500 0 0 1 9.500 3.500a8.500 8.500 0 1 0 11 11z",
  plus: "M5 12h14M12 5v14",
  tree: "M8 5h13M13 12h8M13 19h8M3 10a2 2 0 0 0 2 2h3M3 5v12a2 2 0 0 0 2 2h3",
  minus: "M5 12h14",
  left: "m12 19-7-7 7-7M19 12H5",
  right: "M5 12h14m-7-7 7 7-7 7",
  grip: "M9 4.500a.500.500 0 1 0 0 1 .500.500 0 0 0 0-1M9 11.500a.500.500 0 1 0 0 1 .500.500 0 0 0 0-1M9 18.500a.500.500 0 1 0 0 1 .500.500 0 0 0 0-1M15 4.500a.500.500 0 1 0 0 1 .500.500 0 0 0 0-1M15 11.500a.500.500 0 1 0 0 1 .500.500 0 0 0 0-1M15 18.500a.500.500 0 1 0 0 1 .500.500 0 0 0 0-1",
  undo: "M3 12a9 9 0 1 0 9-9 9.750 9.750 0 0 0-6.740 2.740L3 8M3 3v5h5",
  pencil: "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.500.830l-1.321 4.352a.500.500 0 0 0 .623.622l4.353-1.320a2 2 0 0 0 .830-.497zM15 5l4 4",
};


// a click that ends a text selection is for copying, not for toggling
export const selecting = () => !!window.getSelection()?.toString();

export function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

/** One piece of text: `code`, **bold** and [label](https://...) are its only markup. */
export function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/).map((t, i) => {
        if (i % 2 === 0) return t;
        if (t[0] === "`") return <code key={i}>{t.slice(1, -1)}</code>;
        if (t[0] === "*") return <strong key={i}>{t.slice(2, -2)}</strong>;
        const [label, url] = t.slice(1, -1).split("](");
        return (
          <a key={i} href={url} target="_blank" rel="noopener noreferrer">
            {label}
          </a>
        );
      })}
    </>
  );
}

const cells = (row: string) =>
  row
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((c) => c.trim().replace(/\\\|/g, "|"));

/** Longer text: paragraphs, "- " and "1. " lists, "> " quotes, | tables | and ``` code with a copy button. */
export function Blocks({ text }: { text: string }) {
  const groups = groupLines(text);
  return (
    <div className="blocks">
      {groups.map(({ kind, lines }, i) => {
        if (kind === "blank") return null;
        if (kind === "code") {
          const code = lines.join("\n");
          return (
            <div key={i} className="commands">
              <div className="cmd">
                <code>{code}</code>
                <CopyButton text={code} label="code" />
              </div>
            </div>
          );
        }
        if (kind === "ul" || kind === "ol") {
          const Tag = kind;
          return (
            <Tag key={i}>
              {lines.map((l, n) => (
                <li key={n}>
                  <Rich text={l.replace(/^\s*(- |\d+\. )/, "")} />
                </li>
              ))}
            </Tag>
          );
        }
        if (kind === "table" && lines.length > 1 && /^[\s|:-]+$/.test(lines[1])) {
          const right = cells(lines[1]).map((c) => c.endsWith(":"));
          return (
            <div key={i} className="table" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    {cells(lines[0]).map((c, n) => (
                      <th key={n} scope="col" className={right[n] ? "right" : undefined}>
                        <Rich text={c} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {lines.slice(2).map((l, m) => (
                    <tr key={m}>
                      {cells(l).map((c, n) => (
                        <td key={n} className={right[n] ? "right" : undefined}>
                          <Rich text={c} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (kind === "quote")
          return (
            <blockquote key={i} className="quote">
              <Rich text={lines.map((l) => l.replace(/^> ?/, "")).join("\n")} />
            </blockquote>
          );
        return (
          <p key={i}>
            <Rich text={lines.join("\n")} />
          </p>
        );
      })}
    </div>
  );
}

export function Fold({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="fold">
      <summary>
        {title}
        <Icon name="chevron" />
      </summary>
      <div className="fold-body">{children}</div>
    </details>
  );
}

/** The card a Copy button sits on, as session|updated: a new or rewritten card starts with no checks. */
export const CopyScope = createContext("");

function CopyButton({ text, label }: { text: string; label: string }) {
  const mark = copyMark(useContext(CopyScope), text);
  const [state, setState] = useState<"" | "Copied" | "Copy failed">("");
  const [done, setDone] = useState(false); // copied since this page loaded
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => setDone(wasCopied(mark)), [mark]);
  async function copy() {
    const ok = await copyText(text);
    if (ok) {
      markCopied(mark);
      setDone(true);
    }
    setState(ok ? "Copied" : "Copy failed");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState(""), 2000);
  }
  return (
    <button type="button" className={`copy${done ? " done" : ""}`} onClick={copy} aria-label={`Copy ${label}${done ? ", copied" : ""}`} title={`Copy ${label}`}>
      <Icon name={state === "Copy failed" ? "warning" : done ? "check" : "copy"} />
      <span aria-live="polite">{state || (done ? "Copied" : "Copy")}</span>
    </button>
  );
}

export function Commands({ commands }: { commands: string[] }) {
  return (
    <section className="section">
      <h3>{commands.length === 1 ? "Run this command" : "Run these commands in order"}</h3>
      <ol className="commands">
        {commands.map((c, i) => (
          <li key={i}>
            <span className="n" aria-hidden="true">
              {i + 1}
            </span>
            <code>{c}</code>
            <CopyButton text={c} label={`command ${i + 1}`} />
          </li>
        ))}
      </ol>
    </section>
  );
}

const List = ({ items }: { items: string[] }) => (
  <ul>
    {items.map((x, i) => (
      <li key={i}>
        <Rich text={x} />
      </li>
    ))}
  </ul>
);

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
);

function OptionCard({ o, recommended, why, chosen, onPick }: { o: Option; recommended: boolean; why?: string; chosen: boolean; onPick: () => void }) {
  const name = (
    <>
      <Icon name={chosen ? "chosen" : "circle"} />
      <span>
        <Rich text={o.answer} /> {recommended && <em className="tag">Recommended</em>} {chosen && <em className="tag human">Your choice</em>}
      </span>
    </>
  );
  const facts = !!(o.work || o.impact || o.aws_cost || o.pros?.length || o.cons?.length);
  return (
    <li className={`option${chosen ? " chosen" : ""}`}>
      <button type="button" className="pick" aria-pressed={chosen} onClick={() => !selecting() && onPick()}>
        {name}
      </button>
      {o.means && <Blocks text={o.means} />}
      {recommended && why && (
        <div className="quote">
          <Blocks text={why} />
        </div>
      )}
      {facts && (
        <Fold title="Work, impact, cost, pros and cons">
          {(o.work || o.impact || o.aws_cost) && (
            <dl className="facts">
              {o.work && <Fact name="Work"><Rich text={o.work} /></Fact>}
              {o.impact && <Fact name="Impact on what is built"><Rich text={o.impact} /></Fact>}
              {o.aws_cost && (
                <Fact name="AWS cost">
                  <strong>{o.aws_cost.monthly} a month</strong>
                  {o.aws_cost.one_off && <> · {o.aws_cost.one_off} one-off</>}
                </Fact>
              )}
            </dl>
          )}
          {(!!o.pros?.length || !!o.cons?.length) && (
            <dl className="facts sides">
              {!!o.pros?.length && <Fact name="Pros"><List items={o.pros} /></Fact>}
              {!!o.cons?.length && <Fact name="Cons"><List items={o.cons} /></Fact>}
            </dl>
          )}
        </Fold>
      )}
      {(o.use_when || o.not_when || o.example) && (
        <Fold title="Examples and use cases">
          <dl className="facts stacked">
            {o.use_when && <Fact name="Use it when"><Rich text={o.use_when} /></Fact>}
            {o.not_when && <Fact name="Not when"><Rich text={o.not_when} /></Fact>}
            {o.example && <Fact name="Example"><Blocks text={o.example} /></Fact>}
          </dl>
        </Fold>
      )}
      {o.code && (
        <Fold title="Sample code">
          <pre tabIndex={0}>{o.code}</pre>
          <CopyButton text={o.code} label="sample code" />
        </Fold>
      )}
      {o.note && (
        <Fold title="More detail">
          <Blocks text={o.note} />
        </Fold>
      )}
    </li>
  );
}

/** A question with its recommendation and options. */
function QuestionBody({ q, draft, id, onChange }: { q: Question; draft?: Draft; id: string; onChange: (d: Draft) => void }) {
  const rec = typeof q.recommend === "number" ? q.recommend : -1;
  // recommended option first; the others keep their stored order
  const ordered = q.options.map((o, i) => ({ o, i })).sort((a, b) => (a.i === rec ? -1 : b.i === rec ? 1 : a.i - b.i));
  return (
    <>
      {q.about && <Blocks text={q.about} />}
      {!!q.words?.length && (
        <Fold title="Words used here">
          <dl className="facts">
            {q.words.map((w) => (
              <Fact key={w.term} name={w.term}><Rich text={w.meaning} /></Fact>
            ))}
          </dl>
        </Fold>
      )}
      <ul className="options">
        {ordered.map(({ o, i }) => {
          const chosen = draft?.pick === o.answer;
          return (
            <OptionCard
              key={i}
              o={o}
              recommended={i === rec}
              why={i === rec ? q.why : undefined}
              chosen={chosen}
              onPick={() => onChange({ pick: chosen ? undefined : o.answer })}
            />
          );
        })}
      </ul>
      <div className="answer">
        <AnswerBox
          id={id}
          label={draft?.pick ? "Add a note (optional)" : "Or write your own answer"}
          value={draft?.text ?? ""}
          onChange={(text) => onChange({ text })}
        />
      </div>
    </>
  );
}

/** Every question of a card. Each is one card; with more than one, they open one after the other. */
export function Questions({ questions, drafts, id, onChange }: { questions: Question[]; drafts: (Draft | undefined)[]; id: string; onChange: (i: number, d: Draft) => void }) {
  if (questions.length === 1)
    return (
      <section className="question">
        <h3 className="question-head qtitle"><span className="qtext"><Rich text={questions[0].question} /></span></h3>
        <div className="question-body">
          <QuestionBody q={questions[0]} draft={drafts[0]} id={`${id}-0`} onChange={(d) => onChange(0, d)} />
        </div>
      </section>
    );
  function next(e: MouseEvent<HTMLButtonElement>) {
    const here = e.currentTarget.closest("details")!;
    const then = here.parentElement!.nextElementSibling!.querySelector("details")!;
    here.open = false;
    then.open = true;
    const head = then.querySelector("summary")!;
    head.focus({ preventScroll: true });
    head.scrollIntoView({ block: "start" });
  }
  return (
    <ol className="questions">
      {questions.map((q, i) => {
        const d = drafts[i];
        return (
          <li key={i}>
            <details className={`question${isSet(d) ? " set" : ""}`} open={i === 0}>
              <summary className="question-head" onClick={(e) => selecting() && e.preventDefault()}>
                <span className="num" aria-hidden="true">
                  {isSet(d) ? <Icon name="check" /> : i + 1}
                </span>
                <span className="qtext">
                  <span className="qtitle">
                    <Rich text={q.question} />
                  </span>
                  <span className="qanswer">{isSet(d) ? `Your answer: ${d!.pick ?? d!.text}` : "No answer yet"}</span>
                </span>
                <Icon name="chevron" />
              </summary>
              <div className="question-body">
                <QuestionBody q={q} draft={d} id={`${id}-${i}`} onChange={(x) => onChange(i, x)} />
                {i < questions.length - 1 && (
                  <button type="button" className="btn quiet" onClick={next}>
                    Next question
                  </button>
                )}
              </div>
            </details>
          </li>
        );
      })}
    </ol>
  );
}

export function Context({ items }: { items: NonNullable<Card["context"]> }) {
  return (
    <>
      {items.map((c, i) => (
        <Fold key={i} title={c.title}>
          {c.text && <Blocks text={c.text} />}
          {c.quote && <blockquote className="quote">{c.quote}</blockquote>}
          {c.code && <pre tabIndex={0}>{c.code}</pre>}
        </Fold>
      ))}
    </>
  );
}

export function Background({ b }: { b: NonNullable<Card["background"]> }) {
  const parts = ([["Checked", b.checked], ["Ruled out", b.ruled_out], ["Assumptions", b.assumptions]] as const).filter(([, x]) => x?.length);
  if (!parts.length) return null;
  return (
    <Fold title="Background and what was ruled out">
      <dl className="facts stacked">
        {parts.map(([name, items]) => (
          <Fact key={name} name={name}>
            <List items={items} />
          </Fact>
        ))}
      </dl>
    </Fold>
  );
}

// menu: the buttons from menu/items.ts, passed in by the page (importing them here would loop: they import Icon from this file)
export function Nav({ menu }: { menu: MenuItem[] }) {
  if (!menu.length) return <span className="nav" />; // keeps the status and theme switch on the right
  return (
    <nav className="nav" aria-label="Pages">
      {menu.map(({ id, Button }) => <Button key={id} />)}
    </nav>
  );
}

export function ThemeSwitch() {
  const [theme, setTheme] = useState("");
  useEffect(() => setTheme(document.documentElement.dataset.theme ?? "light"), []);
  function pick(t: string) {
    document.documentElement.dataset.theme = t;
    localStorage.setItem("oh-theme", t);
    setTheme(t);
  }
  return (
    <div className="theme-switch" role="group" aria-label="Theme">
      {(["light", "dark"] as const).map((t) => (
        <button key={t} type="button" aria-label={`${t === "light" ? "Light" : "Dark"} theme`} title={`${t === "light" ? "Light" : "Dark"} theme`} aria-pressed={theme === t} onClick={() => pick(t)}>
          <Icon name={t === "light" ? "sun" : "moon"} />
        </button>
      ))}
    </div>
  );
}
