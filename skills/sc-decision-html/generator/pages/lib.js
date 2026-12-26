function pageQuestion(card, changed) {
  const picks = [...card.querySelectorAll(".page-pick")], own = card.querySelector("[data-own]"), note = card.querySelector("[data-note]");
  const press = on => picks.forEach(pick => pick.setAttribute("aria-pressed", pick === on));
  const pressed = () => picks.find(pick => pick.getAttribute("aria-pressed") === "true") || null;
  picks.forEach(pick => pick.addEventListener("click", () => {
    const on = pick !== pressed();
    press(on ? pick : null);
    if (on) own.value = "";
    changed();
  }));
  own.addEventListener("input", () => {
    if (own.value.trim()) press(null);
    changed();
  });
  note.addEventListener("input", changed);
  return {
    recommended: picks.find(pick => pick.hasAttribute("data-recommended")),
    read: () => ({ pick: pressed(), own: own.value, note: note.value }),
    write: state => { press(state.pick); own.value = state.own; note.value = state.note; },
    note: () => note.value.trim(),
    answer: () => own.value.trim() || (pressed() ? pressed().dataset.value : "")
  };
}

function pageReader(dialog, root) {
  const title = dialog.querySelector(".pane-bar strong"), body = dialog.querySelector(".body");
  let from = null, outside = false;
  function open(opener, name, content) {
    from = opener;
    title.textContent = title.title = name;
    body.setAttribute("aria-label", name);
    body.replaceChildren(content);
    dialog.showModal();
    body.scrollTo(0, 0);
  }
  root.addEventListener("click", event => {
    const link = event.target.closest("a[data-doc]"), zoom = event.target.closest("[data-zoom]");
    if (zoom) open(zoom, zoom.dataset.zoom, zoom.closest("figure").querySelector(".page-drawing").cloneNode(true));
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    open(link, link.dataset.name, document.getElementById(link.dataset.doc).content.cloneNode(true));
  });
  dialog.querySelector(".pane-bar .icon-btn").addEventListener("click", () => dialog.close());
  dialog.addEventListener("mousedown", event => { outside = event.target === dialog; });
  dialog.addEventListener("mouseup", event => { outside = outside && event.target === dialog; });
  dialog.addEventListener("click", event => { if (outside && event.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => {
    if (!dialog.open && from && from.isConnected) from.focus({ preventScroll: true });
  });
}
