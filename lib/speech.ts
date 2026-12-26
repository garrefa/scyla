// Optional dictation for answer boxes. The browser Web Speech API fills the field; Send still posts plain text.

export type SpeechRec = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  processLocally?: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechRecEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};

export type SpeechRecEvent = {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0?: { transcript: string } }>;
};

export type SpeechCtor = {
  new (): SpeechRec;
  available?(options: { langs: string[]; processLocally?: boolean; quality?: string }): Promise<string>;
  install?(options: { langs: string[]; processLocally?: boolean; quality?: string }): Promise<boolean>;
};

export type LocalPack = "available" | "downloadable" | "downloading" | "unavailable" | "unknown";

type Host = {
  isSecureContext?: boolean;
  SpeechRecognition?: SpeechCtor;
  webkitSpeechRecognition?: SpeechCtor;
  navigator?: { language?: string; languages?: readonly string[] };
};

const host = () => globalThis as typeof globalThis & Host;

/** The constructor, including the prefixed WebKit name. Null when this browser cannot dictate. */
export function speechCtor(win: Host = host()): SpeechCtor | null {
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

/** Hide the mic when the API is missing or the page is not a secure context (loopback counts). */
export function canDictate(win: Host = host()): boolean {
  if (win.isSecureContext === false) return false;
  return !!speechCtor(win);
}

export function speechLangs(win: Host = host()): string[] {
  const nav = win.navigator;
  const first = nav?.languages?.[0] || nav?.language || "en-US";
  if (first === "en") return ["en-US"];
  return [first];
}

/** Keep what was already in the box, then the words just spoken. */
export function joinDictation(base: string, spoken: string): string {
  const said = spoken.replace(/\s+/g, " ").trim();
  if (!said) return base;
  if (!base) return said;
  return /\s$/.test(base) ? base + said : `${base} ${said}`;
}

export function spokenFrom(results: SpeechRecEvent["results"]): string {
  let out = "";
  for (let i = 0; i < results.length; i++) out += results[i][0]?.transcript ?? "";
  return out;
}

export function dictationError(code: string): string {
  if (code === "not-allowed") return "Microphone is blocked.";
  if (code === "service-not-allowed") return "Speech recognition is not allowed.";
  if (code === "audio-capture") return "No microphone found.";
  if (code === "network") return "Speech recognition needs a network this browser can reach.";
  if (code === "no-speech") return "No speech heard. Try again.";
  if (code === "aborted") return "";
  return "Could not dictate. Try again.";
}

/** Ask the browser whether on-device recognition is ready for this language. */
export async function localPack(Ctor: SpeechCtor | null = speechCtor(), langs = speechLangs()): Promise<LocalPack> {
  if (!Ctor?.available) return "unknown";
  try {
    const status = await Ctor.available({ langs, processLocally: true, quality: "dictation" });
    if (status === "available" || status === "downloadable" || status === "downloading" || status === "unavailable") return status;
    return "unknown";
  } catch {
    return "unknown";
  }
}

/** Download the on-device pack. Must run from a click. */
export async function installLocalPack(Ctor: SpeechCtor | null = speechCtor(), langs = speechLangs()): Promise<boolean> {
  if (!Ctor?.install) return false;
  try {
    return await Ctor.install({ langs, processLocally: true, quality: "dictation" });
  } catch {
    return false;
  }
}
