import { afterEach, describe, expect, it, vi } from "vitest";
import { clearVoice, prepareVoice, primeGreeting, voiceChunks } from "@/lib/india-voice";
import { indianEnglishVoices, speak } from "@/lib/speech";

afterEach(() => vi.unstubAllGlobals());

describe("interviewer voice", () => {
  it("gives each queued phrase time to render and releases a stalled worker", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", { setTimeout, clearTimeout });
    vi.stubGlobal("AudioContext", class {});
    const stop = vi.fn();
    const ids: number[] = [];
    let receive: (data: object) => void;
    vi.stubGlobal("Worker", class {
      onmessage?: (message: {data: object}) => void;
      terminate = stop;
      constructor() { receive = data => this.onmessage?.({ data }); }
      postMessage(data: {id?: number}) {
        if (data.id) ids.push(data.id);
        else receive({ready: true});
      }
    });
    try {
      expect(await prepareVoice()).toBe(true);
      primeGreeting("First phrase", 1);
      primeGreeting("Second phrase", 1);
      expect(ids).toHaveLength(2);
      vi.advanceTimersByTime(45000);
      receive!({id:ids[0], audio:new Float32Array([1]),sampleRate:24000});
      vi.advanceTimersByTime(45000);
      expect(stop).not.toHaveBeenCalled();
      vi.advanceTimersByTime(15000);
      expect(stop).toHaveBeenCalledOnce();
    } finally {
      await clearVoice();
      vi.useRealTimers();
    }
  });

  it("only lists Indian English voices and ignores a saved voice from another locale", async () => {
    const uk = { lang: "en-GB", voiceURI: "uk", default: true };
    const india = { lang: "en_IN", voiceURI: "india", default: false };
    const spoken = vi.fn((utterance) => utterance.onend());
    vi.stubGlobal("window", { setTimeout, clearTimeout });
    vi.stubGlobal("speechSynthesis", { getVoices: () => [uk, india], speak: spoken, cancel: vi.fn() });
    vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(public text: string) {} });

    expect(indianEnglishVoices()).toEqual([india]);
    await expect(speak("Test.", { voiceURI: "uk" }).finished).resolves.toBe(true);
    expect(spoken).toHaveBeenCalledWith(expect.objectContaining({ lang: "en-IN", voice: india }));
  });

  it("uses another device English voice when Indian English is unavailable", async () => {
    const us = { lang: "en-US", voiceURI: "us", default: true };
    const spoken = vi.fn((utterance) => utterance.onend());
    vi.stubGlobal("window", { setTimeout, clearTimeout });
    vi.stubGlobal("speechSynthesis", { getVoices: () => [us], speak: spoken, cancel: vi.fn() });
    vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(public text: string) {} });
    expect(indianEnglishVoices()).toEqual([]);
    await expect(speak("Test.").finished).resolves.toBe(true);
    expect(spoken).toHaveBeenCalledWith(expect.objectContaining({ lang: "en-US", voice: us }));
  });

  it("returns text-only playback status when no English voice is available", async () => {
    const spoken = vi.fn();
    vi.stubGlobal("window", { setTimeout, clearTimeout });
    vi.stubGlobal("speechSynthesis", { getVoices: () => [{ lang: "fr-FR" }], speak: spoken, cancel: vi.fn() });
    vi.stubGlobal("SpeechSynthesisUtterance", class {});
    await expect(speak("Test.").finished).resolves.toBe(false);
    expect(spoken).not.toHaveBeenCalled();
  });
});

describe("Indian English voice input", () => {
  it("reads common interview terms and numbers aloud", () => {
    const text = voiceChunks("Can your C++ API handle 1,00,000 calls with 99.9% uptime?").join(" ");
    expect(text).toContain("C plus plus A P I");
    expect(text).toContain("one lakh");
    expect(text).toContain("ninety nine point nine percent");
  });

  it("bounds each chunk without losing the end of a long question", () => {
    const chunks = voiceChunks("Describe ".repeat(100) + "the outcome?");
    expect(chunks.every((chunk) => chunk.length <= 100)).toBe(true);
    expect(chunks.join(" ")).toBe("Describe ".repeat(100) + "the outcome?");
    expect(voiceChunks("...")).toEqual([]);
  });
});

it("preserves technical operators and pauses at clause boundaries", () => {
  expect(voiceChunks("Compare == and ===.")).toEqual(["Compare double equals and strictly equals."]);
  expect(voiceChunks("i++ or ++i")).toEqual(["i plus plus or plus plus i"]);
  expect(voiceChunks("Explain COUNT(*) and x <= 10.").join(" ")).toContain("count star and x less than or equal to ten");
  expect(voiceChunks("If your server suddenly has a thousand concurrent users, how would you decide which parts of the application need to scale?")[0]).toMatch(/users,$/);
});
