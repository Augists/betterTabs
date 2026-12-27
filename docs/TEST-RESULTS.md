# 验证记录

日期：2026-09-27；候选发布版本：0.3.0。

- `npm test`：41 项通过（书签适配层 20 项、后台与消息边界 21 项）。
- `npm run package:github`：TypeScript、Vite、Chrome/Edge 后台 worker、Firefox 后台脚本与两个 ZIP 构建通过；ZIP 根目录包含 manifest.json。
- `web-ext lint --source-dir dist-firefox`：0 错误、2 警告。两条警告指向 React DOM 打包代码的 `innerHTML` 静态赋值；项目源码没有使用 `dangerouslySetInnerHTML`。
- 本机 Firefox 156.0.1：`web-ext run` 已将 `dist-firefox` 安装为临时附加组件，未完成完整交互与扩展内自检。
- Chrome：2026-09-21 用户在旧版扩展内运行真实 API 自检，反馈 13 项全部通过。0.3.0 尚需安装回归。
- Edge：本机通过 `web-ext run --target chromium` 启动并临时加载 `dist`；尚未完成扩展内自检。
- 双电脑书签同步及跨浏览器 JSON 迁移：未验收。
- Firefox 日常安装：尚无 Mozilla 签名 XPI，未签名 ZIP 仅供临时加载。
- Chromium CRX：沿用本机私钥签署，`verify-release.ps1` 核查 CRX3 与版本结构通过；普通 Windows 用户不能将其作为商店安装替代品。

真实 API 自检入口：设置与偏好 → 运行浏览器自检。自动化测试使用内存 API 模型，不替代各浏览器真实生命周期、界面或跨设备测试。

## 2026-10-09 资料库标签位置修复

- `npm test` 等效运行：43 项通过；新增创建固定资料库标签，以及复用并重新固定已有资料库标签的测试。
- Chromium 与 Firefox 构建完成；`web-ext lint --source-dir dist-firefox`：0 错误、2 条既有 React DOM `innerHTML` 警告。
- Firefox 157.0.1 使用独立临时配置与临时附加组件实测：`tabs.create({ pinned: true })` 返回 `pinned=true`，普通扩展标签经 `tabs.update({ pinned: true })` 后也返回 `pinned=true`。测试配置及测试书签已删除。
- 当前环境没有 Chrome/Chromium 可执行文件或已连接的 Chrome 测试实例，Chrome 的可视标签栏位置仍需按 `TESTING.md` 第 2 项本机确认。

## 2026-10-09 资料库多列布局

- `npm test` 等效运行：44 项通过；新增列数设置的消息边界、规范化与持久化测试。
- Chromium 与 Firefox 构建完成；`web-ext lint --source-dir dist-firefox`：0 错误、2 条既有 React DOM `innerHTML` 警告。
- 浏览器页面实测：1500 px 宽度下单列、双列、三列按钮分别生成 1、2、3 个网格列；选择三列后刷新仍保持该设置。
- 响应式实测：三列设置在 1100 px 自动降为两列，在 620 px 自动降为一列；工具栏没有页面或自身横向溢出，控制台无警告或错误。

## 2026-10-31 v0.3.1 测试发布

- 发布内容：资料库标签固定与复用，以及一至三列持久布局和窄屏自动降列。
- Firefox 附件仍为未签名测试包，只能通过 `about:debugging` 临时加载；Chrome/Edge 附件需解压后在开发者模式加载。
- `npm ci` 与 `npm test` 通过，44 项测试全部成功；`npm audit --omit=dev` 报告 0 个生产依赖漏洞。
- `npm run package:github` 通过，Chromium 与 Firefox manifest 均为 0.3.1；两个附件均确认是真正的 ZIP、可完整解压，且 `SHA256SUMS.txt` 校验通过。
- `web-ext lint --source-dir dist-firefox`：0 错误、2 条既有 React DOM `innerHTML` 打包警告。

## 2026-12-09 v0.4.0 终端 TUI 重构与后端优化

- 发布内容：重构为 Vim-native 现代终端 TUI（6 套配色、Statusline + Cmdline + Wildmenu 补全、`INSERT` 原地改名、2D 多栏 `h/j/k/l` 导航、`:w/:q/:back` 切回上一个焦点标签页、拆开「打开保留」与「打开并移除」），并优化恢复扫描、元信息裁剪、Omnibox 缓存与 Firefox `tabGroups` 兼容守卫。
- `npm run check` 与 `npm test` 通过，52 项测试全部成功（书签适配层 25 项、后台与消息边界 25 项、Vim 指令解析与补全 2 项）。
- `npm run package:github` 通过，Chromium 与 Firefox manifest 均为 0.4.0；ZIP 解压目录核验与 `SHA256SUMS.txt` 校验通过。
- Firefox 附件仍为未签名测试包，只能通过 `about:debugging` 临时加载；Chrome/Edge 附件需解压后在开发者模式加载。真实浏览器实机与跨设备同步仍需按 `TESTING.md` 验收。

## 2026-12-27 v0.4.1 性能优化、交互修复与前端模块化

- 发布内容：后端 `group(id)` 定向查询、`items-patch` 批量元信息写入、同组排序跳过冗余写、归档 URL 规范化校验与 `tabGroups` 容错、`storage.onChanged` 按 key 过滤消除切标签误重载、全部 `openLibrary` 入口记录前页、`reorder(toTop)` 修复首组锁定时置顶报错；前端修复中文 IME 回车误触发、对齐 `keepRestored` 设置、恢复 `quick` 快捷列表与 `?popup=1` 默认视图、同步首启配色与 `settings.theme`、修复 `V-LINE` 悬停光标失同步，并将 `RetroTerminal` 拆分为独立模块配合 `Set` 与 `React.memo` 优化渲染。
- `npm test` 与 `npm run check` 通过，65 项测试全部成功（书签适配层 30 项、后台与消息边界 28 项、演示模式与 IME 3 项、Vim 指令 2 项、2D 空间导航 2 项）；`npm audit --omit=dev` 报告 0 个生产依赖漏洞。
- `npm run package:github` 通过，Chromium 与 Firefox manifest 均为 0.4.1；两个 ZIP 包均通过目录结构核验（11 项、无私钥或源码映射）与 `SHA256SUMS.txt` SHA-256 校验。
- 本机环境未安装 `web-ext`，未执行 `web-ext lint`；Firefox 附件仍为未签名测试包，仅用于临时加载，真实浏览器实机与跨设备同步仍需按 `TESTING.md` 验收。
