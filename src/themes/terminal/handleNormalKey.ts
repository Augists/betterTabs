import type { LibraryState } from "../../hooks/useLibrary";
import { isImeComposing } from "../../lib/format";
import type { FlatEntry } from "../../lib/spatialNav";
import { VIEW_ORDER, type InsertCursorMode, type InsertTarget } from "./types";

export type NormalKeyContext = {
  lib: LibraryState;
  showHelp: boolean;
  setShowHelp: (next: boolean) => void;
  insertTarget: InsertTarget;
  visualAnchorId: string | null;
  setVisualAnchorId: (next: string | null) => void;
  pendingKeys: string;
  clearPending: () => void;
  bufferKey: (next: string) => void;
  activeIndex: number;
  flatEntries: FlatEntry[];
  defaultKeep: boolean;
  echo: (text: string, isError?: boolean) => void;
  moveSpatial: (dir: "left" | "right" | "up" | "down", steps?: number) => void;
  moveCursorTo: (idx: number) => void;
  openCmdline: (initial?: string) => void;
  focusTopSearch: () => void;
  enterInsertItem: (
    groupId: string,
    itemId: string,
    title: string,
    locked?: boolean,
    cursor?: InsertCursorMode,
  ) => void;
  enterInsertGroup: (
    groupId: string,
    title: string,
    locked?: boolean,
    cursor?: InsertCursorMode,
  ) => void;
  runBatchItemPatch: (
    patch: {
      starred?: boolean;
      quick?: boolean;
      task?: "todo" | "done" | null;
    },
    label: string,
    useAllVisible?: boolean,
  ) => Promise<void>;
};

