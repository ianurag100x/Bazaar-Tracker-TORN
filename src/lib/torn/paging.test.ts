import { describe, expect, it } from "vitest";
import { nextLogWindow } from "./paging";

const batch = (...ts: number[]) => ts.map((t, i) => ({ id: `e${i}`, timestamp: t }));

describe("nextLogWindow", () => {
  it("stops when a page is not full", () => {
    expect(nextLogWindow(batch(30, 20), 100, { from: 10 })).toEqual({ done: true });
  });

  it("walks backwards when results are newest first", () => {
    expect(nextLogWindow(batch(50, 40, 30), 3, { from: 10 })).toEqual({ next: { from: 10, to: 30 } });
  });

  it("walks forwards when results are oldest first", () => {
    expect(nextLogWindow(batch(20, 30, 40), 3, { from: 10 })).toEqual({ next: { from: 40, to: undefined } });
  });

  it("reports stuck when every entry shares the boundary second", () => {
    expect(nextLogWindow(batch(30, 30, 30), 3, { from: 10, to: 30 })).toEqual({ stuck: true });
    expect(nextLogWindow(batch(10, 10, 10), 3, { from: 10 })).toEqual({ stuck: true });
  });
});
