import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";
export type { Page } from "@playwright/test";

// Speech goes through the operating system's voice, which --mute-audio does not reliably reach and which
// headless Chromium still plays out loud. Tests that check speech install their own stub on top of this one.
export const test = base.extend({
  page: async ({ page }, run) => {
    // Exercise browser fallback without running the neural model for every UI test.
    // The real worker and cache are covered separately in voice.spec.ts.
    await page.context().route("**/voice/worker.mjs", (route) => route.abort());
    await page.addInitScript(() => {
      window.SpeechSynthesisUtterance = class { constructor(public text: string) {} } as never;
      window.speechSynthesis.getVoices = () => [{ voiceURI: "test", lang: "en-IN", name: "Test" } as SpeechSynthesisVoice];
      window.speechSynthesis.speak = (utterance) => {
        setTimeout(() => utterance.onend?.(new Event("end") as SpeechSynthesisEvent), 0);
      };
    });
    await run(page);
  },
});
