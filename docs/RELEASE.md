# 0.4.1 GitHub 测试发布

本版本在 v0.4.0 现代终端 TUI 基础上完成一轮核心性能、数据安全边界与交互修复优化：修复中文输入法（IME）选词误触发回车提交、对齐「恢复后保留归档（`keepRestored`）」设置与默认打开行为、恢复快捷列表（`quick`）视图与 `?popup=1` 弹窗默认入口、同步配色与外观模式、修复首组锁定时「移到列表最前」报错及 `V-LINE` 悬停光标失同步；后台将 `group(id)` 改为定向查询、新增 `items-patch` 批量元信息写入、过滤 `storage.onChanged` 消除切换标签时的资料库全量重载、规范化归档 URL 校验并补齐 `tabGroups` 容错；前端将 `RetroTerminal` 拆分为独立模块并结合 `Set` 与 `React.memo` 降低高频渲染开销。用户书签目录、元信息版本和 JSON 备份格式保持不变。

## 产物

运行 `npm ci`、`npm test`、`npm run package:github` 后生成：

- `release/Qiqian-0.4.1-Chromium-Chrome-Edge.zip`：适用于 Chrome 134+ / Edge 134+ 的开发者模式加载包。
- `release/Qiqian-0.4.1-Firefox-unsigned.zip`：适用于 Firefox 142+ 的源码审查与临时加载包，**不能直接作为长期安装包**。
- `release/Qiqian-0.4.1.crx`：仅在持有既有本机私钥的 Windows 发布环境中生成，用于企业策略分发或离线核查；普通 Windows Chrome/Edge 用户仍应使用 ZIP 开发者模式加载。
- `release/SHA256SUMS.txt`：发行附件的 SHA-256 校验值。

GitHub Release 至少附上 Chromium ZIP、Firefox 未签名 ZIP 和 SHA256SUMS；若发布环境能够使用既有签名私钥，再附上 CRX。若取得 Mozilla 签名，还应附上 `Qiqian-0.4.1-Firefox-signed.xpi` 并核对签名包版本与扩展 ID。Firefox 常规版本必须经 Mozilla 签名；可在 AMO 选择 unlisted（自托管）签名渠道，下载签名 XPI 后放到 GitHub。需要发布者的 Mozilla 开发者账号；API 自动签名另需安全保存的 API 凭据。**不要**把凭据或 `release/private/Qiqian.pem` 提交到 Git。

Chrome/Edge 的 GitHub ZIP 需要解压后在扩展管理页开启开发者模式并加载目录，更新需手动覆盖和刷新。既有 CRX 不能替代 Chromium 在 Windows 上的商店外常规安装渠道。公开仓库应仅提交源码、文档与构建脚本；发行包上传到 Release 附件。浏览器间的账号书签不同步，跨浏览器请使用完整备份导入。

## 发布前核验

1. `npm test`、`npm run package:github`、`web-ext lint --source-dir dist-firefox`。
2. 在 Chrome、Edge、Firefox 分别安装对应包并运行设置中的浏览器自检。检查归档后关闭源标签、恢复（保留与移除）、`:w/:q/:back` 切回上页、原地改名、导入导出、原生标签组、重启后书签重建。
3. 在同一种浏览器的两台设备上验证书签同步；跨浏览器用 JSON 备份迁移。
4. 在 GitHub 推送 `v0.4.1` tag 并创建预发布 Release；上传产物和版本说明。若尚无签名 XPI，在版本说明中显著标明 Firefox 包只用于临时测试。

旧版本的 Chrome 商店材料留在 `docs/STORE-LISTING.md`，当前发布渠道以本文件为准。
