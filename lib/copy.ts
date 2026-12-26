/** Copies text; the dashboard runs on plain http, where browsers have no navigator.clipboard, so it falls back to a selection. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement("textarea");
    box.value = text;
    box.readOnly = true;
    box.style.cssText = "position:fixed;top:0;opacity:0";
    const focused = document.activeElement as HTMLElement | null;
    // with a modal dialog open the rest of the page is inert, so the box must sit in the top dialog to be selectable
    ([...document.querySelectorAll("dialog[open]")].pop() ?? document.body).append(box);
    box.select();
    const ok = document.execCommand("copy");
    box.remove();
    focused?.focus({ preventScroll: true });
    return ok;
  }
}

// Copied marks live only in this page: a reload clears them.
const copied = new Set<string>();

/** One copied mark: the card version (`session|updated`) and the text, so a new or rewritten card starts unchecked. */
export const copyMark = (card: string, text: string) => `${card}\n${text}`;

export const wasCopied = (mark: string) => copied.has(mark);

export const markCopied = (mark: string) => void copied.add(mark);
