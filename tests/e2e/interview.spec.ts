import { expect, test } from "./silent";
import type { Page } from "./silent";

// Chrome's built-in fake mic only beeps briefly, too little to count as speech, so tests supply a steady tone.
async function fakeMic(page: Page, gain: number) {
  await page.addInitScript((level) => {
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await original(constraints);
      const context = new AudioContext();
      const tone = context.createOscillator();
      const volume = context.createGain();
      volume.gain.value = level;
      window.addEventListener("test-silence", () => { volume.gain.value = 0; });
      const output = context.createMediaStreamDestination();
      tone.connect(volume).connect(output);
      tone.start();
      return new MediaStream([...stream.getVideoTracks(), ...output.stream.getAudioTracks()]);
    };
  }, gain);
}

async function startInterview(page: Page, role = "Backend Engineer", posting?: string) {
  await page.goto("/setup");
  await page.getByLabel("Role you are applying for").fill(role);
  if (posting) await page.getByLabel("Job description (optional)").fill(posting);
  await page.getByText("3", { exact: true }).click();
  await page.getByRole("button", { name: "Start interview" }).click();
  await page.waitForURL(/\/interview\?id=/);
  await expect(page.getByRole("button", { name: "Begin interview" })).toBeVisible();
}

async function waitForTurn(page: Page) {
  await expect(page.getByTestId("room-state")).toHaveText("Your turn", { timeout: 15_000 });
}

async function speakAnswer(page: Page) {
  await page.getByRole("button", { name: "Start answer" }).click();
  await expect(page.getByTestId("room-state")).toHaveText("Recording your answer");
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "Stop answer" }).click();
  await expect(page.getByRole("button", { name: "Send answer" })).toBeVisible();
}

test("the hero form carries role and difficulty into setup", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Role you are applying for").fill("Data Analyst");
  await page.locator(".counter").getByText("Bar raiser").click();
  await page.getByRole("button", { name: "Take the seat" }).first().click();
  await page.waitForURL(/\/setup/);
  await expect(page.getByLabel("Role you are applying for")).toHaveValue("Data Analyst");
  await expect(page.locator("#difficulty-bar_raiser")).toBeChecked();
});

test("setup needs a role", async ({ page }) => {
  await page.goto("/setup");
  await page.getByRole("button", { name: "Start interview" }).click();
  await expect(page.getByText("Enter the role so the questions fit it.")).toBeVisible();
  await expect(page).toHaveURL(/\/setup/);
});

test("a role preset can be edited and restored as a custom title", async ({ page }) => {
  await page.goto("/setup");
  const preset = page.getByLabel("Choose a preset role");
  const title = page.getByLabel("Role you are applying for");
  await preset.selectOption("Data Analyst");
  await expect(title).toHaveValue("Data Analyst");
  await title.fill("Clinical Data Analyst");
  await page.reload();
  await expect(title).toHaveValue("Clinical Data Analyst");
  const request = page.waitForRequest("**/api/plan");
  await page.getByRole("button", { name: "Start interview" }).click();
  expect((await request).postDataJSON().config.role).toBe("Clinical Data Analyst");
});

test("a real PDF resume uploads and is summarised", async ({ page, context }) => {
  const printer = await context.newPage();
  await printer.setContent(`<h1>Test Candidate</h1><p>${"Backend engineer building billing services in TypeScript. ".repeat(6)}</p>`);
  const pdf = await printer.pdf();
  await printer.close();

  await page.goto("/setup");
  await page.getByLabel("Resume file").setInputFiles({ name: "resume.pdf", mimeType: "application/pdf", buffer: pdf });
  await expect(page.getByTestId("profile")).toContainText("Test Candidate");
  await expect(page.getByTestId("profile")).toContainText("PostgreSQL");
});

test("a bad resume file shows a clear error", async ({ page }) => {
  await page.goto("/setup");
  await page.getByLabel("Resume file").setInputFiles({ name: "resume.exe", mimeType: "application/octet-stream", buffer: Buffer.from([1, 2, 3, 4]) });
  await expect(page.locator(".notice[role=alert]")).toContainText("Upload a PDF, DOCX or TXT file.");
});

test("device check shows the camera and a moving mic level", async ({ page }) => {
  await page.goto("/setup");
  await page.getByRole("button", { name: "Test mic and camera" }).click();
  await expect(page.getByRole("button", { name: "Stop test" })).toBeVisible();
  const video = page.getByLabel("Camera preview");
  await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.videoWidth)).toBeGreaterThan(0);
  await expect.poll(() => page.getByTestId("mic-meter").evaluate((el) => Number(el.style.getPropertyValue("--level")))).toBeGreaterThan(0);
});

test("microphone-only setup and resume never request a camera", async ({ page }) => {
  await page.addInitScript(() => {
    const getUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const requests = JSON.parse(sessionStorage.getItem("device-test-requests") ?? "[]") as boolean[];
      requests.push(Boolean(constraints?.video));
      sessionStorage.setItem("device-test-requests", JSON.stringify(requests));
      if (constraints?.video) throw new DOMException("Camera disabled", "NotAllowedError");
      return getUserMedia(constraints);
    };
  });
  await page.goto("/setup");
  await page.getByLabel("Role you are applying for").fill("Backend Engineer");
  await page.getByText("Microphone only", { exact: true }).click();
  await expect(page.getByRole("radio", { name: /Microphone only/ })).toBeChecked();
  await page.getByRole("button", { name: "Test microphone" }).click();
  await expect(page.getByRole("button", { name: "Stop test" })).toBeVisible();
  await page.getByText("5", { exact: true }).click();
  await page.getByRole("button", { name: "Start interview" }).click();
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await expect(page.getByRole("button", { name: "Start answer" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Camera off" })).toBeDisabled();
  await page.reload();
  await page.getByRole("button", { name: "Resume interview" }).click();
  await waitForTurn(page);
  await expect(page.getByRole("button", { name: "Start answer" })).toBeEnabled();
  const requestedVideo = await page.evaluate(() => JSON.parse(sessionStorage.getItem("device-test-requests") ?? "[]"));
  expect(requestedVideo).toEqual([false, false, false]);
});

test("typed-only interviews keep speech and never request a mic or camera", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      sessionStorage.setItem("unexpected-device-request", "yes");
      throw new DOMException("Unexpected request", "NotAllowedError");
    };
    window.speechSynthesis.speak = (utterance) => {
      sessionStorage.setItem("last-spoken", utterance.text);
      setTimeout(() => utterance.onend?.(new Event("end") as SpeechSynthesisEvent), 0);
    };
  });
  await page.goto("/setup");
  await page.getByLabel("Role you are applying for").fill("Data Analyst");
  await page.getByText("Typed answers only", { exact: true }).click();
  await page.reload();
  const typed = page.getByRole("radio", { name: /Typed answers only/ });
  await expect(typed).toBeChecked();
  await expect(page.getByRole("button", { name: /Test mic/ })).toHaveCount(0);
  await page.getByLabel("Track practice activity").check();
  await page.getByText("5", { exact: true }).click();
  await page.getByRole("button", { name: "Start interview" }).click();
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await expect(page.getByTestId("practice-activity")).toContainText("Tab switches only");
  await expect(page.getByRole("button", { name: /Start answer|Mic on|Camera on|Type instead/ })).toHaveCount(0);
  const answer = page.getByLabel("Your answer", { exact: true });
  await answer.fill("I used SQL to reduce missing customer records.");
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByTestId("question")).toHaveText("What was the measurable result?");
  await waitForTurn(page);
  expect(await page.evaluate(() => sessionStorage.getItem("last-spoken"))).toContain("What was the measurable result?");
  await expect(answer).toHaveValue("");
  await page.reload();
  await page.getByRole("button", { name: "Resume interview" }).click();
  await waitForTurn(page);
  await expect(answer).toBeEditable();
  await page.getByRole("button", { name: "End early" }).click();
  await page.getByRole("button", { name: "End interview" }).click();
  await expect(page.getByTestId("overall")).toBeVisible();
  await page.getByRole("button", { name: "Practise again" }).click();
  await expect(typed).toBeChecked();
  expect(await page.evaluate(() => sessionStorage.getItem("unexpected-device-request"))).toBeNull();
});

