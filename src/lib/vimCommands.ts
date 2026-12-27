export type TerminalScheme =
  | "tokyonight"
  | "gruvbox"
  | "catppuccin"
  | "nord"
  | "phosphor"
  | "alabaster";

export const TERMINAL_SCHEMES: {
  id: TerminalScheme;
  label: string;
  desc: string;
  isLight?: boolean;
}[] = [
  { id: "tokyonight", label: "tokyonight", desc: "深蓝夜色 · 高可读现代终端" },
  { id: "gruvbox", label: "gruvbox", desc: "暖炭复古 · 橙黄青经典配色" },
  { id: "catppuccin", label: "catppuccin", desc: "摩卡柔紫 · 柔和舒适低刺激" },
  { id: "nord", label: "nord", desc: "极地冷灰 · 冰青克制清晰" },
  { id: "phosphor", label: "phosphor", desc: "荧光绿磷 · 经典黑底终端" },
  {
    id: "alabaster",
    label: "alabaster",
    desc: "暖纸浅色 · 日间清晰墨色终端",
    isLight: true,
  },
];

export type CommandSpec = {
  name: string;
  aliases?: string[];
  usage: string;
  desc: string;
  category: "外观" | "批量操作" | "视图与分栏" | "归档与工具";
  argCandidates?: string[];
};

export const VIM_COMMANDS: CommandSpec[] = [
  {
    name: "colorscheme",
    aliases: ["colo", "cs"],
    usage: ":colo <tokyonight|gruvbox|catppuccin|nord|phosphor|alabaster>",
    desc: "切换终端配色方案",
    category: "外观",
    argCandidates: TERMINAL_SCHEMES.map((s) => s.id),
  },
  {
    name: "theme",
    aliases: ["bg"],
    usage: ":theme <dark|light|system>",
    desc: "切换深浅外观模式",
    category: "外观",
    argCandidates: ["dark", "light", "system"],
  },
  {
    name: "cols",
    aliases: ["columns"],
    usage: ":cols <1|2|3>",
    desc: "设置多栏分屏数量",
    category: "视图与分栏",
    argCandidates: ["1", "2", "3"],
  },
  {
    name: "vsplit",
    aliases: ["vs"],
    usage: ":vsplit",
    desc: "增加一栏（最多 3 栏）",
    category: "视图与分栏",
  },
  {
    name: "only",
    aliases: ["on"],
    usage: ":only",
    desc: "切回单栏专注视图",
    category: "视图与分栏",
  },
  {
    name: "back",
    aliases: ["w", "q", "wq"],
    usage: ":w / :q / :back",
    desc: "释放焦点，切回上一个浏览器标签页",
    category: "视图与分栏",
  },
  {
    name: "view",
    aliases: ["v"],
    usage: ":view <all|starred|quick|tasks|trash>",
    desc: "切换主视图",
    category: "视图与分栏",
    argCandidates: ["all", "starred", "quick", "tasks", "trash"],
  },
  {
    name: "cd",
    usage: ":cd <分类名 | />",
    desc: "进入指定分类或返回根目录",
    category: "视图与分栏",
  },
  {
    name: "select",
    aliases: ["sel"],
    usage: ":select <all|none|group>",
    desc: "批量勾选当前视图/清空/当前组",
    category: "批量操作",
    argCandidates: ["all", "none", "group"],
  },
  {
    name: "open",
    aliases: ["restore", "o"],
    usage: ":open [all] / :open! [all]",
    desc: "打开标签并保留（加 ! 则打开后从列表移除）",
    category: "批量操作",
    argCandidates: ["all"],
  },
  {
    name: "pop",
    aliases: ["p"],
    usage: ":pop [all]",
    desc: "打开已选标签并从列表移除（等同 :open!）",
    category: "批量操作",
    argCandidates: ["all"],
  },
  {
    name: "yank",
    aliases: ["copy", "y"],
    usage: ":yank [all]",
    desc: "复制已选标签为 OneTab 文本",
    category: "批量操作",
    argCandidates: ["all"],
  },
  {
    name: "star",
    usage: ":star [off]",
    desc: "批量为已选标签添加或取消星标",
    category: "批量操作",
    argCandidates: ["off"],
  },
  {
    name: "quick",
    aliases: ["pin"],
    usage: ":quick [off]",
    desc: "批量将已选标签加入或移出快捷列表",
    category: "批量操作",
    argCandidates: ["off"],
  },
  {
    name: "todo",
    usage: ":todo",
    desc: "批量将已选标签标记为待办",
    category: "批量操作",
  },
  {
    name: "done",
    usage: ":done",
    desc: "批量将已选标签标记为已完成",
    category: "批量操作",
  },
  {
    name: "move",
    aliases: ["mv"],
    usage: ":mv [目标分组名]",
    desc: "批量移动已选标签到指定分组",
    category: "批量操作",
  },
  {
    name: "trash",
    aliases: ["rm", "del"],
    usage: ":rm",
    desc: "批量将已选标签移至回收站（需确认）",
    category: "批量操作",
  },
  {
    name: "archive",
    usage: ":archive [window|all|others|left|right|current]",
    desc: "归档浏览器标签页到书签并关闭源标签",
    category: "归档与工具",
    argCandidates: ["window", "all", "others", "left", "right", "current"],
  },
  {
    name: "new",
    aliases: ["mkdir"],
    usage: ":new [分组名称]",
    desc: "快速新建空白分组",
    category: "归档与工具",
  },
  {
    name: "rename",
    aliases: ["rn"],
    usage: ":rename <新标题>",
    desc: "重命名当前光标所在标签（等同 r）",
    category: "批量操作",
  },
  {
    name: "fold",
    usage: ":fold",
    desc: "折叠所有分组面板",
    category: "视图与分栏",
  },
  {
    name: "unfold",
    usage: ":unfold",
    desc: "展开所有分组面板",
    category: "视图与分栏",
  },
  {
    name: "noh",
    aliases: ["clear"],
    usage: ":noh",
    desc: "清空搜索过滤与选中状态",
    category: "视图与分栏",
  },
  {
    name: "import",
    usage: ":import",
    desc: "打开 OneTab / JSON 备份导入弹窗",
    category: "归档与工具",
  },
  {
    name: "export",
    usage: ":export",
    desc: "打开导出与离线分享弹窗",
    category: "归档与工具",
  },
  {
    name: "sync",
    usage: ":sync",
    desc: "查看书签同步说明与状态",
    category: "归档与工具",
  },
  {
    name: "bookmarks",
    aliases: ["bm"],
    usage: ":bookmarks",
    desc: "打开浏览器原生书签目录",
    category: "归档与工具",
  },
  {
    name: "settings",
    aliases: ["set"],
    usage: ":set [bg=dark|bg=light]",
    desc: "打开设置面板或快速设置深浅背景",
    category: "归档与工具",
    argCandidates: ["bg=dark", "bg=light"],
  },
  {
    name: "diag",
    usage: ":diag",
    desc: "打开浏览器自检面板",
    category: "归档与工具",
  },
  {
    name: "help",
    aliases: ["h", "?"],
    usage: ":help",
    desc: "显示 Vim 快捷键与指令速查表",
    category: "归档与工具",
  },
];

