import type { Group } from "../model";

export const VIEW_TITLES: Record<string, string> = {
  all: "全部归档",
  starred: "星标收藏",
  quick: "快捷列表",
  tasks: "待办任务",
  trash: "回收站",
};

export const isFirefox = navigator.userAgent.includes("Firefox/");
export const browserName = isFirefox
  ? "Firefox"
  : navigator.userAgent.includes("Edg/")
    ? "Edge"
    : "Chrome";

export const APP_VERSION = "0.4.0";

export function getHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "") || "本地文件";
  } catch {
    return url;
  }
}

export function getDomainHue(url: string): number {
  const host = getHost(url);
  let hash = 0;
  for (let i = 0; i < host.length; i++) {
    hash = (hash * 31 + host.charCodeAt(i)) >>> 0;
  }
  return hash % 360;
}

export function getDomainInitial(url: string): string {
  const host = getHost(url);
  const ch = host.replace(/^[^a-zA-Z0-9\u4e00-\u9fa5]+/, "").slice(0, 1);
  return (ch || "•").toUpperCase();
}

export function formatGroupTime(ts: number): string {
  const now = new Date();
  const date = new Date(ts);
  const diffMs = now.getTime() - ts;
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "刚刚";
  if (diffMin < 60) return `${diffMin} 分钟前`;

  const sameDay =
    now.getFullYear() === date.getFullYear() &&
    now.getMonth() === date.getMonth() &&
    now.getDate() === date.getDate();
  const hm = date.toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  if (sameDay) return `今天 ${hm}`;

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    yesterday.getFullYear() === date.getFullYear() &&
    yesterday.getMonth() === date.getMonth() &&
    yesterday.getDate() === date.getDate()
  ) {
    return `昨天 ${hm}`;
  }

  return date.toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function downloadFile(
  content: string,
  filename: string,
  type = "text/plain",
) {
  const url = URL.createObjectURL(
    new Blob([content], { type: `${type};charset=utf-8` }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getSyncLabel(
  demo: boolean | undefined,
  roots: { id: string; syncing: boolean | null }[],
): { text: string; online: boolean } {
  if (demo) return { text: "离线演示", online: false };
  if (roots.some((r) => r.syncing === true))
    return { text: "账号书签已接入", online: true };
  if (roots.some((r) => r.syncing === null))
    return { text: "浏览器书签", online: true };
  return { text: "本地书签", online: false };
}

export const NATIVE_COLOR_HEX: Record<string, string> = {
  grey: "#71717a",
  blue: "#3b82f6",
  red: "#ef4444",
  yellow: "#eab308",
  green: "#22c55e",
  pink: "#ec4899",
  purple: "#a855f7",
  cyan: "#06b6d4",
  orange: "#f97316",
};

export function countStarredGroups(live: Group[]): number {
  return live.filter((g) => g.meta.starred || g.items.some((t) => t.starred))
    .length;
}