test("leaving setup closes devices that finish opening after navigation", async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as Window & { delayedTracks?: MediaStreamTrack[] };
    const getUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await getUserMedia(constraints);
      state.delayedTracks = stream.getTracks();
      await new Promise<void>((resolve) => window.addEventListener("release-device-test", () => resolve(), { once: true }));
      return stream;
    };
  });
  const tracks = () => page.evaluate(() => (window as Window & { delayedTracks?: MediaStreamTrack[] }).delayedTracks?.map((track) => track.readyState));
  await page.goto("/setup");
  await page.getByRole("button", { name: "Test mic and camera" }).click();
  await expect.poll(tracks).toEqual(["live", "live"]);
  await page.getByRole("link", { name: "History", exact: true }).click();
  await expect(page.getByRole("heading", { name: "History", exact: true })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("release-device-test")));
  await expect.poll(tracks, { timeout: 3000 }).toEqual(["ended", "ended"]);
});

test("a video encoder failure falls back to audio and keeps the interview usable", async ({ page }) => {
  await fakeMic(page, 0.3);
  await page.addInitScript(() => {
    const start = MediaRecorder.prototype.start;
    MediaRecorder.prototype.start = function (timeslice) {
      if (this.stream.getVideoTracks().length) throw new DOMException("No video encoder", "NotSupportedError");
      start.call(this, timeslice);
    };
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await startInterview(page);
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await speakAnswer(page);
  await expect(page.locator("audio[aria-label='Preview your answer']")).toBeVisible();
  await expect(page.getByLabel(/as transcribed/)).toHaveValue(/billing service/);
  expect(errors).toEqual([]);
});

test("a missing audio recorder offers typing and never submits empty media", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, "MediaRecorder", { value: undefined }); });
  await startInterview(page);
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await page.getByRole("button", { name: "Start answer" }).click();
  await expect(page.getByLabel("Your answer", { exact: true })).toBeEditable({ timeout: 1500 });
  await page.getByLabel("Your answer").fill("I compared two approaches.");
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByTestId("question")).toContainText("measurable result");
});

test("holding space does not immediately stop recording", async ({ page }) => {
  await startInterview(page);
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await expect(page.getByRole("button", { name: "Start answer" })).toBeEnabled();
  await page.getByTestId("question").click();
  await page.keyboard.down("Space");
  await expect(page.getByTestId("room-state")).toHaveText("Recording your answer");
  await page.keyboard.down("Space");
  await page.keyboard.up("Space");
  await expect(page.getByRole("button", { name: "Stop answer" })).toBeVisible({ timeout: 1000 });
});

test("a storage failure keeps the clip available until retry or explicit discard", async ({ page }) => {
  await fakeMic(page, 0.3);
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === "clips" && !sessionStorage.getItem("clipFailed")) {
        sessionStorage.setItem("clipFailed", "yes");
        throw new DOMException("Storage full", "QuotaExceededError");
      }
      return put.call(this, value, key);
    };
  });
  let replies = 0;
  page.on("request", (request) => { if (request.url().endsWith("/api/turn")) replies++; });
  await startInterview(page);
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await speakAnswer(page);
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByTestId("room-state")).toHaveText("Check your answer");
  await expect(page.getByRole("button", { name: "Send without replay" })).toBeVisible({ timeout: 2000 });
  expect(replies).toBe(0);
  await page.getByRole("button", { name: "Retry saving recording" }).click();
  await expect(page.getByTestId("question")).toContainText("measurable result");
  expect(replies).toBe(1);
  await page.getByRole("button", { name: "End early" }).click();
  await page.getByRole("button", { name: "End interview" }).click();
  await expect(page.getByLabel("Your recorded answer")).toBeVisible();
});

test("quick replies let candidates ask for context aloud before answering", async ({ page }) => {
  await fakeMic(page, 0.3);
  const posts: string[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && r.url().includes("/api/")) posts.push(r.url()); });
  await page.addInitScript(() => {
    class Captions {
      onresult?: (event: unknown) => void;
      start() {
        this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "Could you give me more context?" } }] });
      }
      stop() {}
    }
    Object.defineProperty(window, "SpeechRecognition", { value: Captions });
  });
  await page.goto("/setup");
  await page.getByText("Guided practice", { exact: true }).click();
  await page.getByLabel("Role you are applying for").fill("Data Analyst");
  await page.getByText("Microphone only", { exact: true }).click();
  await page.getByText("5", { exact: true }).click();
  await page.getByRole("button", { name: "Start interview" }).click();
  const quick = page.getByRole("radio", { name: /Quick replies/ });
  await expect(quick).toHaveCount(0);
  await page.getByRole("checkbox", { name: /Hands-free conversation/ }).check();
  await expect(quick).not.toBeChecked();
  await quick.check();
  await page.getByRole("button", { name: "Begin interview" }).click();
  await expect(page.getByTestId("room-state")).toHaveText("Recording your answer");
  await page.waitForTimeout(1300);
  await page.evaluate(() => window.dispatchEvent(new Event("test-silence")));
  await expect(page.getByRole("region", { name: "Maya’s reply" })).toContainText("quarter", { timeout: 6500 });
  await expect(page.getByTestId("room-state")).toHaveText("Recording your answer");
  await expect(page.getByText("Question 1 of 5", { exact: true })).toBeVisible();
  await expect(page.getByText("Follow-up question", { exact: true })).toHaveCount(0);
  expect(posts).toEqual([]);
});

test("hands-free conversation waits for speech, gives review time and starts the follow-up", async ({ page }) => {
  await fakeMic(page, 0.3);
  const calls: string[] = [];
  page.on("request", (request) => { if (request.url().endsWith("/api/turn")) calls.push(request.url()); });
  await startInterview(page);
  const handsFree = page.getByRole("checkbox", { name: /Hands-free conversation/ });
  await expect(handsFree).not.toBeChecked();
  await handsFree.check();
  await page.getByRole("button", { name: "Begin interview" }).click();
  await expect(page.getByTestId("room-state")).toHaveText("Recording your answer");
  await page.waitForTimeout(1300);
  await page.evaluate(() => window.dispatchEvent(new Event("test-silence")));
  await expect(page.getByRole("button", { name: /Review first/ })).toBeVisible({ timeout: 10000 });
  expect(calls).toHaveLength(0);
  await expect(page.getByTestId("question")).toContainText("measurable result", { timeout: 8000 });
  await expect(page.getByTestId("room-state")).toHaveText("Recording your answer");
  await expect(page.getByText("Follow-up question", { exact: true })).toBeVisible();
  await page.getByText("Conversation so far").click();
  await expect(page.locator(".brief__history")).toContainText("billing service");
  await page.getByRole("button", { name: "Manual mode" }).click();
  await expect(page.getByRole("button", { name: "Stop answer" })).toBeVisible();
  expect(calls).toHaveLength(1);
});

