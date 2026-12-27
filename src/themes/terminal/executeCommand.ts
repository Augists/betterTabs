import { isExtension, request, resetDemoData } from "../../demo";
import type { LibraryState } from "../../hooks/useLibrary";
import { VIEW_TITLES, isFirefox } from "../../lib/format";
import type { FlatEntry } from "../../lib/spatialNav";
import {
  TERMINAL_SCHEMES,
  parseVimCommand,
  type TerminalScheme,
} from "../../lib/vimCommands";
import type { Scope } from "../../messages";
import { VIEW_ORDER, type InsertCursorMode } from "./types";

export type CommandContext = {
  lib: LibraryState;
  cols: 1 | 2 | 3;
  activeIndex: number;
  flatEntries: FlatEntry[];
  closeCmdline: () => void;
  pushHistory: (entry: string) => void;
  echo: (text: string, isError?: boolean) => void;
  applyScheme: (next: TerminalScheme) => void;
  cycleScheme: () => void;
  onThemeModeChange: (mode: "light" | "dark" | "system") => void;
  clearVisualAnchor: () => void;
  enterInsertItem: (
    groupId: string,
    itemId: string,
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
  returnToPreviousTab: () => Promise<void>;
  toggleHelp: () => void;
};

export async function runVimCommand(rawInput: string, ctx: CommandContext) {
  const {
    lib,
    cols,
    activeIndex,
    flatEntries,
    closeCmdline,
    pushHistory,
    echo,
    applyScheme,
    cycleScheme,
    onThemeModeChange,
    clearVisualAnchor,
    enterInsertItem,
    runBatchItemPatch,
    returnToPreviousTab,
    toggleHelp,
  } = ctx;

  const parsed = parseVimCommand(rawInput);
  closeCmdline();
  if (!parsed) return;

  pushHistory(rawInput.trim());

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
        const next = lib.data.settings.theme === "dark" ? "light" : "dark";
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
        clearVisualAnchor();
        echo(`view -> ${VIEW_TITLES[target]}`);
      } else {
        echo("可选视图：all | starred | quick | tasks | trash", true);
      }
      return;
    }
    case "cd": {
      if (!argText || argText === "/" || argText === "~" || argText === ".") {
        lib.switchView("all");
        clearVisualAnchor();
        echo("cd ~/BetterTab");
        return;
      }
      const matched = lib.folders.find(
        (f) =>
          f === argText || f.toLowerCase().includes(argText.toLowerCase()),
      );
      if (!matched) {
        echo(`未找到分类 "${argText}"`, true);
        return;
      }
      lib.switchView(`folder:${matched}`);
      clearVisualAnchor();
      echo(`cd ~/BetterTab/${matched}`);
      return;
    }
    case "select": {
      const sub = (args[0] || "all").toLowerCase();
      if (sub === "none" || sub === "clear") {
        lib.setSelected([]);
        clearVisualAnchor();
        echo("已清空选择");
      } else if (sub === "group" && current) {
        lib.setSelected(current.group.items.map((t) => t.id));
        clearVisualAnchor();
        echo(`已选中整组「${current.group.title}」`);
      } else {
        const allIds = lib.groups.flatMap((g) => g.items.map((t) => t.id));
        lib.setSelected(allIds);
        clearVisualAnchor();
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
          keep
            ? "当前视图全部标签已打开（已保留）"
            : "当前视图全部标签已打开并移除",
        );
        return;
      }
      if (lib.selected.length > 0) {
        await lib.batch("restore", { keep });
        clearVisualAnchor();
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
        clearVisualAnchor();
      } else if (current) {
        await lib.copyGroups([{ ...current.group, items: [current.item] }]);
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
    case "quick": {
      const off = args[0]?.toLowerCase() === "off";
      if (!useAll && !lib.selected.length && current) {
        if (current.group.meta.locked) {
          echo("当前分组已锁定", true);
          return;
        }
        await lib.patchItem(current.group.id, current.item.url, {
          quick: !off,
        });
        return;
      }
      await runBatchItemPatch(
        { quick: !off },
        off ? "已批量移出快捷列表" : "已批量加入快捷列表",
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
      clearVisualAnchor();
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
      clearVisualAnchor();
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
      toggleHelp();
      return;
    default:
      echo(`E492: 未知命令 :${cmd}（输入 :help 查看全部指令）`, true);
  }
}
