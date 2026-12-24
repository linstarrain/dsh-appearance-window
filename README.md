# dsh-appearance-window

作者：芝士仓鼠鼠

给 DSH（DeepSeek Harness）做一个**只调外观的独立小窗**：点侧栏的粉紫按钮「🎨 外观 · 背景 & 文字」，直接在 DSH 外面弹出一个我们自己写的外观面板，只放**背景**和**文字颜色**，边看主窗口边调，改完立刻生效。

它不再把整个 DSH 网页版设置页镜像到外部窗口，也不接管系统「设置」——DSH 原生设置照常留在主窗口里。当前版本：**0.7.0**。

> 0.7.0 更新：小窗新增 **「✨ DLC」** 页（光效样式、头像装饰、宠物挂件与实时预览），自带 3 只 Twemoji 稀有动物（鲨鱼 / 鳄鱼 / 鲸鱼，CC-BY 4.0，其余素材可自备）；真正改完一次设置后可能提一次 Star 小卡片（至多一次，点过就不再打扰）；0.6.0 的小彩蛋照旧（同一天最多一次、可关）。

> 适用环境：**Windows + DSH 桌面端 0.3.0-rc.3**。需要搭配 `dsh-bg` 与 `dsh-text-color` 才能看到背景 / 文字颜色的实际效果；窗口定位用 Windows PowerShell 脚本，其他系统未实测。

![独立外观设置窗 · 背景页](assets/screenshots/appearance-bg.png)

![独立外观设置窗 · 文字颜色页](assets/screenshots/appearance-text.png)

## 功能清单

### 一、干净的外观设置小窗

- 小窗分三页：**背景（渐变 / 图片 / 视频）**、**文字颜色** 与 **✨ DLC（光效 / 头像装饰 / 宠物挂件）**，打开第一眼就是外观控件，不再出现 DSH 聊天界面或设置导航。
- 背景页：关 / 纯色渐变 / 图片 / 视频；8 套渐变预设与自调色、角度、流动开关、流动速度 20–500% 可调（默认 100%，约 46 秒一轮）；图片与视频库选择、上传；缩放 20–300%、上下左右平移、一键复位；浓淡、暗幕、界面玻璃（0 为全透明）；显示图片 / 视频原始尺寸提示。
- 文字颜色页：原样 / 自选颜色 / 自动反色 / 彩虹流动 / 极光流动 / 霓虹呼吸；色盘、hex 输入、7 个常用色圆点；阴影关 / 轻阴影 / 描边＋阴影；实时预览。
- DLC 页：光效样式、头像装饰、宠物挂件（自带 3 只 Twemoji 稀有动物：鲨鱼 / 鳄鱼 / 鲸鱼；第三方梗图 / 照片素材不随仓，可自己放 PNG 到 `assets/pets/` 并在 `lib/client.js` 的 `BUNDLED_PETS` 里加一行），带实时预览。
- 默认小窗 480×840，首次打开自动停在主窗口空的一侧并记住拖动 / 缩放后的位置；可一键置顶、刷新。
- 排版按窄窗放松：页签、卡片、按钮、滑块间距都留足，不挤成一团。
- 求 Star 小卡片：只在真的改了设置并保存成功后提一次，至多一次；卡片一亮就记为已提示，点「去 Star」或「知道了，不再提醒」后与几个插件共用不再提醒。
- 小彩蛋：开窗时偶尔（同一天最多一次、1/4 概率）在底部冒一句小话；不弹窗、不发声、不挡操作，点一下它就永久关掉（几个插件共用 `dsh-egg:v1:off`）。

### 二、三个直达入口

1. 主窗口左侧栏「新会话」下方的粉紫按钮 **「🎨 外观 · 背景 & 文字」**——点一下直接弹外观小窗（0.4.1 实测预热态约 0.05–0.09 秒出现）。
2. DSH 原生设置 →「通用设置」里的 **「外观设置（背景 / 文字颜色）」** →「打开外观…」。
3. `dsh-bg` / `dsh-text-color` 设置行里的「设置…」：如果本插件在，会把它们直接转给外观小窗（文字颜色会直接切到文字页）；没装本插件时它们仍走原来的内嵌弹窗。

### 三、实时联动、速度与后台预热（0.4.1 提速）

