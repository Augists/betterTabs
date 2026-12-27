import { Repository } from "./repository";
import { defaults, normalizeSettings } from "./model";
import { validateMessage, isTrustedPage } from "./messages";
import { runChromeDiagnostics } from "./diagnostics";
export function registerBackground(chrome: typeof globalThis.chrome) {
  const repo = new Repository(chrome);
  let queue: Promise<unknown> = Promise.resolve();
  let omniboxCache: { snapshot: Awaited<ReturnType<Repository["snapshot"]>>; at: number } | null = null;
  function invalidateOmniboxCache() {
    omniboxCache = null;
  }
  function enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = queue.then(async () => {
      try {
        return await fn();
      } finally {
        invalidateOmniboxCache();
      }
    });
    queue = next.catch(() => {});
    return next;
  }
  const libraryUrl = () => chrome.runtime.getURL("index.html");
  const isLibraryTab = (tab?: chrome.tabs.Tab) =>
    !!tab?.url?.startsWith(libraryUrl());

  async function rememberNonLibraryTab(tab?: chrome.tabs.Tab) {
    if (tab?.id === undefined || isLibraryTab(tab)) return;
    await chrome.storage.local.set({
      lastActiveTab: { tabId: tab.id, windowId: tab.windowId },
    });
  }

  async function openLibraryAndRemember(query = "", preferredTab?: chrome.tabs.Tab) {
    if (preferredTab) {
      await rememberNonLibraryTab(preferredTab);
    } else {
      const [active] = await chrome.tabs.query({
        active: true,
        lastFocusedWindow: true,
      });
      await rememberNonLibraryTab(active);
    }
    return repo.openLibrary(query);
  }

  async function returnToPreviousTab(preferredWindowId?: number) {
    const stored = (await chrome.storage.local.get("lastActiveTab"))
      .lastActiveTab as { tabId?: number; windowId?: number } | undefined;

    if (typeof stored?.tabId === "number") {
      try {
        const tab = await chrome.tabs.get(stored.tabId);
        if (tab?.id !== undefined && !isLibraryTab(tab)) {
          await chrome.tabs.update(tab.id, { active: true });
          if (tab.windowId !== undefined) {
            await chrome.windows.update(tab.windowId, { focused: true });
          }
          return { switched: true, tabId: tab.id };
        }
      } catch {
        /* Previously focused tab was closed; fall through to recency fallback. */
      }
    }

    const candidates = (
      await chrome.tabs.query(
        preferredWindowId === undefined ? {} : { windowId: preferredWindowId },
      )
    )
      .filter((t) => t.id !== undefined && !isLibraryTab(t))
      .sort(
        (a, b) =>
          (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0) ||
          Number(!!b.active) - Number(!!a.active) ||
          (b.index ?? 0) - (a.index ?? 0),
      );

    let fallback = candidates[0];
    if (!fallback && preferredWindowId !== undefined) {
      fallback = (await chrome.tabs.query({}))
        .filter((t) => t.id !== undefined && !isLibraryTab(t))
        .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0];
    }

    if (fallback?.id !== undefined) {
      await chrome.tabs.update(fallback.id, { active: true });
      if (fallback.windowId !== undefined) {
        await chrome.windows.update(fallback.windowId, { focused: true });
      }
      return { switched: true, tabId: fallback.id };
    }
    return { switched: false };
  }

  async function report(error: unknown) {
    await chrome.storage.local.set({ lastError: String(error) });
    await chrome.action.setBadgeText({ text: "!" });
    await chrome.action.setBadgeBackgroundColor({ color: "#bb463b" });
  }
  async function dispatch(
    input: unknown,
    sender?: chrome.runtime.MessageSender,
  ) {
    const m = validateMessage(input);
    switch (m.type) {
      case "diagnostics":
        return runChromeDiagnostics(chrome);
      case "snapshot":
        return repo.snapshot();
      case "archive":
        return repo.archive(
          m.scope,
          sender?.tab?.windowId ?? m.windowId,
          m.currentId,
        );
      case "restore":
        return repo.restore(
          m.id,
          m.ids,
          m.newWindow,
          sender?.tab?.windowId ?? m.windowId,
          m.keep,
        );
      case "return-tab":
        return returnToPreviousTab(sender?.tab?.windowId ?? m.windowId);
      case "patch":
        return repo.patch(m.id, m.patch, m.title);
      case "create":
        return repo.create(m.title || "新建标签组", []);
      case "trash":
        return repo.trash(m.id, m.ids);
      case "move":
        return repo.move(m.from, m.to, m.ids, m.index, m.before);
      case "reorder": {
        const a = await repo.group(m.id);
        if (a.meta.locked) throw new Error("请先解锁。");
        if (m.toTop) {
          const node = (await chrome.bookmarks.get(a.id))[0];
          return chrome.bookmarks.move(a.id, {
            parentId: node.parentId,
            index: 0,
          });
        }
        const b = await repo.group(m.before!);
        if (b.meta.locked) throw new Error("请先解锁。");
        const node = (await chrome.bookmarks.get(b.id))[0];
        return chrome.bookmarks.move(a.id, {
          parentId: node.parentId,
          index: node.index,
        });
      }
      case "item":
        return repo.patchItems(m.id, [m.url], m.patch, true);
      case "items-patch":
        return repo.patchItems(m.id, m.urls, m.patch, false);
      case "rename-item":
        return repo.renameItem(m.id, m.itemId, m.title);
      case "import":
        return repo.importText(m.text);
      case "import-backup":
        return repo.importBackup(m.text);
      case "purge": {
        const g = await repo.group(m.id);
        if (!g.meta.trashed || g.meta.locked)
          throw new Error("仅可永久删除回收站中未锁定的组。");
        if ((await chrome.bookmarks.getChildren(g.id)).some((n) => !n.url))
          throw new Error("此组包含子文件夹，请先移出，避免误删。");
        return chrome.bookmarks.removeTree(g.id);
      }
      case "settings": {
        const settings = normalizeSettings({
          ...(await repo.settings()),
          ...m.settings,
        });
        await chrome.storage.local.set({ settings });
        await chrome.action.setPopup({
          popup: settings.popup ? "index.html?popup=1" : "",
        });
        return;
      }
      case "library":
        return openLibraryAndRemember();
      case "bookmarks": {
        const root = await repo.ensureRoot();
        if (chrome.runtime.getURL("").startsWith("moz-extension:"))
          throw new Error("Firefox 请按 Ctrl+Shift+O 打开书签管理器，在“其他书签”中查看 BetterTab 文件夹。");
        return chrome.tabs.create({
          url: navigator.userAgent.includes("Edg/")
            ? "edge://favorites/"
            : `chrome://bookmarks/?id=${root.id}`,
        });
      }
      case "clear-error":
        await chrome.storage.local.remove("lastError");
        await chrome.action.setBadgeText({ text: "" });
        return;
      default:
        throw new Error("未知操作。");
    }
  }
  chrome.runtime.onMessage.addListener((m, sender, respond) => {
    if (!isTrustedPage(sender, chrome.runtime)) return;
    enqueue(() => dispatch(m, sender)).then(
      (data) => respond({ ok: true, data }),
      (error) => respond({ ok: false, error: String(error) }),
    );
    return true;
  });
  chrome.runtime.onInstalled.addListener(() => {
    void enqueue(async () => {
      await chrome.contextMenus.removeAll();
      const entries = {
        window: "归档当前窗口",
        current: "只归档此标签",
        selected: "归档选中的标签",
        others: "归档其他标签",
        left: "归档左侧标签",
        right: "归档右侧标签",
        all: "归档所有窗口",
        library: "打开栖签",
      };
      for (const [id, title] of Object.entries(entries))
        chrome.contextMenus.create({ id, title, contexts: ["all"] });
      const settings = { ...defaults, ...(await repo.settings()) };
      await chrome.action.setPopup({
        popup: settings.popup ? "index.html?popup=1" : "",
      });
    }).catch(report);
  });
  chrome.runtime.onStartup.addListener(() => {
    void enqueue(async () => {
      const settings = await repo.settings();
      await chrome.action.setPopup({
        popup: settings.popup ? "index.html?popup=1" : "",
      });
    }).catch(report);
  });
  chrome.tabs.onActivated?.addListener(({ tabId }) => {
    void chrome.tabs
      .get(tabId)
      .then((tab) => rememberNonLibraryTab(tab))
      .catch(() => {});
  });
  chrome.action.onClicked.addListener((tab) => {
    void enqueue(() => repo.archive("window", tab.windowId, tab.id)).catch(
      report,
    );
  });
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    void enqueue<unknown>(() =>
      info.menuItemId === "library"
        ? openLibraryAndRemember("", tab)
        : repo.archive(String(info.menuItemId), tab?.windowId, tab?.id),
    ).catch(report);
  });
  chrome.commands.onCommand.addListener((command) => {
    if (command !== "open-library" && command !== "archive-window") return;
    void enqueue<unknown>(() =>
      command === "open-library"
        ? openLibraryAndRemember()
        : repo.archive("window"),
    ).catch(report);
  });
  chrome.omnibox.onInputEntered.addListener((text) => {
    void openLibraryAndRemember(text).catch(report);
  });
  chrome.omnibox.onInputChanged.addListener((text, suggest) => {
    const escaped = (s: string) =>
      s.replace(
        /[<>&]/g,
        (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!,
      );
    const loadSnapshot = async () => {
      if (omniboxCache && Date.now() - omniboxCache.at < 1500) {
        return omniboxCache.snapshot;
      }
      const snapshot = await repo.snapshot();
      omniboxCache = { snapshot, at: Date.now() };
      return snapshot;
    };
    void loadSnapshot()
      .then((s) =>
        suggest(
          s.groups
            .filter((g) => !g.meta.trashed)
            .flatMap((g) => g.items)
            .filter((t) =>
              `${t.title} ${t.url}`.toLowerCase().includes(text.toLowerCase()),
            )
            .slice(0, 6)
            .map((t) => ({ content: t.title, description: escaped(t.title) })),
        ),
      )
      .catch(() => suggest([]));
  });

  return {
    dispatch: (m: unknown, sender?: chrome.runtime.MessageSender) =>
      enqueue(() => dispatch(m, sender)),
    idle: () => queue,
  };
}
