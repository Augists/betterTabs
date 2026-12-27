import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LibraryState } from "../hooks/useLibrary";
import { request } from "../demo";
import {
  VIEW_TITLES,
  browserName,
  getSyncLabel,
  isImeComposing,
} from "../lib/format";
import {
  TERMINAL_SCHEMES,
  getCommandCompletions,
  type CompletionItem,
  type TerminalScheme,
} from "../lib/vimCommands";
import { computeSpatialMove, flattenVisibleEntries } from "../lib/spatialNav";
import { runVimCommand } from "./terminal/executeCommand";
import { handleNormalKeyDown } from "./terminal/handleNormalKey";
import { HelpOverlay } from "./terminal/HelpOverlay";
import { PaneCard } from "./terminal/PaneCard";
import { StatusDock } from "./terminal/StatusDock";
import {
  VIEW_ORDER,
  type InsertCursorMode,
  type InsertTarget,
} from "./terminal/types";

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
  const defaultKeep = lib.data.settings.keepRestored;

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
  const lastKeyboardNavAtRef = useRef(0);

  const echo = useCallback((text: string, isError = false) => {
    setEchoMsg({ text, isError });
  }, []);

  useEffect(() => {
    if (lib.notice) setEchoMsg({ text: lib.notice, isError: false });
  }, [lib.notice]);

  useEffect(() => {
    if (lib.failure) setEchoMsg({ text: lib.failure, isError: true });
  }, [lib.failure]);

  useEffect(
    () => () => {
      if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
    },
    [],
  );

  const flatEntries = useMemo(
    () => flattenVisibleEntries(lib.groups, lib.foldedSet),
    [lib.groups, lib.foldedSet],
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

  const cursorGroupId =
    activeIndex >= 0 ? flatEntries[activeIndex].group.id : null;

  const folderCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const g of lib.live) {
      if (g.meta.folder) {
        map.set(g.meta.folder, (map.get(g.meta.folder) ?? 0) + 1);
      }
    }
    return map;
  }, [lib.live]);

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
      lastKeyboardNavAtRef.current = Date.now();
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
      const escaped =
        typeof CSS !== "undefined" && typeof CSS.escape === "function"
          ? CSS.escape(nextId)
          : nextId.replace(/"/g, '\\"');
      document
        .querySelector(`[data-tui-row="${escaped}"]`)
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

  const moveSpatial = useCallback(
    (dir: "left" | "right" | "up" | "down", steps = 1) => {
      const result = computeSpatialMove({
        groups: lib.groups,
        foldedSet: lib.foldedSet,
        flatEntries,
        activeIndex,
        cols: getEffectiveCols(),
        dir,
        steps,
      });
      if (!result) return;
      if (result.kind === "item") {
        moveCursorById(result.itemId);
      } else {
        const vIdx = VIEW_ORDER.indexOf(
          lib.view as (typeof VIEW_ORDER)[number],
        );
        const nextIdx =
          vIdx < 0
            ? 0
            : (vIdx + result.delta + VIEW_ORDER.length) % VIEW_ORDER.length;
        lib.switchView(VIEW_ORDER[nextIdx]);
        setVisualAnchorId(null);
      }
    },
    [activeIndex, flatEntries, getEffectiveCols, lib, moveCursorById],
  );

  const focusInsertWithMode = useCallback(
    (cursor: InsertCursorMode, initialText: string) => {
      requestAnimationFrame(() => {
        const el = insertInputRef.current;
        if (!el) return;
        el.focus();
        if (cursor === "start" || cursor === "clear") {
          el.setSelectionRange(0, 0);
        } else if (cursor === "end") {
          const end = initialText.length;
          el.setSelectionRange(end, end);
        } else if (cursor === "select") {
          el.select();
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
      const grouped = targetGroups
        .filter((g) => !g.meta.locked && g.items.length > 0)
        .map((g) => ({
          groupId: g.id,
          urls: [...new Set(g.items.map((t) => t.url))],
          count: g.items.length,
        }));
      const totalCount = grouped.reduce((sum, g) => sum + g.count, 0);
      if (!totalCount) {
        echo("没有可修改的未锁定条目", true);
        return;
      }
      await lib.patchItems(grouped, patch, `${label}（${totalCount} 项）`);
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
        echo(
          "演示模式无其他标签页；扩展中 :w / :q / :back 将直接切回上一个焦点标签",
        );
      } else if (!res?.switched) {
        echo("当前没有其他可切回的浏览器标签页");
      }
    } catch (err) {
      echo(String(err).replace(/^Error: /, ""), true);
    }
  }, [echo]);

  const executeCommand = useCallback(
    (rawInput: string) =>
      runVimCommand(rawInput, {
        lib,
        cols,
        activeIndex,
        flatEntries,
        closeCmdline,
        pushHistory: (entry) =>
          setCmdHistory((prev) =>
            prev[0] === entry ? prev : [entry, ...prev].slice(0, 40),
          ),
        echo,
        applyScheme,
        cycleScheme,
        onThemeModeChange,
        clearVisualAnchor: () => setVisualAnchorId(null),
        enterInsertItem,
        runBatchItemPatch,
        returnToPreviousTab,
        toggleHelp: () => setShowHelp((v) => !v),
      }),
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

  // Latest-handler ref keeps document keydown attached once without re-binding on every cursor move.
  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandlerRef.current = (e: KeyboardEvent) =>
    handleNormalKeyDown(e, {
      lib,
      showHelp,
      setShowHelp,
      insertTarget,
      visualAnchorId,
      setVisualAnchorId,
      pendingKeys,
      clearPending: () => {
        setPendingKeys("");
        if (pendingTimerRef.current) {
          clearTimeout(pendingTimerRef.current);
          pendingTimerRef.current = null;
        }
      },
      bufferKey: (next) => {
        setPendingKeys(next);
        if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = setTimeout(() => setPendingKeys(""), 1200);
      },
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
    });

  useEffect(() => {
    const listener = (e: KeyboardEvent) => keyHandlerRef.current(e);
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, []);

  const handleCmdlineKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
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
    },
    [
      closeCmdline,
      cmdHistory,
      cmdlineValue,
      completionIdx,
      completions,
      executeCommand,
      historyIdx,
    ],
  );

  // Stable callbacks for memoized PaneCard / StatusDock
  const handleHoverItem = useCallback(
    (itemId: string) => {
      if (insertTarget || visualAnchorId) return;
      if (Date.now() - lastKeyboardNavAtRef.current < 250) return;
      setCursorId(itemId);
    },
    [insertTarget, visualAnchorId],
  );

  const handleToggleItem = useCallback(
    (itemId: string) => {
      setVisualAnchorId(null);
      lib.toggleItem(itemId);
    },
    [lib],
  );

  const handleToggleGroupSelection = useCallback(
    (ids: string[]) => {
      setVisualAnchorId(null);
      lib.toggleGroupSelection(ids);
    },
    [lib],
  );

  const handleOpenGroup = useCallback(
    (groupId: string, ids: string[], keep: boolean) => {
      void lib.action(
        { type: "restore", id: groupId, ids, keep },
        keep ? "整组标签已打开（已保留）" : "整组标签已打开并移除",
      );
    },
    [lib],
  );

  const handleOpenItem = useCallback(
    (groupId: string, itemId: string, keep: boolean) => {
      void lib.action(
        { type: "restore", id: groupId, ids: [itemId], keep },
        keep ? "标签已打开（已保留）" : "标签已打开并移除",
      );
    },
    [lib],
  );

  const handleTrashItem = useCallback(
    (itemId: string) => {
      lib.setSelected([itemId]);
      lib.setDialog("delete-selected");
    },
    [lib],
  );

  const handleCommitInsert = useCallback(() => {
    void commitInsert();
  }, [commitInsert]);

  const handleExecuteCommand = useCallback(
    (raw: string) => {
      void executeCommand(raw);
    },
    [executeCommand],
  );

  const handleClearSelection = useCallback(() => {
    lib.setSelected([]);
    setVisualAnchorId(null);
  }, [lib]);

  const handleOpenBookmarks = useCallback(() => {
    void lib.action({ type: "bookmarks" }, "");
  }, [lib]);

  const handleOpenSync = useCallback(() => {
    lib.setDialog("sync");
  }, [lib]);

  const handleSetCols = useCallback(
    (c: 1 | 2 | 3) => {
      void lib.updateSettings({ columns: c });
    },
    [lib],
  );

  const handleToggleHelp = useCallback(() => {
    setShowHelp((v) => !v);
  }, []);

  const handleCloseHelp = useCallback(() => {
    setShowHelp(false);
  }, []);

  const handlePickHelpCommand = useCallback(
    (initial: string) => {
      setShowHelp(false);
      openCmdline(initial);
    },
    [openCmdline],
  );

  const handleCmdlineChange = useCallback((value: string) => {
    setCmdlineValue(value);
    setCompletionIdx(-1);
  }, []);

  const handlePickCompletion = useCallback(
    (item: CompletionItem) => {
      if (item.insert.endsWith(" ")) {
        setCmdlineValue(item.insert);
        setCompletionIdx(-1);
      } else {
        void executeCommand(item.insert);
      }
    },
    [executeCommand],
  );

  const views = [
    { id: "all", label: "全部", count: lib.counts.all },
    { id: "starred", label: "星标", count: lib.counts.starred },
    { id: "quick", label: "快捷", count: lib.counts.quick },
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
                onClick={() => handleSetCols(c)}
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
              if (isImeComposing(e)) return;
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
              {f}/<span>{folderCounts.get(f) ?? 0}</span>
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
              const full = lib.getFullGroup(g.id)!;
              const paneInsert =
                insertTarget?.groupId === g.id ? insertTarget : null;
              const paneDrag =
                lib.dragTarget &&
                "groupId" in lib.dragTarget &&
                lib.dragTarget.groupId === g.id
                  ? lib.dragTarget
                  : null;
              return (
                <PaneCard
                  key={g.id}
                  lib={lib}
                  group={g}
                  fullGroup={full}
                  groupIdx={gIdx}
                  collapsed={lib.foldedSet.has(g.id)}
                  cursorId={cursorGroupId === g.id ? cursorId : null}
                  insertTarget={paneInsert}
                  insertDraft={paneInsert ? insertDraft : ""}
                  insertInputRef={insertInputRef}
                  dragTarget={paneDrag}
                  defaultKeep={defaultKeep}
                  hasQuery={!!lib.query}
                  onHoverItem={handleHoverItem}
                  onToggleItem={handleToggleItem}
                  onToggleGroupSelection={handleToggleGroupSelection}
                  onOpenGroup={handleOpenGroup}
                  onOpenItem={handleOpenItem}
                  onEnterInsertGroup={enterInsertGroup}
                  onEnterInsertItem={enterInsertItem}
                  onInsertDraftChange={setInsertDraft}
                  onCommitInsert={handleCommitInsert}
                  onCancelInsert={cancelInsert}
                  onTrashItem={handleTrashItem}
                />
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

      {showHelp && (
        <HelpOverlay
          onClose={handleCloseHelp}
          onPickCommand={handlePickHelpCommand}
        />
      )}

      <StatusDock
        mode={mode}
        insertTarget={insertTarget}
        selectedCount={lib.selected.length}
        busy={lib.busy}
        sync={sync}
        scheme={scheme}
        pendingKeys={pendingKeys}
        cols={cols}
        activeIndex={activeIndex}
        totalEntries={flatEntries.length}
        percent={percent}
        cmdlineOpen={cmdlineOpen}
        cmdlineValue={cmdlineValue}
        completions={completions}
        completionIdx={completionIdx}
        echoMsg={echoMsg}
        cmdInputRef={cmdInputRef}
        onExecuteCommand={handleExecuteCommand}
        onOpenCmdline={openCmdline}
        onClearSelection={handleClearSelection}
        onOpenBookmarks={handleOpenBookmarks}
        onOpenSync={handleOpenSync}
        onCycleScheme={cycleScheme}
        onSetCols={handleSetCols}
        onToggleHelp={handleToggleHelp}
        onCmdlineChange={handleCmdlineChange}
        onCmdlineKeyDown={handleCmdlineKeyDown}
        onPickCompletion={handlePickCompletion}
        onFocusSearch={focusTopSearch}
      />
    </div>
  );
}
