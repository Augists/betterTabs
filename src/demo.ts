import {
  defaults,
  freshMeta,
  parseText,
  parseBackup,
  normalizeSettings,
  type Snapshot,
  type Group,
  type Item,
  type Meta,
} from "./model";

type SeedLink = [
  string,
  string,
  Partial<Pick<Item, "starred" | "quick" | "task" | "native">>?,
];

const make = (
  title: string,
  folder: string,
  links: SeedLink[],
  extra: Partial<Meta> = {},
): Group => {
  const metaItems: Record<string, Partial<Item>> = {};
  const items: Item[] = links.map(([linkTitle, url, itemExtra]) => {
    if (itemExtra) metaItems[url] = itemExtra;
    return {
      id: crypto.randomUUID(),
      title: linkTitle,
      url,
      ...itemExtra,
    };
  });
  return {
    id: crypto.randomUUID(),
    rootId: "demo",
    title,
    meta: { ...freshMeta(), folder, items: metaItems, ...extra },
    items,
  };
};

export const seed = (): Snapshot => ({
  demo: true,
  roots: [],
  settings: { ...defaults, columns: 2, theme: "dark" },
  groups: [
    make(
      "前端架构与排版参考",
      "设计与排版",
      [
        [
          "Practical Typography — 现代网页排版指南",
          "https://practicaltypography.com/",
          { starred: true },
        ],
        [
          "Rauno Freiberg — Web Interface Guidelines",
          "https://rauno.me/craft",
          { quick: true, task: "todo" },
        ],
        [
          "Emil Kowalski — Why animations matter in UI",
          "https://emilkowal.ski/ui/great-animations",
          { native: { key: "g1", title: "动效参考", color: "blue" } },
        ],
        [
          "Linear Design — Crafting calm software",
          "https://linear.app/method",
          { native: { key: "g1", title: "动效参考", color: "blue" } },
        ],
        [
          "Radix Primitives — Dialog & Accessibility",
          "https://www.radix-ui.com/primitives",
          { task: "done" },
        ],
      ],
      {
        starred: true,
        quick: true,
        created: Date.now() - 1000 * 60 * 35,
        note: "重构前端时重点参考：减少多余边框和装饰，先确定字号层级和留白节奏。",
      },
    ),
    make(
      "浏览器扩展 MV3 踩坑记录",
      "研发文档",
      [
        [
          "Chrome Bookmarks API — Sync & Folder Types",
          "https://developer.chrome.com/docs/extensions/reference/api/bookmarks",
          { task: "todo", starred: true },
        ],
        [
          "MDN — Manifest V3 migration & Firefox differences",
          "https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Develop_extensions_for_Firefox_for_Android",
          { native: { key: "g2", title: "Firefox", color: "orange" } },
        ],
        [
          "Chrome tabGroups API — Grouping & Colors",
          "https://developer.chrome.com/docs/extensions/reference/api/tabGroups",
        ],
        [
          "Vitest — Fast Unit Test Framework",
          "https://vitest.dev/guide/",
          { task: "done" },
        ],
      ],
      {
        locked: true,
        created: Date.now() - 1000 * 60 * 60 * 6,
        note: "锁定常驻参考组：恢复标签时不会移除书签。",
      },
    ),
    make(
      "周末深度阅读清单",
      "稍后阅读",
      [
        [
          "Local-First Software: You Own Your Data, in spite of the Cloud",
          "https://www.inkandswitch.com/local-first/",
          { task: "todo", quick: true },
        ],
        [
          "SQLite as an Application File Format",
          "https://www.sqlite.org/appfileformat.html",
        ],
        [
          "Things 3 — Design Notes & Craft",
          "https://culturedcode.com/things/",
        ],
      ],
      {
        created: Date.now() - 1000 * 60 * 60 * 27,
      },
    ),
    make(
      "京都秋季行程备忘",
      "生活",
      [
        [
          "惠文社一乘寺店 — 京都独立书店",
          "https://www.keibunsha-books.com/",
          { starred: true },
        ],
        [
          "JR West — 关西广域周游券路线图",
          "https://www.westjr.co.jp/global/sc/",
        ],
        [
          "鸭川沿岸散步与咖啡店地图",
          "https://maps.google.com/?q=Kamogawa+Kyoto",
        ],
      ],
      {
        created: Date.now() - 1000 * 60 * 60 * 52,
      },
    ),
    make(
      "已过期的临时比价标签",
      "生活",
      [
        ["机械键盘轴体参数对照表", "https://example.com/switches"],
        ["显示器色域评测合集", "https://example.com/monitors"],
      ],
      {
        trashed: true,
        created: Date.now() - 1000 * 60 * 60 * 96,
      },
    ),
  ],
});

