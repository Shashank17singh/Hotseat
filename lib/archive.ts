"use client";

import JSZip from "jszip";
import { answerDrafts, validDraftKeys } from "./answer-drafts";
import { account, sameSpace } from "./identity";
import { playgroundDrafts } from "./lab-drafts";
import { readRounds } from "./offline-draft";
import { getNotes, reviewsEnabled } from "./review";
import { listSessions, listCourses, recordedClips, readSettings } from "./storage";
import { cloudExport, currentCode } from "./sync";

export async function profileArchive(includeRecordings: boolean, includeCloud: boolean) {
  const before = currentCode();
  if (!sameSpace()) throw Error("Profile changed. Reload Settings.");
  const user = account();
  const [sessions, courses, notes, drafts, recordings, synced] = await Promise.all([
    listSessions(), listCourses(), getNotes(), readRounds(), includeRecordings ? recordedClips() : [],
    includeCloud && before ? cloudExport() : undefined,
  ]);
  const zip = new JSZip();
  const settings = readSettings();
  const files = recordings.map(([turn, blob], index) => {
    const extension = blob.type.includes("mp4") ? "mp4" : blob.type.includes("ogg") ? "ogg" : "webm";
    const file = "recordings/" + (index + 1) + "." + extension;
    zip.file(file, blob, {compression:"STORE"});
    return { turn, file, type:blob.type };
  });
  const keepDraft = validDraftKeys(sessions,notes);
  const profile = {
    version:1, created:new Date().toISOString(),
    account:user ? {name:user.name,username:user.username} : null,
    settings:{ voiceURI:settings.voiceURI, speechRate:settings.speechRate, speakQuestions:settings.speakQuestions,
      showSubtitles:settings.showSubtitles, recordVideo:settings.recordVideo, cameraPresence:settings.cameraPresence,
      suggestFocusSkills:settings.suggestFocusSkills, reviewSync:reviewsEnabled() },
    sessions, courses, reviews:[...notes], answerDrafts:answerDrafts().filter(([key])=>keepDraft(key)), offlineDrafts:drafts, playgroundDrafts:playgroundDrafts(), synced, recordings:files,
  };
  zip.file("hotseat.json", JSON.stringify(profile, null, 2));
  zip.file("README.txt", "Hotseat personal export\n\nOpen hotseat.json in a text editor. It contains private practice data. Keep it safe.\n" +
    "Recordings are linked to interview and turn IDs in the recordings list.\n" +
    "Sessions, courses and reviews are from this browser profile. The synced field, if present, is the last saved cloud copy.\n" +
    "Credentials and temporary setup forms are excluded. Use Settings → Restore my data to add missing local records. Settings, accounts and synced copies are excluded from restore.\n");
  const output = await zip.generateAsync({type:"blob",compression:"DEFLATE"});
  if (!sameSpace() || currentCode() !== before) throw Error("Profile changed. Retry the export.");
  return output;
}
