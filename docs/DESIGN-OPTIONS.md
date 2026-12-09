# 界面方案选择记录

经过多轮完全不同风格的前端方案对比后，最终选定 **现代终端 TUI（Vim-native + 完整鼠标支持）** 作为正式界面方案，并已移除其余临时演示主题。

## 核心设计特征

- **终端面板布局**：采用嵌边面板、1/2/3 多栏分屏、顶部 tmux 视图标签栏与提示符搜索栏，以及底部两行式 Neovim `Statusline + Cmdline`（含 Wildmenu 自动补全与命令历史）。
- **双轨操作**：支持完整 Vim 键位（2D `h/j/k/l` 移动、计数前缀、`V-LINE` 范围选择、`i/I/a/A/r/R/C/gI/gA` 进入 `INSERT` 模式原地改名、`o/p` 与 `O/P` 区分打开保留/移除、`:w/:q/:back` 切回上一个焦点标签页），同时全部功能支持鼠标点击与拖拽。
- **6 套终端配色**：内置 `tokyonight`、`gruvbox`、`catppuccin`、`nord`、`phosphor`、`alabaster`（浅色），可通过命令行 `:colo <名称>`、状态栏或设置弹窗切换。

运行 `npm run dev` 可使用独立演示数据预览完整交互；真实标签与书签操作需在 Chrome/Edge 加载 `dist` 或在 Firefox 临时加载 `dist-firefox/manifest.json`。
