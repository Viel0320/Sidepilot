# SidePilot

当前版本：`1.0.0`

English README: [../README.md](../README.md)

SidePilot 是一个 Chrome Manifest V3 扩展，把网页侧览、页面笔记、快速摘录和常用书签放进 Chrome 侧边栏。它适合边看网页边记录判断、待办或灵感，也适合把常用网页作为一个轻量工作区快速打开。

## 主要功能

- 侧边栏打开网页链接，支持拖入 http / https 链接。
- 书签栏保存常用网页，并为每个书签设置打开方式。
- 页面笔记自动保存，按当前网页关联。
- 捕获当前页面选中文本，保存到收集箱。
- 搜索、打开或删除已保存的摘录和笔记条目。
- 在移动端 / 桌面端 User-Agent 之间切换。
- 对空白、无法嵌入或 Service Worker 相关加载问题执行诊断。
- 支持简体中文、繁体中文、英语、日语、法语、德语、俄语、西班牙语和葡萄牙语。

## 安装与加载

SidePilot 当前以本地未打包扩展方式加载。

1. 安装依赖：

   ```bash
   npm install
   ```

2. 构建扩展：

   ```bash
   npm run build
   ```

   Windows 下也可以运行：

   ```bat
   update-dist.cmd
   ```

3. 打开 Chrome 的 `chrome://extensions/`。
4. 开启“开发者模式”。
5. 点击“加载已解压的扩展程序”。
6. 选择项目里的 `dist/` 目录。

只加载 `dist/`，不要加载源码根目录。Chrome 最低版本要求是 116。

## 基本用法

- 点击扩展图标或使用快捷键 `Alt+Z` 打开 SidePilot。
- 把网页链接拖进“链接侧览”区域，SidePilot 会在侧边栏中打开它。
- 点击书签栏的加号添加书签；只填链接也可以，标题和图标会自动获取。
- 书签支持四种打开方式：在侧边栏打开、无 SW 重载、在主窗口打开、在独立窗口打开。
- 页面笔记会自动保存；需要沉淀成条目时，点击“保存为条目”。
- 在网页中选中文本后，可以通过 SidePilot 的“捕获选中”按钮或右键菜单保存到收集箱。
- 页面长时间空白时，打开设置菜单里的“诊断”，再根据结果切换打开方式或使用主窗口打开。

首次安装时会预置 Google、Gmail、Keep、Outlook、Gemini 和 ChatGPT 书签。用户可以删除、编辑或重新排序这些书签。

## 数据与隐私

SidePilot 没有项目自带后端服务。书签、笔记、摘录、页面状态和图标缓存保存在浏览器本地扩展存储中。

打开网页、获取网页标题和获取 favicon 时，Chrome 会向目标站点发起请求。诊断功能只在用户主动点击时运行；需要额外权限的诊断或无 SW 重载流程会先触发 Chrome 权限确认。

## 权限说明

- `sidePanel`：显示 Chrome 侧边栏。
- `storage`：保存书签、笔记、摘录、页面状态和图标缓存。
- `scripting`：读取用户主动捕获的页面选中文本。
- `contextMenus`：提供“保存选中内容到 SidePilot”的右键菜单。
- `declarativeNetRequestWithHostAccess`：为侧边栏加载、User-Agent 切换和嵌入兼容处理安装临时规则。
- `host_permissions`：让用户主动打开的 http / https 页面可以在侧边栏中加载、诊断并获取标题或图标。
- `browsingData`、`declarativeNetRequestFeedback`、`webRequest`：仅在用户主动使用无 SW 重载或诊断功能时按需申请。

## 常见问题

### Chrome 提示脚本缺失

重新运行 `npm run build` 或 `update-dist.cmd`，然后在 `chrome://extensions/` 里重新加载扩展。确认选择的是 `dist/` 目录。

### 页面在侧边栏里空白

部分网站会阻止第三方嵌入，或者依赖登录态、重定向和 Service Worker。可以先点击设置里的“诊断”，再尝试“在主窗口打开”“在独立窗口打开”或为该书签选择“无 SW 重载”。

### 快捷键冲突

打开 SidePilot 设置菜单，进入“快捷键设置”，在 Chrome 的扩展快捷键页面调整 `Alt+Z`。

## 开发者命令

```bash
npm install
npm run sync:version
npm run dev
npm run build
npm run verify
```

- `npm run sync:version` 从根目录 `VERSION` 同步 `manifest.json`、`package.json`、`package-lock.json` 和 README 版本行。
- `npm run dev` 启动 TypeScript watch 和 CRXJS/Vite 开发服务。
- `npm run build` 输出可加载的 `dist/` 扩展目录。
- `npm run verify` 执行类型检查、打包、manifest / locale / dist 检查，以及核心规则回归。
- `requirements.txt` 记录 npm 依赖约束。

版本号只手动修改根目录 `VERSION`；`npm run dev`、`npm run build` 和 `npm run verify` 会先自动同步其他文件。

## 维护者入口

- `manifest.json`：Chrome MV3 配置、权限、快捷键、Side Panel 入口和 CSP。
- `sidepanel.html` / `sidepanel.css`：侧边栏页面结构和样式。
- `src/entry/sidepanel.ts`：侧边栏 UI、用户交互和页面状态协调入口。
- `src/entry/service-worker.ts`：Chrome 后台事件、消息处理、DNR 安装、诊断和捕获入口。
- `src/domain/`：URL、导航策略、DNR 规则和 favicon 等领域规则。
- `src/sidepanel/`：书签、笔记、摘录、图标缓存、菜单、权限和持久化边界。
- `src/worker/`：Service Worker 消息分类和 Side Panel 规则租约。
- `src/infrastructure/`：IndexedDB 状态仓储。
