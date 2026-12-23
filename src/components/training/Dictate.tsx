"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Mic, Square } from "lucide-react";
import { GhostButton } from "./shared";

// Speech to text with the browser's own recognizer (Web Speech API). TypeScript doesn't ship types for all of it.
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  processLocally?: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
interface RecognitionClass {
  new (): Recognition;
  available?(o: { langs: string[]; processLocally: boolean }): Promise<string>;
  install?(o: { langs: string[]; processLocally: boolean }): Promise<boolean>;
}

const recognizer = () => {
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
const noop = () => () => {};
const LANG = "en-US";

const ERRORS: Record<string, string> = {
  "not-allowed": "The mic is blocked. Allow it for this site in your browser's settings, then try again.",
  "service-not-allowed": "This browser has speech turned off. On a Mac or iPhone, turn on Dictation in Settings.",
  "audio-capture": "No microphone found.",
  network: "The browser's speech service couldn't be reached. Typing still works.",
};

/** Add spoken words after what's already in the box. */
export function joinSpoken(before: string, spoken: string) {
  const s = spoken.trim();
  if (!s) return before;
  return before && !/\s$/.test(before) ? `${before} ${s}` : before + s;
}

/**
 * A mic button for an answer box. Finished phrases go to `onText` and can be edited like typed text.
 * Uses on-device recognition when the browser has it ready; otherwise the browser may send the audio to its maker,
 * which the note says. The app itself never receives the audio.
 */
export function Dictate({ onText, onListening }: { onText: (text: string) => void; onListening?: (on: boolean) => void }) {
  const supported = useSyncExternalStore(noop, () => !!recognizer(), () => false);
  const [on, setOn] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [local, setLocal] = useState<"unknown" | "ready" | "downloadable" | "downloading" | "no">("unknown");
  const rec = useRef<Recognition | null>(null);
  const wanted = useRef(false);
  const callbacks = useRef({ onText, onListening });
  useEffect(() => {
    callbacks.current = { onText, onListening };
  });

  useEffect(() => {
    let live = true;
    const R = recognizer();
    (R?.available ? R.available({ langs: [LANG], processLocally: true }) : Promise.resolve("unavailable"))
      .then((a) => live && setLocal(a === "available" ? "ready" : a === "downloadable" || a === "downloading" ? "downloadable" : "no"))
      .catch(() => live && setLocal("no"));
    return () => {
      live = false;
      wanted.current = false;
      if (rec.current) {
        rec.current.onresult = rec.current.onend = rec.current.onerror = null;
        rec.current.abort();
        callbacks.current.onListening?.(false);
      }
    };
  }, []);

  function finish() {
    wanted.current = false;
    rec.current = null;
    setOn(false);
    setInterim("");
    callbacks.current.onListening?.(false);
  }

  function listen() {
    const R = recognizer();
    if (!R) return;
    const r = new R();
    r.lang = LANG;
    r.continuous = true;
    r.interimResults = true;
    if (local === "ready") r.processLocally = true;
    let sent = 0; // phrases already handed over
    let pending = "";
    r.onresult = (e) => {
      pending = "";
      for (let i = sent; i < e.results.length; i++) {
        const text = e.results[i][0].transcript;
        if (e.results[i].isFinal && i === sent) {
          callbacks.current.onText(text);
          sent++;
        } else pending = joinSpoken(pending, text);
      }
      setInterim(pending);
    };
    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      wanted.current = false;
      setError(ERRORS[e.error] ?? "The mic stopped working. Typing still works.");
    };
    r.onend = () => {
      // Some browsers end without finalizing the last words.
      if (pending) callbacks.current.onText(pending);
      pending = "";
      setInterim("");
      // Browsers stop by themselves after a pause; keep going until you press Stop.
      if (wanted.current) {
        try {
          return listen();
        } catch {
          setError("The mic stopped. Press Speak to carry on.");
        }
      }
      finish();
    };
    rec.current = r;
    r.start();
  }

  function start() {
    setError(null);
    wanted.current = true;
    try {
      listen();
      setOn(true);
      onListening?.(true);
    } catch {
      finish();
      setError("The mic couldn't start. Typing still works.");
    }
  }

  function stop() {
    wanted.current = false;
    rec.current?.stop();
  }

  async function download() {
    setLocal("downloading");
    const ok = await recognizer()?.install?.({ langs: [LANG], processLocally: true }).catch(() => false);
    setLocal(ok ? "ready" : "no");
  }

  if (!supported) return null;
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-3">
        <GhostButton type="button" onClick={on ? stop : start} aria-pressed={on}>
          {on ? <Square className="w-4 h-4 fill-red-400 text-red-400" /> : <Mic className="w-4 h-4" />} {on ? "Stop" : "Speak"}
        </GhostButton>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {on ? interim || "Listening…" : ""}
        </p>
      </div>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <p className="text-xs text-muted-foreground">
        {local === "ready"
          ? "Your speech is turned into text on this device. You can edit it before checking."
          : "Your browser turns speech into text and may send the audio to its maker (Google for Chrome, Apple for Safari). You can edit the text before checking."}
        {local === "downloadable" && !on && (
          <button type="button" onClick={download} className="ml-1 text-primary hover:underline">
            Keep it on this device (one download)
          </button>
        )}
        {local === "downloading" && " Downloading…"}
      </p>
    </div>
  );
}
