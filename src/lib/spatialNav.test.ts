import { describe, expect, it } from "vitest";
import { computeSpatialMove, flattenVisibleEntries } from "./spatialNav";
import { freshMeta, type Group } from "../model";

function makeGroup(id: string, itemIds: string[]): Group {
  return {
    id,
    rootId: "root",
    title: id,
    meta: freshMeta(),
    items: itemIds.map((itemId) => ({
      id: itemId,
      title: itemId,
      url: `https://${itemId}.test/`,
    })),
  };
}

describe("spatialNav", () => {
  const groups = [
    makeGroup("g0", ["a0", "a1", "a2"]),
    makeGroup("g1", ["b0"]),
    makeGroup("g2", ["c0", "c1"]),
    makeGroup("g3", ["d0", "d1"]),
  ];

  it("moves linearly vertically and switches views horizontally in 1-column mode", () => {
    const folded = new Set<string>();
    const flat = flattenVisibleEntries(groups, folded);
    expect(
      computeSpatialMove({
        groups,
        foldedSet: folded,
        flatEntries: flat,
        activeIndex: 0,
        cols: 1,
        dir: "down",
        steps: 2,
      }),
    ).toEqual({ kind: "item", itemId: "a2" });

    expect(
      computeSpatialMove({
        groups,
        foldedSet: folded,
        flatEntries: flat,
        activeIndex: 1,
        cols: 1,
        dir: "right",
      }),
    ).toEqual({ kind: "switch-view", delta: 1 });
  });

  it("navigates across panes and within columns in multi-column mode", () => {
    const folded = new Set<string>();
    const flat = flattenVisibleEntries(groups, folded);

    // From g0[2] ("a2") right to g1 (clamps to last item "b0")
    expect(
      computeSpatialMove({
        groups,
        foldedSet: folded,
        flatEntries: flat,
        activeIndex: 2,
        cols: 2,
        dir: "right",
      }),
    ).toEqual({ kind: "item", itemId: "b0" });

    // From g0[2] ("a2") down jumps to pane directly below in col 0: g2[0] ("c0")
    expect(
      computeSpatialMove({
        groups,
        foldedSet: folded,
        flatEntries: flat,
        activeIndex: 2,
        cols: 2,
        dir: "down",
      }),
    ).toEqual({ kind: "item", itemId: "c0" });

    // Folded g1 causes right from g0 to fall back to nearest navigable pane in col 1 (g3)
    const foldedG1 = new Set(["g1"]);
    const flatFolded = flattenVisibleEntries(groups, foldedG1);
    expect(
      computeSpatialMove({
        groups,
        foldedSet: foldedG1,
        flatEntries: flatFolded,
        activeIndex: 1,
        cols: 2,
        dir: "right",
      }),
    ).toEqual({ kind: "item", itemId: "d1" });
  });
});
