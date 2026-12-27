import type { Group, Item } from "../model";

export type FlatEntry = {
  group: Group;
  groupIdx: number;
  item: Item;
  itemIdx: number;
};

export function flattenVisibleEntries(
  groups: Group[],
  foldedSet: ReadonlySet<string>,
): FlatEntry[] {
  const entries: FlatEntry[] = [];
  for (let groupIdx = 0; groupIdx < groups.length; groupIdx++) {
    const group = groups[groupIdx];
    if (foldedSet.has(group.id)) continue;
    for (let itemIdx = 0; itemIdx < group.items.length; itemIdx++) {
      entries.push({
        group,
        groupIdx,
        item: group.items[itemIdx],
        itemIdx,
      });
    }
  }
  return entries;
}

export type SpatialMoveResult =
  | { kind: "item"; itemId: string }
  | { kind: "switch-view"; delta: 1 | -1 }
  | null;

export function computeSpatialMove(params: {
  groups: Group[];
  foldedSet: ReadonlySet<string>;
  flatEntries: FlatEntry[];
  activeIndex: number;
  cols: number;
  dir: "left" | "right" | "up" | "down";
  steps?: number;
}): SpatialMoveResult {
  const {
    groups,
    foldedSet,
    flatEntries,
    activeIndex,
    cols,
    dir,
    steps = 1,
  } = params;

  if (!flatEntries.length) return null;
  const curIdx = activeIndex < 0 ? 0 : activeIndex;
  const current = flatEntries[curIdx];

  if (cols <= 1) {
    if (dir === "down") {
      const target = Math.min(flatEntries.length - 1, curIdx + steps);
      return { kind: "item", itemId: flatEntries[target].item.id };
    }
    if (dir === "up") {
      const target = Math.max(0, curIdx - steps);
      return { kind: "item", itemId: flatEntries[target].item.id };
    }
    return { kind: "switch-view", delta: dir === "right" ? 1 : -1 };
  }

  const isNavigable = (gIdx: number) => {
    const g = groups[gIdx];
    return !!g && !foldedSet.has(g.id) && g.items.length > 0;
  };

  const curGroupIdx = current.groupIdx;
  const curRow = Math.floor(curGroupIdx / cols);
  const curCol = curGroupIdx % cols;
  const curItemIdx = current.itemIdx;

  if (dir === "left" || dir === "right") {
    const delta = dir === "right" ? 1 : -1;
    let targetGroupIdx = -1;

    // 1. Prefer pane in the same visual grid row to the left/right
    for (let c = curCol + delta; c >= 0 && c < cols; c += delta) {
      const cand = curRow * cols + c;
      if (isNavigable(cand)) {
        targetGroupIdx = cand;
        break;
      }
    }

    // 2. Fallback: nearest visual row in the adjacent column
    if (targetGroupIdx < 0) {
      const targetCol = curCol + delta;
      if (targetCol >= 0 && targetCol < cols) {
        let bestDist = Infinity;
        for (let gIdx = 0; gIdx < groups.length; gIdx++) {
          if (gIdx % cols === targetCol && isNavigable(gIdx)) {
            const dist = Math.abs(Math.floor(gIdx / cols) - curRow);
            if (dist < bestDist) {
              bestDist = dist;
              targetGroupIdx = gIdx;
            }
          }
        }
      }
    }

    if (targetGroupIdx >= 0) {
      const targetGroup = groups[targetGroupIdx];
      const landIdx = Math.min(curItemIdx, targetGroup.items.length - 1);
      return { kind: "item", itemId: targetGroup.items[landIdx].id };
    }
    return null;
  }

  // Vertical move in multi-column: walk within pane, then jump to pane directly below/above in same column
  let gIdx = curGroupIdx;
  let iIdx = curItemIdx;
  const stepDir = dir === "down" ? 1 : -1;

  for (let s = 0; s < steps; s++) {
    const g = groups[gIdx];
    const nextItem = iIdx + stepDir;
    if (nextItem >= 0 && nextItem < g.items.length) {
      iIdx = nextItem;
      continue;
    }
    let nextPane = -1;
    for (
      let cand = gIdx + stepDir * cols;
      cand >= 0 && cand < groups.length;
      cand += stepDir * cols
    ) {
      if (isNavigable(cand)) {
        nextPane = cand;
        break;
      }
    }
    if (nextPane >= 0) {
      gIdx = nextPane;
      iIdx = stepDir > 0 ? 0 : groups[nextPane].items.length - 1;
    } else {
      break;
    }
  }

  const finalGroup = groups[gIdx];
  if (finalGroup?.items[iIdx]) {
    return { kind: "item", itemId: finalGroup.items[iIdx].id };
  }
  return null;
}
