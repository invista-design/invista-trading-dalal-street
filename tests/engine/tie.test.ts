import { describe, expect, it } from "vitest";
import { D } from "@/lib/engine/decimal";
import { rankWithTieRule } from "@/lib/engine/engine";

const row = (teamId: number, value: string, prev: string | null, last: number | null) => ({
  teamId,
  portfolioNo: teamId,
  value: D(value),
  prevValue: prev === null ? null : D(prev),
  lastTradeAt: last,
});
const order = (rows: ReturnType<typeof rankWithTieRule<ReturnType<typeof row>>>) => rows.map((r) => [r.teamId, r.rank, r.tied]);

describe("Round 2 tie rule", () => {
  it("ranks by value first, whatever the earlier values or trade times", () => {
    expect(order(rankWithTieRule([row(1, "1000000.00", "1200000", 1), row(2, "1000000.01", "900000", 9)]))).toEqual([
      [2, 1, false],
      [1, 2, false],
    ]);
  });

  it("step 1: equal values go to the higher value after the previous phase", () => {
    expect(order(rankWithTieRule([row(1, "1000000.00", "990000.00", 1), row(2, "1000000.00", "990000.01", 9)]))).toEqual([
      [2, 1, false],
      [1, 2, false],
    ]);
  });

  it("step 2: still equal, the earlier last registered trade ranks higher, not the portfolio number", () => {
    expect(order(rankWithTieRule([row(1, "1000000.00", "990000", 500), row(2, "1000000.00", "990000", 200), row(3, "999999", "1", 1)]))).toEqual([
      [2, 1, false],
      [1, 2, false],
      [3, 3, false],
    ]);
  });

  it("step 3: no trade in the phase, or the same trade time, leaves the teams tied with a shared rank", () => {
    expect(order(rankWithTieRule([row(5, "2000000", null, null), row(1, "1000000", "990000", 100), row(2, "1000000", "990000", null), row(4, "900000", null, null)]))).toEqual([
      [5, 1, false],
      [1, 2, true],
      [2, 2, true],
      [4, 4, false],
    ]);
    expect(order(rankWithTieRule([row(1, "1000000", "990000", 100), row(2, "1000000", "990000", 100), row(3, "1000000", "990000", 50)]))).toEqual([
      [3, 1, false],
      [1, 2, true],
      [2, 2, true],
    ]);
  });

  it("the order recorded by the organisers settles only a tie the rule cannot", () => {
    const rows = [row(1, "1000000", "990000", null), row(2, "1000000", "990000", 300), row(3, "1000000", "980000", 1)];
    expect(order(rankWithTieRule(rows, [2, 1]))).toEqual([
      [2, 1, false],
      [1, 2, false],
      [3, 3, false],
    ]);
    // a recorded order never overrides what the rule decides
    expect(order(rankWithTieRule([row(1, "1000000", "990000", 100), row(2, "1000000", "990000", 200)], [2, 1]))).toEqual([
      [1, 1, false],
      [2, 2, false],
    ]);
    // a decision that does not cover the whole tied group is not used
    expect(order(rankWithTieRule([row(1, "1", null, null), row(2, "1", null, null), row(3, "1", null, null)], [3, 1]))).toEqual([
      [1, 1, true],
      [2, 1, true],
      [3, 1, true],
    ]);
  });
});