test("leaving a hands-free turn holds the recording without uploading it", async ({ page }) => {
  await fakeMic(page, 0.3);
  let uploads = 0;
  page.on("request", (request) => { if (request.url().endsWith("/api/transcribe")) uploads++; });
  await startInterview(page);
  await page.getByRole("checkbox", { name: /Hands-free conversation/ }).check();
  await page.getByRole("button", { name: "Begin interview" }).click();
  await expect(page.getByTestId("room-state")).toHaveText("Recording your answer");
  await page.waitForTimeout(1300);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.getByRole("button", { name: "Retry transcription" })).toBeVisible();
  await expect(page.getByLabel("Preview your answer")).toBeVisible();
  expect(uploads).toBe(0);
});

test("transcription retry reuses an unsent take and can download a copy", async ({ page }) => {
  await fakeMic(page, 0.3);
  let uploads = 0;
  await page.route("**/api/transcribe", (route) => {
    uploads++;
    return uploads === 1 ? route.fulfill({ status: 503, json: { code: "upstream", message: "Temporary outage" } }) : route.continue();
  });
  await startInterview(page);
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await speakAnswer(page);
  await expect(page.getByText("Temporary outage")).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download recording" }).click();
  expect((await download).suggestedFilename()).toMatch(/hotseat-answer\.(webm|mp4)/);
  await page.getByRole("button", { name: "Retry transcription" }).click();
  await expect(page.getByLabel(/as transcribed/)).toHaveValue(/billing service/);
  await expect(page.getByRole("button", { name: "Retry transcription" })).toHaveCount(0);
  expect(uploads).toBe(2);
});

test("end confirmation pauses hands-free recording before transcription or submission", async ({ page }) => {
  await fakeMic(page, 0.3);
  const requests: string[] = [];
  page.on("request", (request) => {
    if (/\/api\/(transcribe|turn)$/.test(request.url())) requests.push(request.url());
  });
  await startInterview(page);
  await page.getByRole("checkbox", { name: /Hands-free conversation/ }).check();
  await page.getByRole("button", { name: "Begin interview" }).click();
  await expect(page.getByTestId("room-state")).toHaveText("Recording your answer");
  await page.waitForTimeout(1300);
  await page.getByRole("button", { name: "End early" }).click();
  await page.evaluate(() => window.dispatchEvent(new Event("test-silence")));
  await expect(page.getByLabel("Preview your answer")).toBeVisible();
  await page.getByRole("button", { name: "Keep going" }).click();
  await expect(page.getByRole("button", { name: "Retry transcription" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Review first/ })).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("ending an interview discards an unsent recording", async ({ page }) => {
  await fakeMic(page, 0.3);
  await startInterview(page);
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await speakAnswer(page);
  await page.getByRole("button", { name: "End early" }).click();
  await page.getByRole("button", { name: "End interview" }).click();
  await expect(page.getByRole("heading", { name: "No answers to review" })).toBeVisible();

  const savedClips = await page.evaluate(async () => {
    const name = "hotseat-clips";
    if (!(await indexedDB.databases()).some((database) => database.name === name)) return [];
    return new Promise<IDBValidKey[]>((resolve, reject) => {
      const open = indexedDB.open(name);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const database = open.result;
        const request = database.transaction("clips").objectStore("clips").getAllKeys();
        request.onerror = () => reject(request.error);
        request.onsuccess = () => { database.close(); resolve(request.result); };
      };
    });
  });
  expect(savedClips).toEqual([]);
});

test("a full voice interview reaches a scored report with a playable clip", async ({ page }) => {
  await fakeMic(page, 0.3);
  await startInterview(page, "Backend Engineer", [
    "Lead service migrations",
    "Write maintainable code",
    "Test deployment failures",
    "Review database indexes",
  ].join("\n"));
  await expect.poll(() => page.locator("video[aria-label='Your camera']").evaluate((el: HTMLVideoElement) => el.videoWidth)).toBeGreaterThan(0);

  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await expect(page.getByTestId("question")).toContainText("part 1");

  await speakAnswer(page);
  await expect(page.getByLabel(/as transcribed/)).toHaveValue(/billing service/);
  await page.getByRole("button", { name: "Send answer" }).click();

  await waitForTurn(page);
  await expect(page.getByTestId("question")).toHaveText("What was the measurable result?");
  await speakAnswer(page);
  await page.getByRole("button", { name: "Send answer" }).click();

  await waitForTurn(page);
  await expect(page.getByTestId("question")).toHaveText("Write a function that reverses a string.");
  await page.getByLabel("Your code").fill("const reverse = (s) => [...s].reverse().join('');");
  await page.getByRole("button", { name: "Send code only" }).click();

  await waitForTurn(page);
  await expect(page.getByTestId("question")).toHaveText("Building on what you said, how would you test that approach?");
  await page.getByRole("button", { name: "Show hint (costs 5 points)" }).click();
  await expect(page.getByText("Describe the situation")).toBeVisible();
  await page.getByRole("button", { name: "Type instead" }).click();
  await page.getByLabel("Your answer").fill("I rebuilt the importer and cut failures by half.");
  await page.getByRole("button", { name: "Send answer" }).click();

  await page.waitForURL(/\/report\//);
  // Mock scores 80, 70 and 60, less 5 for the hint on the last question.
  await expect(page.getByTestId("overall")).toHaveText("68", { timeout: 15_000 });
  await expect(page.getByText("How you sounded")).toBeVisible();
  const scorecard = page.getByRole("region", { name: "Job scorecard" });
  await expect(scorecard.getByRole("row", { name: /Lead service migrations/ })).toContainText("80");
  await expect(scorecard.getByRole("row", { name: /Review database indexes/ })).toContainText("Not asked");
  await expect(page.locator("pre code")).toBeHidden();
  await scorecard.getByRole("link", { name: "Review question 2" }).click();
  await expect(page.locator("pre code")).toContainText("reverse");

  const clip = page.locator("details video").first();
  await expect(clip).toBeVisible();
  await clip.evaluate((el: HTMLVideoElement) => {
    el.muted = true;
    el.addEventListener("seeking", () => { el.dataset.seekTarget = String(el.currentTime); }, { once: true });
  });
  await page.getByRole("button", { name: "Replay at 0:00.8" }).first().click();
  await expect(clip).toHaveAttribute("data-seek-target", /^0\.8/);
  await expect.poll(() => clip.evaluate((el: HTMLVideoElement) => el.currentTime)).toBeGreaterThanOrEqual(0.8);

  await page.reload();
  await expect(page.getByTestId("overall")).toHaveText("68");
  await page.goto("/history");
  await expect(page.getByRole("link", { name: "Backend Engineer" })).toBeVisible();
});

test("the camera and mic toggles change the live tracks", async ({ page }) => {
  await startInterview(page, "Mobile Engineer");
  await page.getByRole("button", { name: "Camera on" }).click();
  await expect(page.getByText("Camera off", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Mic on" }).click();
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await expect(page.getByRole("button", { name: "Start answer" })).toBeDisabled();
});

test("reloading mid-interview resumes the same question", async ({ page }) => {
  await startInterview(page, "QA Engineer");
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await page.reload();
  await page.getByRole("button", { name: "Resume interview" }).click();
  await waitForTurn(page);
  await expect(page.getByTestId("question")).toContainText("part 1");
});

test("ending early scores only the questions reached", async ({ page }) => {
  await startInterview(page, "Product Manager");
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await page.getByRole("button", { name: "Type instead" }).click();
  await page.getByLabel("Your answer").fill("A typed answer about a hard problem.");
  await page.getByRole("button", { name: "Send answer" }).click();
  await waitForTurn(page);
  await page.getByRole("button", { name: "End early" }).click();
  await page.getByRole("button", { name: "End interview" }).click();
  await page.waitForURL(/\/report\//);
  await expect(page.getByText("Scored on the 1 of 3 questions you reached.")).toBeVisible();
  await expect(page.getByText("Not reached").first()).toBeVisible();
});

test("reload restores unsent text and code for the current question", async ({ page }) => {
  await startInterview(page);
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await page.getByRole("button", { name: "Type instead" }).click();
  await page.getByLabel("Your answer", { exact: true }).fill("My first unsent answer.");
  await page.reload();
  await page.getByRole("button", { name: "Resume interview" }).click();
  await waitForTurn(page);
  await expect(page.getByText("Draft restored")).toBeVisible();
  await expect(page.getByLabel("Your answer", { exact: true })).toHaveValue("My first unsent answer.");

  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await waitForTurn(page);
  await expect(page.getByLabel("Your code")).toHaveValue("");
  await page.getByLabel("Your code").fill("const reverse = (value) => [...value].reverse().join('');");
  await page.getByRole("button", { name: "Type instead" }).click();
  await expect(page.getByLabel("Your answer", { exact: true })).toHaveValue("");
  await page.getByLabel("Your answer", { exact: true }).fill("This also handles Unicode code points.");
  await page.reload();
  await page.getByRole("button", { name: "Resume interview" }).click();
  await waitForTurn(page);
  await expect(page.getByLabel("Your code")).toHaveValue(/const reverse/);
  await expect(page.getByLabel("Your answer", { exact: true })).toHaveValue("This also handles Unicode code points.");

  const request = page.waitForRequest("**/api/turn");
  await page.getByRole("button", { name: "Send answer" }).click();
  const payload = (await request).postDataJSON();
  expect(payload.exchange[0]).toMatchObject({ answer: "This also handles Unicode code points.", code: expect.stringContaining("const reverse") });
  expect(payload).not.toHaveProperty("answerDraft");
});

test("blank typed answers stay editable without entering transcript review", async ({ page }) => {
  await startInterview(page);
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await page.getByRole("button", { name: "Type instead" }).click();
  await page.getByLabel("Your answer", { exact: true }).fill("   ");
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "There is no answer" })).toBeVisible();
  await expect(page.getByTestId("room-state")).toHaveText("Your turn", { timeout: 1000 });
  await expect(page.getByRole("button", { name: "Skip", exact: true })).toBeVisible();
  await page.getByLabel("Your answer", { exact: true }).fill("I reduced latency by caching queries.");
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByTestId("question")).toHaveText("What was the measurable result?");
});

test("blocked devices still allow a typed interview", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("blocked", "NotAllowedError"));
  });
  await startInterview(page, "Data Scientist");
  await expect(page.getByText(/access is blocked/)).toBeVisible();
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await expect(page.getByRole("button", { name: "Start answer" })).toBeDisabled();
  await page.getByRole("button", { name: "Type instead" }).click();
  await page.getByLabel("Your answer").fill("Typing works.");
  await page.getByRole("button", { name: "Send answer" }).click();
  await waitForTurn(page);
});

