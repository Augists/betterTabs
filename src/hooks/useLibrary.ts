import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { request, isExtension } from "../demo";
import type { DiagnosticReport } from "../diagnostics";
import type { Message } from "../messages";
import {
  defaults,
  exportText,
  type Group,
  type Item,
  type Meta,
  type Settings,
  type Snapshot,
} from "../model";
import { countStarredGroups } from "../lib/format";

export type DialogKind =
  | ""
  | "new"
  | "edit"
  | "import"
  | "export"
  | "move"
  | "delete"
  | "delete-selected"
  | "purge"
  | "sync"
  | "settings"
  | "diagnostics";

export type DragPayload = {
  from: string;
  ids: string[];
  group?: boolean;
};

export type DragTarget =
  | { kind: "group-merge"; groupId: string }
  | { kind: "group-reorder"; groupId: string }
  | { kind: "item"; groupId: string; itemId: string }
  | { kind: "new-group" }
  | null;

export function useLibrary() {
  const [data, setData] = useState<Snapshot>({
    groups: [],
    roots: [],
    settings: defaults,
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState(() =>
    new URLSearchParams(location.search).has("popup") ? "quick" : "all",
  );
  const [query, setQuery] = useState(
    () => new URLSearchParams(location.search).get("q") || "",
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [folded, setFolded] = useState<string[]>([]);
  const [dialog, setDialog] = useState<DialogKind>("");
  const [editTarget, setEditTarget] = useState<Group | undefined>();
  const [draft, setDraft] = useState({ title: "", note: "", folder: "" });
  const [importText, setImportText] = useState("");
  const [destination, setDestination] = useState("");
  const [report, setReport] = useState<DiagnosticReport | undefined>();
  const [excludedDraft, setExcludedDraft] = useState("");
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const [openMenuId, setOpenMenuId] = useState("");
  const [dragTarget, setDragTarget] = useState<DragTarget>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const running = useRef(false);
  const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<DragPayload | null>(null);

  const isPopup = useMemo(
    () => new URLSearchParams(location.search).has("popup"),
    [],
  );

  const reload = useCallback(async () => {
    if (reloadTimerRef.current) {
      clearTimeout(reloadTimerRef.current);
      reloadTimerRef.current = null;
    }
    try {
      setData(await request<Snapshot>({ type: "snapshot" }));
    } catch (e) {
      setFailure(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    if (location.hash === "#settings") setDialog("settings");
    if (isExtension) {
      void chrome.storage.local
        .get<{ diagnosticsReport?: DiagnosticReport }>("diagnosticsReport")
        .then((stored) => {
          if (stored.diagnosticsReport) setReport(stored.diagnosticsReport);
        })
        .catch(() => {});
    }
  }, [reload]);

  useEffect(() => {
    if (!isExtension) return;
    const scheduleReload = () => {
      if (running.current) return;
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
      reloadTimerRef.current = setTimeout(() => {
        reloadTimerRef.current = null;
        void reload();
      }, 180);
    };
    const onStorageChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== "local") return;
      if (!("settings" in changes) && !("lastError" in changes)) return;
      scheduleReload();
    };
    const events = [
      chrome.bookmarks.onCreated,
      chrome.bookmarks.onChanged,
      chrome.bookmarks.onRemoved,
      chrome.bookmarks.onMoved,
    ];
    events.forEach((e) => e.addListener(scheduleReload));
    chrome.storage.onChanged.addListener(onStorageChanged);
    return () => {
      if (reloadTimerRef.current) {
        clearTimeout(reloadTimerRef.current);
        reloadTimerRef.current = null;
      }
      events.forEach((e) => e.removeListener(scheduleReload));
      chrome.storage.onChanged.removeListener(onStorageChanged);
    };
  }, [reload]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey) && !dialog) {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
      if (e.key === "," && (e.metaKey || e.ctrlKey) && !dialog) {
        e.preventDefault();
        setDialog("settings");
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [dialog]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (dialog === "settings") setExcludedDraft(data.settings.excluded);
  }, [dialog, data.settings.excluded]);

  const run = useCallback(
    async (fn: () => Promise<unknown>, success = "已保存") => {
      if (running.current) return false;
      running.current = true;
      setBusy(true);
      setFailure("");
      try {
        const result = await fn();
        await reload();
        if (success) {
          setNotice(
            result && typeof result === "object" && "saved" in result
              ? `已保存 ${(result as { saved: number }).saved} 个标签；重复、固定及排除的标签保持打开`
              : success,
          );
        }
        return true;
      } catch (e) {
        setFailure(String(e).replace(/^Error: /, ""));
        return false;
      } finally {
        running.current = false;
        setBusy(false);
        setOpenMenuId("");
      }
    },
    [reload],
  );

  const action = useCallback(
    (message: Message, success?: string) =>
      run(() => request(message), success),
    [run],
  );

  const updateSettings = useCallback(
    (patch: Partial<Settings>) =>
      action({ type: "settings", settings: patch }, "偏好已保存"),
    [action],
  );

  const live = useMemo(
    () => data.groups.filter((g) => !g.meta.trashed),
    [data.groups],
  );

  const totalItems = useMemo(
    () => live.reduce((n, g) => n + g.items.length, 0),
    [live],
  );

  const folders = useMemo(
    () =>
      [...new Set(live.map((g) => g.meta.folder).filter(Boolean))] as string[],
    [live],
  );

  const counts = useMemo(
    () => ({
      all: totalItems,
      groups: live.length,
      starred: countStarredGroups(live),
      quick: live.filter((g) => g.meta.quick || g.items.some((t) => t.quick))
        .length,
      tasks: live
        .flatMap((g) => g.items)
        .filter((t) => t.task === "todo").length,
      trash: data.groups.filter((g) => g.meta.trashed).length,
    }),
    [data.groups, live, totalItems],
  );

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const inView = data.groups.filter((g) =>
      view === "trash"
        ? g.meta.trashed
        : !g.meta.trashed &&
          (view === "all" ||
            (view === "starred" &&
              (g.meta.starred || g.items.some((t) => t.starred))) ||
            (view === "quick" &&
              (g.meta.quick || g.items.some((t) => t.quick))) ||
            (view === "tasks" && g.items.some((t) => t.task)) ||
            (view.startsWith("folder:") && g.meta.folder === view.slice(7))),
    );
    const visible = inView
      .map((g) => ({
        ...g,
        items: g.items.filter(
          (t) =>
            (view !== "tasks" || t.task) &&
            (view !== "quick" || g.meta.quick || t.quick) &&
            (view !== "starred" || g.meta.starred || t.starred) &&
            (!q ||
              `${g.title} ${g.meta.note || ""} ${t.title} ${t.url}`
                .toLowerCase()
                .includes(q)),
        ),
      }))
      .filter(
        (g) =>
          g.items.length > 0 ||
          (!q &&
            view !== "tasks" &&
            view !== "starred" &&
            view !== "quick") ||
          (!!q && g.title.toLowerCase().includes(q)),
      );
    return [...visible].sort(
      (a, b) => Number(!!b.meta.starred) - Number(!!a.meta.starred),
    );
  }, [data.groups, query, view]);

  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const foldedSet = useMemo(() => new Set(folded), [folded]);

  const selectionGroups = useMemo(
    () =>
      data.groups
        .map((g) => ({
          ...g,
          items: g.items.filter((t) => selectedSet.has(t.id)),
        }))
        .filter((g) => g.items.length > 0),
    [data.groups, selectedSet],
  );

  const scopeGroups = selected.length ? selectionGroups : groups;

  const toggleItem = useCallback((id: string) => {
    setSelected((s) => (s.includes(id) ? s.filter((i) => i !== id) : [...s, id]));
  }, []);

  const toggleGroupSelection = useCallback((ids: string[]) => {
    setSelected((s) =>
      ids.length > 0 && ids.every((id) => s.includes(id))
        ? s.filter((id) => !ids.includes(id))
        : [...new Set([...s, ...ids])],
    );
  }, []);

  const toggleFold = useCallback((id: string) => {
    setFolded((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }, []);

  const toggleFoldAll = useCallback(() => {
    setFolded((prev) => (prev.length ? [] : groups.map((g) => g.id)));
  }, [groups]);

  const patchGroup = useCallback(
    (g: Group, patch: Partial<Meta>) =>
      action({ type: "patch", id: g.id, patch }),
    [action],
  );

  const patchItem = useCallback(
    (
      groupId: string,
      url: string,
      patch: { starred?: boolean; quick?: boolean; task?: "todo" | "done" | null },
    ) => action({ type: "item", id: groupId, url, patch }),
    [action],
  );

  const patchItems = useCallback(
    (
      targets: { groupId: string; urls: string[] }[],
      patch: { starred?: boolean; quick?: boolean; task?: "todo" | "done" | null },
      successLabel: string,
    ) =>
      run(async () => {
        for (const t of targets) {
          if (t.urls.length) {
            await request({
              type: "items-patch",
              id: t.groupId,
              urls: t.urls,
              patch,
            });
          }
        }
      }, successLabel),
    [run],
  );

  const renameItem = useCallback(
    (groupId: string, itemId: string, title: string) =>
      action({ type: "rename-item", id: groupId, itemId, title }, "标签名称已更新"),
    [action],
  );

  const renameGroup = useCallback(
    (groupId: string, title: string) =>
      action({ type: "patch", id: groupId, patch: {}, title }, "分组名称已更新"),
    [action],
  );

  const copyGroups = useCallback(
    (gs: Group[]) =>
      run(() => navigator.clipboard.writeText(exportText(gs)), "链接已复制"),
    [run],
  );

  const openCreateGroup = useCallback(() => {
    setEditTarget(undefined);
    setDraft({
      title: "",
      note: "",
      folder: view.startsWith("folder:") ? view.slice(7) : "",
    });
    setDialog("new");
  }, [view]);

  const openEditGroup = useCallback((g: Group) => {
    setEditTarget(g);
    setDraft({
      title: g.title,
      note: g.meta.note || "",
      folder: g.meta.folder || "",
    });
    setDialog("edit");
    setOpenMenuId("");
  }, []);

  const openDeleteGroup = useCallback((g: Group) => {
    setEditTarget(g);
    setDialog(g.meta.trashed ? "purge" : "delete");
    setOpenMenuId("");
  }, []);

  const batch = useCallback(
    async (
      type: "restore" | "trash" | "move",
      options?: { keep?: boolean },
    ) => {
      const done = await run(
        async () => {
          if (type !== "restore" && selectionGroups.some((g) => g.meta.locked))
            throw new Error("选中条目包含锁定组，请先解锁。");
          for (const g of selectionGroups) {
            await request(
              type === "move"
                ? {
                    type: "move",
                    from: g.id,
                    to: destination,
                    ids: g.items.map((t) => t.id),
                  }
                : type === "restore"
                  ? {
                      type: "restore",
                      id: g.id,
                      ids: g.items.map((t) => t.id),
                      ...(options?.keep !== undefined
                        ? { keep: options.keep }
                        : {}),
                    }
                  : { type, id: g.id, ids: g.items.map((t) => t.id) },
            );
          }
        },
        type === "restore"
          ? options?.keep === false
            ? "选中标签已打开并移除"
            : "选中标签已打开"
          : type === "trash"
            ? "已移至回收站"
            : "标签已移动",
      );
      if (done) {
        setSelected([]);
        setDialog("");
      }
    },
    [destination, run, selectionGroups],
  );

  const startDrag = useCallback((e: React.DragEvent, payload: DragPayload) => {
    dragRef.current = payload;
    setDraggingId(payload.group ? payload.from : payload.ids[0] ?? null);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", payload.from);
  }, []);

  const endDrag = useCallback(() => {
    dragRef.current = null;
    setDraggingId(null);
    setDragTarget(null);
  }, []);

  const dropOn = useCallback(
    async (to?: Group, item?: Item) => {
      const value = dragRef.current;
      dragRef.current = null;
      setDraggingId(null);
      setDragTarget(null);
      if (!value || to?.meta.locked || busy) return;
      if (value.group && to?.id === value.from) return;
      await run(async () => {
        const target =
          to?.id ??
          (await request<string>({ type: "create", title: "新建标签组" }));
        const index = item
          ? (data.groups
              .find((g) => g.id === target)
              ?.items.findIndex((t) => t.id === item.id) ?? 0)
          : undefined;
        await request({
          type: "move",
          from: value.from,
          to: target,
          ids: value.ids,
          index,
          before: item?.id,
        });
      }, "标签已整理");
    },
    [busy, data.groups, run],
  );

  const reorderBefore = useCallback(
    async (targetGroupId: string) => {
      const value = dragRef.current;
      dragRef.current = null;
      setDraggingId(null);
      setDragTarget(null);
      if (value?.group && value.from !== targetGroupId) {
        await action(
          { type: "reorder", id: value.from, before: targetGroupId },
          "分组顺序已更新",
        );
      }
    },
    [action],
  );

  const switchView = useCallback((v: string) => {
    setView(v);
    setSelected([]);
    setQuery("");
  }, []);

  const getFullGroup = useCallback(
    (id: string) => data.groups.find((g) => g.id === id),
    [data.groups],
  );

  return {
    data,
    loading,
    busy,
    view,
    query,
    setQuery,
    selected,
    selectedSet,
    setSelected,
    folded,
    foldedSet,
    setFolded,
    dialog,
    setDialog,
    editTarget,
    draft,
    setDraft,
    importText,
    setImportText,
    destination,
    setDestination,
    report,
    setReport,
    excludedDraft,
    setExcludedDraft,
    notice,
    setNotice,
    failure,
    setFailure,
    openMenuId,
    setOpenMenuId,
    dragTarget,
    setDragTarget,
    draggingId,
    searchRef,
    isPopup,
    live,
    folders,
    counts,
    groups,
    selectionGroups,
    scopeGroups,
    run,
    action,
    updateSettings,
    toggleItem,
    toggleGroupSelection,
    toggleFold,
    toggleFoldAll,
    patchGroup,
    patchItem,
    patchItems,
    renameItem,
    renameGroup,
    copyGroups,
    openCreateGroup,
    openEditGroup,
    openDeleteGroup,
    batch,
    startDrag,
    endDrag,
    dropOn,
    reorderBefore,
    switchView,
    getFullGroup,
  };
}

export type LibraryState = ReturnType<typeof useLibrary>;
