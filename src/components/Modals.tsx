import {
  ArrowUpRight,
  Cloud,
  Copy,
  Download,
  Folder,
  Monitor,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { Button as B, Modal } from "./ui";
import { isExtension, request } from "../demo";
import type { DiagnosticReport } from "../diagnostics";
import type { LibraryState } from "../hooks/useLibrary";
import { exportBackup, exportText, shareHtml, type Settings } from "../model";
import { browserName, downloadFile, isFirefox } from "../lib/format";
import { TERMINAL_SCHEMES, type TerminalScheme } from "../lib/vimCommands";

export function AppModals({
  lib,
  scheme,
  onSchemeChange,
  onThemeModeChange,
}: {
  lib: LibraryState;
  scheme: TerminalScheme;
  onSchemeChange: (next: TerminalScheme) => void;
  onThemeModeChange: (mode: Settings["theme"]) => void;
}) {
  const { dialog, setDialog, busy, failure } = lib;

  const title =
    dialog === "diagnostics"
      ? `${browserName} 扩展自检`
      : dialog === "settings"
        ? "设置与偏好"
        : dialog === "sync"
          ? "书签存储与同步"
          : dialog === "import"
            ? "导入标签或备份"
            : dialog === "export"
              ? "导出与分享"
              : dialog === "move"
                ? "移动选中标签"
                : dialog === "edit"
                  ? "编辑分组"
                  : dialog === "new"
                    ? "新建分组"
                    : dialog === "purge"
                      ? "永久删除此分组？"
                      : "移至回收站？";

  const description =
    dialog === "sync"
      ? `依赖 ${browserName} 原生书签同步机制跨设备访问。`
      : dialog === "import"
        ? "支持 OneTab 文本（URL | 标题，空行分组）、每行一个 URL 或栖签 JSON 完整备份。"
        : dialog === "purge"
          ? "将永久删除对应的书签文件夹，操作不可撤销。"
          : dialog.startsWith("delete")
            ? "删除的条目会留在回收站中，可随时移回资料库。锁定组需要先解锁。"
            : undefined;

  return (
    <Modal
      open={!!dialog}
      onClose={() => setDialog("")}
      title={title}
      description={description}
    >
      {failure && (
        <div className="error-banner" role="alert">
          {failure}
        </div>
      )}

      {(dialog === "new" || dialog === "edit") && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void lib.run(async () => {
              const id =
                lib.editTarget?.id ||
                (await request<string>({
                  type: "create",
                  title: lib.draft.title,
                }));
              await request({
                type: "patch",
                id,
                title: lib.draft.title,
                patch: { note: lib.draft.note, folder: lib.draft.folder },
              });
              setDialog("");
            }, "分组已保存");
          }}
        >
          <label>
            分组名称
            <input
              required
              autoFocus
              placeholder="例如：架构调研 / 周末阅读"
              value={lib.draft.title}
              onChange={(e) =>
                lib.setDraft({ ...lib.draft, title: e.target.value })
              }
            />
          </label>
          <label>
            分类目录
            <input
              list="folders"
              value={lib.draft.folder}
              placeholder="例如：研发 / 设计 / 阅读"
              onChange={(e) =>
                lib.setDraft({ ...lib.draft, folder: e.target.value })
              }
            />
            <datalist id="folders">
              {lib.folders.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
          </label>
          <label>
            备注
            <textarea
              maxLength={4000}
              rows={3}
              placeholder="记录上下文或待办说明（随书签元信息同步）"
              value={lib.draft.note}
              onChange={(e) =>
                lib.setDraft({ ...lib.draft, note: e.target.value })
              }
            />
          </label>
          <div className="dialog-actions">
            <B type="button" variant="outline" onClick={() => setDialog("")}>
              取消
            </B>
            <B disabled={busy} type="submit">
              保存分组
            </B>
          </div>
        </form>
      )}

      {dialog === "import" && (
        <>
          <textarea
            className="import-text"
            rows={9}
            value={lib.importText}
            onChange={(e) => lib.setImportText(e.target.value)}
            placeholder={
              "https://example.com/ | 页面标题\nhttps://example.org/ | 另一个页面"
            }
          />
          <label className="file-label">
            <Upload size={15} />
            选择文本或 JSON 备份
            <input
              type="file"
              accept=".txt,.json,text/plain,application/json"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file)
                  void file
                    .text()
                    .then(lib.setImportText)
                    .catch((err) => lib.setFailure(String(err)));
              }}
            />
          </label>
          <div className="dialog-actions">
            <B type="button" variant="outline" onClick={() => setDialog("")}>
              取消
            </B>
            <B
              disabled={!lib.importText.trim() || busy}
              onClick={() =>
                void lib.run(async () => {
                  await request({
                    type: lib.importText.trimStart().startsWith("{")
                      ? "import-backup"
                      : "import",
                    text: lib.importText,
                  });
                  setDialog("");
                }, "标签已导入")
              }
            >
              导入
            </B>
          </div>
        </>
      )}

      {dialog === "diagnostics" && (
        <div className="diagnostic-panel">
          <p>
            会创建独立的测试窗口和临时书签目录，验证归档、恢复、排序、锁定、备份和原生标签组。完成后清理本次测试数据，不修改现有归档。
          </p>
          <B
            disabled={busy || !isExtension}
            onClick={() =>
              void lib.run(async () => {
                lib.setReport(
                  await request<DiagnosticReport>({ type: "diagnostics" }),
                );
              }, "自检完成")
            }
          >
            {busy ? `正在运行 ${browserName} 自检…` : "开始自检"}
          </B>
          {!isExtension && (
            <p className="muted">请在已加载的浏览器扩展中运行。</p>
          )}
          {lib.report && (
            <>
              <p role="status">
                {lib.report.checks.filter((c) => c.passed).length} /{" "}
                {lib.report.checks.length} 项通过 ·{" "}
                {(lib.report.elapsedMs / 1000).toFixed(1)} 秒
              </p>
              <ul>
                {lib.report.checks.map((c) => (
                  <li
                    key={c.name}
                    className={c.passed ? "check-pass" : "check-fail"}
                  >
                    {c.passed ? "✓" : "✕"} {c.name}
                    {c.detail && <small>{c.detail}</small>}
                  </li>
                ))}
              </ul>
              <B
                variant="outline"
                onClick={() =>
                  downloadFile(
                    JSON.stringify(lib.report, null, 2),
                    "bettertab-diagnostics.json",
                    "application/json",
                  )
                }
              >
                下载自检报告
              </B>
            </>
          )}
        </div>
      )}

      {dialog === "export" && (
        <div className="export-options">
          <p>
            导出{lib.selected.length ? "已选标签" : "当前视图"}，共{" "}
            {lib.scopeGroups.reduce((n, g) => n + g.items.length, 0)}{" "}
            个链接。OneTab 文本仅包含 URL、标题与分组边界。
          </p>
          <B
            variant="outline"
            onClick={() =>
              downloadFile(
                exportText(lib.scopeGroups),
                "bettertab-export.txt",
              )
            }
          >
            <Download />
            OneTab 兼容文本
          </B>
          <B
            variant="outline"
            onClick={() =>
              downloadFile(
                exportBackup(lib.data.groups),
                "bettertab-backup.json",
                "application/json",
              )
            }
          >
            <Download />
            完整 JSON 备份（含元信息与回收站）
          </B>
          <B
            variant="outline"
            onClick={() => void lib.copyGroups(lib.scopeGroups)}
          >
            <Copy />
            复制到剪贴板
          </B>
          <B
            variant="outline"
            onClick={() =>
              downloadFile(
                shareHtml(lib.scopeGroups),
                "bettertab-share.html",
                "text/html",
              )
            }
          >
            <ArrowUpRight />
            离线分享网页（HTML）
          </B>
          <small className="muted">
            离线 HTML 可直接发送给他人打开；本扩展无服务端、无公网分享链接。
          </small>
        </div>
      )}

      {dialog === "move" && (
        <>
          <label>
            目标分组
            <select
              value={lib.destination}
              onChange={(e) => lib.setDestination(e.target.value)}
            >
              <option value="">选择分组</option>
              {lib.live
                .filter((g) => !g.meta.locked)
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
            </select>
          </label>
          <div className="dialog-actions">
            <B type="button" variant="outline" onClick={() => setDialog("")}>
              取消
            </B>
            <B
              disabled={!lib.destination || busy}
              onClick={() => void lib.batch("move")}
            >
              移动标签
            </B>
          </div>
        </>
      )}

      {(dialog === "delete" ||
        dialog === "delete-selected" ||
        dialog === "purge") && (
        <div className="dialog-actions">
          <B variant="outline" onClick={() => setDialog("")}>
            取消
          </B>
          <B
            variant="destructive"
            disabled={busy}
            onClick={() => {
              if (dialog === "delete-selected") void lib.batch("trash");
              else if (lib.editTarget)
                void lib.run(
                  async () => {
                    await request({
                      type: dialog === "purge" ? "purge" : "trash",
                      id: lib.editTarget!.id,
                    });
                    setDialog("");
                  },
                  dialog === "purge" ? "已永久删除" : "已移至回收站",
                );
            }}
          >
            {dialog === "purge" ? "永久删除" : "移至回收站"}
          </B>
        </div>
      )}

      {dialog === "sync" && (
        <div className="sync-explanation">
          <div className="sync-diagram">
            <Monitor size={18} />
            <span>→</span>
            <Folder size={18} />
            <span>→</span>
            <Cloud size={18} />
            <span>→</span>
            <Monitor size={18} />
          </div>
          <p>
            归档位于 {browserName} 书签的 <strong>BetterTab</strong>{" "}
            专用文件夹。每个分组对应一个子文件夹，标签即普通书签；卸载扩展也不会丢失数据。
          </p>
          <ol>
            <li>在多台设备的 {browserName} 登录同一浏览器账号。</li>
            <li>在浏览器设置中开启书签同步，并安装栖签。</li>
            <li>等待浏览器自动同步书签，即可在其他设备继续访问。</li>
          </ol>
          <p>
            {lib.data.demo
              ? "当前为离线演示数据，不会读写你的真实书签。"
              : lib.data.roots.length
                ? lib.data.roots
                    .map(
                      (r, i) =>
                        `目录 ${i + 1}：${r.syncing === true ? "账号书签" : r.syncing === false ? "本地书签（未确认账号同步）" : "浏览器书签（请在浏览器设置中确认同步）"}`,
                    )
                    .join("；")
                : "首次归档时自动创建目录，优先选择账号书签区域。"}
          </p>
          <small>
            书签 API 无法确认远端设备是否已收到同步。元信息书签用于保存星标、任务与笔记，请勿手工删除。
          </small>
          {isFirefox ? (
            <p>
              在 Firefox 中按 Ctrl+Shift+O 打开书签管理器，在“其他书签”中查看
              BetterTab 目录。
            </p>
          ) : (
            <B
              variant="outline"
              onClick={() => void lib.action({ type: "bookmarks" }, "")}
            >
              打开浏览器书签 <ArrowUpRight />
            </B>
          )}
        </div>
      )}

      {dialog === "settings" && (
        <div className="settings-form">
          <div className="settings-info">
            <B variant="outline" onClick={() => setDialog("diagnostics")}>
              <ShieldCheck size={16} />
              运行浏览器自检
            </B>
            <div>
              创建隔离测试窗口与临时书签验证完整读写链路，不触碰现有归档。
            </div>
          </div>
          {(
            [
              [
                "includePinned",
                "归档固定标签",
                "关闭时保留浏览器中已固定的标签页。",
              ],
              [
                "keepRestored",
                "恢复后保留归档",
                "关闭时，成功打开的条目会从归档移除；锁定组始终保留。",
              ],
              ["newWindow", "默认恢复到新窗口", "关闭则在当前窗口打开标签。"],
              [
                "dedupe",
                "跳过重复网址",
                "与已有归档或本次归档重复的标签保持打开。",
              ],
              [
                "popup",
                "点击图标打开快捷面板",
                "关闭时，点击扩展图标直接归档当前窗口。",
              ],
            ] as const
          ).map(([key, label, desc]) => (
            <label className="setting-row" key={key}>
              <span>
                <strong>{label}</strong>
                <small>{desc}</small>
              </span>
              <input
                type="checkbox"
                role="switch"
                checked={lib.data.settings[key]}
                disabled={busy}
                onChange={(e) =>
                  void lib.updateSettings({ [key]: e.target.checked })
                }
              />
            </label>
          ))}
          <label>
            排除域名
            <textarea
              rows={2}
              placeholder="mail.google.com, example.com"
              value={lib.excludedDraft}
              onChange={(e) => lib.setExcludedDraft(e.target.value)}
            />
            <small>以逗号或空格分隔域名，自动包含其子域名。</small>
            <div style={{ marginTop: 8 }}>
              <B
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() =>
                  void lib.updateSettings({ excluded: lib.excludedDraft })
                }
              >
                保存排除规则
              </B>
            </div>
          </label>
          <label>
            终端配色方案（等同命令行 <code>:colo</code>）
            <select
              value={scheme}
              onChange={(e) =>
                onSchemeChange(e.target.value as TerminalScheme)
              }
            >
              {TERMINAL_SCHEMES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} — {s.desc}
                </option>
              ))}
            </select>
          </label>
          <label>
            外观模式
            <select
              value={lib.data.settings.theme}
              onChange={(e) =>
                onThemeModeChange(e.target.value as Settings["theme"])
              }
            >
              <option value="dark">深色</option>
              <option value="light">浅色（alabaster）</option>
              <option value="system">跟随系统</option>
            </select>
          </label>
          <div className="settings-info">
            归档当前窗口：<code>Alt + Shift + 1</code> 或命令行{" "}
            <code>:archive</code>
            <br />
            打开资料库：<code>Alt + Shift + B</code> · 切回上页：
            <code>:w / :q / :back</code>
            <br />
            打开标签：<code>Enter / 点击</code>（遵循「恢复后保留归档」设置，
            <code>Shift</code> 反转）· <code>o</code>（始终保留）·{" "}
            <code>p</code>（始终移除）
            <br />
            标记整理：<code>s / S</code> 星标 · <code>q / Q</code> 快捷列表 ·{" "}
            <code>t</code> 待办状态
            <br />
            编辑改名：<code>i/I</code> 开头 · <code>a/A</code> 结尾 ·{" "}
            <code>r/R</code> 标签/分组 · <code>?</code> 完整速查
            <br />
            地址栏搜索：输入 <code>bt</code> 后按空格
            <br />
            自定义快捷键：
            {isFirefox
              ? "Firefox 扩展管理器 → 齿轮 → 管理扩展快捷键"
              : browserName === "Edge"
                ? "edge://extensions/shortcuts"
                : "chrome://extensions/shortcuts"}
          </div>
          {lib.isPopup && (
            <div style={{ marginTop: 12 }}>
              <B onClick={() => void lib.action({ type: "library" }, "")}>
                打开完整资料库
              </B>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