test("a missing key points to Settings", async ({ page }) => {
  await page.route("**/api/plan", (route) =>
    route.fulfill({ status: 503, json: { code: "no_key", message: "No AI key is configured. Add a free Groq key in Settings." } }),
  );
  await page.goto("/setup");
  await page.getByLabel("Role you are applying for").fill("Designer");
  await page.getByRole("button", { name: "Start interview" }).click();
  await expect(page.locator(".notice[role=alert]")).toContainText("No AI key");
  await page.getByRole("link", { name: "Open Settings" }).click();
  await expect(page.getByLabel("Groq API key")).toBeVisible();
});

test("a failed interviewer reply can be retried or passed", async ({ page }) => {
  await page.route("**/api/turn", (route) => route.fulfill({ status: 502, json: { code: "upstream", message: "The AI service did not respond. Try again." } }));
  await startInterview(page, "Sales Representative");
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await page.getByRole("button", { name: "Type instead" }).click();
  await page.getByLabel("Your answer").fill("An answer that needs a reply.");
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.locator(".notice[role=alert]")).toContainText("did not respond");
  await page.unroute("**/api/turn");
  await page.getByRole("button", { name: "Next question" }).click();
  await waitForTurn(page);
  await expect(page.getByTestId("question")).toContainText("reverses a string");
});

test("a silent recording is stopped before it reaches the AI", async ({ page }) => {
  await fakeMic(page, 0.002);
  const aiCalls: string[] = [];
  page.on("request", (request) => {
    if (/api\/(transcribe|turn)/.test(request.url())) aiCalls.push(request.url());
  });
  await startInterview(page, "Tech Lead");
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await page.getByRole("button", { name: "Start answer" }).click();
  await page.waitForTimeout(2000);
  await page.getByRole("button", { name: "Stop answer" }).click();

  await expect(page.locator(".notice[role=alert]")).toContainText("didn't hear anything");
  await expect(page.getByTestId("room-state")).toHaveText("Your turn");
  await expect(page.getByRole("button", { name: "Start answer" })).toBeVisible();
  await expect(page.getByTestId("question")).toContainText("part 1");
  expect(aiCalls).toEqual([]);
});

test("skipping moves on without asking the AI to reply", async ({ page }) => {
  const turnCalls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/turn")) turnCalls.push(request.url());
  });
  await startInterview(page, "Support Lead");
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await page.getByRole("button", { name: "Skip" }).click();
  await waitForTurn(page);
  await expect(page.getByTestId("question")).toContainText("reverses a string");
  expect(turnCalls).toEqual([]);
});

test("subtitles follow the interviewer's voice and can be turned off", async ({ page }) => {
  await page.addInitScript(() => {
    type Spoken = { text: string; onend: () => void };
    const log: string[] = [];
    Object.assign(window, { spokenLog: log });
    window.speechSynthesis.getVoices = () => [{ voiceURI: "fake", lang: "en-US", name: "Fake" } as SpeechSynthesisVoice];
    window.SpeechSynthesisUtterance = class { constructor(public text: string) {} } as never;
    window.speechSynthesis.speak = (utterance) => {
      const spoken = utterance as unknown as Spoken;
      log.push(spoken.text);
      setTimeout(() => spoken.onend(), 900);
    };
  });
  await startInterview(page, "Solutions Engineer");
  await page.getByRole("button", { name: "Begin interview" }).click();

  const subtitle = page.getByTestId("subtitle");
  await expect(subtitle).toContainText("Hello, I'm Maya");
  await expect(subtitle).not.toContainText("part 1");
  await expect(subtitle).toContainText("part 1");
  await waitForTurn(page);
  await expect(subtitle).toContainText("Hello, I'm Maya");
  await expect(subtitle).toContainText("part 1");
  expect(await page.evaluate(() => (window as unknown as { spokenLog: string[] }).spokenLog)).toHaveLength(2);

  await page.getByRole("button", { name: "Replay question" }).click();
  await expect(page.getByRole("button", { name: "Start answer" })).toBeDisabled();
  await expect.poll(() => page.evaluate(() => (window as unknown as { spokenLog: string[] }).spokenLog.at(-1))).toContain("part 1");
  await expect(page.getByRole("button", { name: "Start answer" })).toBeEnabled();

  await page.getByRole("button", { name: "Subtitles on" }).click();
  await expect(subtitle).toBeHidden();
  await page.reload();
  await page.getByRole("button", { name: "Resume interview" }).click();
  await waitForTurn(page);
  await expect(subtitle).toBeHidden();
  await expect(page.getByRole("button", { name: "Subtitles off" })).toBeVisible();
});

