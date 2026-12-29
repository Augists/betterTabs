import { describe, it, expect, vi } from "vitest";
import { Repository } from "./repository";
import {
  META_URL,
  encodeMeta,
  exportText,
  freshMeta,
  parseText,
  safeUrl,
  shareHtml,
} from "./model";

import { fixture } from "./test/chrome";

describe("archive data safety", () => {
  it("saves ordinary bookmarks before closing source tabs", async () => {
    const { repo, api } = fixture();
    expect(await repo.archive("window")).toEqual({ saved: 2, closed: 2 });
    const snapshot = await repo.snapshot();
    expect(snapshot.groups[0].items.map((t) => t.url)).toEqual([
      "https://a.test/",
      "https://b.test/",
    ]);
    expect(snapshot.roots[0].syncing).toBe(true);
    expect(api.bookmarks.create.mock.invocationCallOrder.at(-1)).toBeLessThan(
      api.tabs.remove.mock.invocationCallOrder[0],
    );
  });
  it("never closes source tabs when a bookmark write fails mid-archive", async () => {
    const { repo, api } = fixture({ failAt: 6 });
    await expect(repo.archive("window")).rejects.toThrow("Disk full");
    expect(api.tabs.remove).not.toHaveBeenCalled();
    expect((await repo.snapshot()).groups[0].items).toHaveLength(1);
  });
  it("does not close tabs that navigated after being saved", async () => {
    const { repo, api } = fixture({ navigate: true });
    expect((await repo.archive("window")).closed).toBe(0);
    expect(api.tabs.remove).not.toHaveBeenCalled();
  });
  it("skips duplicates without closing them", async () => {
    const { repo, api } = fixture();
    await repo.create("Existing", [{ title: "A", url: "https://a.test/" }]);
    expect(await repo.archive("window")).toEqual({ saved: 1, closed: 1 });
    expect(api.tabs.remove).toHaveBeenCalledWith(11);
  });
  it("skips pinned tabs, excluded domains, and extension pages", async () => {
    const { repo, api, tabs, storage } = fixture();
    (tabs[0] as any).pinned = true;
    storage.settings = { excluded: "b.test" };
    tabs.push({
      ...tabs[0],
      id: 12,
      url: "chrome-extension://test/index.html",
    });
    expect((await repo.archive("window")).saved).toBe(0);
    expect(api.tabs.remove).not.toHaveBeenCalled();
  });
  it("honors left/right/current selection", async () => {
    const f = fixture();
    expect((await f.repo.archive("right", 1, 10)).saved).toBe(1);
    expect(f.api.tabs.remove).toHaveBeenCalledWith(11);
    const g = fixture();
    expect((await g.repo.archive("current", 1, 10)).saved).toBe(1);
    expect(g.api.tabs.remove).toHaveBeenCalledWith(10);
  });
  it("reports local-only storage truthfully", async () => {
    const { repo } = fixture({ account: false });
    await repo.create("test", []);
    expect((await repo.snapshot()).roots[0].syncing).toBe(false);
  });
});
describe("restoration and organization", () => {
  it("retains the entire archive if restoring a later tab fails", async () => {
    const { repo, api } = fixture({ failTab: 2 });
    const id = await repo.create("G", [
      { title: "A", url: "https://a.test/" },
      { title: "B", url: "https://b.test/" },
    ]);
    await expect(repo.restore(id)).rejects.toThrow("恢复未全部完成");
    expect(api.bookmarks.remove).not.toHaveBeenCalled();
    expect((await repo.group(id)).items).toHaveLength(2);
  });
  it("removes successfully restored items unless the group is locked", async () => {
    const { repo } = fixture();
    const id = await repo.create("G", [{ title: "A", url: "https://a.test/" }]);
    await repo.patch(id, { locked: true });
    await repo.restore(id);
    expect((await repo.group(id)).items).toHaveLength(1);
    await expect(repo.trash(id)).rejects.toThrow("锁定");
    await expect(repo.patch(id, { note: "change" })).rejects.toThrow("解锁");
    await repo.patch(id, { locked: false });
    await repo.restore(id);
    expect((await repo.group(id)).items).toHaveLength(0);
  });
  it("retains bookmarks if the group is trashed while tabs are opening", async () => {
    const { repo, api } = fixture();
    const id = await repo.create("G", [{ title: "A", url: "https://a.test/" }]);
    api.tabs.create.mockImplementationOnce(async () => {
      // Simulate bookmark sync changing the group mid-restore.
      await repo.trash(id);
      return { id: 51 };
    });

    expect(await repo.restore(id)).toBe(1);
    expect(api.bookmarks.remove).not.toHaveBeenCalled();
    const group = await repo.group(id);
    expect(group.meta.trashed).toBe(true);
    expect(group.items).toHaveLength(1);
  });
  it("moves deleted items to a recoverable group", async () => {
    const { repo } = fixture();
    const id = await repo.create("G", [{ title: "A", url: "https://a.test/" }]);
    const g = await repo.group(id);
    await repo.trash(id, [g.items[0].id]);
    const trash = (await repo.snapshot()).groups.find((g) => g.meta.trashed)!;
    expect(trash.items[0].url).toBe("https://a.test/");
    await repo.patch(trash.id, { trashed: false });
    expect((await repo.group(trash.id)).meta.trashed).toBe(false);
  });
  it("can reconstruct metadata on another device without local storage", async () => {
    const { repo, api } = fixture();
    const id = await repo.create(
      "Portable",
      [{ title: "A", url: "https://a.test/" }],
      {
        starred: true,
        note: "同步笔记",
        items: { "https://a.test/": { task: "todo" } },
      },
    );
    const rebuilt = await new Repository(api).group(id);
    expect(rebuilt.meta.note).toBe("同步笔记");
    expect(rebuilt.items[0].task).toBe("todo");
  });
  it("does not hide links when metadata is malformed", async () => {
    const { repo, api } = fixture();
    const id = await repo.create("Broken meta", [
      { title: "A", url: "https://a.test/" },
    ]);
    const meta = (await api.bookmarks.getChildren(id)).find((n: any) =>
      n.url?.startsWith(META_URL),
    );
    await api.bookmarks.update(meta.id, { url: META_URL + "bad" });
    expect((await repo.group(id)).items).toHaveLength(1);
  });
  it("does not mistake a nested group named BetterTab for a second root", async () => {
    const { repo } = fixture();
    await repo.create("BetterTab", []);
    expect((await repo.snapshot()).roots).toHaveLength(1);
  });
  it("protects nested folders from group deletion", async () => {
    const { repo, api } = fixture();
    const id = await repo.create("Parent", []);
    await api.bookmarks.create({ parentId: id, title: "Child" });
    await expect(repo.trash(id)).rejects.toThrow("子文件夹");
    expect((await repo.group(id)).meta.trashed).not.toBe(true);
  });
  it("reads externally renamed bookmarks without a local database", async () => {
    const { repo, api } = fixture();
    const id = await repo.create("G", [
      { title: "Original", url: "https://a.test/" },
    ]);
    const item = (await repo.group(id)).items[0];
    await api.bookmarks.update(item.id, {
      title: "Changed in bookmark manager",
    });
    expect((await repo.group(id)).items[0].title).toBe(
      "Changed in bookmark manager",
    );
  });
  it("rejects moving into a locked group before modifying bookmarks", async () => {
    const { repo, api } = fixture();
    const from = await repo.create("From", [
      { title: "A", url: "https://a.test/" },
    ]);
    const to = await repo.create("To", [], { locked: true });
    await expect(
      repo.move(from, to, [(await repo.group(from)).items[0].id]),
    ).rejects.toThrow("锁定");
    expect(api.bookmarks.move).not.toHaveBeenCalled();
  });
});
describe("library tab placement", () => {
  it("opens the library as a pinned tab", async () => {
    const { repo, api } = fixture();
    await repo.openLibrary();
    expect(api.tabs.create).toHaveBeenCalledWith({
      url: "chrome-extension://test/index.html",
      pinned: true,
    });
  });
  it("reuses and pins an existing unpinned library tab", async () => {
    const { repo, api, tabs } = fixture();
    tabs.push({
      id: 12,
      windowId: 2,
      index: 4,
      title: "栖签",
      url: "chrome-extension://test/index.html",
      active: false,
      highlighted: false,
      groupId: -1,
    });
    await repo.openLibrary("design notes");
    expect(api.tabs.create).not.toHaveBeenCalled();
    expect(api.tabs.update).toHaveBeenCalledWith(12, {
      active: true,
      pinned: true,
      url: "chrome-extension://test/index.html?q=design%20notes",
    });
    expect(api.windows.update).toHaveBeenCalledWith(2, { focused: true });
  });
});
describe("portable import and export", () => {
  it("preserves pipes in titles and empty-line group boundaries", () => {
    const result = parseText("https://a.test/ | A | B\r\n\r\nhttps://b.test/");
    expect(result).toHaveLength(2);
    expect(result[0].items[0].title).toBe("A | B");
  });
  it("rejects executable schemes before writing anything", async () => {
    const { repo, api } = fixture();
    await expect(
      repo.importText("https://a.test/\n\njavascript:alert(1)"),
    ).rejects.toThrow();
    expect(api.bookmarks.create).not.toHaveBeenCalled();
    expect(safeUrl("data:text/html,test")).toBe(false);
  });
  it("escapes HTML exports and emits no script", async () => {
    const { repo } = fixture();
    const id = await repo.create("<img src=x onerror=alert(1)>", [
      { title: "<script>alert(1)</script>", url: 'https://a.test/?x="' },
    ]);
    const g = await repo.group(id);
    const html = shareHtml([g]);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(exportText([g])).toContain(" | ");
  });
  it("encodes unicode metadata in a portable reserved URL", () => {
    expect(encodeMeta({ ...freshMeta(), note: "你好" })).toMatch(
      /^https:\/\/bettertab\.invalid\/meta\/v1#/,
    );
  });
});

