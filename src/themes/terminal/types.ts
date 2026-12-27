export const VIEW_ORDER = [
  "all",
  "starred",
  "quick",
  "tasks",
  "trash",
] as const;

export type InsertCursorMode = "start" | "end" | "select" | "clear";

export type InsertTarget =
  | {
      kind: "item";
      groupId: string;
      itemId: string;
      original: string;
      cursor: InsertCursorMode;
    }
  | {
      kind: "group";
      groupId: string;
      original: string;
      cursor: InsertCursorMode;
    }
  | null;
