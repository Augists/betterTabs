import { memo, useCallback, type RefObject } from "react";
import { GroupMenu } from "../../components/GroupMenu";
import type { DragPayload, DragTarget, LibraryState } from "../../hooks/useLibrary";
import type { Group, Item } from "../../model";
import {
  NATIVE_COLOR_HEX,
  formatGroupTime,
  getHost,
  isImeComposing,
} from "../../lib/format";
import type { InsertCursorMode, InsertTarget } from "./types";

const TabRow = memo(function TabRow({
  group,
  fullGroup,
  item,
  index,
  checked,
  focused,
  isEditingItem,
  isDropItem,
  busy,
  defaultKeep,
  insertDraft,
  insertInputRef,
  onHoverItem,
  onStartDrag,
  onEndDrag,
  onDragOverItem,
  onDropItem,
  onToggleItem,
  onInsertDraftChange,
  onCommitInsert,
  onCancelInsert,
  onOpenItem,
  onEnterInsertItem,
  onPatchItem,
  onTrashItem,
}: {
  group: Group;
  fullGroup: Group;
  item: Item;
  index: number;
  checked: boolean;
  focused: boolean;
  isEditingItem: boolean;
  isDropItem: boolean;
  busy: boolean;
  defaultKeep: boolean;
  insertDraft: string;
  insertInputRef: RefObject<HTMLInputElement | null>;
  onHoverItem: (itemId: string) => void;
  onStartDrag: (e: React.DragEvent, payload: DragPayload) => void;
  onEndDrag: () => void;
  onDragOverItem: (groupId: string, itemId: string) => void;
  onDropItem: (to: Group, beforeItem: Item) => void;
  onToggleItem: (itemId: string) => void;
  onInsertDraftChange: (value: string) => void;
  onCommitInsert: () => void;
  onCancelInsert: () => void;
  onOpenItem: (groupId: string, itemId: string, keep: boolean) => void;
  onEnterInsertItem: (
    groupId: string,
    itemId: string,
    title: string,
    locked?: boolean,
    cursor?: InsertCursorMode,
  ) => void;
  onPatchItem: (
    groupId: string,
    url: string,
    patch: { starred?: boolean; quick?: boolean; task?: "todo" | "done" | null },
  ) => void;
  onTrashItem: (itemId: string) => void;
}) {
  return (
    <li
      data-tui-row={item.id}
      className={`tui-row ${focused ? "is-cursor" : ""} ${isEditingItem ? "is-inserting" : ""} ${checked ? "is-selected" : ""} ${isDropItem ? "is-drop-before" : ""}`}
      draggable={
        !isEditingItem && !group.meta.locked && !busy && !group.meta.trashed
      }
      onMouseEnter={() => onHoverItem(item.id)}
      onDragStart={(e) => onStartDrag(e, { from: group.id, ids: [item.id] })}
      onDragEnd={onEndDrag}
      onDragOver={(e) => {
        e.preventDefault();
        onDragOverItem(group.id, item.id);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onDropItem(fullGroup, item);
      }}
    >
      <span className="tui-caret" aria-hidden="true">
        {isEditingItem ? "I" : focused ? "▶" : " "}
      </span>

      <button
        type="button"
        className={`tui-check ${checked ? "on" : ""}`}
        aria-label={`选择 ${item.title}`}
        onClick={() => onToggleItem(item.id)}
      >
        {checked ? "[×]" : "[ ]"}
      </button>

      <span className="tui-lineno">{String(index + 1).padStart(2, "0")}</span>

      {isEditingItem ? (
        <input
          ref={insertInputRef}
          className="tui-insert-input"
          aria-label="编辑标签名称"
          value={insertDraft}
          onChange={(e) => onInsertDraftChange(e.target.value)}
          onBlur={onCommitInsert}
          onKeyDown={(e) => {
            if (isImeComposing(e)) return;
            if (e.key === "Enter") {
              e.preventDefault();
              onCommitInsert();
            } else if (e.key === "Escape") {
              e.preventDefault();
              onCancelInsert();
            }
          }}
        />
      ) : (
        <button
          type="button"
          className={`tui-title-btn ${item.task === "done" ? "done" : ""}`}
          title={`${item.url}（点击${defaultKeep ? "保留打开" : "打开并移除"} · Shift+点击${defaultKeep ? "打开并移除" : "保留打开"} · 双击改名）`}
          disabled={busy}
          onClick={(e) => {
            const keep = e.shiftKey ? !defaultKeep : defaultKeep;
            onOpenItem(group.id, item.id, keep);
          }}
          onDoubleClick={(e) => {
            e.preventDefault();
            onEnterInsertItem(
              group.id,
              item.id,
              item.title,
              group.meta.locked,
              "select",
            );
          }}
        >
          {item.native && (
            <span
              className="tui-native-chip"
              style={{
                color: NATIVE_COLOR_HEX[item.native.color] || "var(--t-purple)",
              }}
            >
              ●{item.native.title || "grp"}
            </span>
          )}
          <span className="tui-title-text">{item.title}</span>
        </button>
      )}

      {!isEditingItem && (
        <>
          <span className="tui-row-badges">
            {item.task === "todo" && (
              <span className="tui-badge-todo">TODO</span>
            )}
            {item.task === "done" && (
              <span className="tui-badge-done">DONE</span>
            )}
            {item.quick && <span className="tui-badge-quick">Q</span>}
            {item.starred && <span className="tui-badge-star">★</span>}
          </span>

          <span className="tui-domain">{getHost(item.url)}</span>

          <div className="tui-inline-ops">
            <button
              type="button"
              title="打开并移除 (p)"
              disabled={busy}
              onClick={() => onOpenItem(group.id, item.id, false)}
            >
              p
            </button>
            <button
              type="button"
              title="重命名标签 (r / i 开头 / a 结尾)"
              disabled={busy || !!group.meta.locked}
              onClick={() =>
                onEnterInsertItem(
                  group.id,
                  item.id,
                  item.title,
                  group.meta.locked,
                  "select",
                )
              }
            >
              r
            </button>
            <button
              type="button"
              title="切换快捷列表 (q)"
              disabled={busy || !!group.meta.locked}
              onClick={() =>
                onPatchItem(group.id, item.url, { quick: !item.quick })
              }
            >
              q
            </button>
            <button
              type="button"
              title="切换待办状态 (t)"
              disabled={busy || !!group.meta.locked}
              onClick={() =>
                onPatchItem(group.id, item.url, {
                  task:
                    item.task === "todo"
                      ? "done"
                      : item.task === "done"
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
              disabled={busy || !!group.meta.locked}
              onClick={() =>
                onPatchItem(group.id, item.url, { starred: !item.starred })
              }
            >
              s
            </button>
            <button
              type="button"
              className="danger"
              title="移入回收站 (dd / x)"
              disabled={busy || !!group.meta.locked || !!group.meta.trashed}
              onClick={() => onTrashItem(item.id)}
            >
              x
            </button>
          </div>
        </>
      )}
    </li>
  );
});

export const PaneCard = memo(function PaneCard({
  lib,
  group,
  fullGroup,
  groupIdx,
  collapsed,
  cursorId,
  insertTarget,
  insertDraft,
  insertInputRef,
  dragTarget,
  defaultKeep,
  hasQuery,
  onHoverItem,
  onToggleItem,
  onToggleGroupSelection,
  onOpenGroup,
  onOpenItem,
  onEnterInsertGroup,
  onEnterInsertItem,
  onInsertDraftChange,
  onCommitInsert,
  onCancelInsert,
  onTrashItem,
}: {
  lib: LibraryState;
  group: Group;
  fullGroup: Group;
  groupIdx: number;
  collapsed: boolean;
  cursorId: string | null;
  insertTarget: InsertTarget;
  insertDraft: string;
  insertInputRef: RefObject<HTMLInputElement | null>;
  dragTarget: DragTarget;
  defaultKeep: boolean;
  hasQuery: boolean;
  onHoverItem: (itemId: string) => void;
  onToggleItem: (itemId: string) => void;
  onToggleGroupSelection: (ids: string[]) => void;
  onOpenGroup: (groupId: string, ids: string[], keep: boolean) => void;
  onOpenItem: (groupId: string, itemId: string, keep: boolean) => void;
  onEnterInsertGroup: (
    groupId: string,
    title: string,
    locked?: boolean,
    cursor?: InsertCursorMode,
  ) => void;
  onEnterInsertItem: (
    groupId: string,
    itemId: string,
    title: string,
    locked?: boolean,
    cursor?: InsertCursorMode,
  ) => void;
  onInsertDraftChange: (value: string) => void;
  onCommitInsert: () => void;
  onCancelInsert: () => void;
  onTrashItem: (itemId: string) => void;
}) {
  const ids = group.items.map((t) => t.id);
  const allSelected =
    ids.length > 0 && ids.every((id) => lib.selectedSet.has(id));
  const hasActiveRow =
    cursorId !== null && group.items.some((t) => t.id === cursorId);
  const isEditingGroup =
    insertTarget?.kind === "group" && insertTarget.groupId === group.id;
  const isMerge =
    dragTarget?.kind === "group-merge" && dragTarget.groupId === group.id;
  const isReorder =
    dragTarget?.kind === "group-reorder" && dragTarget.groupId === group.id;

  const handleDragOverItem = useCallback(
    (groupId: string, itemId: string) => {
      lib.setDragTarget({ kind: "item", groupId, itemId });
    },
    [lib],
  );
  const handleDropItem = useCallback(
    (to: Group, beforeItem: Item) => {
      void lib.dropOn(to, beforeItem);
    },
    [lib],
  );
  const handlePatchItem = useCallback(
    (
      groupId: string,
      url: string,
      patch: { starred?: boolean; quick?: boolean; task?: "todo" | "done" | null },
    ) => {
      void lib.patchItem(groupId, url, patch);
    },
    [lib],
  );

  return (
    <section
      className={`tui-pane ${collapsed ? "is-collapsed" : ""} ${hasActiveRow || isEditingGroup ? "is-focused" : ""} ${isMerge ? "is-drop-merge" : ""} ${isReorder ? "is-drop-reorder" : ""}`}
    >
      <header
        className="tui-pane-border-top"
        onDragOver={(e) => {
          e.preventDefault();
          lib.setDragTarget({
            kind: "group-merge",
            groupId: group.id,
          });
        }}
        onDragLeave={() => lib.setDragTarget(null)}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void lib.dropOn(fullGroup);
        }}
      >
        <div className="tui-border-title">
          <button
            type="button"
            className="tui-drag-num"
            title="拖动序号排序，或拖到其他面板标题合并"
            aria-label={`拖动分组 ${group.title}`}
            draggable={!group.meta.locked && !lib.busy}
            onDragStart={(e) =>
              lib.startDrag(e, {
                from: group.id,
                ids: fullGroup.items.map((t) => t.id),
                group: true,
              })
            }
            onDragEnd={lib.endDrag}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              lib.setDragTarget({
                kind: "group-reorder",
                groupId: group.id,
              });
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void lib.reorderBefore(group.id);
            }}
          >
            [{String(groupIdx + 1).padStart(2, "0")}]
          </button>

          <button
            type="button"
            className="tui-fold-toggle"
            aria-label={collapsed ? "展开" : "折叠"}
            onClick={() => lib.toggleFold(group.id)}
          >
            {collapsed ? "▸" : "▾"}
          </button>

          {isEditingGroup ? (
            <input
              ref={insertInputRef}
              className="tui-insert-input tui-insert-group"
              aria-label="编辑分组名称"
              value={insertDraft}
              onChange={(e) => onInsertDraftChange(e.target.value)}
              onBlur={onCommitInsert}
              onKeyDown={(e) => {
                if (isImeComposing(e)) return;
                if (e.key === "Enter") {
                  e.preventDefault();
                  onCommitInsert();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  onCancelInsert();
                }
              }}
            />
          ) : (
            <h2
              title="双击或按 R 重命名分组（gI 开头 / gA 结尾）"
              onDoubleClick={() =>
                onEnterInsertGroup(
                  group.id,
                  group.title,
                  group.meta.locked,
                  "select",
                )
              }
            >
              {group.title}
            </h2>
          )}
          <span className="tui-pane-count">({group.items.length})</span>
          {group.meta.folder && (
            <span className="tui-pane-dir">@{group.meta.folder}</span>
          )}
          {group.meta.quick && <span className="tui-flag-quick">QUICK</span>}
          {group.meta.locked && <span className="tui-flag-lock">RO</span>}
        </div>

        <div className="tui-border-actions">
          {group.meta.trashed ? (
            <button
              type="button"
              className="tui-act-open"
              disabled={lib.busy}
              onClick={() => void lib.patchGroup(group, { trashed: false })}
            >
              [restore]
            </button>
          ) : (
            <button
              type="button"
              className="tui-act-open"
              disabled={lib.busy || !ids.length}
              title={`打开整组（${defaultKeep ? "默认保留" : "默认移除"}，Shift+点击反转 · O 保留 / P 移除）`}
              onClick={(e) => {
                const keep = e.shiftKey ? !defaultKeep : defaultKeep;
                onOpenGroup(group.id, ids, keep);
              }}
            >
              [open{hasQuery ? "*" : ""}]
            </button>
          )}
          <button
            type="button"
            className={`tui-act-star ${group.meta.starred ? "on" : ""}`}
            disabled={lib.busy || !!group.meta.locked}
            aria-label={group.meta.starred ? "取消星标" : "星标"}
            title="星标整组 (S)"
            onClick={() =>
              void lib.patchGroup(group, { starred: !group.meta.starred })
            }
          >
            {group.meta.starred ? "★" : "☆"}
          </button>
          <GroupMenu
            lib={lib}
            group={group}
            fullGroup={fullGroup}
            ids={ids}
            buttonClassName="tui-menu-btn"
          />
        </div>
      </header>

      {!collapsed && (
        <div className="tui-pane-body">
          {group.meta.note && (
            <div className="tui-pane-note">
              <span className="tui-comment-prefix">#</span>
              <span>{group.meta.note}</span>
            </div>
          )}

          <ul className="tui-rows">
            {group.items.map((item, idx) => (
              <TabRow
                key={item.id}
                group={group}
                fullGroup={fullGroup}
                item={item}
                index={idx}
                checked={lib.selectedSet.has(item.id)}
                focused={cursorId === item.id}
                isEditingItem={
                  insertTarget?.kind === "item" &&
                  insertTarget.itemId === item.id
                }
                isDropItem={
                  dragTarget?.kind === "item" && dragTarget.itemId === item.id
                }
                busy={lib.busy}
                defaultKeep={defaultKeep}
                insertDraft={insertDraft}
                insertInputRef={insertInputRef}
                onHoverItem={onHoverItem}
                onStartDrag={lib.startDrag}
                onEndDrag={lib.endDrag}
                onDragOverItem={handleDragOverItem}
                onDropItem={handleDropItem}
                onToggleItem={onToggleItem}
                onInsertDraftChange={onInsertDraftChange}
                onCommitInsert={onCommitInsert}
                onCancelInsert={onCancelInsert}
                onOpenItem={onOpenItem}
                onEnterInsertItem={onEnterInsertItem}
                onPatchItem={handlePatchItem}
                onTrashItem={onTrashItem}
              />
            ))}
          </ul>
        </div>
      )}

      <footer className="tui-pane-border-bottom">
        <span className="tui-foot-left">
          {formatGroupTime(group.meta.created)}
        </span>
        <div className="tui-foot-right">
          <button
            type="button"
            title="选中整组 (V)"
            onClick={() => onToggleGroupSelection(ids)}
          >
            {allSelected ? "[unselect]" : "[V:select-group]"}
          </button>
          {group.meta.locked && (
            <span className="tui-foot-lock">KEEP-ON-OPEN</span>
          )}
        </div>
      </footer>
    </section>
  );
});
