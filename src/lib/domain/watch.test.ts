import { describe, expect, it } from "vitest";
import { watchSignal } from "./watch";

describe("watchSignal", () => {
  it("is a sell window when market reaches the sell target", () => {
    expect(watchSignal({ buyTarget: 870, sellTarget: 980 }, 985)).toMatchObject({ status: "sell", nearest: "sell", distance: 0, progress: 1 });
  });

  it("is a buy window when market drops to the buy target", () => {
    expect(watchSignal({ buyTarget: 4100, sellTarget: 4600 }, 4050)).toMatchObject({ status: "buy", nearest: "buy", distance: 0, progress: 1 });
  });

  it("is watching between targets and reports the nearest one", () => {
    const s = watchSignal({ buyTarget: 815000, sellTarget: 832000 }, 828000);
    expect(s.status).toBe("watching");
    expect(s.nearest).toBe("sell");
    expect(s.distance).toBe(4000);
    expect(s.progress).toBeCloseTo((828000 - 815000) / (832000 - 815000), 6);
  });

  it("has no signal without a market price", () => {
    expect(watchSignal({ buyTarget: 1, sellTarget: 2 }, null)).toEqual({ status: "no-price", distance: null, nearest: null, progress: 0 });
  });

  it("works with only one target set", () => {
    expect(watchSignal({ buyTarget: null, sellTarget: 100 }, 90)).toMatchObject({ status: "watching", nearest: "sell", distance: 10, progress: 0.9 });
  });
});