export function handleNormalKeyDown(e: KeyboardEvent, ctx: NormalKeyContext) {
  if (isImeComposing(e)) return;

  const {
    lib,
    showHelp,
    setShowHelp,
    insertTarget,
    visualAnchorId,
    setVisualAnchorId,
    pendingKeys,
    clearPending,
    bufferKey,
    activeIndex,
    flatEntries,
    defaultKeep,
    echo,
    moveSpatial,
    moveCursorTo,
    openCmdline,
    focusTopSearch,
    enterInsertItem,
    enterInsertGroup,
    runBatchItemPatch,
  } = ctx;

  if (lib.dialog) return;
  if (lib.openMenuId) {
    if (e.key === "Escape") {
      e.preventDefault();
      lib.setOpenMenuId("");
    }
    return;
  }

  if (showHelp) {
    if (e.key === "Escape" || e.key === "?" || e.key === "q") {
      e.preventDefault();
      setShowHelp(false);
    }
    return;
  }

  const target = e.target as HTMLElement | null;
  const isInput =
    !!target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
  if (isInput || insertTarget) return;

  if (
    e.altKey &&
    !e.ctrlKey &&
    !e.metaKey &&
    ["1", "2", "3"].includes(e.key)
  ) {
    e.preventDefault();
    clearPending();
    const c = Number(e.key) as 1 | 2 | 3;
    void lib.updateSettings({ columns: c });
    echo(`cols=${c}`);
    return;
  }

  if (e.metaKey || e.altKey) return;

  if (e.ctrlKey) {
    if (e.key === "d") {
      e.preventDefault();
      moveSpatial("down", 6);
    } else if (e.key === "u") {
      e.preventDefault();
      moveSpatial("up", 6);
    }
    return;
  }

  const current = activeIndex >= 0 ? flatEntries[activeIndex] : undefined;

  if (e.key === "Escape") {
    clearPending();
    setVisualAnchorId(null);
    lib.setSelected([]);
    if (lib.query) lib.setQuery("");
    return;
  }

  if (e.key === ":") {
    e.preventDefault();
    clearPending();
    openCmdline("");
    return;
  }

  if (e.key === "/") {
    e.preventDefault();
    clearPending();
    focusTopSearch();
    return;
  }

  if (e.key === "?") {
    e.preventDefault();
    clearPending();
    setShowHelp(true);
    return;
  }

  const countMatch = pendingKeys.match(/^(\d+)(.*)$/);
  const countNum = countMatch ? Number(countMatch[1]) : 1;
  const opPrefix = countMatch ? countMatch[2] : pendingKeys;

  if (/^[1-9]$/.test(e.key) && opPrefix === "" && pendingKeys === "") {
    e.preventDefault();
    bufferKey(e.key);
    return;
  }
  if (/^[0-9]$/.test(e.key) && /^\d+$/.test(pendingKeys)) {
    e.preventDefault();
    bufferKey((pendingKeys + e.key).slice(0, 3));
    return;
  }

  if (opPrefix === "g") {
    clearPending();
    if (e.key === "g") {
      e.preventDefault();
      moveCursorTo(countMatch ? countNum - 1 : 0);
      return;
    }
    if (e.key === "r" && current) {
      e.preventDefault();
      enterInsertGroup(
        current.group.id,
        current.group.title,
        current.group.meta.locked,
        "select",
      );
      return;
    }
    if ((e.key === "I" || e.key === "i") && current) {
      e.preventDefault();
      enterInsertGroup(
        current.group.id,
        current.group.title,
        current.group.meta.locked,
        "start",
      );
      return;
    }
    if ((e.key === "A" || e.key === "a") && current) {
      e.preventDefault();
      enterInsertGroup(
        current.group.id,
        current.group.title,
        current.group.meta.locked,
        "end",
      );
      return;
    }
    if (e.key === "t" || e.key === "T") {
      e.preventDefault();
      const curIdx = VIEW_ORDER.indexOf(
        lib.view as (typeof VIEW_ORDER)[number],
      );
      const dir = e.key === "t" ? 1 : -1;
      const nextIdx =
        curIdx < 0
          ? 0
          : (curIdx + dir + VIEW_ORDER.length) % VIEW_ORDER.length;
      lib.switchView(VIEW_ORDER[nextIdx]);
      setVisualAnchorId(null);
    }
    return;
  }

  if (opPrefix === "c") {
    clearPending();
    if ((e.key === "w" || e.key === "c") && current) {
      e.preventDefault();
      enterInsertItem(
        current.group.id,
        current.item.id,
        current.item.title,
        current.group.meta.locked,
        "select",
      );
    }
    return;
  }

  if (opPrefix === "z") {
    clearPending();
    if (e.key === "a" && current) {
      e.preventDefault();
      lib.toggleFold(current.group.id);
    } else if (e.key === "M") {
      e.preventDefault();
      lib.setFolded(lib.groups.map((g) => g.id));
      echo("zM: 已折叠全部");
    } else if (e.key === "R") {
      e.preventDefault();
      lib.setFolded([]);
      echo("zR: 已展开全部");
    }
    return;
  }

  if (opPrefix === "y") {
    clearPending();
    if (e.key === "y") {
      e.preventDefault();
      if (lib.selectionGroups.length > 0) {
        void lib.copyGroups(lib.selectionGroups);
        setVisualAnchorId(null);
      } else if (current) {
        void lib.copyGroups([{ ...current.group, items: [current.item] }]);
      }
    }
    return;
  }

  if (opPrefix === "d") {
    clearPending();
    if (e.key === "d") {
      e.preventDefault();
      if (lib.selected.length > 0) {
        lib.setDialog("delete-selected");
      } else if (
        current &&
        !current.group.meta.locked &&
        !current.group.meta.trashed
      ) {
        lib.setSelected([current.item.id]);
        lib.setDialog("delete-selected");
      } else if (current?.group.meta.locked) {
        echo("锁定分组不可删除，请先解锁", true);
      }
    }
    return;
  }

  switch (e.key) {
    case "g":
    case "z":
    case "y":
    case "d":
    case "c":
      e.preventDefault();
      bufferKey(pendingKeys + e.key);
      return;

    case "i":
    case "I":
      e.preventDefault();
      clearPending();
      if (current) {
        enterInsertItem(
          current.group.id,
          current.item.id,
          current.item.title,
          current.group.meta.locked,
          "start",
        );
      }
      return;

    case "a":
    case "A":
      e.preventDefault();
      clearPending();
      if (current) {
        enterInsertItem(
          current.group.id,
          current.item.id,
          current.item.title,
          current.group.meta.locked,
          "end",
        );
      }
      return;

    case "r":
    case "F2":
      e.preventDefault();
      clearPending();
      if (current) {
        enterInsertItem(
          current.group.id,
          current.item.id,
          current.item.title,
          current.group.meta.locked,
          "select",
        );
      }
      return;

    case "C":
      e.preventDefault();
      clearPending();
      if (current) {
        enterInsertItem(
          current.group.id,
          current.item.id,
          current.item.title,
          current.group.meta.locked,
          "clear",
        );
      }
      return;

    case "R":
      e.preventDefault();
      clearPending();
      if (current) {
        enterInsertGroup(
          current.group.id,
          current.group.title,
          current.group.meta.locked,
          "select",
        );
      }
      return;

    case "j":
    case "ArrowDown":
      e.preventDefault();
      clearPending();
      moveSpatial("down", countNum);
      return;

    case "k":
    case "ArrowUp":
      e.preventDefault();
      clearPending();
      moveSpatial("up", countNum);
      return;

    case "h":
    case "ArrowLeft":
      e.preventDefault();
      clearPending();
      moveSpatial("left");
      return;

    case "l":
    case "ArrowRight":
      e.preventDefault();
      clearPending();
      moveSpatial("right");
      return;

    case "G":
      e.preventDefault();
      clearPending();
      moveCursorTo(countMatch ? countNum - 1 : flatEntries.length - 1);
      return;

    case "]":
    case "}":
    case "J": {
      e.preventDefault();
      clearPending();
      if (!current) return;
      const nextGroupIdx = flatEntries.findIndex(
        (entry, i) => i > activeIndex && entry.group.id !== current.group.id,
      );
      if (nextGroupIdx >= 0) moveCursorTo(nextGroupIdx);
      return;
    }

    case "[":
    case "{":
    case "K": {
      e.preventDefault();
      clearPending();
      if (!current) return;
      const curGroupStart = flatEntries.findIndex(
        (entry) => entry.group.id === current.group.id,
      );
      if (activeIndex > curGroupStart) {
        moveCursorTo(curGroupStart);
      } else if (curGroupStart > 0) {
        const prevGroupId = flatEntries[curGroupStart - 1].group.id;
        const prevStart = flatEntries.findIndex(
          (entry) => entry.group.id === prevGroupId,
        );
        if (prevStart >= 0) moveCursorTo(prevStart);
      }
      return;
    }

    case "v": {
      e.preventDefault();
      clearPending();
      if (!current) return;
      if (visualAnchorId) {
        setVisualAnchorId(null);
        lib.setSelected([]);
      } else {
        setVisualAnchorId(current.item.id);
        lib.setSelected([current.item.id]);
      }
      return;
    }

    case "V": {
      e.preventDefault();
      clearPending();
      if (!current) return;
      setVisualAnchorId(null);
      lib.toggleGroupSelection(current.group.items.map((t) => t.id));
      return;
    }

    case " ":
      e.preventDefault();
      clearPending();
      if (!current) return;
      setVisualAnchorId(null);
      lib.toggleItem(current.item.id);
      return;

    case "Enter": {
      e.preventDefault();
      clearPending();
      if (lib.busy) return;
      const keep = e.shiftKey ? !defaultKeep : defaultKeep;
      if (lib.selected.length > 0 && visualAnchorId) {
        void lib.batch("restore", { keep });
        setVisualAnchorId(null);
      } else if (current) {
        void lib.action(
          {
            type: "restore",
            id: current.group.id,
            ids: [current.item.id],
            keep,
          },
          keep ? "标签已打开（已保留）" : "标签已打开并移除",
        );
      }
      return;
    }

    case "o":
      e.preventDefault();
      clearPending();
      if (lib.busy) return;
      if (lib.selected.length > 0 && visualAnchorId) {
        void lib.batch("restore", { keep: true });
        setVisualAnchorId(null);
      } else if (current) {
        void lib.action(
          {
            type: "restore",
            id: current.group.id,
            ids: [current.item.id],
            keep: true,
          },
          "标签已打开（已保留）",
        );
      }
      return;

    case "p":
      e.preventDefault();
      clearPending();
      if (lib.busy) return;
      if (lib.selected.length > 0 && visualAnchorId) {
        void lib.batch("restore", { keep: false });
        setVisualAnchorId(null);
      } else if (current) {
        void lib.action(
          {
            type: "restore",
            id: current.group.id,
            ids: [current.item.id],
            keep: false,
          },
          "标签已打开并移除",
        );
      }
      return;

    case "O":
      e.preventDefault();
      clearPending();
      if (!current || lib.busy) return;
      void lib.action(
        {
          type: "restore",
          id: current.group.id,
          ids: current.group.items.map((t) => t.id),
          keep: true,
        },
        "整组标签已打开（已保留）",
      );
      return;

    case "P":
      e.preventDefault();
      clearPending();
      if (!current || lib.busy) return;
      void lib.action(
        {
          type: "restore",
          id: current.group.id,
          ids: current.group.items.map((t) => t.id),
          keep: false,
        },
        "整组标签已打开并移除",
      );
      return;

    case "Y":
      e.preventDefault();
      clearPending();
      if (current) void lib.copyGroups([current.group]);
      return;

    case "s":
      e.preventDefault();
      clearPending();
      if (lib.busy) return;
      if (lib.selected.length > 0) {
        void runBatchItemPatch({ starred: true }, "已批量星标");
      } else if (current && !current.group.meta.locked) {
        void lib.patchItem(current.group.id, current.item.url, {
          starred: !current.item.starred,
        });
      }
      return;

    case "S":
      e.preventDefault();
      clearPending();
      if (current && !lib.busy && !current.group.meta.locked) {
        void lib.patchGroup(current.group, {
          starred: !current.group.meta.starred,
        });
      }
      return;

    case "q":
      e.preventDefault();
      clearPending();
      if (lib.busy) return;
      if (lib.selected.length > 0) {
        void runBatchItemPatch({ quick: true }, "已批量加入快捷列表");
      } else if (current && !current.group.meta.locked) {
        void lib.patchItem(current.group.id, current.item.url, {
          quick: !current.item.quick,
        });
      }
      return;

    case "Q":
      e.preventDefault();
      clearPending();
      if (current && !lib.busy && !current.group.meta.locked) {
        void lib.patchGroup(current.group, {
          quick: !current.group.meta.quick,
        });
      }
      return;

    case "t":
      e.preventDefault();
      clearPending();
      if (!current || lib.busy || current.group.meta.locked) return;
      void lib.patchItem(current.group.id, current.item.url, {
        task:
          current.item.task === "todo"
            ? "done"
            : current.item.task === "done"
              ? null
              : "todo",
      });
      return;

    case "x":
      e.preventDefault();
      clearPending();
      if (lib.selected.length > 0) {
        lib.setDialog("delete-selected");
      } else if (
        current &&
        !current.group.meta.locked &&
        !current.group.meta.trashed
      ) {
        lib.setSelected([current.item.id]);
        lib.setDialog("delete-selected");
      }
      return;

    case "n":
      e.preventDefault();
      clearPending();
      if (lib.query) {
        moveCursorTo((activeIndex + 1) % Math.max(1, flatEntries.length));
      } else {
        lib.openCreateGroup();
      }
      return;

    case "N":
      e.preventDefault();
      clearPending();
      if (lib.query && flatEntries.length) {
        moveCursorTo(
          (activeIndex - 1 + flatEntries.length) % flatEntries.length,
        );
      }
      return;
  }
}