- 主窗口不再每 280ms 轮询，改为长轮询 `/poll?wait=900`：小窗一改，主窗口马上收到 `dsh-appearance:apply` 并交给 `dsh-bg`、`dsh-text-color` 生效。实测背景单次改动 2–8ms 生效，连续拖动 20 次全部跟上（中位 4ms、p95 4ms、最大 5ms）；文字颜色 2–5ms 生效。
- 窗口助手 `window-helper.ps1` 改为**常驻服务**（`-Action serve`）：启动时只编译一次 Win32 类，之后摆窗 / 聚焦 / 置顶 / 关闭都是毫秒级 IPC，不再每次重起 PowerShell（改前单次调用约 1.09 秒）。原一次性参数模式仍保留，服务异常时自动兜底。
- 小窗滑杆拖动时按 24ms 合并发送（同一时间只有一个请求在飞，最后一个值必达，松手立即 flush）：实测 80 次快速拖动只发 23 个请求，页面处理每次输入平均 0.05ms、最大 0.2ms，数值显示 80/80 即时更新。
- 状态写盘改为 120ms 合并写，退出时立即落盘；`/report` 不再清空序号，长轮询只在真正有变化时唤醒。
- 插件启动后在后台用隐藏 Edge 窗口把小窗页面预热好：0.4.1 实测冷启动约 0.96 秒、关窗后自动重点约 1.0 秒、预热态唤起约 0.05–0.09 秒（0.4.0 时分别约 2.1 秒 / 0.77 秒 / 0.78–0.93 秒）。
- 关闭小窗后守护进程约 11 秒检查一次，发现小窗不在了再延迟约 1.6 秒后台预热；正在显示的窗不会被守护抢掉。
- 每个窗口带独立的窗口号，关窗 beacon / 心跳只认当前窗口，旧窗延迟到达的关闭通知不会误伤新开的窗。
- 不想要后台预热可设环境变量 `DSH_APPEARANCE_PREWARM=0`（兼容旧名 `DSH_SETTINGS_PREWARM=0`）。

## 安装

> 前提：已安装 DSH 桌面端，知道你的 profile 目录（默认 `$DSH_HOME/profiles/desktop/`，`$DSH_HOME` 默认是 `~/.dsh`）。需要本机有 Edge 或 Chrome（可用 `DSH_APPEARANCE_BROWSER` 指定浏览器可执行文件）。背景与文字颜色需要另外安装 `dsh-bg` 与 `dsh-text-color`。

1. 把本仓库下载或克隆到任意目录，例如 `~/dsh-plugins/dsh-appearance-window`。
2. 编辑 profile 的 `package.json`：
   - 在 `dependencies` 里加入：
     ```json
     "dsh-appearance-window": "link:<你的插件目录绝对路径>"
     ```
   - 在 `dsh.profile.bundles` 数组里加入 `"dsh-appearance-window"`。
3. 在 profile 目录运行 `npm install`；或手动建目录联接：
   - Windows：`mklink /J "node_modules\dsh-appearance-window" "<你的插件目录>"`
   - macOS / Linux：`ln -s "<你的插件目录>" node_modules/dsh-appearance-window`
4. **重启 DSH**。之后侧栏会出现粉紫快捷按钮，原生「设置 → 通用设置」里会出现外观设置行。

包里的 `cordis.patch.yml` 会自动插入插件；想显式禁用时写：

```yaml
- id: dsh-appearance-window
  name: dsh-appearance-window
  disabled: true
```

**卸载**：删掉 profile `package.json` 里加的两处依赖 / bundle 及 `node_modules` 链接，重启 DSH。数据目录会保留，可自行删除。

## 工作原理（简述）

