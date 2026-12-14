import { describe, expect, it } from "vitest";
import { PresenceTally, SustainedActivity, cameraCue, isFacing } from "@/lib/presence";

function face(noseX: number) {
  const points = Array.from({ length: 300 }, () => ({ x: 0, y: 0 }));
  points[1] = { x: noseX, y: 0.5 };
  points[33] = { x: 0.6, y: 0.4 };
  points[263] = { x: 0.4, y: 0.4 };
  return points;
}

describe("isFacing", () => {
  it("accepts a centred nose", () => {
    expect(isFacing(face(0.5))).toBe(true);
  });

  it("rejects a head turned to either side", () => {
    expect(isFacing(face(0.41))).toBe(false);
    expect(isFacing(face(0.59))).toBe(false);
  });

  it("rejects incomplete landmarks", () => {
    expect(isFacing([])).toBe(false);
  });
});

describe("PresenceTally", () => {
  it("counts a frame with no face as not facing", () => {
    const tally = new PresenceTally();
    tally.add(face(0.5));
    tally.add(undefined);
    expect(tally.ratio()).toBe(0.5);
  });

  it("has no ratio without samples, so the report can omit it", () => {
    expect(new PresenceTally().ratio()).toBeUndefined();
  });
});

describe("camera activity", () => {
  it("distinguishes head direction, absence and multiple faces", () => {
    expect(cameraCue([face(0.5)])).toBeUndefined();
    expect(cameraCue([face(0.41)])).toBe("headTurned");
    expect(cameraCue([])).toBe("faceMissing");
    expect(cameraCue([face(0.5), face(0.5)])).toBe("multipleFaces");
  });

  it("records sustained cues once until the view changes", () => {
    const monitor = new SustainedActivity();
    expect(monitor.add("headTurned", 0)).toBeUndefined();
    expect(monitor.add("headTurned", 500)).toBeUndefined();
    expect(monitor.add("headTurned", 1000)).toBeUndefined();
    expect(monitor.add("headTurned", 1500)).toBe("headTurned");
    expect(monitor.add("headTurned", 2000)).toBeUndefined();
    monitor.add(undefined, 2500);
    expect(monitor.add("headTurned", 3000)).toBeUndefined();
    expect(monitor.add("headTurned", 3500)).toBeUndefined();
    expect(monitor.add("headTurned", 4000)).toBeUndefined();
    expect(monitor.add("headTurned", 4500)).toBe("headTurned");
  });

  it("does not count time between widely spaced frames", () => {
    const monitor = new SustainedActivity();
    monitor.add("faceMissing", 0);
    expect(monitor.add("faceMissing", 2000)).toBeUndefined();
  });
});