export type ParsedCommand = {
  raw: string;
  rangeAll: boolean;
  bang: boolean;
  cmd: string;
  args: string[];
  argText: string;
};

export function parseVimCommand(input: string): ParsedCommand | null {
  let trimmed = input.trim();
  if (trimmed.startsWith(":")) trimmed = trimmed.slice(1).trim();
  if (!trimmed) return null;

  let rangeAll = false;
  if (trimmed.startsWith("%")) {
    rangeAll = true;
    trimmed = trimmed.slice(1).trim();
  }
  if (!trimmed) return null;

  const firstSpace = trimmed.search(/\s/);
  let head = (firstSpace < 0 ? trimmed : trimmed.slice(0, firstSpace)).toLowerCase();
  const argText = firstSpace < 0 ? "" : trimmed.slice(firstSpace + 1).trim();
  const args = argText ? argText.split(/\s+/) : [];

  let bang = false;
  if (head.endsWith("!") && head.length > 1) {
    bang = true;
    head = head.slice(0, -1);
  }

  // Resolve aliases to canonical command name
  const matched = VIM_COMMANDS.find(
    (c) => c.name === head || c.aliases?.includes(head),
  );

  return {
    raw: input,
    rangeAll,
    bang,
    cmd: matched ? matched.name : head,
    args,
    argText,
  };
}

export type CompletionItem = {
  insert: string;
  label: string;
  desc: string;
};

export function getCommandCompletions(
  input: string,
  folders: string[] = [],
  groupTitles: string[] = [],
): CompletionItem[] {
  const cleaned = input.replace(/^:/, "");
  const trimmedStart = cleaned.trimStart();
  const hasSpace = /\s/.test(trimmedStart);

  if (!hasSpace) {
    const q = trimmedStart.replace(/^%/, "").toLowerCase();
    return VIM_COMMANDS.filter(
      (c) =>
        !q ||
        c.name.startsWith(q) ||
        c.aliases?.some((a) => a.startsWith(q)) ||
        c.desc.includes(q),
    )
      .slice(0, 8)
      .map((c) => ({
        insert: c.argCandidates ? `${c.name} ` : c.name,
        label: c.usage,
        desc: c.desc,
      }));
  }

  const parsed = parseVimCommand(trimmedStart);
  if (!parsed) return [];
  const spec = VIM_COMMANDS.find((c) => c.name === parsed.cmd);
  const partial = parsed.argText.toLowerCase();

  if (parsed.cmd === "cd") {
    const pool = ["/", ...folders];
    return pool
      .filter((f) => !partial || f.toLowerCase().includes(partial))
      .slice(0, 8)
      .map((f) => ({
        insert: `cd ${f}`,
        label: `:cd ${f}`,
        desc: f === "/" ? "返回全部视图" : `进入分类「${f}」`,
      }));
  }

  if (parsed.cmd === "move") {
    return groupTitles
      .filter((t) => !partial || t.toLowerCase().includes(partial))
      .slice(0, 8)
      .map((t) => ({
        insert: `move ${t}`,
        label: `:move ${t}`,
        desc: `移动已选标签至「${t}」`,
      }));
  }

  if (spec?.argCandidates) {
    return spec.argCandidates
      .filter((arg) => !partial || arg.toLowerCase().startsWith(partial))
      .map((arg) => ({
        insert: `${spec.name} ${arg}`,
        label: `:${spec.name} ${arg}`,
        desc:
          spec.name === "colorscheme"
            ? TERMINAL_SCHEMES.find((s) => s.id === arg)?.desc || spec.desc
            : spec.desc,
      }));
  }

  return [];
}
