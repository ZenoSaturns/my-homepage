# 流放之路2 高价装备检查

国际服工具。价格用神圣石显示。网页版和桌面版共用同一套检查逻辑。

## 网页版

```bash
cd poe2-checker
npm start
```

打开 http://127.0.0.1:8787

## 桌面版

需要 Node.js 18 或更新版本。

```bash
cd poe2-checker
npm install
npm run desktop
```

窗口打开后：

- 表格、粘贴检查、低价挂单按钮和网页版相同。
- 在游戏里用 Ctrl+C 或 Ctrl+Alt+C 复制物品，再按 `Ctrl+Shift+E`。程序只在这时读取剪贴板。
- 也可以点“检查剪贴板”。
- “持续检查剪贴板”默认关闭。只有你勾选后，才会在剪贴板内容变化时检查。

Linux 可以再执行 `npm run pack:linux`，生成 `dist/linux-unpacked/`。在该目录运行 `poe2-checker`。

Windows 和 macOS 目前用同一条 `npm run desktop` 启动。要做成各自的安装包，需要在对应系统上再打包，这次没有生成 Windows 或 macOS 安装文件。

低价挂单只在你点击后查询。如果交易站返回 403，窗口会直接说明这次没有核实。程序不会绕过 Cloudflare，也不会写入登录 cookie。

This product isn't affiliated with or endorsed by Grinding Gear Games in any way.
