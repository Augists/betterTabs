import { beforeEach, describe, expect, it, vi } from "vitest";
import { demoRequest, resetDemoData } from "./demo";
import { isImeComposing } from "./lib/format";
import type { Snapshot } from "./model";

describe("demo adapter parity and IME guard", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    });
    resetDemoData();
  });

  it("preserves and prunes item metadata across demo moves and respects before anchor", async () => {
    const snap = (await demoRequest({ type: "snapshot" })) as Snapshot;
    const g0 = snap.groups[0];
    const g2 = snap.groups[2];
    const starredItem = g0.items[0];
    expect(starredItem.starred).toBe(true);

    // Move starred item from g0 into g2 before g2's second item
    await demoRequest({
      type: "move",
      from: g0.id,
      to: g2.id,
      ids: [starredItem.id],
      before: g2.items[1].id,
    });

    const after = (await demoRequest({ type: "snapshot" })) as Snapshot;
    const nextG0 = after.groups.find((g) => g.id === g0.id)!;
    const nextG2 = after.groups.find((g) => g.id === g2.id)!;
    expect(nextG2.items[1].id).toBe(starredItem.id);
    expect(nextG2.meta.items?.[starredItem.url]?.starred).toBe(true);
    expect(nextG0.meta.items?.[starredItem.url]).toBeUndefined();

    // Moving into a trashed group is rejected
    const trashed = after.groups.find((g) => g.meta.trashed)!;
    await expect(
      demoRequest({
        type: "move",
        from: nextG2.id,
        to: trashed.id,
        ids: [nextG2.items[0].id],
      }),
    ).rejects.toThrow("回收站");
  });

  it("supports reorder toTop and batch items-patch while enforcing lock checks", async () => {
    const snap = (await demoRequest({ type: "snapshot" })) as Snapshot;
    const locked = snap.groups.find((g) => g.meta.locked)!;
    const unlocked = snap.groups.find((g) => !g.meta.locked && !g.meta.trashed && g.id !== snap.groups[0].id)!;

    await demoRequest({ type: "reorder", id: unlocked.id, toTop: true });
    const reordered = (await demoRequest({ type: "snapshot" })) as Snapshot;
    expect(reordered.groups[0].id).toBe(unlocked.id);

    await expect(
      demoRequest({ type: "reorder", id: locked.id, toTop: true }),
    ).rejects.toThrow("解锁");

    await demoRequest({
      type: "items-patch",
      id: unlocked.id,
      urls: unlocked.items.map((t) => t.url),
      patch: { quick: true },
    });
    const patched = (await demoRequest({ type: "snapshot" })) as Snapshot;
    const target = patched.groups.find((g) => g.id === unlocked.id)!;
    expect(target.items.every((t) => t.quick)).toBe(true);
  });

  it("detects IME composition across native and synthetic keyboard events", () => {
    expect(isImeComposing({ isComposing: true })).toBe(true);
    expect(isImeComposing({ nativeEvent: { isComposing: true } })).toBe(true);
    expect(isImeComposing({ keyCode: 229 })).toBe(true);
    expect(isImeComposing({ isComposing: false, keyCode: 13 })).toBe(false);
  });
});
