import { memo } from "react";
import { VIM_COMMANDS } from "../../lib/vimCommands";

export const HelpOverlay = memo(function HelpOverlay({
  onClose,
  onPickCommand,
}: {
  onClose: () => void;
  onPickCommand: (initial: string) => void;
}) {
  return (
    <div
      className="tui-help-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Vim 快捷键与命令速查"
    >
      <div className="tui-help-box" onClick={(e) => e.stopPropagation()}>
        <div className="tui-help-head">
          <span>HELP // Vim 模式、快捷键与 :Cmdline 指令</span>
          <button type="button" onClick={onClose}>
            [Esc 关闭]
          </button>
        </div>
        <div className="tui-help-grid">
          <div>
            <h3>移动与多栏导航（NORMAL）</h3>
            <ul>
              <li>
                <b>j / k / ↑ / ↓</b> <span>同列上下移动（支持计数如 5j）</span>
              </li>
              <li>
                <b>h / l / ← / →</b>{" "}
                <span>多栏左右切面板（保留行号）/ 单栏切视图</span>
              </li>
              <li>
                <b>gg / G</b> <span>跳到首条 / 末条（支持如 3G）</span>
              </li>
              <li>
                <b>] / [</b> <span>按顺序跳下一组 / 上一组</span>
              </li>
              <li>
                <b>Alt+1 / 2 / 3</b> <span>切换 1 / 2 / 3 多栏布局</span>
              </li>
              <li>
                <b>gt / gT</b> <span>循环切换主视图标签</span>
              </li>
              <li>
                <b>za / zM / zR</b>{" "}
                <span>折叠当前组 / 全部折叠 / 全部展开</span>
              </li>
            </ul>

            <h3>INSERT 编辑与重命名</h3>
            <ul>
              <li>
                <b>i / I</b> <span>标签标题【开头】插入（光标在最前）</span>
              </li>
              <li>
                <b>a / A</b> <span>标签标题【结尾】追加（光标在最后）</span>
              </li>
              <li>
                <b>r / cc / 双击</b> <span>全选重命名当前标签标题</span>
              </li>
              <li>
                <b>C</b> <span>清空当前标签标题重新输入</span>
              </li>
              <li>
                <b>R / gr / 双击组名</b> <span>全选重命名当前分组名称</span>
              </li>
              <li>
                <b>gI / gA</b> <span>分组名称【开头 / 结尾】插入</span>
              </li>
            </ul>

            <h3>选择、打开与条目操作</h3>
            <ul>
              <li>
                <b>Enter / 点击</b>{" "}
                <span>遵循「恢复后保留归档」设置（Shift 反转）</span>
              </li>
              <li>
                <b>o / p</b>{" "}
                <span>
                  始终<strong>保留</strong> / 始终<strong>移除</strong>打开
                </span>
              </li>
              <li>
                <b>O / P</b> <span>打开整组（保留）/ 打开整组并移除</span>
              </li>
              <li>
                <b>/</b> <span>聚焦顶部搜索框（Enter 锁定 / Esc 清空）</span>
              </li>
              <li>
                <b>v / V / Space</b>{" "}
                <span>范围选择 V-LINE / 选整组 / 勾选当前</span>
              </li>
              <li>
                <b>yy / Y</b> <span>复制当前（或所选）/ 复制整组</span>
              </li>
              <li>
                <b>s / S / q / Q / t</b>{" "}
                <span>星标 / 组星标 / 快捷 / 组快捷 / 待办</span>
              </li>
              <li>
                <b>dd / x</b> <span>移至回收站（带确认弹窗）</span>
              </li>
              <li>
                <b>:w / :q / :back</b> <span>释放焦点，切回上一个浏览器标签页</span>
              </li>
            </ul>
          </div>

          <div>
            <h3>底栏 :Cmdline 指令（点击可直接填入）</h3>
            <ul className="tui-help-cmds">
              {VIM_COMMANDS.map((c) => (
                <li key={c.name}>
                  <button
                    type="button"
                    onClick={() =>
                      onPickCommand(c.argCandidates ? `${c.name} ` : c.name)
                    }
                  >
                    <b>{c.usage}</b>
                    <span>{c.desc}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
});
