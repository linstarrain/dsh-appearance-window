# dsh-appearance-window

作者：芝士仓鼠鼠

把 DSH（DeepSeek Harness）的设置搬到客户端**外面的独立小窗**里的插件，包含两部分：

1. **整个设置栏外置**：在主窗口点「设置」（或 `Ctrl + ,`）不再弹挡住聊天区的内嵌设置面板，而是打开一个独立的 Edge / Chrome 应用小窗，里面是完整的 DSH 设置页（账号与余额、通用设置、模型、权限规则、Agent 预设、远程连接、主动搭话、鱼 · 记忆与自走、桌面控制）。小窗自动停在 DSH 主窗口空的一侧，不挡聊天；可拖动、缩放、记住位置。
2. **外观设置独立小窗**：把「背景（渐变 / 图片 / 视频）」和「文字颜色（字体 / 动态 / 描边）」也搬到外部小窗，边拖滑杆边看主窗口实时变化（需搭配 `dsh-bg` 与 `dsh-text-color` 使用；它们会把原来的「设置…」优先交给本插件）。

当前版本：**0.2.1**。

> 开发与实测环境：**Windows + DSH 桌面端 0.3.0-rc.3**。依赖 DSH 的网页版设置页、内置设置页插槽与界面 CSS 变量，DSH 大版本升级后可能需要适配；其他系统未实测（`window-helper.ps1` 是 Windows 窗口定位脚本）。

![整个设置栏外置（示意图）](assets/screenshots/settings-window.png)

## 功能清单

### 一、整个设置栏外置（0.2.0 新增）

- 主窗口里点账号菜单 →「设置」、按 `Ctrl + ,`，或别的入口试图打开内嵌设置面板时，都会改为打开**外部设置小窗**；即使内嵌面板因为别的入口闪出来了，也会被立刻收起并转到外部小窗。
- 外部小窗用 Edge / Chrome 的 `--app` 模式加载 DSH 自带的本机网页版，只显示设置面板：
  - 自动隐藏网页版背后的聊天界面，设置面板铺满小窗；
  - 页签自动换行，窄窗也能看到全部设置页；
  - 隐藏面板里的「关闭」按钮，防止误关后只剩空白（关小窗用窗口右上角 × 或 `Alt + F4` 即可，**关窗不影响主窗口**）。
- 首次打开自动停在 DSH 主窗口空的一侧，并**按空侧宽度自动收窄**，不压住主窗口；之后记住你拖动 / 缩放后的位置和大小。
- 已经开着时再点「设置」不会重复开，直接把已有小窗提到前面。
- 置顶跟随「外观设置小窗」的置顶开关（默认置顶）。

### 二、外观设置独立小窗

- 在「通用设置」里多一行 **「外观设置（独立小窗）」**，也可以直接点背景 / 文字颜色行的「设置…」。
- 小窗自动停在主窗口空的一侧，可拖动、缩放并记住位置；右上角有「置顶」开关和刷新。
- 图片列表接口现在返回每张图的原始宽高；背景页的图片区会显示当前图尺寸（如 `256×256`），小于 1280×720 时橙色提示“原文件太小，铺满窗口会发糊，请换高清原图（建议宽度 ≥ 1920）”。上传仍原样保存、不缩放不转码，GIF 直接播放。

| 标签页 | 内容 |
| --- | --- |
| 背景 | 关闭 / 纯色渐变 / 图片 / 视频；8 套渐变预设与自调色、角度、流动；图片与视频库选择、上传；缩放 20–300%、上下左右平移、一键复位；浓淡、暗幕、界面玻璃（0 为全透明） |
| 文字颜色 | 原样 / 自选颜色 / 自动反色 / 彩虹流动 / 极光流动 / 霓虹呼吸；色盘、hex 输入、7 个常用色圆点；阴影关 / 轻阴影 / 描边＋阴影；实时预览 |

![外观小窗 · 背景（示意图）](assets/screenshots/appearance-image.png)

![外观小窗 · 文字颜色（示意图）](assets/screenshots/appearance-text.png)

- 背景 / 文字颜色的具体行为由 `dsh-bg`、`dsh-text-color` 插件负责：本插件只负责把它们的设置界面搬到外部小窗并实时桥接。
- 单独安装本插件时「整个设置栏外置」可用；背景 / 文字颜色两个标签页需要另外安装 `dsh-bg` 与 `dsh-text-color`（都会自动识别本插件，把「设置…」交给外部小窗；没装本插件时它们仍用原来的内嵌弹窗）。

## 安装

> 前提：已安装 DSH 桌面端，并找到你的 profile 目录（默认 `$DSH_HOME/profiles/desktop/`，`$DSH_HOME` 默认是 `~/.dsh`）。浏览器需要 Edge 或 Chrome（也可以用环境变量 `DSH_APPEARANCE_BROWSER` 指定浏览器可执行文件路径）。

1. 把本仓库下载或克隆到任意目录，例如 `~/dsh-plugins/dsh-appearance-window`。
2. 编辑 profile 的 `package.json`：
   - 在 `dependencies` 里加入（路径换成你的实际目录）：
     ```json
     "dsh-appearance-window": "link:<你的插件目录绝对路径>"
     ```
   - 在 `dsh.profile.bundles` 数组里加入 `"dsh-appearance-window"`。
3. 让 profile 的 `node_modules` 里有一个 `dsh-appearance-window`：
   - 在 profile 目录运行 `npm install`；或者
   - 手动创建目录联接：
     - Windows：`mklink /J "node_modules\dsh-appearance-window" "<你的插件目录>"`
     - macOS / Linux：`ln -s "<你的插件目录>" node_modules/dsh-appearance-window`
