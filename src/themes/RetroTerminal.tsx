import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LibraryState } from "../hooks/useLibrary";
import { GroupMenu } from "../components/GroupMenu";
import { isExtension, request, resetDemoData } from "../demo";
import type { Scope } from "../messages";
import {
  APP_VERSION,
  NATIVE_COLOR_HEX,
  VIEW_TITLES,
  browserName,
  formatGroupTime,
  getHost,
  getSyncLabel,
  isFirefox,
} from "../lib/format";
import {
  TERMINAL_SCHEMES,
  VIM_COMMANDS,
  getCommandCompletions,
  parseVimCommand,
  type TerminalScheme,
} from "../lib/vimCommands";

const VIEW_ORDER = ["all", "starred", "tasks", "trash"] as const;

type InsertCursorMode = "start" | "end" | "select" | "clear";

type InsertTarget =
  | {
      kind: "item";
      groupId: string;
      itemId: string;
      original: string;
      cursor: InsertCursorMode;
    }
  | {
      kind: "group";
      groupId: string;
      original: string;
      cursor: InsertCursorMode;
    }
  | null;

export function RetroTerminal({
  lib,
  scheme,
  onSchemeChange,
  onThemeModeChange,
}: {
  lib: LibraryState;
  scheme: TerminalScheme;
  onSchemeChange: (next: TerminalScheme) => void;
  onThemeModeChange: (mode: "light" | "dark" | "system") => void;
}) {
  const sync = getSyncLabel(lib.data.demo, lib.data.roots);
  const currentTitle = VIEW_TITLES[lib.view] || lib.view.slice(7);
  const cols = lib.data.settings.columns;

  const [cursorId, setCursorId] = useState<string | null>(null);
  const [visualAnchorId, setVisualAnchorId] = useState<string | null>(null);
  const [insertTarget, setInsertTarget] = useState<InsertTarget>(null);
  const [insertDraft, setInsertDraft] = useState("");
  const [cmdlineOpen, setCmdlineOpen] = useState(false);
  const [cmdlineValue, setCmdlineValue] = useState("");
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [completionIdx, setCompletionIdx] = useState(-1);
  const [echoMsg, setEchoMsg] = useState<{
    text: string;
    isError?: boolean;
  } | null>(null);
  const [pendingKeys, setPendingKeys] = useState("");
  const [showHelp, setShowHelp] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);

  const cmdInputRef = useRef<HTMLInputElement>(null);
  const insertInputRef = useRef<HTMLInputElement>(null);
  const insertCancellingRef = useRef(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const echo = useCallback((text: string, isError = false) => {
    setEchoMsg({ text, isError });
  }, []);

  useEffect(() => {
    if (lib.notice) setEchoMsg({ text: lib.notice, isError: false });
  }, [lib.notice]);

  useEffect(() => {
    if (lib.failure) setEchoMsg({ text: lib.failure, isError: true });
  }, [lib.failure]);

  const flatEntries = useMemo(
    () =>
      lib.groups.flatMap((g, groupIdx) =>
        lib.folded.includes(g.id)
          ? []
          : g.items.map((item, itemIdx) => ({
              group: g,
              groupIdx,
              item,
              itemIdx,
            })),
      ),
    [lib.groups, lib.folded],
  );

  useEffect(() => {
    if (!flatEntries.length) {
      setCursorId(null);
      return;
    }
    if (!cursorId || !flatEntries.some((e) => e.item.id === cursorId)) {
      setCursorId(flatEntries[0].item.id);
    }
  }, [flatEntries, cursorId]);

  const activeIndex = useMemo(
    () => flatEntries.findIndex((e) => e.item.id === cursorId),
    [flatEntries, cursorId],
  );

  const getEffectiveCols = useCallback(() => {
    if (gridRef.current) {
      const template = getComputedStyle(gridRef.current).gridTemplateColumns;
      if (template && template !== "none") {
        const count = template.trim().split(/\s+/).length;
        if (count >= 1) return count;
      }
    }
    return cols;
  }, [cols]);

  const moveCursorById = useCallback(
    (nextId: string) => {
      setCursorId(nextId);
      if (visualAnchorId) {
        const anchorIdx = flatEntries.findIndex(
          (e) => e.item.id === visualAnchorId,
        );
        const nextIdx = flatEntries.findIndex((e) => e.item.id === nextId);
        if (anchorIdx >= 0 && nextIdx >= 0) {
          const [start, end] =
            anchorIdx <= nextIdx ? [anchorIdx, nextIdx] : [nextIdx, anchorIdx];
          lib.setSelected(
            flatEntries.slice(start, end + 1).map((e) => e.item.id),
          );
        }
      }
      document
        .querySelector(`[data-tui-row="${nextId}"]`)
        ?.scrollIntoView({ block: "nearest" });
    },
    [flatEntries, lib, visualAnchorId],
  );

  const moveCursorTo = useCallback(
    (idx: number) => {
      if (!flatEntries.length) return;
      const clamped = Math.max(0, Math.min(flatEntries.length - 1, idx));
      moveCursorById(flatEntries[clamped].item.id);
    },
    [flatEntries, moveCursorById],
  );

  // Spatial 2D cursor navigation for multi-column panes
  const moveSpatial = useCallback(
    (dir: "left" | "right" | "up" | "down", steps = 1) => {
      if (!flatEntries.length) return;
      const curIdx = activeIndex < 0 ? 0 : activeIndex;
      const current = flatEntries[curIdx];
      const C = getEffectiveCols();

      // Single-column linear movement
      if (C <= 1) {
        if (dir === "down") {
          moveCursorTo(curIdx + steps);
        } else if (dir === "up") {
          moveCursorTo(curIdx - steps);
        } else {
          const vIdx = VIEW_ORDER.indexOf(
            lib.view as (typeof VIEW_ORDER)[number],
          );
          const delta = dir === "right" ? 1 : -1;
          const nextIdx =
            vIdx < 0 ? 0 : (vIdx + delta + VIEW_ORDER.length) % VIEW_ORDER.length;
          lib.switchView(VIEW_ORDER[nextIdx]);
          setVisualAnchorId(null);
        }
        return;
      }

      const isNavigable = (gIdx: number) => {
        const g = lib.groups[gIdx];
        return !!g && !lib.folded.includes(g.id) && g.items.length > 0;
      };

      const curGroupIdx = current.groupIdx;
      const curRow = Math.floor(curGroupIdx / C);
      const curCol = curGroupIdx % C;
      const curItemIdx = current.itemIdx;

      if (dir === "left" || dir === "right") {
        const delta = dir === "right" ? 1 : -1;
        let targetGroupIdx = -1;

        // 1. Prefer pane in the same visual grid row to the left/right
        for (let c = curCol + delta; c >= 0 && c < C; c += delta) {
          const cand = curRow * C + c;
          if (isNavigable(cand)) {
            targetGroupIdx = cand;
            break;
          }
        }

        // 2. Fallback: nearest visual row in the adjacent column
        if (targetGroupIdx < 0) {
          const targetCol = curCol + delta;
          if (targetCol >= 0 && targetCol < C) {
            let bestDist = Infinity;
            for (let gIdx = 0; gIdx < lib.groups.length; gIdx++) {
              if (gIdx % C === targetCol && isNavigable(gIdx)) {
                const dist = Math.abs(Math.floor(gIdx / C) - curRow);
                if (dist < bestDist) {
                  bestDist = dist;
                  targetGroupIdx = gIdx;
                }
              }
            }
          }
        }

        if (targetGroupIdx >= 0) {
          const targetGroup = lib.groups[targetGroupIdx];
          const landIdx = Math.min(curItemIdx, targetGroup.items.length - 1);
          moveCursorById(targetGroup.items[landIdx].id);
        }
        return;
      }

      // Vertical move in multi-column: walk within pane, then jump to pane directly below/above in same column
      let gIdx = curGroupIdx;
      let iIdx = curItemIdx;
      const stepDir = dir === "down" ? 1 : -1;

      for (let s = 0; s < steps; s++) {
        const g = lib.groups[gIdx];
        const nextItem = iIdx + stepDir;
        if (nextItem >= 0 && nextItem < g.items.length) {
          iIdx = nextItem;
          continue;
        }
        // Look for next/prev navigable pane in the same column
        let nextPane = -1;
        for (
          let cand = gIdx + stepDir * C;
          cand >= 0 && cand < lib.groups.length;
          cand += stepDir * C
        ) {
          if (isNavigable(cand)) {
            nextPane = cand;
            break;
          }
        }
        if (nextPane >= 0) {
          gIdx = nextPane;
          iIdx = stepDir > 0 ? 0 : lib.groups[nextPane].items.length - 1;
        } else {
          break;
        }
      }

      const finalGroup = lib.groups[gIdx];
      if (finalGroup?.items[iIdx]) {
        moveCursorById(finalGroup.items[iIdx].id);
      }
    },
    [
      activeIndex,
      flatEntries,
      getEffectiveCols,
      lib,
      moveCursorById,
      moveCursorTo,
    ],
  );

  // INSERT mode helpers (inline rename of tab item or group title with explicit cursor placement)
  const focusInsertWithMode = useCallback(
    (cursor: InsertCursorMode, initialText: string) => {
      requestAnimationFrame(() => {
        const el = insertInputRef.current;
        if (!el) return;
        el.focus();
        if (cursor === "start") {
          el.setSelectionRange(0, 0);
        } else if (cursor === "end") {
          const end = initialText.length;
          el.setSelectionRange(end, end);
        } else if (cursor === "select") {
          el.select();
        } else if (cursor === "clear") {
          el.setSelectionRange(0, 0);
        }
      });
    },
    [],
  );

  const enterInsertItem = useCallback(
    (
      groupId: string,
      itemId: string,
      title: string,
      locked?: boolean,
      cursor: InsertCursorMode = "select",
    ) => {
      if (locked) {
        echo("锁定分组不允许修改标签名称，请先解锁", true);
        return;
      }
      insertCancellingRef.current = false;
      setCmdlineOpen(false);
      setShowHelp(false);
      setVisualAnchorId(null);
      setInsertTarget({
        kind: "item",
        groupId,
        itemId,
        original: title,
        cursor,
      });
      const nextDraft = cursor === "clear" ? "" : title;
      setInsertDraft(nextDraft);
      focusInsertWithMode(cursor, nextDraft);
    },
    [echo, focusInsertWithMode],
  );

  const enterInsertGroup = useCallback(
    (
      groupId: string,
      title: string,
      locked?: boolean,
      cursor: InsertCursorMode = "select",
    ) => {
      if (locked) {
        echo("锁定分组不允许重命名，请先解锁", true);
        return;
      }
      insertCancellingRef.current = false;
      setCmdlineOpen(false);
      setShowHelp(false);
      setVisualAnchorId(null);
      setInsertTarget({
        kind: "group",
        groupId,
        original: title,
        cursor,
      });
      const nextDraft = cursor === "clear" ? "" : title;
      setInsertDraft(nextDraft);
      focusInsertWithMode(cursor, nextDraft);
    },
    [echo, focusInsertWithMode],
  );

  const cancelInsert = useCallback(() => {
    insertCancellingRef.current = true;
    setInsertTarget(null);
    setInsertDraft("");
  }, []);

  const commitInsert = useCallback(async () => {
    if (insertCancellingRef.current) {
      insertCancellingRef.current = false;
      return;
    }
    const target = insertTarget;
    if (!target) return;
    const trimmed = insertDraft.trim();
    setInsertTarget(null);
    setInsertDraft("");
    if (!trimmed || trimmed === target.original) return;
    if (target.kind === "item") {
      await lib.renameItem(target.groupId, target.itemId, trimmed);
    } else {
      await lib.renameGroup(target.groupId, trimmed);
    }
  }, [insertDraft, insertTarget, lib]);

  const focusTopSearch = useCallback(() => {
    setShowHelp(false);
    setCmdlineOpen(false);
    setInsertTarget(null);
    requestAnimationFrame(() => {
      lib.searchRef.current?.focus();
      lib.searchRef.current?.select();
    });
  }, [lib.searchRef]);

  const applyScheme = useCallback(
    (next: TerminalScheme) => {
      onSchemeChange(next);
      echo(`colorscheme ${next}`);
    },
    [echo, onSchemeChange],
  );

  const cycleScheme = useCallback(() => {
    const idx = TERMINAL_SCHEMES.findIndex((s) => s.id === scheme);
    const next = TERMINAL_SCHEMES[(idx + 1) % TERMINAL_SCHEMES.length].id;
    applyScheme(next);
  }, [applyScheme, scheme]);

  const openCmdline = useCallback((initial = "") => {
    setShowHelp(false);
    setInsertTarget(null);
    setCmdlineOpen(true);
    setCmdlineValue(initial);
    setCompletionIdx(-1);
    setHistoryIdx(-1);
    requestAnimationFrame(() => {
      cmdInputRef.current?.focus();
    });
  }, []);

  const closeCmdline = useCallback(() => {
    setCmdlineOpen(false);
    setCmdlineValue("");
    setCompletionIdx(-1);
    setHistoryIdx(-1);
    cmdInputRef.current?.blur();
  }, []);

  const completions = useMemo(() => {
    if (!cmdlineOpen) return [];
    return getCommandCompletions(
      cmdlineValue,
      lib.folders,
      lib.live.filter((g) => !g.meta.locked).map((g) => g.title),
    );
  }, [cmdlineOpen, cmdlineValue, lib.folders, lib.live]);

  const runBatchItemPatch = useCallback(
    async (
      patch: {
        starred?: boolean;
        quick?: boolean;
        task?: "todo" | "done" | null;
      },
      label: string,
      useAllVisible = false,
    ) => {
      const targetGroups =
        useAllVisible || !lib.selectionGroups.length
          ? lib.groups
          : lib.selectionGroups;
      const targets = targetGroups.flatMap((g) =>
        g.meta.locked ? [] : g.items.map((t) => ({ groupId: g.id, url: t.url })),
      );
      if (!targets.length) {
        echo("没有可修改的未锁定条目", true);
        return;
      }
      await lib.run(async () => {
        for (const item of targets) {
          await request({
            type: "item",
            id: item.groupId,
            url: item.url,
            patch,
          });
        }
      }, `${label}（${targets.length} 项）`);
      setVisualAnchorId(null);
    },
    [echo, lib],
  );

  const returnToPreviousTab = useCallback(async () => {
    try {
      const res = await request<{ switched?: boolean; demo?: boolean }>({
        type: "return-tab",
      });
      if (res?.demo) {
        echo("演示模式无其他标签页；扩展中 :w / :q / :back 将直接切回上一个焦点标签");
      } else if (!res?.switched) {
        echo("当前没有其他可切回的浏览器标签页");
      }
    } catch (err) {
      echo(String(err).replace(/^Error: /, ""), true);
    }
  }, [echo]);

  const executeCommand = useCallback(
    async (rawInput: string) => {
      const parsed = parseVimCommand(rawInput);
      closeCmdline();
      if (!parsed) return;

      setCmdHistory((prev) =>
        prev[0] === rawInput.trim()
          ? prev
          : [rawInput.trim(), ...prev].slice(0, 40),
      );

      const { cmd, args, argText, rangeAll, bang } = parsed;
      const useAll = rangeAll || args[0]?.toLowerCase() === "all";
      const current = activeIndex >= 0 ? flatEntries[activeIndex] : undefined;

      switch (cmd) {
        case "back":
          await returnToPreviousTab();
          return;
        case "colorscheme": {
          if (!args[0]) {
            cycleScheme();
            return;
          }
          const target = args[0].toLowerCase();
          const matched = TERMINAL_SCHEMES.find(
            (s) => s.id === target || s.id.startsWith(target),
          );
          if (!matched) {
            echo(
              `未知配色 "${args[0]}"，可选：${TERMINAL_SCHEMES.map((s) => s.id).join(" | ")}`,
              true,
            );
            return;
          }
          applyScheme(matched.id);
          return;
        }

        case "theme": {
          const val = (args[0] || "").toLowerCase();
          if (val === "light" || val === "dark" || val === "system") {
            onThemeModeChange(val);
            echo(`theme=${val}`);
          } else {
            const next =
              lib.data.settings.theme === "dark" ? "light" : "dark";
            onThemeModeChange(next);
            echo(`theme=${next}`);
          }
          return;
        }

        case "cols": {
          const n = Number(args[0]);
          if (n === 1 || n === 2 || n === 3) {
            void lib.updateSettings({ columns: n });
            echo(`cols=${n}`);
          } else {
            echo("用法：:cols 1 | 2 | 3", true);
          }
          return;
        }

        case "vsplit": {
          const next = Math.min(3, cols + 1) as 1 | 2 | 3;
          void lib.updateSettings({ columns: next });
          echo(`vsplit -> ${next} 栏`);
          return;
        }

        case "only": {
          void lib.updateSettings({ columns: 1 });
          echo("only -> 单栏");
          return;
        }

        case "view": {
          const target = (args[0] || "all").toLowerCase();
          if (VIEW_ORDER.includes(target as (typeof VIEW_ORDER)[number])) {
            lib.switchView(target);
            setVisualAnchorId(null);
            echo(`view -> ${VIEW_TITLES[target]}`);
          } else {
            echo("可选视图：all | starred | tasks | trash", true);
          }
          return;
        }

        case "cd": {
          if (
            !argText ||
            argText === "/" ||
            argText === "~" ||
            argText === "."
          ) {
            lib.switchView("all");
            setVisualAnchorId(null);
            echo("cd ~/BetterTab");
            return;
          }
          const matched = lib.folders.find(
            (f) =>
              f === argText ||
              f.toLowerCase().includes(argText.toLowerCase()),
          );
          if (!matched) {
            echo(`未找到分类 "${argText}"`, true);
            return;
          }
          lib.switchView(`folder:${matched}`);
          setVisualAnchorId(null);
          echo(`cd ~/BetterTab/${matched}`);
          return;
        }

        case "select": {
          const sub = (args[0] || "all").toLowerCase();
          if (sub === "none" || sub === "clear") {
            lib.setSelected([]);
            setVisualAnchorId(null);
            echo("已清空选择");
          } else if (sub === "group" && current) {
            lib.setSelected(current.group.items.map((t) => t.id));
            setVisualAnchorId(null);
            echo(`已选中整组「${current.group.title}」`);
          } else {
            const allIds = lib.groups.flatMap((g) => g.items.map((t) => t.id));
            lib.setSelected(allIds);
            setVisualAnchorId(null);
            echo(`已全选 ${allIds.length} 项`);
          }
          return;
        }

        case "rename": {
          if (!current) {
            echo("当前没有选中标签", true);
            return;
          }
          if (!argText) {
            enterInsertItem(
              current.group.id,
              current.item.id,
              current.item.title,
              current.group.meta.locked,
            );
            return;
          }
          await lib.renameItem(current.group.id, current.item.id, argText);
          return;
        }

        case "open":
        case "pop": {
          const keep = cmd === "pop" ? false : !bang;
          if (useAll) {
            if (!lib.groups.length) return;
            await lib.run(
              async () => {
                for (const g of lib.groups) {
                  if (g.items.length) {
                    await request({
                      type: "restore",
                      id: g.id,
                      ids: g.items.map((t) => t.id),
                      keep,
                    });
                  }
                }
              },
              keep ? "当前视图全部标签已打开（已保留）" : "当前视图全部标签已打开并移除",
            );
            return;
          }
          if (lib.selected.length > 0) {
            await lib.batch("restore", { keep });
            setVisualAnchorId(null);
          } else if (current) {
            await lib.action(
              {
                type: "restore",
                id: current.group.id,
                ids: [current.item.id],
                keep,
              },
              keep ? "标签已打开（已保留）" : "标签已打开并移除",
            );
          } else {
            echo("没有可打开的条目", true);
          }
          return;
        }

        case "yank": {
          if (useAll) {
            await lib.copyGroups(lib.groups);
            return;
          }
          if (lib.selectionGroups.length > 0) {
            await lib.copyGroups(lib.selectionGroups);
            setVisualAnchorId(null);
          } else if (current) {
            await lib.copyGroups([
              { ...current.group, items: [current.item] },
            ]);
          } else {
            echo("没有可复制的条目", true);
          }
          return;
        }

        case "star": {
          const off = args[0]?.toLowerCase() === "off";
          if (!useAll && !lib.selected.length && current) {
            if (current.group.meta.locked) {
              echo("当前分组已锁定", true);
              return;
            }
            await lib.patchItem(current.group.id, current.item.url, {
              starred: !off,
            });
            return;
          }
          await runBatchItemPatch(
            { starred: !off },
            off ? "已批量取消星标" : "已批量星标",
            useAll,
          );
          return;
        }

        case "todo":
        case "done": {
          const task = cmd as "todo" | "done";
          if (!useAll && !lib.selected.length && current) {
            if (current.group.meta.locked) {
              echo("当前分组已锁定", true);
              return;
            }
            await lib.patchItem(current.group.id, current.item.url, { task });
            return;
          }
          await runBatchItemPatch(
            { task },
            task === "todo" ? "已批量标记待办" : "已批量标记完成",
            useAll,
          );
          return;
        }

        case "move": {
          if (!lib.selected.length && current) {
            lib.setSelected([current.item.id]);
          }
          const selGroups = lib.selectionGroups.length
            ? lib.selectionGroups
            : current
              ? [{ ...current.group, items: [current.item] }]
              : [];
          if (!selGroups.length) {
            echo("请先选中条目再移动", true);
            return;
          }
          if (!argText) {
            lib.setDestination("");
            lib.setDialog("move");
            return;
          }
          const destGroup = lib.live.find(
            (g) =>
              !g.meta.locked &&
              (g.title === argText ||
                g.title.toLowerCase().includes(argText.toLowerCase())),
          );
          if (!destGroup) {
            echo(`未找到可写入的目标分组 "${argText}"`, true);
            return;
          }
          if (selGroups.some((g) => g.meta.locked)) {
            echo("选中条目包含锁定分组，请先解锁", true);
            return;
          }
          await lib.run(async () => {
            for (const g of selGroups) {
              await request({
                type: "move",
                from: g.id,
                to: destGroup.id,
                ids: g.items.map((t) => t.id),
              });
            }
          }, `已移动至「${destGroup.title}」`);
          lib.setSelected([]);
          setVisualAnchorId(null);
          return;
        }

        case "trash": {
          if (!lib.selected.length) {
            if (!current) {
              echo("没有可删除的条目", true);
              return;
            }
            if (current.group.meta.locked) {
              echo("锁定分组不允许删除，请先解锁", true);
              return;
            }
            lib.setSelected([current.item.id]);
          }
          lib.setDialog("delete-selected");
          return;
        }

        case "archive": {
          const validScopes: Scope[] = [
            "window",
            "all",
            "others",
            "left",
            "right",
            "current",
            "selected",
          ];
          const scope = (args[0] || "window").toLowerCase() as Scope;
          if (!validScopes.includes(scope)) {
            echo(`无效归档范围：${scope}`, true);
            return;
          }
          await lib.action({ type: "archive", scope }, "标签已归档");
          return;
        }

        case "new": {
          if (argText) {
            await lib.action(
              { type: "create", title: argText },
              `已创建分组「${argText}」`,
            );
          } else {
            lib.openCreateGroup();
          }
          return;
        }

        case "fold":
          lib.setFolded(lib.groups.map((g) => g.id));
          echo("已折叠全部面板");
          return;

        case "unfold":
          lib.setFolded([]);
          echo("已展开全部面板");
          return;

        case "noh":
          lib.setQuery("");
          lib.setSelected([]);
          setVisualAnchorId(null);
          echo("已清空过滤与选择");
          return;

        case "import":
          lib.setImportText("");
          lib.setDialog("import");
          return;

        case "export":
          lib.setDialog("export");
          return;

        case "sync":
          lib.setDialog("sync");
          return;

        case "bookmarks":
          if (isFirefox) lib.setDialog("sync");
          else void lib.action({ type: "bookmarks" }, "");
          return;

        case "settings": {
          const opt = argText.toLowerCase();
          if (opt === "bg=dark" || opt === "background=dark") {
            onThemeModeChange("dark");
            echo("set background=dark");
            return;
          }
          if (opt === "bg=light" || opt === "background=light") {
            onThemeModeChange("light");
            echo("set background=light");
            return;
          }
          lib.setDialog("settings");
          return;
        }

        case "reset-demo": {
          if (isExtension) {
            echo("仅在演示预览模式下支持重置演示数据", true);
            return;
          }
          resetDemoData();
          await lib.action({ type: "snapshot" }, "已重置演示数据");
          return;
        }

        case "diag":
          lib.setDialog("diagnostics");
          return;

        case "help":
          setShowHelp((v) => !v);
          return;

        default:
          echo(`E492: 未知命令 :${cmd}（输入 :help 查看全部指令）`, true);
      }
    },
    [
      activeIndex,
      applyScheme,
      closeCmdline,
      cols,
      cycleScheme,
      echo,
      enterInsertItem,
      flatEntries,
      lib,
      onThemeModeChange,
      returnToPreviousTab,
      runBatchItemPatch,
    ],
  );

  // Full Vim keybinding state machine (NORMAL & VISUAL modes)
  useEffect(() => {
    const clearPending = () => {
      setPendingKeys("");
      if (pendingTimerRef.current) {
        clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
      }
    };

    const bufferKey = (next: string) => {
      setPendingKeys(next);
      if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = setTimeout(() => setPendingKeys(""), 1200);
    };

    const onKeyDown = (e: KeyboardEvent) => {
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

      // If INSERT mode, cmdline, or search input is focused, let the input own keys
      const target = e.target as HTMLElement | null;
      const isInput =
        !!target &&
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
      if (isInput || insertTarget) return;

      // Alt+1 / Alt+2 / Alt+3 quick column switching
      if (e.altKey && !e.ctrlKey && !e.metaKey && ["1", "2", "3"].includes(e.key)) {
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

      // `/` jumps directly into the top prompt search input!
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

      // 2-key sequences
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
          return;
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

        // INSERT mode with genuine Vim cursor semantics:
        // i / I -> insert at START of tab title
        // a / A -> append at END of tab title
        // r / F2 / cc / cw -> rename entire tab title (select all)
        // C -> clear tab title and type fresh
        // R / gr -> rename entire group title (gI / gA for group start/end)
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
          const keep = !e.shiftKey;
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
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [
    activeIndex,
    echo,
    enterInsertGroup,
    enterInsertItem,
    flatEntries,
    focusTopSearch,
    insertTarget,
    lib,
    moveCursorTo,
    moveSpatial,
    openCmdline,
    pendingKeys,
    runBatchItemPatch,
    showHelp,
    visualAnchorId,
  ]);

  const handleCmdlineKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeCmdline();
      return;
    }

    if (e.key === "Tab") {
      e.preventDefault();
      if (!completions.length) return;
      const next = e.shiftKey
        ? (completionIdx - 1 + completions.length) % completions.length
        : (completionIdx + 1) % completions.length;
      setCompletionIdx(next);
      setCmdlineValue(completions[next].insert);
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!cmdHistory.length) return;
      const next = Math.min(cmdHistory.length - 1, historyIdx + 1);
      setHistoryIdx(next);
      setCmdlineValue(cmdHistory[next].replace(/^:/, ""));
      setCompletionIdx(-1);
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (historyIdx <= 0) {
        setHistoryIdx(-1);
        setCmdlineValue("");
      } else {
        const next = historyIdx - 1;
        setHistoryIdx(next);
        setCmdlineValue(cmdHistory[next].replace(/^:/, ""));
      }
      setCompletionIdx(-1);
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      void executeCommand(cmdlineValue);
    }
  };

  const views = [
    { id: "all", label: "全部", count: lib.counts.all },
    { id: "starred", label: "星标", count: lib.counts.starred },
    { id: "tasks", label: "待办", count: lib.counts.tasks },
    { id: "trash", label: "回收站", count: lib.counts.trash },
  ];

  const mode = insertTarget
    ? "INSERT"
    : cmdlineOpen
      ? "COMMAND"
      : searchFocused
        ? "SEARCH"
        : visualAnchorId
          ? "V-LINE"
          : lib.selected.length > 0
            ? "VISUAL"
            : "NORMAL";

  const pathLabel = lib.view.startsWith("folder:")
    ? `~/BetterTab/${lib.view.slice(7)}`
    : `~/BetterTab/${lib.view}`;

  const percent =
    flatEntries.length > 0 && activeIndex >= 0
      ? Math.round(((activeIndex + 1) / flatEntries.length) * 100)
      : 0;

  return (
    <div className={`theme-terminal ${lib.isPopup ? "is-popup" : ""}`}>
      {/* Top tmux / zellij tabline */}
      <header className="tui-topbar">
        <div className="tui-tb-left">
          <button
            type="button"
            className="tui-badge-brand"
            onClick={() => lib.switchView("all")}
          >
            QIQIAN
          </button>
          <nav className="tui-win-list" aria-label="视图切换">
            {views.map((v, idx) => (
              <button
                key={v.id}
                type="button"
                className={`tui-win-tab ${lib.view === v.id ? "active" : ""}`}
                onClick={() => {
                  lib.switchView(v.id);
                  setVisualAnchorId(null);
                }}
              >
                <span className="tui-win-idx">{idx}</span>
                <span>{v.label}</span>
                <span className="tui-win-cnt">{v.count}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="tui-tb-right">
          <div
            className="tui-pane-switch"
            role="group"
            aria-label="分栏布局"
            title="分栏数（Alt+1/2/3 或 :cols 1|2|3）"
          >
            <span className="tui-dim">分栏</span>
            {([1, 2, 3] as const).map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={cols === c}
                title={`切换为 ${c} 栏 (Alt+${c} 或 :cols ${c})`}
                onClick={() => void lib.updateSettings({ columns: c })}
              >
                {c}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="tui-top-cmd"
            onClick={lib.toggleFoldAll}
            title="折叠/展开全部 (zM / zR)"
          >
            <em>z</em>:{lib.folded.length ? "unfold" : "fold"}
          </button>
          <button
            type="button"
            className="tui-top-cmd"
            onClick={() => {
              lib.setImportText("");
              lib.setDialog("import");
            }}
            title="导入 (:import)"
          >
            :import
          </button>
          <button
            type="button"
            className="tui-top-cmd"
            onClick={() => lib.setDialog("export")}
            title="导出 (:export)"
          >
            :export
          </button>
          <button
            type="button"
            className="tui-top-cmd"
            onClick={() => lib.setDialog("settings")}
            title="设置 (:set)"
          >
            :set
          </button>
          {lib.isPopup && (
            <button
              type="button"
              className="tui-top-cmd"
              onClick={() => void lib.action({ type: "library" }, "")}
            >
              :full
            </button>
          )}
          <button
            type="button"
            className="tui-archive-cmd"
            disabled={lib.busy}
            title="释放焦点，切回上一个浏览器标签页 (:w / :q / :back)"
            onClick={() => void returnToPreviousTab()}
          >
            <em>:q</em> 返回上页
          </button>
        </div>
      </header>

      {/* Top Shell Prompt Search (focused directly by `/`) + Directory Filter */}
      <div
        className={`tui-prompt-strip ${searchFocused ? "is-searching" : ""}`}
      >
        <div className="tui-prompt-box">
          <span className="tui-prompt-user">qiqian</span>
          <span className="tui-prompt-at">@</span>
          <span className="tui-prompt-host">{browserName.toLowerCase()}</span>
          <span className="tui-prompt-path">{pathLabel}</span>
          <span className="tui-prompt-sym">{searchFocused ? "/" : "❯"}</span>
          <input
            ref={lib.searchRef}
            aria-label="搜索标签"
            placeholder="按 / 在此搜索标题、URL 或备注… (Enter 锁定 · Esc 清空)"
            value={lib.query}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            onChange={(e) => {
              lib.setQuery(e.target.value);
              lib.setSelected([]);
              setVisualAnchorId(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                lib.searchRef.current?.blur();
              } else if (e.key === "Escape") {
                e.preventDefault();
                lib.setQuery("");
                lib.searchRef.current?.blur();
              }
            }}
          />
          {lib.query ? (
            <button
              type="button"
              className="tui-clear-btn"
              onClick={() => lib.setQuery("")}
            >
              [:noh]
            </button>
          ) : (
            <span className="tui-cursor-blink" aria-hidden="true">
              █
            </span>
          )}
        </div>

        <div className="tui-dirs" role="navigation" aria-label="目录过滤">
          <button
            type="button"
            className={
              !lib.view.startsWith("folder:") && lib.view !== "trash"
                ? "active"
                : ""
            }
            onClick={() => {
              lib.switchView("all");
              setVisualAnchorId(null);
            }}
          >
            ./
          </button>
          {lib.folders.map((f) => (
            <button
              key={f}
              type="button"
              className={lib.view === `folder:${f}` ? "active" : ""}
              onClick={() => {
                lib.switchView(`folder:${f}`);
                setVisualAnchorId(null);
              }}
            >
              {f}/
              <span>{lib.live.filter((g) => g.meta.folder === f).length}</span>
            </button>
          ))}
          <button
            type="button"
            className="tui-dir-new"
            title="新建分组 (:new)"
            onClick={lib.openCreateGroup}
          >
            +mkdir
          </button>
        </div>
      </div>

      {/* Main workspace with multi-column bordered TUI panes */}
      <main className="tui-workspace">
        {(lib.failure || lib.data.lastError) && (
          <div className="tui-err-box" role="alert">
            <span className="tui-err-tag">ERR</span>
            <span>{lib.failure || lib.data.lastError}</span>
            <button
              type="button"
              onClick={() => {
                lib.setFailure("");
                if (lib.data.lastError)
                  void lib.action({ type: "clear-error" }, "");
              }}
            >
              [dismiss]
            </button>
          </div>
        )}

        <div
          ref={gridRef}
          className={`tui-panes cols-${cols}`}
          aria-busy={lib.loading || lib.busy}
        >
          {lib.loading ? (
            <div className="tui-empty-box">
              <span>loading bookmark tree…</span>
            </div>
          ) : lib.groups.length === 0 ? (
            <div className="tui-empty-box">
              <div>
                <strong>-- 0 entries in {currentTitle} --</strong>
              </div>
              <p>
                {lib.query
                  ? `未找到匹配 "${lib.query}" 的条目，按 Esc 或输入 :noh 清空过滤。`
                  : "输入 :archive 归档当前窗口，或输入 :import 导入数据。"}
              </p>
            </div>
          ) : (
            lib.groups.map((g, gIdx) => {
              const collapsed = lib.folded.includes(g.id);
              const ids = g.items.map((t) => t.id);
              const full = lib.getFullGroup(g.id)!;
              const allSelected =
                ids.length > 0 && ids.every((id) => lib.selected.includes(id));
              const hasActiveRow = g.items.some((t) => t.id === cursorId);
              const isEditingGroup =
                insertTarget?.kind === "group" && insertTarget.groupId === g.id;
              const isMerge =
                lib.dragTarget?.kind === "group-merge" &&
                lib.dragTarget.groupId === g.id;
              const isReorder =
                lib.dragTarget?.kind === "group-reorder" &&
                lib.dragTarget.groupId === g.id;

              return (
                <section
                  key={g.id}
                  className={`tui-pane ${collapsed ? "is-collapsed" : ""} ${hasActiveRow || isEditingGroup ? "is-focused" : ""} ${isMerge ? "is-drop-merge" : ""} ${isReorder ? "is-drop-reorder" : ""}`}
                >
                  <header
                    className="tui-pane-border-top"
                    onDragOver={(e) => {
                      e.preventDefault();
                      lib.setDragTarget({
                        kind: "group-merge",
                        groupId: g.id,
                      });
                    }}
                    onDragLeave={() => lib.setDragTarget(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      void lib.dropOn(full);
                    }}
                  >
                    <div className="tui-border-title">
                      <button
                        type="button"
                        className="tui-drag-num"
                        title="拖动序号排序，或拖到其他面板标题合并"
                        aria-label={`拖动分组 ${g.title}`}
                        draggable={!g.meta.locked && !lib.busy}
                        onDragStart={(e) =>
                          lib.startDrag(e, {
                            from: g.id,
                            ids: full.items.map((t) => t.id),
                            group: true,
                          })
                        }
                        onDragEnd={lib.endDrag}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          lib.setDragTarget({
                            kind: "group-reorder",
                            groupId: g.id,
                          });
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          void lib.reorderBefore(g.id);
                        }}
                      >
                        [{String(gIdx + 1).padStart(2, "0")}]
                      </button>

                      <button
                        type="button"
                        className="tui-fold-toggle"
                        aria-label={collapsed ? "展开" : "折叠"}
                        onClick={() => lib.toggleFold(g.id)}
                      >
                        {collapsed ? "▸" : "▾"}
                      </button>

                      {isEditingGroup ? (
                        <input
                          ref={insertInputRef}
                          className="tui-insert-input tui-insert-group"
                          aria-label="编辑分组名称"
                          value={insertDraft}
                          onChange={(e) => setInsertDraft(e.target.value)}
                          onBlur={() => void commitInsert()}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void commitInsert();
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              cancelInsert();
                            }
                          }}
                        />
                      ) : (
                        <h2
                          title="双击或按 R 重命名分组（gI 开头 / gA 结尾）"
                          onDoubleClick={() =>
                            enterInsertGroup(
                              g.id,
                              g.title,
                              g.meta.locked,
                              "select",
                            )
                          }
                        >
                          {g.title}
                        </h2>
                      )}
                      <span className="tui-pane-count">({g.items.length})</span>
                      {g.meta.folder && (
                        <span className="tui-pane-dir">@{g.meta.folder}</span>
                      )}
                      {g.meta.locked && (
                        <span className="tui-flag-lock">RO</span>
                      )}
                    </div>

                    <div className="tui-border-actions">
                      {g.meta.trashed ? (
                        <button
                          type="button"
                          className="tui-act-open"
                          disabled={lib.busy}
                          onClick={() =>
                            void lib.patchGroup(g, { trashed: false })
                          }
                        >
                          [restore]
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="tui-act-open"
                          disabled={lib.busy || !ids.length}
                          title="打开整组并保留 (O)；Shift+点击打开并移除 (P)"
                          onClick={(e) => {
                            const keep = !e.shiftKey;
                            void lib.action(
                              { type: "restore", id: g.id, ids, keep },
                              keep
                                ? "整组标签已打开（已保留）"
                                : "整组标签已打开并移除",
                            );
                          }}
                        >
                          [open{lib.query ? "*" : ""}]
                        </button>
                      )}
                      <button
                        type="button"
                        className={`tui-act-star ${g.meta.starred ? "on" : ""}`}
                        disabled={lib.busy || !!g.meta.locked}
                        aria-label={g.meta.starred ? "取消星标" : "星标"}
                        title="星标整组 (S)"
                        onClick={() =>
                          void lib.patchGroup(g, { starred: !g.meta.starred })
                        }
                      >
                        {g.meta.starred ? "★" : "☆"}
                      </button>
                      <GroupMenu
                        lib={lib}
                        group={g}
                        fullGroup={full}
                        ids={ids}
                        buttonClassName="tui-menu-btn"
                      />
                    </div>
                  </header>

                  {!collapsed && (
                    <div className="tui-pane-body">
                      {g.meta.note && (
                        <div className="tui-pane-note">
                          <span className="tui-comment-prefix">#</span>
                          <span>{g.meta.note}</span>
                        </div>
                      )}

                      <ul className="tui-rows">
                        {g.items.map((t, idx) => {
                          const checked = lib.selected.includes(t.id);
                          const focused = cursorId === t.id;
                          const isEditingItem =
                            insertTarget?.kind === "item" &&
                            insertTarget.itemId === t.id;
                          const isDropItem =
                            lib.dragTarget?.kind === "item" &&
                            lib.dragTarget.itemId === t.id;

                          return (
                            <li
                              key={t.id}
                              data-tui-row={t.id}
                              className={`tui-row ${focused ? "is-cursor" : ""} ${isEditingItem ? "is-inserting" : ""} ${checked ? "is-selected" : ""} ${isDropItem ? "is-drop-before" : ""}`}
                              draggable={
                                !isEditingItem &&
                                !g.meta.locked &&
                                !lib.busy &&
                                !g.meta.trashed
                              }
                              onMouseEnter={() => {
                                if (!insertTarget) setCursorId(t.id);
                              }}
                              onDragStart={(e) =>
                                lib.startDrag(e, { from: g.id, ids: [t.id] })
                              }
                              onDragEnd={lib.endDrag}
                              onDragOver={(e) => {
                                e.preventDefault();
                                lib.setDragTarget({
                                  kind: "item",
                                  groupId: g.id,
                                  itemId: t.id,
                                });
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                void lib.dropOn(full, t);
                              }}
                            >
                              <span className="tui-caret" aria-hidden="true">
                                {isEditingItem ? "I" : focused ? "▶" : " "}
                              </span>

                              <button
                                type="button"
                                className={`tui-check ${checked ? "on" : ""}`}
                                aria-label={`选择 ${t.title}`}
                                onClick={() => {
                                  setVisualAnchorId(null);
                                  lib.toggleItem(t.id);
                                }}
                              >
                                {checked ? "[×]" : "[ ]"}
                              </button>

                              <span className="tui-lineno">
                                {String(idx + 1).padStart(2, "0")}
                              </span>

                              {isEditingItem ? (
                                <input
                                  ref={insertInputRef}
                                  className="tui-insert-input"
                                  aria-label="编辑标签名称"
                                  value={insertDraft}
                                  onChange={(e) =>
                                    setInsertDraft(e.target.value)
                                  }
                                  onBlur={() => void commitInsert()}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      void commitInsert();
                                    } else if (e.key === "Escape") {
                                      e.preventDefault();
                                      cancelInsert();
                                    }
                                  }}
                                />
                              ) : (
                                <button
                                  type="button"
                                  className={`tui-title-btn ${t.task === "done" ? "done" : ""}`}
                                  title={`${t.url}（点击打开保留 · Shift+点击打开并移除 · 双击改名）`}
                                  disabled={lib.busy}
                                  onClick={(e) => {
                                    const keep = !e.shiftKey;
                                    void lib.action(
                                      {
                                        type: "restore",
                                        id: g.id,
                                        ids: [t.id],
                                        keep,
                                      },
                                      keep
                                        ? "标签已打开（已保留）"
                                        : "标签已打开并移除",
                                    );
                                  }}
                                  onDoubleClick={(e) => {
                                    e.preventDefault();
                                    enterInsertItem(
                                      g.id,
                                      t.id,
                                      t.title,
                                      g.meta.locked,
                                      "select",
                                    );
                                  }}
                                >
                                  {t.native && (
                                    <span
                                      className="tui-native-chip"
                                      style={{
                                        color:
                                          NATIVE_COLOR_HEX[t.native.color] ||
                                          "var(--t-purple)",
                                      }}
                                    >
                                      ●{t.native.title || "grp"}
                                    </span>
                                  )}
                                  <span className="tui-title-text">
                                    {t.title}
                                  </span>
                                </button>
                              )}

                              {!isEditingItem && (
                                <>
                                  <span className="tui-row-badges">
                                    {t.task === "todo" && (
                                      <span className="tui-badge-todo">
                                        TODO
                                      </span>
                                    )}
                                    {t.task === "done" && (
                                      <span className="tui-badge-done">
                                        DONE
                                      </span>
                                    )}
                                    {t.starred && (
                                      <span className="tui-badge-star">★</span>
                                    )}
                                  </span>

                                  <span className="tui-domain">
                                    {getHost(t.url)}
                                  </span>

                                  <div className="tui-inline-ops">
                                    <button
                                      type="button"
                                      title="打开并移除 (p / Shift+Enter)"
                                      disabled={lib.busy}
                                      onClick={() =>
                                        void lib.action(
                                          {
                                            type: "restore",
                                            id: g.id,
                                            ids: [t.id],
                                            keep: false,
                                          },
                                          "标签已打开并移除",
                                        )
                                      }
                                    >
                                      p
                                    </button>
                                    <button
                                      type="button"
                                      title="重命名标签 (r / i 开头 / a 结尾)"
                                      disabled={lib.busy || !!g.meta.locked}
                                      onClick={() =>
                                        enterInsertItem(
                                          g.id,
                                          t.id,
                                          t.title,
                                          g.meta.locked,
                                          "select",
                                        )
                                      }
                                    >
                                      r
                                    </button>
                                    <button
                                      type="button"
                                      title="切换待办状态 (t)"
                                      disabled={lib.busy || !!g.meta.locked}
                                      onClick={() =>
                                        void lib.patchItem(g.id, t.url, {
                                          task:
                                            t.task === "todo"
                                              ? "done"
                                              : t.task === "done"
                                                ? null
                                                : "todo",
                                        })
                                      }
                                    >
                                      t
                                    </button>
                                    <button
                                      type="button"
                                      title="切换星标 (s)"
                                      disabled={lib.busy || !!g.meta.locked}
                                      onClick={() =>
                                        void lib.patchItem(g.id, t.url, {
                                          starred: !t.starred,
                                        })
                                      }
                                    >
                                      s
                                    </button>
                                    <button
                                      type="button"
                                      className="danger"
                                      title="移入回收站 (dd / x)"
                                      disabled={
                                        lib.busy ||
                                        !!g.meta.locked ||
                                        !!g.meta.trashed
                                      }
                                      onClick={() => {
                                        lib.setSelected([t.id]);
                                        lib.setDialog("delete-selected");
                                      }}
                                    >
                                      x
                                    </button>
                                  </div>
                                </>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}

                  <footer className="tui-pane-border-bottom">
                    <span className="tui-foot-left">
                      {formatGroupTime(g.meta.created)}
                    </span>
                    <div className="tui-foot-right">
                      <button
                        type="button"
                        title="选中整组 (V)"
                        onClick={() => {
                          setVisualAnchorId(null);
                          lib.toggleGroupSelection(ids);
                        }}
                      >
                        {allSelected ? "[unselect]" : "[V:select-group]"}
                      </button>
                      {g.meta.locked && (
                        <span className="tui-foot-lock">KEEP-ON-OPEN</span>
                      )}
                    </div>
                  </footer>
                </section>
              );
            })
          )}
        </div>

        {lib.view !== "trash" && (
          <button
            type="button"
            className={`tui-drop-box ${lib.dragTarget?.kind === "new-group" ? "is-over" : ""}`}
            onClick={lib.openCreateGroup}
            onDragOver={(e) => {
              e.preventDefault();
              lib.setDragTarget({ kind: "new-group" });
            }}
            onDragLeave={() => lib.setDragTarget(null)}
            onDrop={(e) => {
              e.preventDefault();
              void lib.dropOn();
            }}
          >
            + 拖入条目新建面板，或输入 :new 创建分组
          </button>
        )}
      </main>

      {/* Vim Help Overlay (? or :help) */}
      {showHelp && (
        <div
          className="tui-help-backdrop"
          onClick={() => setShowHelp(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Vim 快捷键与命令速查"
        >
          <div className="tui-help-box" onClick={(e) => e.stopPropagation()}>
            <div className="tui-help-head">
              <span>HELP // Vim 模式、快捷键与 :Cmdline 指令</span>
              <button type="button" onClick={() => setShowHelp(false)}>
                [Esc 关闭]
              </button>
            </div>
            <div className="tui-help-grid">
              <div>
                <h3>移动与多栏导航（NORMAL）</h3>
                <ul>
                  <li>
                    <b>j / k / ↑ / ↓</b> <span>同列上下移动（支持计数如 5j）</span>
                  </li>
                  <li>
                    <b>h / l / ← / →</b> <span>多栏左右切面板（保留行号）/ 单栏切视图</span>
                  </li>
                  <li>
                    <b>gg / G</b> <span>跳到首条 / 末条（支持如 3G）</span>
                  </li>
                  <li>
                    <b>] / [</b> <span>按顺序跳下一组 / 上一组</span>
                  </li>
                  <li>
                    <b>Alt+1 / 2 / 3</b> <span>切换 1 / 2 / 3 多栏布局</span>
                  </li>
                  <li>
                    <b>gt / gT</b> <span>循环切换主视图标签</span>
                  </li>
                  <li>
                    <b>za / zM / zR</b> <span>折叠当前组 / 全部折叠 / 全部展开</span>
                  </li>
                </ul>

                <h3>INSERT 编辑与重命名</h3>
                <ul>
                  <li>
                    <b>i / I</b> <span>标签标题【开头】插入（光标在最前）</span>
                  </li>
                  <li>
                    <b>a / A</b> <span>标签标题【结尾】追加（光标在最后）</span>
                  </li>
                  <li>
                    <b>r / cc / 双击</b> <span>全选重命名当前标签标题</span>
                  </li>
                  <li>
                    <b>C</b> <span>清空当前标签标题重新输入</span>
                  </li>
                  <li>
                    <b>R / gr / 双击组名</b> <span>全选重命名当前分组名称</span>
                  </li>
                  <li>
                    <b>gI / gA</b> <span>分组名称【开头 / 结尾】插入</span>
                  </li>
                </ul>

                <h3>选择、打开与条目操作</h3>
                <ul>
                  <li>
                    <b>Enter / o</b> <span>打开当前（或所选）并<strong>保留</strong></span>
                  </li>
                  <li>
                    <b>Shift+Enter / p</b> <span>打开当前（或所选）并<strong>移除</strong></span>
                  </li>
                  <li>
                    <b>O / P</b> <span>打开整组（保留）/ 打开整组并移除</span>
                  </li>
                  <li>
                    <b>/</b> <span>聚焦顶部搜索框（Enter 锁定 / Esc 清空）</span>
                  </li>
                  <li>
                    <b>v / V / Space</b> <span>范围选择 V-LINE / 选整组 / 勾选当前</span>
                  </li>
                  <li>
                    <b>yy / Y</b> <span>复制当前（或所选）/ 复制整组</span>
                  </li>
                  <li>
                    <b>s / S / t</b> <span>星标 / 组星标 / 待办状态</span>
                  </li>
                  <li>
                    <b>dd / x</b> <span>移至回收站（带确认弹窗）</span>
                  </li>
                  <li>
                    <b>:w / :q / :back</b> <span>释放焦点，切回上一个浏览器标签页</span>
                  </li>
                </ul>
              </div>

              <div>
                <h3>底栏 :Cmdline 指令（点击可直接填入）</h3>
                <ul className="tui-help-cmds">
                  {VIM_COMMANDS.map((c) => (
                    <li key={c.name}>
                      <button
                        type="button"
                        onClick={() => {
                          setShowHelp(false);
                          openCmdline(c.argCandidates ? `${c.name} ` : c.name);
                        }}
                      >
                        <b>{c.usage}</b>
                        <span>{c.desc}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Wildmenu floating autocomplete popup above Cmdline */}
      {cmdlineOpen && completions.length > 0 && (
        <div className="tui-wildmenu" role="listbox" aria-label="命令补全">
          {completions.map((item, idx) => (
            <button
              key={item.label}
              type="button"
              role="option"
              aria-selected={idx === completionIdx}
              className={idx === completionIdx ? "active" : ""}
              onMouseDown={(e) => {
                e.preventDefault();
                if (item.insert.endsWith(" ")) {
                  setCmdlineValue(item.insert);
                  setCompletionIdx(-1);
                } else {
                  void executeCommand(item.insert);
                }
              }}
            >
              <b>{item.label}</b>
              <span>{item.desc}</span>
            </button>
          ))}
        </div>
      )}

      {/* Pinned Neovim 2-line bottom dock: Statusline + Cmdline */}
      <div className="tui-bottom-dock">
        <footer className="tui-statusline" aria-label="状态栏">
          <div className="tui-sl-left">
            <span className={`tui-mode mode-${mode.toLowerCase()}`}>
              {mode}
            </span>

            {insertTarget ? (
              <span className="tui-insert-hint">
                {insertTarget.kind === "item" ? "标签标题" : "分组名称"}
                （
                {insertTarget.cursor === "start"
                  ? "开头插入"
                  : insertTarget.cursor === "end"
                    ? "结尾追加"
                    : insertTarget.cursor === "clear"
                      ? "清空重写"
                      : "全选重命名"}
                ）· <b>Enter</b> 保存 · <b>Esc</b> 取消
              </span>
            ) : lib.selected.length > 0 ? (
              <div className="tui-visual-cmds">
                <span className="tui-vis-count">
                  {lib.selected.length} 项已选
                </span>
                <button
                  type="button"
                  disabled={lib.busy}
                  title="打开所选并保留"
                  onClick={() => void executeCommand("open")}
                >
                  :open
                </button>
                <button
                  type="button"
                  disabled={lib.busy}
                  title="打开所选并移除"
                  onClick={() => void executeCommand("open!")}
                >
                  :open!
                </button>
                <button
                  type="button"
                  onClick={() => void executeCommand("yank")}
                >
                  :yank
                </button>
                <button
                  type="button"
                  onClick={() => void executeCommand("star")}
                >
                  :star
                </button>
                <button
                  type="button"
                  onClick={() => void executeCommand("todo")}
                >
                  :todo
                </button>
                <button
                  type="button"
                  onClick={() => openCmdline("move ")}
                >
                  :mv
                </button>
                <button
                  type="button"
                  className="danger"
                  onClick={() => void executeCommand("trash")}
                >
                  :rm
                </button>
                <button
                  type="button"
                  onClick={() => {
                    lib.setSelected([]);
                    setVisualAnchorId(null);
                  }}
                >
                  Esc
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  className="tui-sl-seg tui-sl-branch"
                  onClick={() =>
                    isFirefox
                      ? lib.setDialog("sync")
                      : void lib.action({ type: "bookmarks" }, "")
                  }
                  title="打开浏览器书签目录 (:bookmarks)"
                >
                  ⎇ BetterTab
                </button>
                <button
                  type="button"
                  className="tui-sl-seg"
                  onClick={() => lib.setDialog("sync")}
                >
                  <i className={sync.online ? "online" : ""} />
                  {sync.text}
                </button>
                <button
                  type="button"
                  className="tui-sl-scheme"
                  onClick={cycleScheme}
                  title="点击切换终端配色，或输入 :colo <名称>"
                >
                  colo:{scheme}
                </button>
              </>
            )}
          </div>

          <div className="tui-sl-right">
            {pendingKeys && (
              <span className="tui-showcmd" title="待完成按键序列">
                {pendingKeys}
              </span>
            )}
            <div className="tui-sl-cols" role="group" aria-label="快捷分栏">
              {([1, 2, 3] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  className={cols === c ? "active" : ""}
                  title={`${c} 栏布局 (Alt+${c})`}
                  onClick={() => void lib.updateSettings({ columns: c })}
                >
                  {c}栏
                </button>
              ))}
            </div>
            <button
              type="button"
              className="tui-sl-btn"
              onClick={() => openCmdline("")}
              title="打开命令输入行 (:)"
            >
              :cmd
            </button>
            <button
              type="button"
              className="tui-sl-btn"
              onClick={() => setShowHelp((v) => !v)}
              title="快捷键速查 (?)"
            >
              ?help
            </button>
            <span className="tui-sl-pos">
              {activeIndex >= 0
                ? `${activeIndex + 1}/${flatEntries.length}`
                : `0/${flatEntries.length}`}{" "}
              · {percent}%
            </span>
            <span className="tui-sl-ver">v{APP_VERSION}</span>
          </div>
        </footer>

        <div
          className={`tui-cmdline ${cmdlineOpen ? "is-active" : ""}`}
          onClick={() => {
            if (!cmdlineOpen) openCmdline("");
          }}
        >
          {cmdlineOpen ? (
            <>
              <span className="tui-cmd-prefix">:</span>
              <input
                ref={cmdInputRef}
                className="tui-cmd-input"
                aria-label="Vim 命令行"
                value={cmdlineValue}
                placeholder="输入指令，Tab 补全，↑↓ 历史（例如：colo gruvbox / cols 2 / rename 新标题 / select all）"
                onChange={(e) => {
                  setCmdlineValue(e.target.value);
                  setCompletionIdx(-1);
                }}
                onKeyDown={handleCmdlineKeyDown}
              />
              <span className="tui-cmd-hint">
                Tab 补全 · Enter 执行 · Esc
              </span>
            </>
          ) : (
            <div className="tui-echo-row">
              {echoMsg ? (
                <span
                  className={echoMsg.isError ? "tui-echo-err" : "tui-echo-ok"}
                >
                  {echoMsg.isError ? "ERR: " : ""}
                  {echoMsg.text}
                </span>
              ) : (
                <span className="tui-echo-placeholder">
                  <b>o/p</b> 打开(保留/移除) · <b>i/a/r/R</b> 编辑 ·{" "}
                  <b>:w/:q</b> 切回上页 · <b>/</b> 搜索 · <b>?</b> 帮助
                </span>
              )}
              <div className="tui-quick-cmds">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openCmdline("colo ");
                  }}
                >
                  :colo
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openCmdline("cols ");
                  }}
                >
                  :cols
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    focusTopSearch();
                  }}
                >
                  /search
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
