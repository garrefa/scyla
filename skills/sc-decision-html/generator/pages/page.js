ohThemeSwitch(".theme-switch button");
const side = document.getElementById("page-menu"), toggle = side.querySelector(".icon-btn");
const narrow = matchMedia("(width < 768px)");
const remember = open => { try { localStorage.setItem("oh-page-menu", open ? "open" : "closed"); } catch (e) {} };
const remembered = () => { try { return localStorage.getItem("oh-page-menu") !== "closed"; } catch (e) { return true; } };
function setSide(open) {
  const hidden = !open && side.contains(document.activeElement) && document.activeElement.matches(".ws-cat");
  side.classList.toggle("closed", !open);
  toggle.setAttribute("aria-expanded", open);
  toggle.title = open ? "Collapse menu" : "Expand menu";
  toggle.setAttribute("aria-label", toggle.title);
  if (hidden) toggle.focus();
}
toggle.addEventListener("click", () => {
  const open = side.classList.contains("closed");
  setSide(open);
  if (!narrow.matches) remember(open);
});
const fit = () => setSide(!narrow.matches && remembered());
narrow.addEventListener("change", fit);
fit();
side.addEventListener("click", event => { if (narrow.matches && event.target.closest("a")) setSide(false); });
document.addEventListener("keydown", event => {
  if (event.key !== "Escape" || !narrow.matches || side.classList.contains("closed") || document.querySelector("dialog[open]")) return;
  setSide(false);
  toggle.focus();
});
side.querySelectorAll(".ws-cat").forEach(cat => cat.addEventListener("click", () => {
  const open = cat.getAttribute("aria-expanded") !== "true";
  cat.setAttribute("aria-expanded", open);
  cat.parentNode.classList.toggle("folded", !open);
  if (open) document.getElementById(cat.getAttribute("aria-controls")).dataset.motion = "fade";
}));

const spots = [...side.querySelectorAll('a[href^="#"]')].map(link => ({ link, part: document.getElementById(link.hash.slice(1)) }));
let chosen = null, byHand = false;
function markCurrent() {
  const end = scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
  const passed = spots.filter(spot => spot.part.getBoundingClientRect().top <= 120);
  const current = chosen || (end ? spots.at(-1) : passed.at(-1)) || spots[0];
  spots.forEach(spot => spot === current ? spot.link.setAttribute("aria-current", "true") : spot.link.removeAttribute("aria-current"));
}
side.addEventListener("click", event => {
  const spot = spots.find(({ link }) => link.contains(event.target));
  if (!spot || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  chosen = spot;
  byHand = false;
  markCurrent();
});
for (const type of ["wheel", "pointerdown", "keydown"]) addEventListener(type, () => { byHand = true; }, { passive: true });
addEventListener("scroll", () => {
  if (byHand) chosen = null;
  markCurrent();
}, { passive: true });
addEventListener("resize", markCurrent);
markCurrent();

pageReader(document.getElementById("page-dialog"), document);

const promptBox = document.getElementById("page-prompt");
if (promptBox) {
  const handoffBox = document.getElementById("page-handoff"), undo = document.getElementById("page-undo");
  const said = document.getElementById("page-said"), counts = document.querySelectorAll("[data-count]");
  const cards = [...document.querySelectorAll(".page-question")];
  const questions = cards.map(card => pageQuestion(card, () => { undo.disabled = true; refresh(); }));
  const indent = (text, width) => text.split(/\r?\n/).join("\n" + " ".repeat(width));
  const warn = event => {
    event.preventDefault();
    event.returnValue = true;
  };
  let before = null;
  function refresh() {
    const answers = questions.map(question => question.answer()), done = answers.filter(Boolean).length;
    const body = answers.map((answer, i) => [
      `${i + 1}. ${cards[i].dataset.title}`,
      `   Note: ${indent(questions[i].note() || "—", 9)}`,
      `   Answer: ${answer ? indent(answer, 11) : "No answer yet."}`
    ].join("\n")).join("\n");
    promptBox.value = `${promptBox.dataset.title}\n\n${body}\n\n${promptBox.dataset.closing}`;
    if (handoffBox) handoffBox.value = `${handoffBox.dataset.start}\n\n${body}\n\n${handoffBox.dataset.end}`;
    counts.forEach(count => { count.textContent = `${done} of ${answers.length} answered`; });
    document.querySelector(".page-track i").style.width = `${100 * done / answers.length}%`;
    answers.forEach((answer, i) => {
      const link = side.querySelector(`a[href="#${cards[i].id}"]`);
      link.dataset.on = Boolean(answer);
      link.querySelector(".tag").hidden = !answer;
      const mark = cards[i].querySelector("[data-answered]");
      mark.textContent = answer ? "Your answer" : "No answer yet";
      mark.classList.toggle("human", Boolean(answer));
    });
    said.textContent = "";
    const filled = questions.some(question => question.answer() || question.note());
    window[filled ? "addEventListener" : "removeEventListener"]("beforeunload", warn);
  }
  function replaceAll(message, change) {
    if (undo.disabled) before = questions.map(question => question.read());
    questions.forEach(change);
    refresh();
    undo.disabled = false;
    said.textContent = message;
  }
  document.getElementById("page-accept").addEventListener("click", () => replaceAll("All recommendations accepted.",
    question => question.write({ ...question.read(), pick: question.recommended, own: "" })));
  document.getElementById("page-clear").addEventListener("click", () => replaceAll("Answers and notes cleared.",
    question => question.write({ pick: null, own: "", note: "" })));
  undo.addEventListener("click", () => {
    questions.forEach((question, i) => question.write(before[i]));
    refresh();
    document.getElementById("page-accept").focus();
    undo.disabled = true;
    said.textContent = "Your answers and notes are back.";
  });
  async function copy(button) {
    const box = document.getElementById(button.dataset.copy), error = document.getElementById(`${button.dataset.copy}-error`);
    const focused = document.activeElement;
    said.textContent = "";
    error.hidden = true;
    let copied = false, selected = false;
    try {
      await navigator.clipboard.writeText(box.value);
      copied = true;
    } catch (e) {
      selected = document.activeElement === focused;
      if (selected) {
        box.focus();
        box.select();
        try { copied = document.execCommand("copy"); } catch (e2) {}
        if (copied) button.focus();
      }
    }
    if (copied) {
      said.textContent = "Copied.";
      return;
    }
    error.lastChild.data = selected ? "Copy failed. Press Ctrl+C or Cmd+C to copy the selected text." : "Copy failed.";
    error.hidden = false;
  }
  document.querySelectorAll("[data-copy]").forEach(button => button.addEventListener("click", () => copy(button)));
  addEventListener("pageshow", refresh);
  refresh();
}
