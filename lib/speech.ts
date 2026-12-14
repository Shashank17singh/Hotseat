"use client";

const INTERVIEWER_LOCALE = "en-IN";

function isIndianEnglish(voice: SpeechSynthesisVoice) {
  return voice.lang.replaceAll("_", "-").toLowerCase() === INTERVIEWER_LOCALE.toLowerCase();
}

export function indianEnglishVoices() {
  if (typeof speechSynthesis === "undefined") return [];
  return speechSynthesis.getVoices().filter(isIndianEnglish);
}

export function splitSentences(text: string) {
  return text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
}

// Chrome returns no voices until `voiceschanged` fires, so the first question has to wait for them.
function voicesReady(synth: SpeechSynthesis, timeoutMs = 1000) {
  return new Promise<SpeechSynthesisVoice[]>((resolve) => {
    const done = () => {
      window.clearTimeout(timer);
      synth.removeEventListener("voiceschanged", done);
      resolve(synth.getVoices());
    };
    const timer = window.setTimeout(done, timeoutMs);
    synth.addEventListener("voiceschanged", done);
  });
}

type SpeakOptions = { voiceURI?: string; rate?: number; onSentence?: (sentence: string) => void };

// Chrome silently stops long utterances, so text is spoken a sentence at a time.
export function speak(text: string, options: SpeakOptions = {}) {
  const synth = typeof speechSynthesis === "undefined" ? undefined : speechSynthesis;
  const sentences = splitSentences(text);
  let stop: () => void = () => undefined;
  const finished = new Promise<boolean>((resolve) => {
    if (!synth || typeof SpeechSynthesisUtterance === "undefined" || !sentences.length) return resolve(false);
    let settled = false;
    let guard: number | undefined;
    let utterance: SpeechSynthesisUtterance | undefined;

    const finish = (played: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(guard);
      if (!played) synth.cancel();
      utterance = undefined;
      resolve(played);
    };
    stop = () => finish(false);

    const next = (index: number, voice: SpeechSynthesisVoice) => {
      if (settled) return;
      if (index >= sentences.length) return finish(true);
      const sentence = sentences[index];
      const current = new SpeechSynthesisUtterance(sentence);
      utterance = current;
      current.voice = voice;
      current.lang = isIndianEnglish(voice) ? INTERVIEWER_LOCALE : voice.lang;
      current.rate = options.rate ?? 1;
      options.onSentence?.(sentence);
      // Some engines never report an end or error.
      guard = window.setTimeout(() => finish(false), 3000 + sentence.length * 110);
      current.onend = () => {
        if (utterance !== current) return;
        window.clearTimeout(guard);
        next(index + 1, voice);
      };
      current.onerror = () => { if (utterance === current) finish(false); };
      try {
        synth.speak(current);
      } catch {
        finish(false);
      }
    };

    synth.cancel();
    const start = (voices: SpeechSynthesisVoice[]) => {
      if (settled) return;
      const indian = voices.filter(isIndianEnglish);
      const english = voices.filter((item) => /^en(?:[-_]|$)/i.test(item.lang));
      const voice = indian.find((item) => item.voiceURI === options.voiceURI)
        ?? indian.find((item) => item.default) ?? indian[0]
        ?? english.find((item) => item.default) ?? english[0];
      if (!voice) return finish(false);
      next(0, voice);
    };
    const available = synth.getVoices();
    if (available.length) start(available);
    else void voicesReady(synth).then(start);
  });

  return {
    finished,
    cancel: stop,
  };
}

type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };
type Recognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};

function recognitionClass() {
  if (typeof window === "undefined") return null;
  const scope = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

// Live captions are a convenience and a fallback. Browsers without this API still get a Whisper transcript.
export function startCaptions(onCaption: (text: string) => void) {
  const Recognizer = recognitionClass();
  if (!Recognizer) return { stop: () => "" };

  let finalText = "";
  let stopped = false;
  const recognizer = new Recognizer();
  recognizer.continuous = true;
  recognizer.interimResults = true;
  recognizer.lang = navigator.language.startsWith("en") ? navigator.language : "en-US";
  recognizer.onresult = (event) => {
    let interim = "";
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      if (result.isFinal) finalText += `${result[0].transcript} `;
      else interim += result[0].transcript;
    }
    onCaption(`${finalText}${interim}`.trim());
  };
  recognizer.onerror = () => undefined;
  // Chrome ends recognition after a long silence, so it is restarted until the answer stops.
  recognizer.onend = () => {
    if (stopped) return;
    try {
      recognizer.start();
    } catch {
      stopped = true;
    }
  };
  try {
    recognizer.start();
  } catch {
    stopped = true;
  }

  return {
    stop() {
      stopped = true;
      try {
        recognizer.stop();
      } catch {
        // Already stopped.
      }
      return finalText.trim();
    },
  };
}