test("a new interview for the same role tells the AI what was already asked", async ({ page }) => {
  await startInterview(page, "Platform Engineer");
  await page.goto("/setup");
  const request = page.waitForRequest("**/api/plan");
  await page.getByLabel("Role you are applying for").fill("platform engineer");
  await page.getByRole("button", { name: "Start interview" }).click();
  const body = (await request).postDataJSON();
  expect(body.avoid).toContain("Tell me about a hard problem you solved, part 1.");
});

test("a visitor's key is sent as a header and data can be wiped", async ({ page }) => {
  await page.goto("/settings");
  await page.getByLabel("Groq API key").fill("gsk_visitor");
  const request = page.waitForRequest("**/api/plan");
  await page.goto("/setup");
  await page.getByLabel("Role you are applying for").fill("Finance Analyst");
  await page.getByRole("button", { name: "Start interview" }).click();
  expect((await request).headers()["x-groq-key"]).toBe("gsk_visitor");
  await page.waitForURL(/\/interview/);

  await page.goto("/settings");
  await page.getByRole("button", { name: "Delete all my data" }).click();
  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect(page.getByText("All interviews, recordings and courses were deleted.")).toBeVisible();
  await expect(page.getByLabel("Groq API key")).toHaveValue("");
  expect(await page.evaluate(() => [localStorage.getItem("hotseat.settings"), sessionStorage.getItem("hotseat.setup")])).toEqual([null, null]);
  await page.goto("/history");
  await expect(page.getByText("No interviews yet")).toBeVisible();
  await page.goto("/settings");
  await expect(page.getByLabel("Groq API key")).toHaveValue("");
  await page.goto("/setup");
  await expect(page.getByLabel("Role you are applying for")).toHaveValue("");
});

test("personal Gemini imports a key, tests the connection and uses only text for spoken answers", async ({ page }) => {
  await fakeMic(page, 0.3);
  let uploads = 0;
  page.on("request", (request) => { if (request.url().endsWith("/api/transcribe")) uploads++; });
  await page.route("**/api/connection", (route) => route.fulfill({ json: { provider: "gemini", model: "test-model" } }));
  await page.goto("/settings");
  await page.getByLabel("Groq API key").fill("gsk_previous");
  await page.getByLabel("Personal AI provider").selectOption("gemini");
  const input = page.getByLabel("Gemini API key");
  await expect(input).toHaveValue("");
  await input.fill("gsk_wrong");
  await expect(page.locator("#key-status [role=alert]")).toContainText("looks like a Groq key");
  await expect(page.getByRole("button", { name: "Test connection" })).toBeDisabled();
  const file = page.getByLabel("API key file");
  await file.setInputFiles({ name: "key.txt", mimeType: "text/plain", buffer: Buffer.from("not\na\nkey") });
  await expect(input).toHaveValue("gsk_wrong");
  await file.setInputFiles({ name: "key.txt", mimeType: "text/plain", buffer: Buffer.from(" AIzaExample\n") });
  await expect(input).toHaveValue("AIzaExample");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/gsk_|AIzaExample/);
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain("gsk_");
  const check = page.waitForRequest("**/api/connection");
  await page.getByRole("button", { name: "Test connection" }).click();
  expect((await check).postDataJSON()).toEqual({});
  expect((await check).headers()["x-gemini-key"]).toBe("AIzaExample");
  await expect(page.locator("#key-status [role=status]")).toContainText("Connected to Gemini");
  await page.getByRole("link", { name: "Set up an AI interview" }).click();
  await expect(page.getByText(/Using your Gemini key/)).toBeVisible();
  await expect(page.getByRole("radio", { name: /AI interview/ })).toBeChecked();
  const plan = page.waitForRequest("**/api/plan");
  await startInterview(page);
  expect((await plan).headers()["x-gemini-key"]).toBe("AIzaExample");
  expect((await plan).headers()["x-groq-key"]).toBeUndefined();
  expect((await plan).postData()).not.toContain("AIzaExample");
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await speakAnswer(page);
  await expect(page.getByRole("button", { name: "Retry transcription" })).toHaveCount(0);
  expect(uploads).toBe(0);
  await page.goto("/settings");
  await expect(input).toHaveValue("AIzaExample");
  await page.getByRole("button", { name: "Remove key" }).click();
  await expect(page.getByLabel("Groq API key")).toHaveValue("");
  expect(await page.evaluate(() => sessionStorage.getItem("hotseat.apiKey"))).toBeNull();
});

test("an interrupted personal key transfer cannot use shared access", async ({ page }) => {
  await page.goto("/settings");
  await page.getByLabel("Groq API key").fill("gsk_visitor");
  await page.route("**/api/plan", async (route) => {
    const headers = { ...route.request().headers() };
    delete headers["x-groq-key"];
    await route.continue({ headers });
  });
  await page.goto("/setup");
  await page.getByLabel("Role you are applying for").fill("Data Analyst");
  await page.getByRole("button", { name: "Start interview" }).click();
  await expect(page.locator(".notice[role=alert]")).toContainText("personal key");
  await expect(page).toHaveURL(/\/setup/);
});

test("personal keys migrate out of persistent settings and never silently fall back on a new tab", async ({ page, context }) => {
  await page.goto("/settings");
  await page.evaluate(() => localStorage.setItem("hotseat.settings", JSON.stringify({ groqKey: "gsk_old", speechRate: 1.2 })));
  await page.reload();
  await expect(page.getByLabel("Groq API key")).toHaveValue("gsk_old");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("hotseat.settings")!))).toEqual({ speechRate: 1.2 });
  const second = await context.newPage();
  let plans = 0;
  second.on("request", (request) => { if (request.url().endsWith("/api/plan")) plans++; });
  await second.goto("/setup");
  await second.getByLabel("Role you are applying for").fill("Designer");
  await second.getByRole("button", { name: "Start interview" }).click();
  await expect(second.locator(".notice[role=alert]")).toContainText("Enter your Groq API key");
  expect(plans).toBe(0);
  await second.close();
});

test("personal connection failures clear after edits and demo replies cannot verify a key", async ({ page }) => {
  await page.goto("/settings");
  await page.getByLabel("Groq API key").fill("gsk_test");
  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.locator("#key-status [role=alert]")).toContainText("Live key testing is disabled");
  await page.getByLabel("Personal AI provider").selectOption("gemini");
  await expect(page.locator("#key-status [role=alert]")).toHaveCount(0);
  await expect(page.getByLabel("Gemini API key")).toHaveValue("");
});

test("failed deletion warns the user and allows a retry", async ({ page }) => {
  await page.goto("/settings");
  await page.getByLabel("Groq API key").fill("gsk_test");
  await page.evaluate(() => {
    const remove = Storage.prototype.removeItem;
    Storage.prototype.removeItem = function (key) {
      if (key !== "hotseat.settings") return remove.call(this, key);
      Storage.prototype.removeItem = remove;
      throw new DOMException("Blocked", "SecurityError");
    };
  });
  await page.getByRole("button", { name: "Delete all my data" }).click();
  const confirm = page.getByRole("button", { name: "Delete everything" });
  await confirm.click();
  await expect(page.getByText(/Some data could not be deleted/)).toBeVisible();
  await expect(page.getByLabel("Groq API key")).toHaveValue("gsk_test");
  await confirm.click();
  await expect(page.getByText(/Settings, saved API key and setup draft cleared/)).toBeVisible();
  await expect(page.getByLabel("Groq API key")).toHaveValue("");
});

