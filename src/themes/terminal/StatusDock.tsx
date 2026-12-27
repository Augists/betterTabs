import { memo, type RefObject } from "react";
import type { CompletionItem, TerminalScheme } from "../../lib/vimCommands";
import { APP_VERSION, isFirefox, isImeComposing } from "../../lib/format";
import type { InsertTarget } from "./types";

export const StatusDock = memo(function StatusDock({
  mode,
  insertTarget,
  selectedCount,
  busy,
  sync,
  scheme,
  pendingKeys,
  cols,
  activeIndex,
  totalEntries,
  percent,
  cmdlineOpen,
  cmdlineValue,
  completions,
  completionIdx,
  echoMsg,
  cmdInputRef,
  onExecuteCommand,
  onOpenCmdline,
  onClearSelection,
  onOpenBookmarks,
  onOpenSync,
  onCycleScheme,
  onSetCols,
  onToggleHelp,
  onCmdlineChange,
  onCmdlineKeyDown,
  onPickCompletion,
  onFocusSearch,
}: {
  mode: string;
  insertTarget: InsertTarget;
  selectedCount: number;
  busy: boolean;
  sync: { text: string; online: boolean };
  scheme: TerminalScheme;
  pendingKeys: string;
  cols: 1 | 2 | 3;
  activeIndex: number;
  totalEntries: number;
  percent: number;
  cmdlineOpen: boolean;
  cmdlineValue: string;
  completions: CompletionItem[];
  completionIdx: number;
  echoMsg: { text: string; isError?: boolean } | null;
  cmdInputRef: RefObject<HTMLInputElement | null>;
  onExecuteCommand: (raw: string) => void;
  onOpenCmdline: (initial: string) => void;
  onClearSelection: () => void;
  onOpenBookmarks: () => void;
  onOpenSync: () => void;
  onCycleScheme: () => void;
  onSetCols: (c: 1 | 2 | 3) => void;
  onToggleHelp: () => void;
  onCmdlineChange: (value: string) => void;
  onCmdlineKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onPickCompletion: (item: CompletionItem) => void;
  onFocusSearch: () => void;
}) {
  return (
    <>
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
                onPickCompletion(item);
              }}
            >
              <b>{item.label}</b>
              <span>{item.desc}</span>
            </button>
          ))}
        </div>
      )}

      <div className="tui-bottom-dock">
        <footer className="tui-statusline" aria-label="状态栏">
          <div className="tui-sl-left">
            <span className={`tui-mode mode-${mode.toLowerCase()}`}>
              {mode}
            </span>

            {insertTarget ? (
              <span className="tui-insert-hint">
                {insertTarget.kind === "item" ? "标签标题" : "分组名称"}（
                {insertTarget.cursor === "start"
                  ? "开头插入"
                  : insertTarget.cursor === "end"
                    ? "结尾追加"
                    : insertTarget.cursor === "clear"
                      ? "清空重写"
                      : "全选重命名"}
                ）· <b>Enter</b> 保存 · <b>Esc</b> 取消
              </span>
            ) : selectedCount > 0 ? (
              <div className="tui-visual-cmds">
                <span className="tui-vis-count">{selectedCount} 项已选</span>
                <button
                  type="button"
                  disabled={busy}
                  title="打开所选并保留"
                  onClick={() => onExecuteCommand("open")}
                >
                  :open
                </button>
                <button
                  type="button"
                  disabled={busy}
                  title="打开所选并移除"
                  onClick={() => onExecuteCommand("open!")}
                >
                  :open!
                </button>
                <button
                  type="button"
                  onClick={() => onExecuteCommand("yank")}
                >
                  :yank
                </button>
                <button
                  type="button"
                  onClick={() => onExecuteCommand("star")}
                >
                  :star
                </button>
                <button
                  type="button"
                  onClick={() => onExecuteCommand("quick")}
                >
                  :quick
                </button>
                <button
                  type="button"
                  onClick={() => onExecuteCommand("todo")}
                >
                  :todo
                </button>
                <button type="button" onClick={() => onOpenCmdline("move ")}>
                  :mv
                </button>
                <button
                  type="button"
                  className="danger"
                  onClick={() => onExecuteCommand("trash")}
                >
                  :rm
                </button>
                <button type="button" onClick={onClearSelection}>
                  Esc
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  className="tui-sl-seg tui-sl-branch"
                  onClick={isFirefox ? onOpenSync : onOpenBookmarks}
                  title="打开浏览器书签目录 (:bookmarks)"
                >
                  ⎇ BetterTab
                </button>
                <button
                  type="button"
                  className="tui-sl-seg"
                  onClick={onOpenSync}
                >
                  <i className={sync.online ? "online" : ""} />
                  {sync.text}
                </button>
                <button
                  type="button"
                  className="tui-sl-scheme"
                  onClick={onCycleScheme}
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
                  onClick={() => onSetCols(c)}
                >
                  {c}栏
                </button>
              ))}
            </div>
            <button
              type="button"
              className="tui-sl-btn"
              onClick={() => onOpenCmdline("")}
              title="打开命令输入行 (:)"
            >
              :cmd
            </button>
            <button
              type="button"
              className="tui-sl-btn"
              onClick={onToggleHelp}
              title="快捷键速查 (?)"
            >
              ?help
            </button>
            <span className="tui-sl-pos">
              {activeIndex >= 0
                ? `${activeIndex + 1}/${totalEntries}`
                : `0/${totalEntries}`}{" "}
              · {percent}%
            </span>
            <span className="tui-sl-ver">v{APP_VERSION}</span>
          </div>
        </footer>

        <div
          className={`tui-cmdline ${cmdlineOpen ? "is-active" : ""}`}
          onClick={() => {
            if (!cmdlineOpen) onOpenCmdline("");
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
                onChange={(e) => onCmdlineChange(e.target.value)}
                onKeyDown={(e) => {
                  if (isImeComposing(e)) return;
                  onCmdlineKeyDown(e);
                }}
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
                    onOpenCmdline("colo ");
                  }}
                >
                  :colo
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenCmdline("cols ");
                  }}
                >
                  :cols
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onFocusSearch();
                  }}
                >
                  /search
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
});
