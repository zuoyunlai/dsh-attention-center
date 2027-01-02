# dsh-attention-center

[![npm version](https://img.shields.io/npm/v/dsh-attention-center.svg)](https://www.npmjs.com/package/dsh-attention-center)
[![CI](https://github.com/zuoyunlai/dsh-attention-center/actions/workflows/ci.yml/badge.svg)](https://github.com/zuoyunlai/dsh-attention-center/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![DSH](https://img.shields.io/badge/DSH-0.4.0--rc.2-4d6bfe.svg)](https://www.npmjs.com/package/dsh-attention-center)

> DeepSeek Harness（DSH）注意力中心插件：把**定时提醒**、**会话待办**与**未读 / 待处理会话**聚合到同一个入口，开箱即用的会话头部铃铛 + 可选的左侧边栏导航。

English README: [README.en.md](README.en.md)

## 功能特性

- **三合一聚合**：自动化任务的提醒、最近 30 个会话的 `todos` 投影、未读完成 / 出错结束 / 等待审批、回答或审阅计划的会话，同一面板按「未读 / 待处理 → 提醒 → 待办」分区展示。
- **会话头部铃铛（默认开启）**：位于会话最上面一行「更多操作 ···」左侧；有内容时显示数字角标，悬停或键盘聚焦弹出预览浮层（最多 5 条未读 / 待处理、3 条提醒、3 个有未完成的待办会话），点击条目直接进入对应会话；`Esc` 关闭浮层并把焦点还给铃铛。
- **左侧边栏入口（默认关闭）**：在插件设置里打开后，左侧边栏出现「注意力中心」导航行与计数徽标；两个显示位置可任意组合，也可同时关闭（面板仍可从插件设置重新开启入口）。
- **未读批量处理**：除单条「标为已读」外，提供「全部标为已读」——只标记不等待交互的会话，等待审批 / 回答 / 审阅计划的条目保留「去处理」；分批执行，部分失败会提示失败数量并可重试。
- **筛选**：支持按类型（全部 / 未读 / 提醒 / 待办）切换卡片，以及在条目跨多个工作目录时按工作区（会话 `cwd` 末级目录名）筛选，计数随筛选联动。
- **提醒可用性**：进行中的提醒若已过计划时间会标为「已到期」；没有可打开的目标会话时，提醒标题/按钮会打开宿主的「自动化任务」页。
- **国际化**：界面支持 8 种语言，与 DSH 宿主内置语言对齐：简体中文、English、日本語、Español、Français、Deutsch、Русский、Português；日期时间格式跟随宿主当前语言。
- **只读、无侵入**：插件不新增 Host 路由、工具或持久化数据，也不发起任何网络请求或遥测；只读取宿主既有服务，写入动作（标为已读、打开会话、打开自动化任务页）全部走宿主自己的接口。

## 环境要求

| 项目 | 要求 |
|---|---|
| DeepSeek Harness | `0.4.0-rc.2`（`engines.dsh: ^0.4.0-rc.2`） |
| Node.js | `^22.19.0 || >=24.0.0`（插件运行在宿主进程/浏览器半边；测试也需要） |
| 运行时依赖 | 无第三方运行时依赖；设置表单复用宿主的 `@deepseek-ai/schemastery`（peer 声明 `^3.18.2`） |

## 安装

### 在 DSH 中安装（npm）

1. 打开 DSH 的 **插件** 页面，点「添加插件」；
2. 填入 npm 包名 `dsh-attention-center`，等待安装完成；
3. 重启（或按页面提示刷新）后，会话头部即出现注意力中心铃铛。左侧边栏入口默认关闭，可在插件设置中开启。

也可以通过插件管理器的 `install_bundle` 安装，目标为 `dsh-attention-center`。

命令行安装：`npm i dsh-attention-center`（或 `npm i dsh-attention-center@0.1.2`）。若你的网络无法直连 npmjs.com，可临时切到淘宝镜像：`npm i dsh-attention-center --registry=https://registry.npmmirror.com`，包页面在 https://npmmirror.com/package/dsh-attention-center 。

### 本地目录安装（开发）

在 DSH 的 **插件** 页「添加插件」中选择本目录；或使用 `plugin_manager` 的 `install_bundle`，`target` 传本目录绝对路径。本地链接安装时，Host 半边会从本模块、当前 profile 或明确声明了本插件的 profile 中解析 `@deepseek-ai/schemastery`。

## 使用

- **默认状态**：只显示会话头部铃铛（`showHeaderBell: true`），不显示左侧边栏入口（`showSidebar: false`）。
- **预览浮层**：悬停或聚焦铃铛时打开；`Esc` 关闭并聚焦回铃铛，之后再次聚焦可重新打开。浮层内滚动不会关闭浮层；页面滚轮/滚动会关闭浮层。
- **打开面板**：点击铃铛，或浮层底部「打开注意力中心 →」。
- **面板结构**：
  - 顶部概览卡：未读 / 待处理、提醒、待办；
  - 筛选条：`全部 N / 未读·待处理 / 提醒 / 待办` 切换可见卡片；条目跨多个工作目录时出现「工作区」下拉（无 `cwd` 的条目归入「未归属」，提醒按目标会话的 `cwd` 归属）。筛选只影响展示与计数，铃铛角标与侧栏徽标保持全局计数；
  - 未读 / 待处理：等待审批 / 回答 / 审阅计划的会话排在最前；点标题进入会话；非等待条目可单条「标为已读」，也可「全部标为已读」（只作用于当前筛选下可见的非等待会话）；
  - 提醒：进行中的提醒按下次计划时间排序，已暂停的单独展示且不计入；已过期显示「已到期」；
  - 待办：来自最近 30 个非空白、非子代理会话的 `todos` 投影，按会话分组，每会话最多展示 8 条，标出进行中 / 待办 / 已完成。
- **刷新**：右上角「刷新」重新读取提醒目录与最近会话列表，并在后台重试失败或尚未加载的 todo 投影；对已加载（ready）的 todo 投影不会强制重取（宿主 `refreshProjections` 对 ready 投影是幂等的），待办按宿主实时推送更新。页面打开期间提醒每 30 秒自动刷新，也会响应 `schedule/changed`。提醒目录与投影请求均有 15 秒超时，超时/失败会落入错误态并可再次刷新重试。

### 计数口径

数字按「容器」计数：每条进行中的提醒 1；每个有未完成待办的候选会话 1；每个未读 / 待处理会话 1。暂停的提醒、全部完成的待办、无未读的会话不计入。铃铛角标、侧栏徽标、面板分区计数与概览卡共用同一个注意力模型，且待办只统计最近 30 个非空白、非子代理候选会话。

## 配置

插件设置位于 **插件 → 注意力中心 → `attention-center` 这一行 → 配置**（`plugins.row.config` 表单，直接写入 Host 行配置，改完即时生效、无需重启）：

| 字段 | 默认 | 说明 |
|---|---|---|
| `showHeaderBell` | `true` | 在会话头部工具栏（最上面一行「···」左侧）显示铃铛、数字角标与悬停预览 |
| `showSidebar` | `false` | 在左侧边栏显示「注意力中心」导航行与计数徽标；关闭时仍可由铃铛打开面板 |

配置保存在当前 profile 的 `cordis.patch.yml` 对应覆盖行（`- id: attention-center` 的 `config`）中，重启后保留。两个开关都关闭时，仍可在插件设置里重新打开。

设置页的开关在保存期间禁用，连续点击会被忽略，避免并发写入相互覆盖。

## 数据来源与隐私

| 分区 | 来源 | 说明 |
|---|---|---|
| 未读 / 待处理 | 宿主会话状态表 `uiSession.sessionStatus`（`completionUnread` / `completionFailed` / `pendingInteraction`） | 未读记录由宿主保存在内存中，宿主重启或宿主会话状态服务重载后会清零（宿主行为） |
| 提醒 | 宿主 Schedule 服务的任务目录（自动化任务 / 定时提醒） | 通过 `ctx.remote.schedule.catalog()` 读取；响应 `schedule/changed` 并每 30 秒轮询 |
| 待办 | 最近 30 个非空白、非子代理会话的 `todos` 投影（`todo_write` 计划） | 通过 `ctx.sessions.refreshProjections(id)` 按批（每批 4 个）读取；投影随会话下一次 `turn/start` 清零，因此展示的是当前这一轮的计划 |

- 插件**不新建数据**、不注册 Host 路由、工具或服务，也不做遥测或外部网络请求。所有数据都来自宿主已有的、已授权的能力。
- 所有交给宿主的动作都是宿主自己的 API：`uiWorkspace.openSession` 打开会话、`uiSession.sessionStatus.mark` 标为已读、`layout.selectPanel` 打开面板 / 自动化任务页。
- 界面中的会话标题、提醒标题、prompt 摘要与 todo 文本全部通过 React 文本节点渲染，没有 `innerHTML`、`eval` 或直接 DOM 注入。

## 国际化

- 界面字典通过 `ctx.locale.register('attentionCenter', DICTS)` 注册，覆盖 8 种宿主语言：`zh`、`en`、`ja`、`es`、`fr`、`de`、`ru`、`pt`；切换宿主语言时实时跟随。
- 插件管理器的标题 / 描述由 `locale/{zh,en,ja,es,fr,de,ru,pt}.json` 提供；详情文档 `zh → docs/DETAIL.md`、`en → docs/DETAIL.en.md`，其余语言经宿主语言回退链使用英文详情。
- 日期时间格式使用宿主当前语言（`locale.active`），异常时回退浏览器区域设置。

## 兼容性与已知限制

- 目标宿主版本为 DSH `0.4.0-rc.2`（`engines.dsh: ^0.4.0-rc.2`），宿主 preflight 会按 `engines.dsh` 校验兼容性。
- 未读 / 读取状态是宿主内存记录，宿主重启即清零；插件不额外持久化，以免偏离宿主状态。
- 已加载的 todo 投影不会被「刷新」强制重取，数据更新依赖宿主推送；失败的投影可重试。
- 插件设置页依赖宿主提供的 `@deepseek-ai/schemastery`（peer，`^3.18.2`）；如果宿主环境缺少它，插件主体仍可加载，但设置页会被禁用并在 Host 日志中输出告警。
- 8 种语言文案的键与占位符由单测保证一致，但非母语人工审校仍在后续计划中；发现翻译问题欢迎提 Issue 或 PR。

## 开发

```
dsh-attention-center/
├─ package.json          # dsh.bundle.patch + dsh.client（web，immediately）+ 发布元数据
├─ cordis.patch.yml      # 插入一行 attention-center（bundle patch）
├─ index.js              # Host 半边：导出 Config（Schemastery），无状态 / 无路由 / 无工具
├─ client.js             # 浏览器半边：头部铃铛、预览浮层、侧栏入口/徽标、聚合面板、插件设置
├─ locale/               # 插件管理器的 8 语言标题 / 描述
├─ docs/                 # DETAIL.md / DETAIL.en.md 详细说明
├─ tests/
│  ├─ smoke.test.mjs     # 19 条逻辑用例（vm + 假 React）
│  └─ dom.test.mjs       # 4 条真实 DOM 交互用例（jsdom + 真实 React 18）
├─ icon.svg
├─ LICENSE               # MIT
└─ README.md / README.en.md
```

- 无构建步骤：浏览器半边是原生 JS，由 DSH 客户端模块加载器载入；Host 半边是 ESM。主题样式只使用宿主 CSS token（`--dsw-*`），不引入第三方样式或组件库。
- Host 半边只导出 `name`、`Config` 和空 `apply`；动态的显示开关由 `Config` 的 `.volatile()` 字段经配置引用同步到浏览器半边，按配置实时增删 `sidebar.panellist`、`sidebar.panellist.trailing`、`conversation.session.header.utilities` 槽位贡献。

### 测试

```bash
npm install     # 仅测试用 devDependencies：jsdom / react / react-dom
npm test        # node --test tests/smoke.test.mjs tests/dom.test.mjs
npm run check   # 两个入口的 node --check + 全部单测
```

- `tests/smoke.test.mjs`（19 条）：宿主契约（槽位、inject、配置热切换、表单写入保护）、数据聚合与计数口径、刷新/超时、i18n 键集合与占位符一致性、未读批量与提醒到期行为等。
- `tests/dom.test.mjs`（4 条）：jsdom + 真实 React 18 下验证真实 hooks 交互——类型/工作区筛选切换、铃铛 focus → Esc → 再聚焦、批量标为已读只处理非等待会话、设置页并发写入保护与 `page ↔ summary` 切换时的 hooks 稳定性。
- 当前共 **23** 条测试全部通过；GitHub Actions 在 Node 22 / 24 上运行 `npm ci && npm test`。

## 贡献

欢迎提交 Issue 与 Pull Request：修复缺陷、补充语言或改进文档都可以。提交前请运行 `npm test` 并确保通过。参与贡献即表示同意你的贡献以 MIT 许可发布。

## License

[MIT](LICENSE) © 2026 dsh-attention-center contributors