let state: Snapshot | undefined;

function get(): Snapshot {
  if (!state) {
    try {
      const saved = JSON.parse(
        localStorage.getItem("bettertab-demo") || "null",
      );
      if (saved && Array.isArray(saved.groups)) {
        state = saved;
      } else {
        state = seed();
      }
    } catch {
      state = seed();
    }
  }
  return state!;
}

export function resetDemoData(): Snapshot {
  state = seed();
  localStorage.setItem("bettertab-demo", JSON.stringify(state));
  return structuredClone(state);
}

export async function demoRequest(m: any): Promise<any> {
  const s = get();
  const g = s.groups.find((g) => g.id === m.id);
  switch (m.type) {
    case "snapshot":
      s.settings = normalizeSettings(s.settings);
      return structuredClone(s);
    case "settings":
      s.settings = normalizeSettings({ ...s.settings, ...m.settings });
      break;
    case "create": {
      const newGroup = make(m.title || "新建标签组", "", []);
      s.groups.unshift(newGroup);
      localStorage.setItem("bettertab-demo", JSON.stringify(s));
      return newGroup.id;
    }
    case "patch":
      if (g) {
        if (
          g.meta.locked &&
          (m.title !== undefined ||
            Object.keys(m.patch).some((k) => k !== "locked"))
        )
          throw new Error("请先解锁此分组。");
        g.meta = { ...g.meta, ...m.patch };
        if (m.title !== undefined) g.title = m.title.trim() || "未命名标签组";
      }
      break;
    case "item":
      if (g) {
        if (g.meta.locked) throw new Error("请先解锁此组。");
        g.meta.items = {
          ...g.meta.items,
          [m.url]: { ...g.meta.items?.[m.url], ...m.patch },
        };
        g.items = g.items.map((t) =>
          t.url === m.url ? { ...t, ...m.patch } : t,
        );
      }
      break;
    case "items-patch":
      if (g) {
        if (g.meta.locked) throw new Error("请先解锁此组。");
        const urlSet = new Set<string>(m.urls);
        g.meta.items = { ...g.meta.items };
        for (const url of urlSet) {
          if (g.items.some((t) => t.url === url)) {
            g.meta.items[url] = { ...g.meta.items[url], ...m.patch };
          }
        }
        g.items = g.items.map((t) =>
          urlSet.has(t.url) ? { ...t, ...m.patch } : t,
        );
      }
      break;
    case "rename-item":
      if (g) {
        if (g.meta.locked) throw new Error("请先解锁此组。");
        const nextTitle = String(m.title || "").trim();
        if (!nextTitle) throw new Error("标题不能为空。");
        const exists = g.items.some((t) => t.id === m.itemId);
        if (!exists) throw new Error("条目不存在。");
        g.items = g.items.map((t) =>
          t.id === m.itemId ? { ...t, title: nextTitle } : t,
        );
      }
      break;
    case "trash":
      if (g) {
        if (g.meta.locked) throw new Error("锁定组不能删除。");
        if (m.ids) {
          const dest = make(`来自 ${g.title}`, "", [], { trashed: true });
          dest.items = g.items.filter((t) => m.ids.includes(t.id));
          g.items = g.items.filter((t) => !m.ids.includes(t.id));
          s.groups.push(dest);
        } else g.meta.trashed = true;
      }
      break;
    case "purge":
      if (g?.meta.trashed) s.groups = s.groups.filter((x) => x !== g);
      break;
    case "move": {
      const from = s.groups.find((g) => g.id === m.from),
        to = s.groups.find((g) => g.id === m.to);
      if (from && to) {
        if (from.meta.locked || to.meta.locked || to.meta.trashed)
          throw new Error("锁定组或回收站不接受移动。");
        if (m.before && m.ids.includes(m.before)) break;
        const items = from.items.filter((t) => m.ids.includes(t.id));
        if (from !== to) {
          to.meta.items = { ...to.meta.items };
          for (const t of items) {
            if (from.meta.items?.[t.url]) {
              to.meta.items[t.url] = from.meta.items[t.url];
            }
          }
        }
        from.items = from.items.filter((t) => !m.ids.includes(t.id));
        let insertAt = to.items.length;
        if (m.before) {
          const anchorIdx = to.items.findIndex((t) => t.id === m.before);
          if (anchorIdx >= 0) insertAt = anchorIdx;
        } else if (m.index !== undefined) {
          insertAt = Math.min(m.index, to.items.length);
        }
        to.items.splice(insertAt, 0, ...items);
        if (from !== to && from.meta.items) {
          const remainingUrls = new Set(from.items.map((t) => t.url));
          const nextFromMeta: Record<string, Partial<Item>> = {};
          for (const [url, metaVal] of Object.entries(from.meta.items)) {
            if (remainingUrls.has(url)) nextFromMeta[url] = metaVal;
          }
          from.meta.items = nextFromMeta;
        }
      }
      break;
    }
    case "reorder": {
      const a = s.groups.find((x) => x.id === m.id);
      if (a) {
        if (a.meta.locked) throw new Error("请先解锁。");
        if (m.toTop) {
          s.groups = [a, ...s.groups.filter((x) => x !== a)];
          break;
        }
        const b = s.groups.find((x) => x.id === m.before);
        if (b?.meta.locked) throw new Error("请先解锁。");
        s.groups = s.groups.filter((x) => x !== a);
        const idx = s.groups.findIndex((x) => x.id === m.before);
        s.groups.splice(idx < 0 ? 0 : idx, 0, a);
      }
      break;
    }
    case "import":
      for (const x of parseText(m.text))
        s.groups.unshift(
          make(
            x.title,
            "",
            x.items.map((t) => [t.title, t.url]),
          ),
        );
      break;
    case "import-backup":
      for (const g of parseBackup(m.text)) {
        const imported = make(
          g.title,
          g.meta.folder || "",
          g.items.map((t) => [t.title, t.url]),
          { ...g.meta, uuid: crypto.randomUUID() },
        );
        imported.items = imported.items.map((t) => ({
          ...g.meta.items?.[t.url],
          ...t,
        }));
        s.groups.unshift(imported);
      }
      break;
    case "diagnostics":
      throw new Error("请在已加载的浏览器扩展中运行自检。");
    case "return-tab":
      return { switched: false, demo: true };
    case "restore":
      throw new Error("当前为演示模式：加载扩展后可直接恢复真实浏览器标签。");
    case "archive":
      throw new Error("当前为演示模式：加载扩展后即可一键归档当前窗口。");
    case "bookmarks":
      throw new Error("演示模式不会访问真实书签，请在扩展中打开。");
    case "clear-error":
      delete s.lastError;
      break;
  }
  localStorage.setItem("bettertab-demo", JSON.stringify(s));
}

export const isExtension =
  typeof chrome !== "undefined" && !!chrome.runtime?.id;

export async function request<T = any>(message: any): Promise<T> {
  if (!isExtension) {
    if (
      location.protocol === "chrome-extension:" ||
      location.protocol === "moz-extension:"
    )
      throw new Error("扩展连接已失效，请刷新管理页。");
    return demoRequest(message);
  }
  if (
    (message.type === "archive" ||
      message.type === "restore" ||
      message.type === "return-tab") &&
    message.windowId === undefined
  ) {
    message = { ...message, windowId: (await chrome.windows.getCurrent()).id };
  }
  const response = await chrome.runtime.sendMessage(message);
  if (!response?.ok)
    throw new Error(response?.error || "后台未响应，请重新加载扩展。");
  return response.data;
}