for (const path of ["/", "/setup", "/learn", "/history", "/settings"]) {
  test(`${path} has no horizontal scroll on a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("the top bar fits a 320px phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/settings");
  const right = await page.locator(".topbar__links").evaluate((el) => el.getBoundingClientRect().right);
  expect(right).toBeLessThanOrEqual(320);
  await expect(page.getByRole("link", { name: "Settings" })).toBeVisible();
});

async function reachReport(page: Page, role: string) {
  await startInterview(page, role);
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await page.getByRole("button", { name: "Type instead" }).click();
  await page.getByLabel("Your answer").fill("A typed answer.");
  await page.getByRole("button", { name: "Send answer" }).click();
  await waitForTurn(page);
  await page.getByRole("button", { name: "End early" }).click();
  await page.getByRole("button", { name: "End interview" }).click();
  await page.waitForURL(/\/report\//);
  await expect(page.getByTestId("overall")).toBeVisible({ timeout: 15_000 });
}

test("storage failures allow retry without losing answers or regenerating a report", async ({ page }) => {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === "sessions" && ["awaiting_report", "complete"].includes(value.status) &&
        !sessionStorage.getItem("failed-" + value.status)) {
        sessionStorage.setItem("failed-" + value.status, "once");
        throw new DOMException("Storage full", "QuotaExceededError");
      }
      return put.call(this, value, key);
    };
  });
  let reports = 0;
  page.on("request", (request) => { if (request.url().endsWith("/api/report")) reports++; });
  await startInterview(page);
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await page.getByRole("button", { name: "Type instead" }).click();
  await page.getByLabel("Your answer").fill("We fixed the queue and reduced latency.");
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByTestId("question")).toContainText("measurable result");
  await waitForTurn(page);
  await page.getByRole("button", { name: "End early" }).click();
  await page.getByRole("button", { name: "End interview" }).click();
  await page.getByRole("button", { name: "Retry saving interview" }).click({ timeout: 5000 });
  await expect(page.getByTestId("overall")).toBeVisible();
  await expect(page.getByRole("button", { name: "Download report" })).toBeVisible();
  await page.getByRole("button", { name: "Retry saving report" }).click();
  await expect(page.getByRole("button", { name: "Retry saving report" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("overall")).toBeVisible();
  await expect(page.getByText("We fixed the queue and reduced latency.")).toBeVisible();
  expect(reports).toBe(1);
});

test("a finished interview link goes to the report without requesting devices", async ({ page }) => {
  await reachReport(page, "Support Engineer");
  const reportUrl = page.url();
  const id = new URL(reportUrl).pathname.split("/").at(-1);
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      sessionStorage.setItem("unexpected-device-request", "yes");
      throw new DOMException("Unexpected request", "NotAllowedError");
    };
  });
  await page.goto(`/interview?id=${id}`);
  await expect(page).toHaveURL(reportUrl);
  await expect(page.getByTestId("overall")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("unexpected-device-request"))).toBeNull();
});

test("history compares scored answers for a skill across interviews", async ({ page }) => {
  const role = "Reliability Engineer";
  await reachReport(page, role);
  await page.route("**/api/report", async (route) => {
    const response = await route.fetch();
    const result = await response.json();
    result.questions[0].score = 90;
    await route.fulfill({ response, json: result });
  });
  await reachReport(page, role);
  await page.goto("/history");
  const progress = page.getByRole("region", { name: "Progress by skill" });
  await expect(progress.getByLabel("Skill", { exact: true })).toHaveValue("problem solving");
  await expect(progress.getByText("+10", { exact: true })).toBeVisible();
  await expect(progress.getByRole("link", { name: /Open report for/ })).toHaveCount(2);
  await expect(progress.locator("p").filter({ hasText: "Practise next" })).toContainText("Add a number to the outcome.");
  const comparison = progress.getByRole("region", { name: "Compare answers" });
  await expect(comparison.getByText("A typed answer.")).toHaveCount(2);
  await expect(comparison.getByRole("status")).toHaveText(/\+10 points/);
  await expect(comparison.getByLabel("Earlier answer").locator("option:checked")).toContainText("80/100");
  await expect(comparison.getByLabel("Later answer").locator("option:checked")).toContainText("90/100");
  await page.setViewportSize({ width: 360, height: 810 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await progress.getByRole("button", { name: "Practise Problem solving" }).click();
  await expect(page.getByLabel("Focus skill (optional)")).toHaveValue("Problem solving");
  await expect(page.getByLabel("Role you are applying for")).toHaveValue(role);
  await page.getByLabel("Company simulation").selectOption({ label: "Stripe" });
  await expect(page.getByLabel("Practice scenario")).toHaveValue(/Merchants/);
  const plan = page.waitForRequest("**/api/plan");
  await page.getByRole("button", { name: "Start interview" }).click();
  expect((await plan).postDataJSON().config).toMatchObject({
    focusSkill: "Problem solving", company: "Stripe", questionCount: 3, companyContext: expect.stringContaining("Merchants"),
  });
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await expect(page.getByTestId("question")).toContainText("Problem solving at Stripe");
});

test("twenty questions work from AI planning through report generation", async ({ request }) => {
  const config = { role: "Data Analyst", seniority: "mid", type: "mixed", difficulty: "medium", persona: "neutral", questionCount: 20 };
  const headers = { "x-hotseat-provider": "shared" };
  const planned = await request.post("/api/plan", { headers, data: { config } });
  expect(planned.ok()).toBe(true);
  const { questions } = await planned.json();
  expect(questions).toHaveLength(20);
  const turns = questions.map((q: { id: string; question: string }) => ({
    id: q.id + "-1", questionId: q.id, kind: "main", prompt: q.question, answer: "I checked the reporting period.",
  }));
  const response = await request.post("/api/report", { headers, data: { config, questions, turns } });
  expect(response.ok()).toBe(true);
  const report = await response.json();
  expect(report.questions).toHaveLength(20);
  expect(report.questions.every((q: { assessed: boolean }) => q.assessed)).toBe(true);
});

test("new interviews default to 15 questions with a one-minute opening and closing Q&A", async ({ page }) => {
  await page.goto("/setup");
  await page.getByText("Guided practice", { exact: true }).click();
  await page.getByLabel("Role you are applying for").fill("Data Analyst");
  await expect(page.getByRole("radio", { name: "15", exact: true })).toBeChecked();
  await page.getByRole("button", { name: "Start interview" }).click();
  await expect(page.getByRole("checkbox", { name: /Full interview/ })).toBeChecked();
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await expect(page.getByTestId("question")).toContainText("yourself");
  await page.getByLabel("Your introduction", { exact: true }).fill("I reconcile monthly reports.");
  await page.getByRole("button", { name: "Send introduction" }).click();
  await waitForTurn(page);
  await expect(page.getByText("Question 1 of 15", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Show hint/ })).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 720 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("full interview includes a private opening, closing questions and a separate score", async ({ page }) => {
  const posts: string[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && r.url().includes("/api/")) posts.push(r.url()); });
  await page.goto("/setup");
  await page.getByText("Guided practice", { exact: true }).click();
  await page.getByLabel("Role you are applying for").fill("Data Analyst");
  await page.getByText("Easy", { exact: true }).click();
  await page.getByText("3", { exact: true }).click();
  await page.getByRole("button", { name: "Start interview" }).click();
  const full = page.getByRole("checkbox", { name: /Full interview/ });
  await expect(full).toBeVisible();
  await full.check();
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await expect(page.getByTestId("question")).toContainText(/yourself/);
  await expect(page.getByRole("button", { name: /Show hint/ })).toHaveCount(0);
  await page.getByLabel("Your introduction", { exact: true }).fill("I built a revenue report for 30 stores.");
  await page.getByRole("button", { name: "Send introduction" }).click();
  for (let index = 1; index <= 3; index++) {
    await waitForTurn(page);
    await expect(page.getByText("Question " + index + " of 3", { exact: true })).toBeVisible();
    await page.getByLabel("Your answer", { exact: true }).fill("I compared the settlement dates.");
    await page.getByRole("button", { name: "Send answer" }).click();
  }
  await waitForTurn(page);
  await page.getByLabel("Your question", { exact: true }).fill("What would success look like after 90 days?");
  await page.getByRole("button", { name: "Ask question" }).click();
  await waitForTurn(page);
  await expect(page.getByTestId("question")).toContainText(/first month/i);
  await page.reload();
  await page.getByRole("button", { name: "Resume interview" }).click();
  await waitForTurn(page);
  await expect(page.getByTestId("question")).toContainText(/first month/i);
  await page.getByRole("button", { name: "Finish interview" }).click();
  const groups = page.getByRole("group", { name: "What did you cover?" });
  await expect(groups).toHaveCount(3);
  for (const group of await groups.all()) await group.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: "Save self-assessment" }).click();
  await expect(page.getByTestId("overall")).toHaveText("25");
  const review = page.getByRole("region", { name: "Introduction and closing questions" });
  await expect(review).toContainText("30 stores");
  await expect(review).toContainText("90 days");
  expect(posts).toEqual([]);
});

test("restarting a full round with the same intro keeps the topic but changes the decision", async ({ page }) => {
  const prompts: string[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.goto("/setup");
    await page.getByText("Guided practice", { exact: true }).click();
    await page.getByLabel("Role you are applying for").fill("Data Analyst");
    await page.getByText("Hard", { exact: true }).click();
    await page.getByRole("button", { name: "Start interview" }).click();
    await page.getByRole("button", { name: "Begin interview" }).click();
    await waitForTurn(page);
    await page.getByLabel("Your introduction", { exact: true }).fill("I build dashboards at Private Company.");
    await page.getByRole("button", { name: "Send introduction" }).click();
    await waitForTurn(page);
    const prompt = page.getByTestId("question");
    await expect(prompt).toContainText("dashboards");
    await expect(prompt).not.toContainText("Private Company");
    prompts.push(await prompt.innerText());
  }
  expect(prompts[0]).not.toBe(prompts[1]);
});

test("Bar raiser opens with a cross-region billing decision in guided practice", async ({ page }) => {
  await page.goto("/setup");
  await page.getByText("Guided practice", { exact: true }).click();
  await page.getByLabel("Role you are applying for").fill("Backend Engineer");
  await page.getByText("Bar raiser", { exact: true }).click();
  await page.getByText("5", { exact: true }).click();
  await page.getByRole("button", { name: "Start interview" }).click();
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await expect(page.getByTestId("question")).toContainText(/regions/i);
});

test("guided candidates can ask Maya for facts, keep a draft and get a relevant follow-up", async ({ page }) => {
  const posts: string[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && r.url().includes("/api/")) posts.push(r.url()); });
  await page.goto("/setup");
  await page.getByText("Guided practice", { exact: true }).click();
  await page.getByLabel("Role you are applying for").fill("Data Analyst");
  await page.getByText("Friendly", { exact: true }).click();
  await page.getByText("5", { exact: true }).click();
  await page.getByRole("button", { name: "Start interview" }).click();
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  const draft = page.getByLabel("Your answer", { exact: true });
  await draft.fill("I would check refunds for each account.");
  await page.getByRole("button", { name: "Ask Maya" }).click();
  await page.getByRole("button", { name: "What do we know so far?" }).click();
  await expect(page.getByRole("region", { name: "Maya’s reply" })).toContainText("quarter");
  await expect(draft).toHaveValue("I would check refunds for each account.");
  await expect(page.getByText("Question 1 of 5", { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Resume interview" }).click();
  await waitForTurn(page);
  await expect(page.getByRole("region", { name: "Maya’s reply" })).toContainText("quarter");
  await expect(page.getByRole("button", { name: /Show hint/ })).toBeVisible();
  await page.getByRole("button", { name: "Send answer" }).click();
  await waitForTurn(page);
  await expect(page.getByTestId("question")).toContainText(/refund/i);
  await page.getByText("Conversation so far").click();
  await expect(page.locator(".brief__history")).toContainText("quarter");
  expect(posts).toEqual([]);
});

test("guided practice runs through review, export and retry without AI calls or devices", async ({ page }) => {
  const posts: string[] = [];
  page.on("request", (request) => { if (request.method() === "POST" && request.url().includes("/api/")) posts.push(request.url()); });
  await page.route("**/api/health", (route) => route.fulfill({ json: { serverKey: false, transcription: false } }));
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      sessionStorage.setItem("device-request", "yes");
      throw new Error("No media expected");
    };
  });
  await page.goto("/setup");
  await expect(page.getByRole("radio", { name: /Guided practice/ })).toBeChecked();
  await page.getByText("AI interview", { exact: true }).click();
  await expect(page.getByText(/AI access is unavailable/)).toBeVisible();
  await page.getByText("Guided practice", { exact: true }).click();
  await page.getByLabel("Role you are applying for").fill("Growth Analyst");
  await page.getByLabel("Company (optional)").fill("Example Co");
  await page.getByLabel("Practice scenario").fill("How can we improve retention?");
  await page.getByLabel("Focus skill (optional)").fill("Measurement");
  await page.getByText("5", { exact: true }).click();
  await page.getByRole("button", { name: "Start interview" }).click();
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await expect(page.getByText(/Here is your practice scenario/).first()).toBeVisible();
  await page.getByLabel("Your answer").fill("Private text 123");
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByTestId("question")).toContainText("alternative");
  await waitForTurn(page);
  await page.getByRole("button", { name: "End early" }).click();
  await page.getByRole("button", { name: "End interview" }).click();
  const save = page.getByRole("button", { name: "Save self-assessment" });
  await expect(save).toBeDisabled();
  await page.reload();
  await page.getByLabel("None of these").check();
  await page.getByLabel("I explained my reasoning.").check();
  await expect(page.getByLabel("None of these")).not.toBeChecked();
  await save.click();
  await expect(page.getByTestId("overall")).toHaveText("25");
  await expect(page.getByText(/Revisit question 1\./)).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download report" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/growth-analyst.*\.html$/);
  const content = await (await file.createReadStream()).toArray();
  const html = Buffer.concat(content).toString("utf8");
  expect(html).toContain("SELF-ASSESSMENT");
  expect(html).toContain("25/100");
  expect(html).toContain("Revisit question 1.");
  expect(html).not.toContain("Private text 123");
  await page.getByRole("button", { name: "Practise Measurement" }).click();
  await expect(page.getByRole("radio", { name: /Guided practice/ })).toBeChecked();
  await expect(page.getByLabel("Company (optional)")).toHaveValue("Example Co");
  await expect(page.getByLabel("Practice scenario")).toHaveValue("How can we improve retention?");
  expect(await page.evaluate(() => sessionStorage.getItem("device-request"))).toBeNull();
  expect(posts).toEqual([]);
});

test("keyless voice rehearsal uses browser captions and recordings can be removed independently", async ({ page }) => {
  await fakeMic(page, 0.3);
  const posts: string[] = [];
  page.on("request", (request) => { if (request.method() === "POST" && request.url().includes("/api/")) posts.push(request.url()); });
  await page.addInitScript(() => {
    class Captions {
      onresult?: (event: unknown) => void;
      start() {
        this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "I compared the sales and finance reports." } }] });
      }
      stop() {}
    }
    Object.defineProperty(window, "SpeechRecognition", { value: Captions });
  });
  await page.goto("/setup");
  await page.getByText("Guided practice", { exact: true }).click();
  await page.getByLabel("Role you are applying for").fill("Data Analyst");
  await page.getByText("Microphone only", { exact: true }).click();
  await page.getByText("5", { exact: true }).click();
  await page.getByRole("button", { name: "Start interview" }).click();
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await expect(page.getByTestId("subtitle")).toContainText("monthly revenue");
  await speakAnswer(page);
  await expect(page.getByLabel(/as transcribed/)).toHaveValue("I compared the sales and finance reports.");
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByText("Follow-up question", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "End early" }).click();
  await page.getByRole("button", { name: "End interview" }).click();
  await page.getByLabel("I explained my reasoning.").check();
  await page.getByRole("button", { name: "Save self-assessment" }).click();
  await expect(page.getByRole("link", { name: "Download recording" })).toBeVisible();
  const url = page.url();
  await page.goto("/settings");
  await expect(page.getByText(/1 recording using/)).toBeVisible();
  await page.getByRole("button", { name: "Delete recordings only" }).click();
  await page.getByRole("button", { name: "Confirm recording deletion" }).click();
  await expect(page.getByText("No recordings saved in this browser.")).toBeVisible();
  await page.goto(url);
  await expect(page.getByTestId("overall")).toHaveText("25");
  await expect(page.getByText("I compared the sales and finance reports.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Download recording" })).toHaveCount(0);
  expect(posts).toEqual([]);
});

test("a text-only model hides recording controls and supports report downloads", async ({ page }) => {
  await page.route("**/api/health", (route) => route.fulfill({ json: { local: true, serverKey: true, transcription: false } }));
  await page.goto("/setup");
  await expect(page.getByText(/model running on the Hotseat server/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Test mic and camera" })).toHaveCount(0);
  await page.getByLabel("Role you are applying for").fill("Platform Engineer");
  await page.getByText("5", { exact: true }).click();
  await page.getByRole("button", { name: "Start interview" }).click();
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await expect(page.getByLabel("Your answer")).toBeEditable();
  await page.getByLabel("Your answer").fill("We measured queue depth.");
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByTestId("question")).toHaveText("What was the measurable result?");
  await waitForTurn(page);
  await page.getByRole("button", { name: "End early" }).click();
  await page.getByRole("button", { name: "End interview" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download report" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/platform-engineer.*\.html$/);
  expect(await file.failure()).toBeNull();
});

test("opt-in practice activity records a tab switch locally", async ({ page }) => {
  await page.addInitScript(() => {
    let hidden = false;
    Object.defineProperty(document, "hidden", { get: () => hidden });
    window.addEventListener("simulate-tab-switch", () => {
      hidden = true;
      document.dispatchEvent(new Event("visibilitychange"));
      hidden = false;
      document.dispatchEvent(new Event("visibilitychange"));
    });
  });
  await page.goto("/setup");
  await page.getByLabel("Role you are applying for").fill("Data Analyst");
  await page.getByLabel("Track practice activity").check();
  await page.getByText("5", { exact: true }).click();
  await page.getByRole("button", { name: "Start interview" }).click();
  await page.getByRole("button", { name: "Begin interview" }).click();
  await waitForTurn(page);
  await page.evaluate(() => window.dispatchEvent(new Event("simulate-tab-switch")));
  await expect(page.getByTestId("practice-activity")).toContainText("Interview tab left");
  await page.getByRole("button", { name: "Type instead" }).click();
  await page.getByLabel("Your answer").fill("I compared both cohorts before drawing a conclusion.");
  await page.getByRole("button", { name: "Send answer" }).click();
  await waitForTurn(page);
  await page.getByRole("button", { name: "End early" }).click();
  const reportRequest = page.waitForRequest("**/api/report");
  await page.getByRole("button", { name: "End interview" }).click();
  expect((await reportRequest).postDataJSON()).not.toHaveProperty("practiceActivity");
  await expect(page.getByRole("heading", { name: "Practice activity" })).toBeVisible();
  await expect(page.getByTestId("tab-switches")).toHaveText("1");
});

test("a report with no strengths leaves out that heading", async ({ page }) => {
  await page.route("**/api/report", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), strengths: [] } });
  });
  await reachReport(page, "Weak Candidate");
  await expect(page.getByRole("heading", { name: "What worked" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "What to fix" })).toBeVisible();
});

test("a printed report is readable and shows every question", async ({ page }) => {
  await reachReport(page, "Print Tester");
  await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
  await page.emulateMedia({ media: "print" });
  await expect(page.getByText("Not reached").first()).toBeVisible();
  expect(await page.locator("details[open]").count()).toBe(3);
  const luminance = await page.locator(".page__sub").evaluate((el) => {
    const probe = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
    probe.fillStyle = getComputedStyle(el).color;
    probe.fillRect(0, 0, 1, 1);
    return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3).reduce((a, b) => a + b, 0) / 3;
  });
  expect(luminance).toBeLessThan(120);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await expect(page.locator("details[open]")).toHaveCount(1);
});

test("security headers are set", async ({ request }) => {
  const response = await request.get("/");
  const headers = response.headers();
  expect(headers["permissions-policy"]).toContain("microphone=(self)");
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
});

for (const [provider, label, key, wrong] of [
  ["openai", "OpenAI", "sk-proj-example", "sk-ant-api03-mistake"],
  ["anthropic", "Claude", "sk-ant-api03-example", "sk-proj-mistake"],
]) {
  test(`personal ${label} connects, keeps its key in the tab and sends only text`, async ({ page }) => {
    await fakeMic(page, 0.3);
    let uploads = 0;
    page.on("request", (request) => { if (request.url().endsWith("/api/transcribe")) uploads++; });
    await page.route("**/api/connection", (route) => route.fulfill({ json: { provider, model: "test-model" } }));
    await page.goto("/settings");
    const picker = page.getByLabel("Personal AI provider");
    await picker.selectOption(provider);
    const input = page.getByLabel(label + " API key", { exact: true });
    await input.fill(wrong);
    const check = page.getByRole("button", { name: "Test connection" });
    await expect(check).toBeDisabled();
    await input.fill(key);
    await page.reload();
    await expect(input).toHaveValue(key);
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(key);
    const ping = page.waitForRequest("**/api/connection");
    await check.click();
    expect((await ping).headers()[`x-${provider}-key`]).toBe(key);
    await expect(page.locator("#key-status [role=status]")).toContainText("Connected to " + label);
    await page.getByRole("link", { name: "Set up an AI interview" }).click();
    await expect(page.getByText(`Using your ${label} key.`, { exact: false })).toBeVisible();
    const plan = page.waitForRequest("**/api/plan");
    await startInterview(page);
    const request = await plan;
    expect(request.headers()["x-hotseat-provider"]).toBe(provider);
    expect(request.headers()[`x-${provider}-key`]).toBe(key);
    expect(Object.keys(request.headers()).filter((name) => name.endsWith("-key"))).toEqual([`x-${provider}-key`]);
    expect(request.postData()).not.toContain(key);
    await page.getByRole("button", { name: "Begin interview" }).click();
    await waitForTurn(page);
    await speakAnswer(page);
    await expect(page.getByRole("button", { name: "Retry transcription" })).toHaveCount(0);
    expect(uploads).toBe(0);
    await page.goto("/settings");
    await picker.selectOption("groq");
    await expect(page.getByLabel("Groq API key")).toHaveValue("");
    expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain(key);
  });
}
