import { MoreHorizontal } from "lucide-react";
import type { LibraryState } from "../hooks/useLibrary";
import type { Group } from "../model";
import { shareHtml } from "../model";
import { downloadFile } from "../lib/format";

export function GroupMenu({
  lib,
  group,
  fullGroup,
  ids,
  buttonClassName = "",
}: {
  lib: LibraryState;
  group: Group;
  fullGroup: Group;
  ids: string[];
  buttonClassName?: string;
}) {
  const open = lib.openMenuId === group.id;
  return (
    <div className="menu-wrap">
      <button
        type="button"
        className={`icon-btn ${buttonClassName}`}
        aria-label="分组更多操作"
        aria-expanded={open}
        title="更多操作"
        disabled={lib.busy}
        onClick={() => lib.setOpenMenuId(open ? "" : group.id)}
      >
        <MoreHorizontal size={15} />
      </button>
      {open && (
        <>
          <button
            type="button"
            className="menu-dismiss"
            aria-label="关闭菜单"
            onClick={() => lib.setOpenMenuId("")}
          />
          <div className="dropdown-menu" role="menu">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                lib.setSelected((s) => [...new Set([...s, ...ids])]);
                lib.setOpenMenuId("");
              }}
            >
              选择整组 (V)
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={group.meta.locked}
              onClick={() => lib.openEditGroup(fullGroup)}
            >
              重命名、分类与笔记
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => void lib.copyGroups([group])}
            >
              复制链接 (Y)
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                downloadFile(
                  shareHtml([group]),
                  "bettertab-share.html",
                  "text/html",
                );
                lib.setOpenMenuId("");
              }}
            >
              导出分享网页（离线）
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={lib.busy || !ids.length}
              onClick={() =>
                void lib.action(
                  {
                    type: "restore",
                    id: group.id,
                    ids,
                    newWindow: true,
                    keep: true,
                  },
                  "已在新窗口打开（已保留）",
                )
              }
            >
              在新窗口打开（保留）
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={lib.busy || !ids.length}
              onClick={() =>
                void lib.action(
                  {
                    type: "restore",
                    id: group.id,
                    ids,
                    keep: false,
                  },
                  "整组标签已打开并移除",
                )
              }
            >
              打开整组并移除 (P)
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={group.meta.locked}
              onClick={() =>
                void lib.patchGroup(group, { quick: !group.meta.quick })
              }
            >
              {group.meta.quick ? "移出快捷列表 (Q)" : "加入快捷列表 (Q)"}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() =>
                void lib.patchGroup(group, { locked: !group.meta.locked })
              }
            >
              {group.meta.locked ? "解锁分组" : "锁定分组"}
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={group.meta.locked}
              onClick={() =>
                void lib.action(
                  {
                    type: "reorder",
                    id: group.id,
                    toTop: true,
                  },
                  "已移到最前",
                )
              }
            >
              移到列表最前
            </button>
            <div className="menu-sep" />
            <button
              type="button"
              role="menuitem"
              className="danger"
              disabled={group.meta.locked}
              onClick={() => lib.openDeleteGroup(fullGroup)}
            >
              {group.meta.trashed ? "永久删除" : "移至回收站"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