describe("performance, metadata pruning, and cross-browser guards", () => {
  it("prunes moved and trashed URL metadata instead of copying stale keys", async () => {
    const { repo } = fixture();
    const idA = await repo.create(
      "Group A",
      [
        { title: "A", url: "https://a.test/" },
        { title: "B", url: "https://b.test/" },
      ],
      {
        items: {
          "https://a.test/": { starred: true },
          "https://b.test/": { task: "todo" },
        },
      },
    );
    const idB = await repo.create("Group B", []);
    const gA = await repo.group(idA);
    await repo.move(idA, idB, [gA.items[0].id]);

    expect((await repo.group(idA)).meta.items).toEqual({
      "https://b.test/": { task: "todo" },
    });
    expect((await repo.group(idB)).meta.items).toEqual({
      "https://a.test/": { starred: true },
    });

    const gA2 = await repo.group(idA);
    await repo.trash(idA, [gA2.items[0].id]);
    expect((await repo.group(idA)).meta.items).toEqual({});
    const trashed = (await repo.snapshot()).groups.find((g) => g.meta.trashed)!;
    expect(trashed.meta.items).toEqual({
      "https://b.test/": { task: "todo" },
    });
  });

  it("avoids full-tree snapshot scans per item during restore and prunes removed metadata", async () => {
    const { repo, api } = fixture();
    const id = await repo.create(
      "Batch",
      [
        { title: "A", url: "https://a.test/" },
        { title: "B", url: "https://b.test/" },
        { title: "C", url: "https://c.test/" },
      ],
      {
        items: {
          "https://a.test/": { starred: true },
          "https://b.test/": { task: "todo" },
        },
      },
    );
    api.bookmarks.getSubTree.mockClear();
    await repo.restore(id);
    // Neither repo.group(id) nor post-restore removal walks getSubTree.
    expect(api.bookmarks.getSubTree).toHaveBeenCalledTimes(0);
    const after = await repo.group(id);
    expect(after.items).toHaveLength(0);
    expect(after.meta.items).toEqual({});
  });

  it("reads a nested folder group directly with full logical path without getSubTree", async () => {
    const { repo, api } = fixture();
    const root = await repo.ensureRoot();
    const parent = await api.bookmarks.create({
      parentId: root.id,
      title: "Work",
    });
    const child = await api.bookmarks.create({
      parentId: parent.id,
      title: "Specs",
    });
    await api.bookmarks.create({
      parentId: child.id,
      title: "RFC",
      url: "https://rfc.test/",
    });
    api.bookmarks.getSubTree.mockClear();
    const g = await repo.group(child.id);
    expect(api.bookmarks.getSubTree).not.toHaveBeenCalled();
    expect(g.rootId).toBe(root.id);
    expect(g.meta.folder).toBe("Work");
    expect(g.items[0].url).toBe("https://rfc.test/");
    await expect(repo.group(root.id)).rejects.toThrow("已被移动或删除");
  });

  it("normalizes tab URLs for dedupe and post-archive verification", async () => {
    const { repo, api, tabs } = fixture();
    tabs[0].url = "https://A.TEST";
    tabs[1].url = "https://b.test";
    await repo.create("Existing", [{ title: "A", url: "https://a.test/" }]);
    const result = await repo.archive("window");
    expect(result).toEqual({ saved: 1, closed: 1 });
    expect(api.tabs.remove).toHaveBeenCalledWith(11);
    expect(api.tabs.remove).not.toHaveBeenCalledWith(10);
  });

  it("degrades gracefully when tabGroups.get throws mid-archive", async () => {
    const { repo, api, tabs } = fixture();
    (tabs[0] as any).groupId = 99;
    api.tabGroups.get.mockRejectedValueOnce(new Error("Group vanished"));
    const result = await repo.archive("window");
    expect(result).toEqual({ saved: 2, closed: 2 });
    const snap = await repo.snapshot();
    expect(snap.groups[0].items[0].native).toBeUndefined();
  });

  it("skips unnecessary metadata writes during same-group reorder", async () => {
    const { repo, api } = fixture();
    const id = await repo.create("Order", [
      { title: "A", url: "https://a.test/" },
      { title: "B", url: "https://b.test/" },
    ]);
    const g = await repo.group(id);
    api.bookmarks.update.mockClear();
    await repo.move(id, id, [g.items[0].id], undefined, g.items[1].id);
    expect(api.bookmarks.update).not.toHaveBeenCalled();
  });

  it("batches multiple item metadata updates in a single metadata write", async () => {
    const { repo, api } = fixture();
    const id = await repo.create("BatchMeta", [
      { title: "A", url: "https://a.test/" },
      { title: "B", url: "https://b.test/" },
      { title: "C", url: "https://c.test/" },
    ]);
    api.bookmarks.update.mockClear();
    api.bookmarks.getSubTree.mockClear();
    await repo.patchItems(
      id,
      ["https://a.test/", "https://c.test/"],
      { starred: true, quick: true },
    );
    expect(api.bookmarks.getSubTree).not.toHaveBeenCalled();
    expect(api.bookmarks.update).toHaveBeenCalledTimes(1);
    const after = await repo.group(id);
    expect(after.items[0].starred).toBe(true);
    expect(after.items[0].quick).toBe(true);
    expect(after.items[1].starred).toBeUndefined();
    expect(after.items[2].starred).toBe(true);
  });

  it("restores and archives safely when browser lacks tabGroups API", async () => {
    const { repo, api, tabs } = fixture();
    (tabs[0] as any).groupId = 3;
    api.tabGroups = undefined;
    api.tabs.group = undefined;

    await expect(repo.archive("window")).resolves.toEqual({ saved: 2, closed: 2 });
    const id = await repo.create("WithNative", [
      {
        title: "A",
        url: "https://a.test/",
        native: { key: "k1", title: "Work", color: "blue" },
      },
    ]);
    await expect(repo.restore(id, undefined, false, 1, true)).resolves.toBe(1);
  });
});