4. **重启 DSH**。之后点账号菜单 →「设置」就会在 DSH 外面打开设置小窗；「通用设置」里也会出现「外观设置（独立小窗）」一行。

包里的 `cordis.patch.yml` 会自动插入插件，通常不需要在 profile 的 `cordis.patch.yml` 里重复写同 id 一条。想显式禁用时写：

```yaml
- id: dsh-appearance-window
  name: dsh-appearance-window
  disabled: true
```

**卸载**：删掉 profile `package.json` 里加的两处依赖 / bundle 及 `node_modules` 链接，重启 DSH。数据目录会保留，可自行删除。

> 可选配套：`dsh-bg` 0.2.2+ 与 `dsh-text-color` 0.1.2+ 会优先把「设置…」交给本插件；`dsh-bg` / `dsh-text-color` 的旧版本仍能用内嵌弹窗，但不会出现在外观小窗里。

## 工作原理（简述）

- **宿主半边**（`lib/host.js`）：
  - 起一个只监听 `127.0.0.1` 的本机回环 HTTP 服务（默认端口 `38471`，随机 token），提供外观小窗页面、状态同步、图片 / 视频库与上传接口。
  - 在 DSH 同源路由 `/dsh-settings-window/*` 注册桥接接口：主窗口定时轮询外部小窗的改动并回报主窗口外观状态；外部设置小窗用 DSH 网页版登录令牌由宿主启动。
- **浏览器半边**（`lib/client.js`）：
  - 在主窗口拦截设置入口（账号菜单「设置」、`Ctrl + ,`、兜底监听），改开外部设置小窗；
  - 监听 `dsh-appearance-window:open`（`dsh-bg` / `dsh-text-color` 的「设置…」按钮触发），打开外观小窗；
  - 每约 280ms 轮询一次本机小窗服务，把改动以 `dsh-appearance:apply` 事件交给 `dsh-bg` / `dsh-text-color` 套用。
- **小窗页面**（`assets/window.html`）：单文件 HTML/CSS/JS，不依赖外部网络资源。
- **窗口定位**（`assets/window-helper.ps1`）：用 Win32 API 找 Edge / Chrome 小窗并定位、置顶、聚焦、关闭；首次打开时根据 DSH 主窗口与屏幕工作区自动选择空的一侧。

## 数据目录

- 默认：`$DSH_HOME/appearance-window`（可用环境变量 `DSH_APPEARANCE_DIR` 覆盖）。
- 目录里会保存：
  - `config.json`：可选配置（`bgDir` 背景素材目录、`port` 小窗服务端口）；
  - `state.json`：外观小窗的当前状态、位置大小、置顶开关；
  - `settings-window.json`：整个设置小窗的位置和大小；
  - `runtime.json`：小窗服务当前端口与临时 token（每次启动变化）；
  - `debug.log`：插件运行日志；
  - `edge-profile/`、`settings-edge-profile/`：两个小窗各自的浏览器配置目录（保存本机网页版登录 Cookie）。
- 背景素材目录：优先 `DSH_APPEARANCE_BG_DIR` / `DSH_BG_DIR` / `config.json` 的 `bgDir` / 默认 `$DSH_HOME/background`（与 `dsh-bg` 默认一致）。
- 以上数据和浏览器配置都已在 `.gitignore` 中排除，不会提交到仓库。

## 环境变量

| 变量 | 作用 | 默认 |
| --- | --- | --- |
| `DSH_HOME` | DSH 主目录 | `~/.dsh` |
| `DSH_APPEARANCE_DIR` | 本插件数据目录 | `$DSH_HOME/appearance-window` |
| `DSH_APPEARANCE_BG_DIR` | 背景素材目录（优先于 `DSH_BG_DIR`） | `$DSH_HOME/background` |
| `DSH_BG_DIR` | 背景素材目录（与 `dsh-bg` 共用） | `$DSH_HOME/background` |
| `DSH_APPEARANCE_PORT` | 外观小窗本机服务端口 | `38471`（被占用会自动换） |
| `DSH_APPEARANCE_BROWSER` | Edge / Chrome 可执行文件路径 | 自动查找 Edge 优先 |
| `DSH_SETTINGS_WINDOW_CDP_PORT` | 设置小窗的浏览器调试端口 | `38472` |

## 已知不足

- 只在 **Windows + DSH 0.3.0-rc.3** 实测；其他系统 / 版本未验证。窗口定位脚本是 Windows PowerShell，换系统需要自己适配。
- 整个设置栏外置是通过 Edge / Chrome 加载 DSH 自带的本机网页版设置页实现的：网页版里少数**只存在浏览器本地存储**的设置项（例如自定义 CSS 的浏览器暂存、部分界面偏好）可能只作用于外部设置小窗，不会自动同步回桌面主窗口；账号、模型、权限、通用设置里走主机配置接口的项两边一致。改完建议看主窗口确认效果。
- 外部设置小窗打开时，Edge 会带一个本机调试端口（默认 `38472`，仅回环地址）；关闭小窗后端口随之关闭。
- 设置小窗里的「关闭」按钮被隐藏，是为了防止把设置页关掉后小窗只剩空白；请用窗口右上角 × 关闭。
- 外观小窗需要本机有 Edge 或 Chrome；没有安装浏览器时无法启动。
- 本 README 里的界面图为**示意图**，账号、余额、聊天等示例内容已避免暴露真实个人信息。

## 许可

[MIT](./LICENSE)。随意使用、修改、再发布；欢迎 PR / issue。