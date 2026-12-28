// Shared browser speech helpers used by both voice workspaces.

/** True when the browser exposes speech synthesis. */
export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;

/**
 * Speak `text` in `lang`.
 *
 * Voice lists load asynchronously in every browser, so wait for them instead of
 * speaking while the list is still empty — that silently produces no audio in
 * several engines and looks like a broken feature.
 */
export function speakText(text: string, lang: string): void {
  if (!text || !canSpeak()) return;
  const synth = window.speechSynthesis;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  let spoken = false;
  const go = () => {
    if (spoken) return;
    const voices = synth.getVoices();
    if (voices.length) {
      const want = lang.slice(0, 2).toLowerCase();
      const match = voices.find((v) => (v.lang || "").replace("_", "-").toLowerCase().startsWith(want));
      if (match) utterance.voice = match;
    }
    spoken = true;
    synth.speak(utterance);
  };
  if (synth.getVoices().length) {
    go();
    return;
  }
  synth.addEventListener("voiceschanged", go, { once: true });
  setTimeout(go, 1500);
}

/** Plain-English reason a microphone failed to open. `noun` tailors the fallback. */
export function micMessage(name?: string, noun = "answer"): string {
  if (name === "NotAllowedError" || name === "SecurityError")
    return `Microphone access is blocked. Select the microphone or lock icon in the address bar, choose Allow, reload the page, then try again — or type your ${noun}.`;
  if (name === "NotFoundError" || name === "OverconstrainedError")
    return `No microphone was detected. Plug one in and try again — or type your ${noun} instead.`;
  if (name === "NotReadableError" || name === "AbortError")
    return `Your microphone is in use by another app. Close that app and try again — or type your ${noun} instead.`;
  return `The microphone could not be opened${name ? " (" + name + ")" : ""}. You can type your ${noun} instead.`;
}

/**
 * Confirm the microphone actually opens before starting recognition, so a
 * blocked or missing device is reported immediately instead of hanging behind a
 * silent recognition session. Resolves when the mic is usable.
 */
export async function ensureMic(): Promise<void> {
  const nav = navigator as any;
  if (!nav.mediaDevices || !nav.mediaDevices.getUserMedia) return;
  const stream = await nav.mediaDevices.getUserMedia({ audio: true });
  stream.getTracks().forEach((t: MediaStreamTrack) => t.stop());
}

/** True when this browser exposes the Web Speech recognition API. */
export const canRecognise = () => {
  const w = window as any;
  return !!(w.SpeechRecognition || w.webkitSpeechRecognition);
};
