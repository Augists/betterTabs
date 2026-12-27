import { describe, expect, it } from "vitest";
import { getCommandCompletions, parseVimCommand } from "./vimCommands";

describe("vimCommands", () => {
  it("parses commands, aliases, range prefix, and arguments", () => {
    expect(parseVimCommand(":colo gruvbox")).toEqual({
      raw: ":colo gruvbox",
      rangeAll: false,
      bang: false,
      cmd: "colorscheme",
      args: ["gruvbox"],
      argText: "gruvbox",
    });

    expect(parseVimCommand("%open!")).toEqual({
      raw: "%open!",
      rangeAll: true,
      bang: true,
      cmd: "open",
      args: [],
      argText: "",
    });

    expect(parseVimCommand(":w")?.cmd).toBe("back");
    expect(parseVimCommand(":q")?.cmd).toBe("back");
    expect(parseVimCommand(":back")?.cmd).toBe("back");

    expect(parseVimCommand("new Rust 学习资料")).toEqual({
      raw: "new Rust 学习资料",
      rangeAll: false,
      bang: false,
      cmd: "new",
      args: ["Rust", "学习资料"],
      argText: "Rust 学习资料",
    });

    expect(parseVimCommand("   ")).toBeNull();
  });

  it("provides autocomplete for commands, schemes, folders, and move targets", () => {
    const cmdMatches = getCommandCompletions("col");
    expect(cmdMatches.some((c) => c.insert === "colorscheme ")).toBe(true);
    expect(cmdMatches.some((c) => c.insert === "cols ")).toBe(true);

    const schemeMatches = getCommandCompletions("colo g");
    expect(schemeMatches).toHaveLength(1);
    expect(schemeMatches[0].insert).toBe("colorscheme gruvbox");

    const dirMatches = getCommandCompletions("cd 研", ["设计与排版", "研发文档"]);
    expect(dirMatches).toHaveLength(1);
    expect(dirMatches[0].insert).toBe("cd 研发文档");

    const moveMatches = getCommandCompletions("mv 京都", [], [
      "前端架构与排版参考",
      "京都秋季行程备忘",
    ]);
    expect(moveMatches).toHaveLength(1);
    expect(moveMatches[0].insert).toBe("move 京都秋季行程备忘");

    const viewMatches = getCommandCompletions("view q");
    expect(viewMatches).toHaveLength(1);
    expect(viewMatches[0].insert).toBe("view quick");

    expect(parseVimCommand(":quick off")).toEqual({
      raw: ":quick off",
      rangeAll: false,
      bang: false,
      cmd: "quick",
      args: ["off"],
      argText: "off",
    });
  });
});