- **宿主半边**（`lib/host.js`）：起一个只监听 `127.0.0.1` 的本机回环 HTTP 服务（默认端口 `38471`，随机 token），提供外观小窗页面、状态同步、背景媒体库 / 上传 / Range 播放；用 Edge / Chrome 的 `--app` 模式加载我们自己的 `window.html`，并通过 `window-helper.ps1` 摆窗、置顶、聚焦、隐藏与关闭。DSH 同源桥接只保留 `/info`、`/open`、`/poll`、`/report`。
- **浏览器半边**（`lib/client.js`）：注入侧栏粉紫快捷按钮和原生设置里的外观入口；监听 `dsh-appearance-window:open`（`dsh-bg` / `dsh-text-color` 的「设置…」）；长轮询等待小窗改动，收到立即派发 `dsh-appearance:apply` 并回报主窗口当前状态。**不拦截**系统「设置」、`Ctrl + ,` 或账号菜单。
- **小窗页面**（`assets/window.html`）：单文件 HTML / CSS / JS，不依赖外部网络资源；滑杆 / 颜色改动按插件走 24ms 合并队列，关窗前用 `sendBeacon` 兜底发送未发出的改动。
- **窗口定位**（`assets/window-helper.ps1`）：用 Win32 API 找 Edge / Chrome 小窗并定位、置顶、聚焦、隐藏、关闭；同时提供常驻服务模式（`-Action serve`，stdin/stdout 按 JSON 行收发），避免每次调用重起 PowerShell。

## 数据目录

- 默认：`$DSH_HOME/appearance-window`（可用 `DSH_APPEARANCE_DIR` 覆盖）。
- 目录内容：
  - `config.json`：可选配置（`bgDir` 背景素材目录、`port` 小窗服务端口）；
  - `state.json`：背景 / 文字状态、小窗位置大小、置顶开关、当前焦点页；
  - `runtime.json`：小窗服务当前端口与临时 token（每次启动变化）；
  - `debug.log`：插件运行日志；
  - `edge-profile/`：外观小窗的浏览器配置目录。
- 背景素材目录：优先 `DSH_APPEARANCE_BG_DIR` / `DSH_BG_DIR` / `config.json` 的 `bgDir` / 默认 `$DSH_HOME/background`（与 `dsh-bg` 默认一致）。
- 以上运行数据与浏览器配置已在 `.gitignore` 中排除，不会提交到仓库。

## 环境变量

| 变量 | 作用 | 默认 |
| --- | --- | --- |
| `DSH_HOME` | DSH 主目录 | `~/.dsh` |
| `DSH_APPEARANCE_DIR` | 本插件数据目录 | `$DSH_HOME/appearance-window` |
| `DSH_APPEARANCE_BG_DIR` | 背景素材目录（优先于 `DSH_BG_DIR`） | `$DSH_HOME/background` |
| `DSH_BG_DIR` | 背景素材目录（与 `dsh-bg` 共用） | `$DSH_HOME/background` |
| `DSH_APPEARANCE_PORT` | 外观小窗本机服务端口 | `38471`（被占用会自动换） |
| `DSH_APPEARANCE_BROWSER` | Edge / Chrome 可执行文件路径 | 自动查找 Edge 优先 |
| `DSH_APPEARANCE_PREWARM` | 设为 `0` 关闭后台预热（旧名 `DSH_SETTINGS_PREWARM` 也认） | 开启 |

## 已知不足

- 只在 **Windows + DSH 0.3.0-rc.3** 实测；其他系统 / 版本未验证。`window-helper.ps1` 是 Windows PowerShell 脚本，换系统需要自己适配。
- 后台预热会常驻一个隐藏的 Edge 小窗进程（约几十 MB 内存），窗口助手也会常驻一个 PowerShell 进程（随插件停止自动退出）；不想要后台预热可设 `DSH_APPEARANCE_PREWARM=0`，代价是每次打开走约 1 秒冷启动。
- 窗口刚关掉后约 1.6 秒内立刻再点快捷按钮，会走冷启动（实测约 0.96 秒）；等守护重新预热好再点约 0.05–0.09 秒。
- 外观小窗本身只负责展示与保存外观状态；背景渲染和文字颜色效果依赖 `dsh-bg`、`dsh-text-color`，没装这两个插件时只能调状态、主窗口看不到变化。
- 本 README 截图为真实 Windows 小窗截图，只展示外观面板，不含账号 / 聊天等个人信息。
- 仓库只自带 3 只 Twemoji 稀有动物宠物素材（CC-BY 4.0）；其他宠物素材有各自版权 / 来源限制，不随仓发布，想用自己准备 PNG 即可。

## 许可

[MIT](./LICENSE)。随意使用、修改、再发布；欢迎 PR / issue。