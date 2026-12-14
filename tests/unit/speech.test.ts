import { afterEach, describe, expect, it, vi } from "vitest";
import { indianEnglishVoices, speak } from "@/lib/speech";

afterEach(() => vi.unstubAllGlobals());

describe("interviewer voice", () => {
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
