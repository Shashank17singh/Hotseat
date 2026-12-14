import type { CameraCue } from "./types";

type Point = { x: number; y: number };

const NOSE_TIP = 1;
const LEFT_EYE_OUTER = 33;
const RIGHT_EYE_OUTER = 263;
const MIN_CUE_MS = 1500;
const MAX_SAMPLE_GAP_MS = 1000;

export const CAMERA_CUE_LABELS: Record<CameraCue, string> = {
  headTurned: "Head turned away",
  faceMissing: "Face out of view",
  multipleFaces: "Multiple faces in view",
};

// Head direction, not gaze: the nose sits near the midpoint of the eyes when a face points at the lens.
export function isFacing(landmarks: Point[]) {
  const nose = landmarks[NOSE_TIP];
  const left = landmarks[LEFT_EYE_OUTER];
  const right = landmarks[RIGHT_EYE_OUTER];
  if (!nose || !left || !right) return false;
  const width = right.x - left.x;
  if (Math.abs(width) < 0.01) return false;
  const position = (nose.x - left.x) / width;
  return position > 0.32 && position < 0.68;
}

export function cameraCue(faces: Point[][]): CameraCue | undefined {
  if (faces.length > 1) return "multipleFaces";
  if (faces.length === 0) return "faceMissing";
  if (!isFacing(faces[0])) return "headTurned";
}

export class SustainedActivity {
  private lastCue?: CameraCue;
  private lastSample = -Infinity;
  private started = 0;
  private reported = false;

  add(cue: CameraCue | undefined, now: number): CameraCue | undefined {
    if (cue !== this.lastCue || now - this.lastSample > MAX_SAMPLE_GAP_MS) {
      this.lastCue = cue;
      this.started = now;
      this.reported = false;
    }
    this.lastSample = now;
    if (!cue || this.reported || now - this.started < MIN_CUE_MS) return;
    this.reported = true;
    return cue;
  }
}

export class PresenceTally {
  private samples = 0;
  private facing = 0;

  add(landmarks: Point[] | undefined) {
    this.samples += 1;
    if (landmarks && isFacing(landmarks)) this.facing += 1;
  }

  ratio() {
    return this.samples === 0 ? undefined : Math.round((this.facing / this.samples) * 100) / 100;
  }

  reset() {
    this.samples = 0;
    this.facing = 0;
  }
}
