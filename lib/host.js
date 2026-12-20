/* dsh-appearance-window：DSH 设置与外观独立小窗 · 宿主半边
 * 本机回环 HTTP 小窗（Edge --app 独立窗口）+ 同源桥接接口
 * 数据：$DSH_HOME/appearance-window（可用环境变量 DSH_APPEARANCE_DIR 覆盖）
 * 背景媒体目录：优先环境变量 DSH_APPEARANCE_BG_DIR / DSH_BG_DIR / config.json 的 bgDir / 默认 $DSH_HOME/background
 */
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import {
  existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, unlinkSync,
  createWriteStream, createReadStream, statSync, readdirSync, appendFileSync,
  openSync, readSync, closeSync,
} from 'node:fs'
import { dirname, extname, join, basename } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'

const 插件目录 = dirname(dirname(fileURLToPath(import.meta.url)))
const 资源目录 = join(插件目录, 'assets')
const 小窗脚本 = join(资源目录, 'window-helper.ps1')
const 小窗页面 = join(资源目录, 'window.html')
const DSH主目录 = process.env.DSH_HOME || join(homedir(), '.dsh')
const 数据根 = process.env.DSH_APPEARANCE_DIR || join(DSH主目录, 'appearance-window')
const 默认背景目录 = join(DSH主目录, 'background')
const 标题 = 'DSH 外观设置'

function 记日志(文本) {
  try {
    mkdirSync(数据根, { recursive: true })
    appendFileSync(join(数据根, 'debug.log'), `[${new Date().toISOString()}] ${文本}\n`, 'utf8')
  } catch {}
}

let 配置 = {}
try { 配置 = JSON.parse(readFileSync(join(数据根, 'config.json'), 'utf8')) || {} } catch {}
const 背景目录 = process.env.DSH_APPEARANCE_BG_DIR || process.env.DSH_BG_DIR
  || (typeof 配置.bgDir === 'string' && 配置.bgDir.trim() ? 配置.bgDir.trim() : '')
  || 默认背景目录
const 首选端口 = Number(process.env.DSH_APPEARANCE_PORT) || Number(配置.port) || 38471

const token = randomBytes(18).toString('hex')
const 会话名 = token.slice(0, 6)
let 本地端口 = 0
let 本地服务器 = null

/* ── 状态 ─────────────────────────────────────────────────────────── */
let 当前 = { bg: null, text: null }
let 待推送 = { bg: null, text: null }
let 序号 = 0
let 小窗设置 = { bounds: null, alwaysOnTop: true, focus: 'all' }

const 状态文件 = join(数据根, 'state.json')
try {
  const s = JSON.parse(readFileSync(状态文件, 'utf8')) || {}
  if (s.bg && typeof s.bg === 'object') 当前.bg = s.bg
  if (s.text && typeof s.text === 'object') 当前.text = s.text
  if (typeof s.seq === 'number' && Number.isFinite(s.seq)) 序号 = s.seq
  if (s.bounds && typeof s.bounds === 'object') 小窗设置.bounds = 规整bounds(s.bounds)
  if (typeof s.alwaysOnTop === 'boolean') 小窗设置.alwaysOnTop = s.alwaysOnTop
  if (typeof s.focus === 'string') 小窗设置.focus = s.focus
} catch {}

function 规整bounds(b) {
  if (!b || typeof b !== 'object') return null
  const x = Math.round(Number(b.x)), y = Math.round(Number(b.y))
  const w = Math.round(Number(b.w ?? b.width)), h = Math.round(Number(b.h ?? b.height))
  if (![x, y, w, h].every(Number.isFinite)) return null
  if (w < 300 || w > 4000 || h < 300 || h > 4000) return null
  if (x < -20000 || x > 20000 || y < -20000 || y > 20000) return null
  return { x, y, w, h }
}

function 写状态() {
  try {
    mkdirSync(数据根, { recursive: true })
    const 文本 = JSON.stringify({
      bg: 当前.bg, text: 当前.text, seq: 序号,
      bounds: 小窗设置.bounds, alwaysOnTop: 小窗设置.alwaysOnTop, focus: 小窗设置.focus,
    }, null, 2)
    const tmp = 状态文件 + '.tmp'
    writeFileSync(tmp, 文本, 'utf8')
    try { renameSync(tmp, 状态文件) } catch { writeFileSync(状态文件, 文本, 'utf8'); try { unlinkSync(tmp) } catch {} }
  } catch (e) { 记日志('写状态失败 ' + String(e && e.message || e)) }
}

/* ── 小工具 ───────────────────────────────────────────────────────── */
function 发JSON(res, status, obj) {
  if (res.writableEnded) return
  const body = JSON.stringify(obj)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  })
  res.end(body)
}

function 读JSON(req, 上限 = 512 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size > 上限) { reject(new Error('请求体太大')); try { req.destroy() } catch {}; return }
      chunks.push(c)
    })
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim()
        resolve(raw ? JSON.parse(raw) : {})
      } catch (e) { reject(new Error('JSON 解析失败')) }
    })
    req.on('error', reject)
  })
}

function 睡(ms) { return new Promise((r) => setTimeout(r, ms)) }

/* ── 浏览器窗口控制（PowerShell + Win32） ─────────────────────────── */
function 找浏览器() {
  const 候选 = [
    process.env.DSH_APPEARANCE_BROWSER,
    join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    join(process.env['PROGRAMFILES'] || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ].filter(Boolean)
  for (const p of 候选) { try { if (existsSync(p)) return p } catch {} }
  return ''
}

let 已选浏览器 = ''
function 当前浏览器() { return 已选浏览器 || (已选浏览器 = 找浏览器()) }
function 浏览器进程名() { return basename(当前浏览器() || 'msedge.exe').replace(/\.exe$/i, '') || 'msedge' }

function 跑助手(额外参数, 超时 = 13000) {
  return new Promise((resolve, reject) => {
    let done = false
    let out = '', err = ''
    const 参数 = ['-NoProfile', '-NonInteractive', '-STA', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', 小窗脚本, ...额外参数]
    const child = spawn('powershell.exe', 参数, { windowsHide: true })
    const timer = setTimeout(() => {
      if (done) return
      done = true
      try { child.kill() } catch {}
      reject(new Error('窗口助手超时'))
    }, 超时)
    child.stdout.on('data', (d) => { out += d.toString() })
    child.stderr.on('data', (d) => { err += d.toString() })
    child.on('error', (e) => {
      if (done) return
      done = true; clearTimeout(timer); reject(e)
    })
    child.on('close', (code) => {
      if (done) return
      done = true; clearTimeout(timer)
      const 最后行 = out.trim().split(/\r?\n/).filter(Boolean).pop() || ''
      try {
        const j = JSON.parse(最后行 || '{}')
        if (j.ok || code === 0) resolve(j)
        else reject(new Error(j.error || err.trim() || ('窗口助手退出 ' + code)))
      } catch {
        reject(new Error(out.trim() || err.trim() || ('窗口助手退出 ' + code)))
      }
    })
  })
}

/* ── 打开 / 聚焦 / 关闭小窗 ───────────────────────────────────────── */
let 最后心跳 = 0
let 打开中 = null

function 窗口活着() { return Date.now() - 最后心跳 < 6500 }

function 页面地址() { return `http://127.0.0.1:${本地端口}/?t=${token}` }

async function 打开小窗(focus) {
  小窗设置.focus = focus === 'bg' || focus === 'text' ? focus : 'all'
  写状态()
  if (窗口活着()) {
    跑助手(['-Action', 'focus', '-Title', 标题, '-ProcessName', 浏览器进程名(), '-Topmost', 小窗设置.alwaysOnTop ? '1' : '0'], 4500)
      .catch((e) => 记日志('聚焦小窗失败 ' + String(e && e.message || e)))
    return { focused: true }
  }
  if (打开中) return 打开中
  打开中 = (async () => {
    const 浏览器 = 当前浏览器()
    if (!浏览器) throw new Error('没找到 Edge / Chrome 浏览器')
    if (!本地端口) throw new Error('小窗本地服务还没有起来')
    try {
      await 跑助手(['-Action', 'closeall', '-Title', 标题, '-ProcessName', 浏览器进程名()], 2500)
      await 睡(120)
    } catch {}
    mkdirSync(join(数据根, 'edge-profile'), { recursive: true })
    const 存 = 规整bounds(小窗设置.bounds)
    const 参数 = [
      '--app=' + 页面地址(),
      '--user-data-dir=' + join(数据根, 'edge-profile'),
      '--no-first-run', '--no-default-browser-check', '--disable-sync',
      '--disable-features=Translate,msEdgeTranslate',
    ]
    if (存) 参数.push(`--window-size=${存.w},${存.h}`, `--window-position=${存.x},${存.y}`)
    else 参数.push('--window-size=432,760')
    const child = spawn(浏览器, 参数, { detached: true, stdio: 'ignore', windowsHide: false })
    child.on('error', (e) => 记日志('启动浏览器失败 ' + String(e && e.message || e)))
    child.unref()
    const 助手参数 = ['-Action', 'place', '-Title', 标题, '-ProcessName', 浏览器进程名(), '-Topmost', 小窗设置.alwaysOnTop ? '1' : '0', '-TimeoutMs', '9000']
    if (存) 助手参数.push('-X', String(存.x), '-Y', String(存.y), '-Width', String(存.w), '-Height', String(存.h))
    跑助手(助手参数, 14000).then((r) => 记日志('place ' + JSON.stringify(r))).catch((e) => 记日志('place失败 ' + String(e && e.message || e)))
    return { opened: true }
  })()
  try { return await 打开中 } finally { 打开中 = null }
}

/* ── 整栏设置独立窗：外部 Edge --app 加载 DSH 本机网页版，只显示设置面板 ── */
const 设置窗标题 = 'DSH 设置'
const 设置窗端口 = Number(process.env.DSH_SETTINGS_WINDOW_CDP_PORT) || 38472
const 设置窗数据夹 = join(数据根, 'settings-edge-profile')
const 设置窗位置文件 = join(数据根, 'settings-window.json')
let 设置登录链接 = ''
let 设置窗启动中 = null
let 设置窗活跃 = false

function 读设置窗位置() {
  try {
    const j = JSON.parse(readFileSync(设置窗位置文件, 'utf8'))
    const x = Math.round(Number(j.x)), y = Math.round(Number(j.y)), w = Math.round(Number(j.w)), h = Math.round(Number(j.h))
    if ([x, y, w, h].every(Number.isFinite) && w >= 360 && w <= 2200 && h >= 360 && h <= 1600) return { x, y, w, h }
  } catch {}
  return null
}
function 存设置窗位置(b) {
  try {
    const v = { x: Math.round(Number(b.x)), y: Math.round(Number(b.y)), w: Math.round(Number(b.w)), h: Math.round(Number(b.h)) }
    if (![v.x, v.y, v.w, v.h].every(Number.isFinite) || v.w < 360 || v.h < 360 || v.w > 2200 || v.h > 1600) return
    writeFileSync(设置窗位置文件, JSON.stringify(v, null, 2), 'utf8')
  } catch {}
}

async function 取CDP页面() {
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), 1500)
  try {
    const r = await fetch(`http://127.0.0.1:${设置窗端口}/json`, { signal: ac.signal })
    if (!r.ok) return []
    const j = await r.json()
    return Array.isArray(j) ? j : []
  } catch { return [] } finally { clearTimeout(timer) }
}

async function 连CDP(wsUrl) {
  return await new Promise((resolve, reject) => {
    let ws
    try { ws = new WebSocket(wsUrl) } catch (e) { reject(e); return }
    const timer = setTimeout(() => { try { ws.close() } catch {}; reject(new Error('CDP 连接超时')) }, 4500)
    ws.addEventListener('open', () => {
      clearTimeout(timer)
      let id = 0
      const pending = new Map()
      ws.addEventListener('message', (ev) => {
        let m
        try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data)) } catch { return }
        if (m && m.id && pending.has(m.id)) {
          const p = pending.get(m.id); pending.delete(m.id)
          if (m.error) p.reject(new Error(m.error.message || JSON.stringify(m.error)))
          else p.resolve(m.result)
        }
      })
      ws.addEventListener('close', () => { for (const p of pending.values()) p.reject(new Error('CDP 已断开')); pending.clear() })
      resolve({
        send(method, params = {}) {
          return new Promise((res, rej) => {
            const i = ++id
            pending.set(i, { resolve: res, reject: rej })
            try { ws.send(JSON.stringify({ id: i, method, params })) } catch (e) { pending.delete(i); rej(e) }
          })
        },
        close() { try { ws.close() } catch {} },
      })
    })
    ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('CDP 连接失败')) })
  })
}

async function CDP求值(cdp, expression) {
  const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true })
  if (r && r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text || '页面脚本出错')
  return r && r.result ? r.result.value : undefined
}

const 设置窗就绪脚本 = `(() => {
  if (window.__dshSettingsWin) {
    if (!document.querySelector('[data-shortcut-modal="settings"]') && window.__dshSettingsTryOpen) window.__dshSettingsTryOpen()
    const p = document.querySelector('[data-shortcut-modal="settings"]')
    if (p && window.__dshSettingsPolish) window.__dshSettingsPolish()
    return { installed: true, open: !!p, title: document.title, href: location.href }
  }
  window.__dshSettingsWin = true
  const style = document.createElement('style')
  style.id = 'dsh-settings-window-style'
  style.textContent = [
    'html.dsh-settings-only,html.dsh-settings-only body{background:#181b22!important;overflow:hidden!important}',
    'html.dsh-settings-only #root{display:none!important}',
    'html.dsh-settings-only [data-document-portal]{display:block!important;position:fixed!important;inset:0!important;z-index:2147483000!important}',
    'html.dsh-settings-only [data-document-portal]>div{display:block!important;height:100vh!important}',
    'html.dsh-settings-only [data-shortcut-modal="settings"]{width:100vw!important;max-width:none!important;height:100vh!important;max-height:none!important;border-radius:0!important;box-shadow:none!important;grid-template-columns:minmax(170px,212px) minmax(0,1fr)!important;grid-template-rows:auto auto minmax(0,1fr)!important;font-family:"Microsoft YaHei UI","Microsoft YaHei","PingFang SC",system-ui,sans-serif!important}',
    'html.dsh-settings-only [data-shortcut-modal="settings"] [class$="_navTitle"]{height:54px!important;padding:0 24px!important;font-size:15px!important;letter-spacing:.3px!important}',
    'html.dsh-settings-only [data-shortcut-modal="settings"] nav{height:auto!important}',
    'html.dsh-settings-only [data-shortcut-modal="settings"] nav > div{flex-wrap:wrap!important;overflow:visible!important;height:auto!important;max-height:none!important;padding:12px 14px 14px!important;gap:6px 6px!important;align-content:flex-start!important}',
    'html.dsh-settings-only [data-shortcut-modal="settings"] nav button{flex:0 0 auto!important;height:38px!important;padding:0 10px!important;border-radius:11px!important;font-size:13px!important;gap:6px!important;line-height:1!important}',
    'html.dsh-settings-only [data-shortcut-modal="settings"] [class$="_header"]{height:52px!important;padding:0 24px!important;border-top:1px solid #ffffff10!important;border-bottom:1px solid #ffffff10!important}',
    'html.dsh-settings-only [data-shortcut-modal="settings"] [class$="_options"]{padding:22px 22px 46px!important;scrollbar-gutter:stable!important}',
    'html.dsh-settings-only [data-shortcut-modal="settings"] [class$="_options"] > *{max-width:980px!important;margin-left:auto!important;margin-right:auto!important}',
    'html.dsh-settings-only [data-shortcut-modal="settings"] [class$="_section"]{display:flex!important;flex-direction:column!important;gap:32px!important;padding:10px 0 20px!important;width:auto!important;max-width:980px!important}',
    'html.dsh-settings-only [data-shortcut-modal="settings"] [class$="_section"] h2{font-size:21px!important;line-height:30px!important;letter-spacing:.2px!important}',
    'html.dsh-settings-only [data-shortcut-modal="settings"] [class$="_group"]{gap:14px!important}',
    'html.dsh-settings-only [data-shortcut-modal="settings"] [class$="_groupTitle"]{font-size:13px!important;line-height:22px!important;letter-spacing:.3px!important;margin-top:2px!important}',
    'html.dsh-settings-only [data-shortcut-modal="settings"] [class$="_card"]{padding:4px 20px!important;border-radius:18px!important}',
    'html.dsh-settings-only [data-shortcut-modal="settings"] [class$="_row"]{padding:19px 0!important;gap:14px!important}',
    'html.dsh-settings-only [data-shortcut-modal="settings"] [class$="_rowTitle"]{font-size:14.5px!important;line-height:22px!important}',
    'html.dsh-settings-only [data-shortcut-modal="settings"] [class$="_desc"]{font-size:12.5px!important;line-height:19px!important;margin-top:4px!important}',
    'html.dsh-settings-only [data-shortcut-modal="settings"] [class$="_options"] button{font-size:13px!important}',
    '@media (min-width:720px){',
    'html.dsh-settings-only [data-shortcut-modal="settings"] nav > div{padding:12px 22px 14px!important;gap:8px 8px!important}',
    'html.dsh-settings-only [data-shortcut-modal="settings"] nav button{height:40px!important;padding:0 16px!important;border-radius:12px!important;font-size:13.5px!important;gap:8px!important}',
    'html.dsh-settings-only [data-shortcut-modal="settings"] [class$="_options"]{padding:26px 34px 50px!important}',
    'html.dsh-settings-only [data-shortcut-modal="settings"] [class$="_section"]{gap:36px!important}',
    'html.dsh-settings-only [data-shortcut-modal="settings"] [class$="_card"]{padding:4px 22px!important}',
    '}',
    '@media (max-width:719px){',
    'html.dsh-settings-only [data-shortcut-modal="settings"] nav button svg{display:none!important}',
    'html.dsh-settings-only [data-shortcut-modal="settings"] nav button{padding:0 12px!important;gap:0!important}',
    '}',
    'html.dsh-settings-only .dshExtAppearanceTab{position:fixed!important;top:7px!important;right:22px!important;z-index:2147483600!important;display:inline-flex!important;align-items:center!important;gap:8px!important;height:38px!important;padding:0 18px!important;border-radius:999px!important;border:1px solid #ffffff38!important;background:linear-gradient(135deg,#6d5dfc,#e45bb4)!important;color:#fff!important;font-size:13.5px!important;font-weight:600!important;letter-spacing:.2px!important;cursor:pointer!important;box-shadow:0 4px 16px #0008!important;white-space:nowrap!important;transition:transform .15s,filter .15s,box-shadow .15s!important}',
    'html.dsh-settings-only .dshExtAppearanceTab:hover{transform:translateY(-1px)!important;filter:brightness(1.1)!important}',
    'html.dsh-settings-only .dshExtAppearanceTabOn{box-shadow:0 0 0 2px #ffffff66,0 4px 18px #0009!important;filter:brightness(1.08)!important}',
    'html.dsh-settings-only #dsh-inline-appearance{position:fixed!important;display:none;flex-direction:column!important;z-index:2147483550!important;background:#12141b!important;border-radius:16px!important;overflow:hidden!important;box-shadow:inset 0 0 0 1px #ffffff18,0 8px 30px #0007!important}',
    'html.dsh-settings-only .dshInlineHead{flex:0 0 auto!important;height:60px!important;padding:0 20px!important;display:flex!important;align-items:center!important;justify-content:space-between!important;gap:12px!important;background:#181b24!important;border-bottom:1px solid #ffffff18!important}',
    'html.dsh-settings-only .dshInlineTitle{font-size:15px!important;font-weight:700!important;color:#f4f5f8!important;display:flex!important;align-items:baseline!important;gap:10px!important;white-space:nowrap!important}',
    'html.dsh-settings-only .dshInlineTitle span{font-size:12px!important;font-weight:400!important;color:#9aa3b5!important}',
    'html.dsh-settings-only .dshInlineActions{display:flex!important;align-items:center!important;gap:8px!important}',
    'html.dsh-settings-only .dshInlineActions button{height:32px!important;padding:0 13px!important;border-radius:9px!important;border:1px solid #ffffff26!important;background:#232733!important;color:#dfe3ee!important;font-size:12.5px!important;cursor:pointer!important;white-space:nowrap!important}',
    'html.dsh-settings-only .dshInlineActions button:hover{background:#2d3342!important;color:#fff!important}',
    'html.dsh-settings-only .dshInlineFrame{flex:1 1 auto!important;width:100%!important;height:100%!important;border:0!important;background:#12141b!important;display:block!important}',
  ].join('\\n')
  document.head.appendChild(style)
  function trigger() {
    return document.querySelector('button[aria-label="设置"][aria-haspopup="dialog"]') || [...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === '设置')
  }
  let appearanceFocus = 'bg'
  let appearancePending = ''
  let appearancePendingTimer = null
  let appearanceUrlCache = ''
  function layoutAppearance() {
    const ov = document.getElementById('dsh-inline-appearance')
    if (!ov || ov.style.display === 'none') return
    const opts = document.querySelector('[data-shortcut-modal="settings"] [class$="_options"]') || document.querySelector('[data-shortcut-modal="settings"] main')
    if (!opts) return
    const r = opts.getBoundingClientRect()
    if (r.width < 50 || r.height < 50) return
    ov.style.top = Math.round(r.top) + 'px'
    ov.style.left = Math.round(r.left) + 'px'
    ov.style.width = Math.round(r.width) + 'px'
    ov.style.height = Math.round(r.height) + 'px'
  }
  function hideAppearance() {
    const ov = document.getElementById('dsh-inline-appearance')
    if (ov) ov.style.display = 'none'
    const tab = document.querySelector('.dshExtAppearanceTab')
    if (tab) tab.classList.remove('dshExtAppearanceTabOn')
  }
  function showAppearance(focus) {
    const wanted = focus === 'text' ? 'text' : 'bg'
    if (!document.querySelector('[data-shortcut-modal="settings"]')) {
      // 面板还没立稳（冷启动瞬间）：记下要看的页，等 polish 确认面板就绪后再展开
      appearancePending = wanted
      if (window.__dshSettingsTryOpen) window.__dshSettingsTryOpen()
      return false
    }
    appearancePending = ''
    if (appearancePendingTimer) { clearTimeout(appearancePendingTimer); appearancePendingTimer = null }
    appearanceFocus = wanted
    window.__dshSettingsEnsureTab && window.__dshSettingsEnsureTab()
    let ov = document.getElementById('dsh-inline-appearance')
    if (!ov) {
      ov = document.createElement('div')
      ov.id = 'dsh-inline-appearance'
      ov.innerHTML = '<div class="dshInlineHead"><div class="dshInlineTitle">🎨 外观设置<span>背景 · 文字颜色（都在这里）</span></div><div class="dshInlineActions"><button type="button" data-dsh-appear-standalone="1">独立小窗</button><button type="button" data-dsh-appear-close="1">✕ 返回设置</button></div></div><iframe class="dshInlineFrame" title="外观设置" allow="autoplay"></iframe>'
      // 挂到 body 上，别塞进 React 管理的设置面板里（避免 React 重渲染时对不上账）
      document.body.appendChild(ov)
      const closeBtn = ov.querySelector('[data-dsh-appear-close]')
      if (closeBtn) closeBtn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); hideAppearance() })
      const aloneBtn = ov.querySelector('[data-dsh-appear-standalone]')
      if (aloneBtn) aloneBtn.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation()
        try {
          if (typeof window.__dshAppearanceWindowOpen === 'function') window.__dshAppearanceWindowOpen(appearanceFocus)
          else fetch('/dsh-settings-window/open', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ focus: appearanceFocus }) }).catch(function () {})
        } catch (err) {}
      })
    }
    ov.style.display = 'flex'
    layoutAppearance()
    const tab = document.querySelector('.dshExtAppearanceTab')
    if (tab) tab.classList.add('dshExtAppearanceTabOn')
    const frame = ov.querySelector('iframe')
    if (!frame) return true
    const sendFocus = function () { try { frame.contentWindow.postMessage({ type: 'dshAppearanceFocus', focus: appearanceFocus }, '*') } catch (err) {} }
    if (frame.dataset.loaded === '1') sendFocus()
    else if (appearanceUrlCache) {
      frame.dataset.loaded = '1'
      frame.addEventListener('load', function () { setTimeout(sendFocus, 100) }, { once: true })
      frame.src = appearanceUrlCache
    } else {
      fetch('/dsh-settings-window/appearance-url?focus=' + appearanceFocus).then(function (r) { return r.json() }).then(function (j) {
        if (!j || !j.url) return
        appearanceUrlCache = j.url
        frame.dataset.loaded = '1'
        frame.addEventListener('load', function () { setTimeout(sendFocus, 100) }, { once: true })
        frame.src = j.url
      }).catch(function () {})
    }
    return true
  }
  function ensureTab() {
    const panel = document.querySelector('[data-shortcut-modal="settings"]')
    if (!panel) return null
    if (!window.__dshExtNavBound) {
      window.__dshExtNavBound = true
      document.addEventListener('click', function (ev) {
        const t = ev.target && ev.target.closest ? ev.target.closest('[data-shortcut-modal="settings"] nav button') : null
        if (t) hideAppearance()
      }, true)
    }
    let btn = document.querySelector('.dshExtAppearanceTab')
    if (!btn) {
      btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'dshExtAppearanceTab'
      btn.title = '背景渐变 / 图片 / 视频 · 文字颜色 / 动态 / 描边（在当前设置窗直接展开）'
      btn.innerHTML = '<span>🎨</span><span>外观 · 背景 &amp; 文字</span>'
      btn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); showAppearance(appearanceFocus || 'bg') })
      document.body.appendChild(btn)
    }
    btn.style.display = ''
    return btn
  }
  window.__dshSettingsEnsureTab = ensureTab
  window.__dshSettingsShowAppearance = showAppearance
  window.__dshSettingsHideAppearance = hideAppearance
  function polish() {
    document.title = 'DSH 设置'
    const panel = document.querySelector('[data-shortcut-modal="settings"]')
    if (!panel) return false
    document.documentElement.classList.add('dsh-settings-only')
    const overlay = panel.parentElement
    if (overlay) {
      overlay.style.position = 'fixed'; overlay.style.inset = '0'; overlay.style.zIndex = '2147483000'
      overlay.style.display = 'block'; overlay.style.background = 'var(--dsw-alias-bg-layer-2,#181b22)'
      for (const el of Array.from(overlay.children)) if (el !== panel) el.style.display = 'none'
    }
    panel.style.position = 'relative'
    panel.style.width = '100vw'; panel.style.height = '100vh'; panel.style.maxWidth = 'none'; panel.style.maxHeight = 'none'
    panel.style.borderRadius = '0'; panel.style.boxShadow = 'none'
    for (const b of Array.from(panel.querySelectorAll('button'))) {
      const label = b.getAttribute('aria-label') || ''
      const txt = (b.textContent || '').trim()
      if (label === '关闭' || txt === '关闭') b.style.display = 'none'
    }
    ensureTab()
    layoutAppearance()
    if (appearancePending && !appearancePendingTimer) {
      const f = appearancePending
      // 给设置弹窗留出入场与焦点稳定时间，再展开内嵌外观
      appearancePendingTimer = setTimeout(function () {
        appearancePendingTimer = null
        if (appearancePending && document.querySelector('[data-shortcut-modal="settings"]')) showAppearance(appearancePending || f)
      }, 360)
    }
    return true
  }
  let opening = false
  window.__dshSettingsTryOpen = () => {
    if (polish()) return true
    if (opening) return false
    const dlg = [...document.querySelectorAll('[role="dialog"]')].find(d => [...d.querySelectorAll('button')].some(b => /^(继续|知道了|跳过|下一步)$/.test((b.innerText || '').trim())))
    if (dlg) {
      const ok = [...dlg.querySelectorAll('button')].find(b => /^(继续|知道了|跳过|下一步)$/.test((b.innerText || '').trim()))
      if (ok) { ok.click(); return false }
    }
    const menu = [...document.querySelectorAll('[role="menuitem"]')].find(b => /^设置(\\s|$|Ctrl|⌘)/.test((b.innerText || '').replace(/\\s+/g, ' ').trim()))
    if (menu) {
      opening = true
      menu.click()
      setTimeout(() => { opening = false }, 280)
      return false
    }
    const acc = [...document.querySelectorAll('button[aria-label="账号菜单"]')].find(b => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > 20 && r.left < window.innerWidth })
    if (acc) {
      opening = true
      acc.click()
      setTimeout(() => { opening = false; window.__dshSettingsTryOpen() }, 180)
      return false
    }
    const sides = [...document.querySelectorAll('button')].filter(b => b.getAttribute('aria-label') === '打开侧边栏')
    const side = sides.find(b => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > 20 }) || sides[0]
    if (side) { side.click(); setTimeout(() => { window.__dshSettingsTryOpen() }, 220); return false }
    const b = trigger()
    if (b) { opening = true; b.click(); setTimeout(() => { opening = false }, 280) }
    return false
  }
  window.__dshSettingsPolish = polish
  window.__dshSettingsShowSection = (section) => {
    if (!polish()) window.__dshSettingsTryOpen()
    hideAppearance()
    if (typeof section === 'string' && section) {
      setTimeout(() => {
        const panel = document.querySelector('[data-shortcut-modal="settings"]')
        if (!panel) return
        const cells = Array.from(panel.querySelectorAll('nav button'))
        const target = cells.find(c => (c.textContent || '').includes(section))
        if (target) target.click()
      }, 100)
    }
    return true
  }
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return
    const ov = document.getElementById('dsh-inline-appearance')
    if (ov && ov.style.display !== 'none' && ov.style.display !== '') { e.preventDefault(); e.stopImmediatePropagation(); hideAppearance(); return }
    e.preventDefault(); e.stopImmediatePropagation()
  }, true)
  window.addEventListener('dsh-appearance-window:open', (e) => {
    if (e && e.cancelable) e.preventDefault()
    if (e && e.stopImmediatePropagation) e.stopImmediatePropagation()
    showAppearance(e && e.detail && e.detail.focus)
  }, true)
  window.addEventListener('resize', layoutAppearance)
  const mo = new MutationObserver(() => { polish() })
  mo.observe(document.body, { childList: true, subtree: true })
  setInterval(() => {
    if (!document.querySelector('[data-shortcut-modal="settings"]')) window.__dshSettingsTryOpen()
    else polish()
  }, 550)
  window.__dshSettingsTryOpen()
  setTimeout(() => { window.__dshSettingsTryOpen() }, 160)
  setTimeout(() => { window.__dshSettingsTryOpen() }, 480)
  setTimeout(() => {
    let last = ''
    setInterval(() => {
      if (document.visibilityState !== 'visible') return
      const b = { x: window.screenX, y: window.screenY, w: window.outerWidth, h: window.outerHeight }
      if (b.w < 300 || b.h < 300) return
      const key = [b.x, b.y, b.w, b.h].join(',')
      if (key === last) return
      last = key
      try { fetch('/dsh-settings-window/settings-bounds', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).catch(() => {}) } catch {}
    }, 1400)
  }, 3500)
  return { installed: true, open: !!document.querySelector('[data-shortcut-modal="settings"]'), title: document.title }
})()`

async function 是设置窗页面(p) {
  return p && p.type === 'page' && /^http:\/\/(127\.0\.0\.1|localhost):\d+\//.test(p.url || '')
}

async function 找设置窗页面() {
  const list = await 取CDP页面()
  return list.find(是设置窗页面) || null
}

const 设置窗默认宽 = 780
const 设置窗默认高 = 900
let 设置窗已预热 = false
let 设置窗预热运行 = false
let 预热定时器 = null
let 设置窗守护 = null

function 设置窗目标位() {
  const 旧 = 读设置窗位置()
  if (!旧) return { x: null, y: null, w: 设置窗默认宽, h: 设置窗默认高, fit: true }
  return { x: 旧.x, y: 旧.y, w: 旧.w, h: 旧.h, fit: false }
}

async function 摆设置窗(目标) {
  const 排参 = ['-Action', 'place', '-Title', 设置窗标题, '-ProcessName', 浏览器进程名(), '-Topmost', 小窗设置.alwaysOnTop ? '1' : '0', '-TimeoutMs', '4500', '-IncludeHidden', '1']
  if (目标.fit) 排参.push('-Width', String(目标.w), '-Height', String(目标.h), '-FitSide', '1')
  else 排参.push('-X', String(目标.x), '-Y', String(目标.y), '-Width', String(目标.w), '-Height', String(目标.h))
  try {
    const r = await 跑助手(排参, 9000)
    if (r && r.ok) {
      存设置窗位置({ x: r.x, y: r.y, w: r.width, h: r.height })
      记日志('设置窗 place ' + JSON.stringify(r))
      return r
    }
  } catch (e) { 记日志('设置窗 place失败 ' + String(e && e.message || e)) }
  return null
}

async function 启动设置窗进程(隐藏) {
  const 浏览器 = 当前浏览器()
  if (!浏览器) throw new Error('没找到 Edge / Chrome 浏览器')
  if (!设置登录链接) throw new Error('还没拿到本机网页登录链接，请再点一次设置')
  mkdirSync(设置窗数据夹, { recursive: true })
  const 目标 = 设置窗目标位()
  const 参数 = [
    '--app=' + 设置登录链接,
    '--user-data-dir=' + 设置窗数据夹,
    '--remote-debugging-port=' + 设置窗端口,
    '--no-first-run', '--no-default-browser-check', '--disable-sync',
    '--disable-features=Translate,msEdgeTranslate',
    '--window-size=' + 目标.w + ',' + 目标.h,
  ]
  if (隐藏) 参数.push('--window-position=-32000,-32000')
  else if (!目标.fit) 参数.push('--window-position=' + 目标.x + ',' + 目标.y)
  const child = spawn(浏览器, 参数, { detached: true, stdio: 'ignore', windowsHide: false })
  child.on('error', (e) => 记日志('启动设置窗失败 ' + String(e && e.message || e)))
  child.unref()
}

async function 连接并准备设置窗() {
  let page = null
  const 截止 = Date.now() + 25000
  while (Date.now() < 截止) {
    page = await 找设置窗页面()
    if (page) break
    await 睡(130)
  }
  if (!page) throw new Error('设置窗页面没起来（Edge 调试端口未响应）')
  const cdp = await 连CDP(page.webSocketDebuggerUrl)
  try {
    await cdp.send('Runtime.enable')
    let r = null
    const 探针 = `(() => ({ installed: !!window.__dshSettingsWin, open: !!document.querySelector('[data-shortcut-modal="settings"]'), title: document.title, body: (document.body.innerText||'').slice(0,160) }))()`
    const 就绪截止 = Date.now() + 20000
    let 已装 = false
    let 状态 = null
    while (Date.now() < 就绪截止) {
      try {
        if (!已装) {
          r = await CDP求值(cdp, 设置窗就绪脚本)
          if (r && r.installed) { 已装 = true; 状态 = r }
        } else {
          const st = await CDP求值(cdp, 探针)
          if (st && !st.installed) 已装 = false
          else 状态 = st
        }
        if (已装 && 状态 && 状态.open) break
      } catch (e) { 已装 = false; 状态 = null }
      await 睡(130)
    }
    if (!已装) throw new Error('设置窗页面打开了，但注入脚本没成功')
    if (!状态 || !状态.open) {
      const hint = 状态 && 状态.body ? 状态.body.replace(/\s+/g, ' ').slice(0, 80) : ''
      throw new Error('设置窗页面打开了，但设置面板没出来' + (hint ? '：' + hint : ''))
    }
    return { cdp, page }
  } catch (e) {
    try { cdp.close() } catch {}
    throw e
  }
}

async function 预热设置窗() {
  if (process.env.DSH_SETTINGS_PREWARM === '0') return { skipped: true }
  if (设置窗启动中) return 设置窗启动中
  if (!设置登录链接 || !本地端口) return { skipped: true }
  if (await 找设置窗页面()) return { already: true }
  const 任务 = (async () => {
    const t0 = Date.now()
    设置窗预热运行 = true
    try { await 跑助手(['-Action', 'closeall', '-Title', 设置窗标题, '-ProcessName', 浏览器进程名()], 1800) } catch {}
    await 启动设置窗进程(true)
    const { cdp } = await 连接并准备设置窗()
    try {
      await 跑助手(['-Action', 'hide', '-Title', 设置窗标题, '-ProcessName', 浏览器进程名()], 2500).catch(() => {})
      设置窗已预热 = true
      记日志(`设置窗预热完成 ${Date.now() - t0}ms`)
      return { prewarmed: true, ms: Date.now() - t0 }
    } finally {
      设置窗预热运行 = false
      try { cdp.close() } catch {}
    }
  })()
  设置窗启动中 = 任务
  try { return await 任务 } catch (e) {
    设置窗预热运行 = false
    记日志('设置窗预热失败 ' + String(e && e.message || e))
    throw e
  } finally { 设置窗启动中 = null }
}

function 计划预热设置窗(延迟 = 2800) {
  if (process.env.DSH_SETTINGS_PREWARM === '0') return
  if (!设置登录链接 || !本地端口) return
  if (预热定时器) clearTimeout(预热定时器)
  预热定时器 = setTimeout(() => {
    预热定时器 = null
    if (设置窗启动中) return
    预热设置窗().catch(() => {})
  }, 延迟)
  try { 预热定时器.unref?.() } catch {}
}

function 启动设置窗守护() {
  if (设置窗守护 || process.env.DSH_SETTINGS_PREWARM === '0') return
  设置窗守护 = setInterval(async () => {
    if (!设置登录链接 || !本地端口 || 设置窗启动中 || 预热定时器) return
    try {
      const page = await 找设置窗页面()
      if (!page) 计划预热设置窗(1800)
    } catch {}
  }, 11000)
  try { 设置窗守护.unref?.() } catch {}
}

async function 打开设置窗(section, appearance) {
  const sec = typeof section === 'string' ? section : ''
  const focus = appearance === 'bg' || appearance === 'text' || appearance === 'all' ? appearance : ''
  if (预热定时器) { clearTimeout(预热定时器); 预热定时器 = null }
  if (设置窗启动中) { try { await 设置窗启动中 } catch {} }
  设置窗启动中 = (async () => {
    const t0 = Date.now()
    // 已经开着（含后台预热好的隐藏窗）：直接显示 / 切到指定页
    const existing = await 找设置窗页面()
    if (existing) {
      try {
        const cdp = await 连CDP(existing.webSocketDebuggerUrl)
        try {
          await cdp.send('Page.bringToFront').catch(() => {})
          设置窗已预热 = false
          await 摆设置窗(设置窗目标位())
          const expr = focus
            ? `(() => { try { window.focus() } catch (e) {} ; if (window.__dshSettingsShowAppearance) return window.__dshSettingsShowAppearance(${JSON.stringify(focus)}); return false })()`
            : `(() => { try { window.focus() } catch (e) {} ; if (window.__dshSettingsShowSection) return window.__dshSettingsShowSection(${JSON.stringify(sec)}); return false })()`
          await CDP求值(cdp, expr)
          设置窗活跃 = true
          设置窗已预热 = false
          记日志(`设置窗唤起 ${Date.now() - t0}ms (${focus || sec || 'default'})`)
          return { focused: true, opened: false, fast: true, ms: Date.now() - t0 }
        } finally { cdp.close() }
      } catch (e) { 记日志('聚焦设置窗失败，将重开 ' + String(e && e.message || e)) }
    }
    const 浏览器 = 当前浏览器()
    if (!浏览器) throw new Error('没找到 Edge / Chrome 浏览器')
    if (!设置登录链接) throw new Error('还没拿到本机网页登录链接，请再点一次设置')
    try {
      await 跑助手(['-Action', 'closeall', '-Title', 设置窗标题, '-ProcessName', 浏览器进程名()], 2000)
      await 睡(80)
    } catch {}
    await 启动设置窗进程(false)
    const { cdp } = await 连接并准备设置窗()
    try {
      // 先摆好窗口、等设置面板的入场动画/焦点稳定后再展开外观浮层；
      // 面板刚冒头就插 iframe 会抢焦点，RUI 设置弹窗会当场判定“焦点离开”而关闭（随后被 CSS 隐藏成白屏）。
      await 摆设置窗(设置窗目标位())
      if (focus || sec) {
        await 睡(160)
        const expr = focus
          ? `(() => { if (window.__dshSettingsShowAppearance) return window.__dshSettingsShowAppearance(${JSON.stringify(focus)}); return false })()`
          : `(() => { if (window.__dshSettingsShowSection) return window.__dshSettingsShowSection(${JSON.stringify(sec)}); return false })()`
        await CDP求值(cdp, expr)
      }
      设置窗活跃 = true
      设置窗已预热 = false
      记日志(`设置窗冷启动 ${Date.now() - t0}ms`)
      return { focused: false, opened: true, fast: false, ms: Date.now() - t0 }
    } finally {
      try { cdp.close() } catch {}
    }
  })()
  try { return await 设置窗启动中 } finally { 设置窗启动中 = null }
}

/* ── 背景媒体：列表 / 上传 / 预览 ─────────────────────────────────── */
const 媒体名正则 = /^(img|vid)-[a-f0-9]{10}\.[a-z0-9]{2,5}$/i
const 图片扩展 = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.avif'])
const 视频扩展 = new Set(['.mp4', '.webm', '.mov', '.m4v', '.ogv'])
const 类型表 = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.bmp': 'image/bmp', '.avif': 'image/avif', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
  '.m4v': 'video/mp4', '.ogv': 'video/ogg',
}

// 读图片原始像素尺寸（只读文件头，不缩放、不解码）
function 读图尺寸(文件) {
  let fd
  try {
    const 大小 = statSync(文件).size
    fd = openSync(文件, 'r')
    const 头 = Buffer.alloc(Math.min(大小, 256 * 1024))
    readSync(fd, 头, 0, 头.length, 0)
    const ext = extname(文件).toLowerCase()
    let w = 0
    let h = 0
    if (ext === '.gif' && 头.length >= 10 && 头.slice(0, 3).toString('latin1') === 'GIF') {
      w = 头.readUInt16LE(6)
      h = 头.readUInt16LE(8)
    } else if (ext === '.png' && 头.length >= 24 && 头[0] === 0x89 && 头[1] === 0x50 && 头[2] === 0x4e && 头[3] === 0x47) {
      w = 头.readUInt32BE(16)
      h = 头.readUInt32BE(20)
    } else if (ext === '.bmp' && 头.length >= 26 && 头[0] === 0x42 && 头[1] === 0x4d) {
      w = Math.abs(头.readInt32LE(18))
      h = Math.abs(头.readInt32LE(22))
    } else if (ext === '.webp' && 头.length >= 30 && 头.slice(0, 4).toString('latin1') === 'RIFF' && 头.slice(8, 12).toString('latin1') === 'WEBP') {
      const 块 = 头.slice(12, 16).toString('latin1')
      if (块 === 'VP8X') {
        w = 1 + 头.readUIntLE(24, 3)
        h = 1 + 头.readUIntLE(27, 3)
      } else if (块 === 'VP8 ' && 头[23] === 0x9d && 头[24] === 0x01 && 头[25] === 0x2a) {
        w = 头.readUInt16LE(26) & 0x3fff
        h = 头.readUInt16LE(28) & 0x3fff
      } else if (块 === 'VP8L' && 头[20] === 0x2f && 头.length >= 25) {
        const bits = 头.readUInt32LE(21)
        w = (bits & 0x3fff) + 1
        h = ((bits >> 14) & 0x3fff) + 1
      }
    } else if ((ext === '.jpg' || ext === '.jpeg') && 头.length >= 4 && 头[0] === 0xff && 头[1] === 0xd8) {
      let p = 2
      while (p + 9 < 头.length) {
        if (头[p] !== 0xff) { p += 1; continue }
        while (p < 头.length && 头[p] === 0xff) p += 1
        if (p >= 头.length) break
        const m = 头[p]
        p += 1
        if (m === 0x01 || (m >= 0xd0 && m <= 0xd9)) continue
        if (p + 2 > 头.length) break
        const len = 头.readUInt16BE(p)
        if (len < 2) break
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
          if (p + 7 <= 头.length) {
            h = 头.readUInt16BE(p + 3)
            w = 头.readUInt16BE(p + 5)
          }
          break
        }
        p += len
      }
    }
    if (w > 0 && h > 0 && w <= 100000 && h <= 100000) return { width: w, height: h }
  } catch {
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd) } catch {}
    }
  }
  return {}
}

function 列媒体(kind) {
  const 前缀 = kind === 'video' ? 'vid-' : 'img-'
  let 名单 = []
  try { 名单 = readdirSync(背景目录) } catch { return [] }
  const 项 = []
  for (const name of 名单) {
    if (!name.startsWith(前缀) || !媒体名正则.test(name)) continue
    try {
      const st = statSync(join(背景目录, name))
      if (!st.isFile()) continue
      const 条 = { name, size: st.size, mtime: st.mtimeMs }
      if (kind === 'image') {
        const 尺寸 = 读图尺寸(join(背景目录, name))
        if (尺寸.width) { 条.width = 尺寸.width; 条.height = 尺寸.height }
      }
      项.push(条)
    } catch {}
  }
  项.sort((a, b) => b.mtime - a.mtime)
  return 项.slice(0, 200)
}

function 收上传(req, kind, filename) {
  const 前缀 = kind === 'video' ? 'vid-' : 'img-'
  const 允许 = kind === 'video' ? 视频扩展 : 图片扩展
  const ext = extname(String(filename || '')).toLowerCase()
  if (!允许.has(ext)) return Promise.reject(new Error('不支持的文件类型：' + (ext || '无扩展名')))
  return new Promise((resolve, reject) => {
    let failed = false
    let size = 0
    try { mkdirSync(背景目录, { recursive: true }) } catch (e) { reject(e); return }
    const tmp = join(背景目录, '.upload-' + randomBytes(6).toString('hex') + '.tmp')
    const hash = createHash('sha1')
    const out = createWriteStream(tmp)
    const fail = (err) => {
      if (failed) return
      failed = true
      try { out.destroy() } catch {}
      try { unlinkSync(tmp) } catch {}
      reject(err)
    }
    req.on('data', (chunk) => {
      if (failed) return
      size += chunk.length
      if (size > 350 * 1024 * 1024) {
        fail(new Error('文件太大（上限 350MB）'))
        try { req.destroy() } catch {}
        return
      }
      hash.update(chunk)
      if (!out.write(chunk)) {
        req.pause()
        out.once('drain', () => { if (!failed) req.resume() })
      }
    })
    req.on('end', () => {
      if (failed) return
      out.end(() => {
        if (failed) return
        try {
          const name = `${前缀}${hash.digest('hex').slice(0, 10)}${ext}`
          const dest = join(背景目录, name)
          if (existsSync(dest)) { try { unlinkSync(tmp) } catch {} }
          else renameSync(tmp, dest)
          const 尺寸 = kind === 'image' ? 读图尺寸(dest) : {}
          resolve({ name, size, existed: existsSync(dest), ...尺寸 })
        } catch (e) { fail(e) }
      })
    })
    req.on('error', fail)
    out.on('error', fail)
  })
}

function 发媒体文件(req, res, name) {
  if (!媒体名正则.test(name)) { 发JSON(res, 400, { ok: false, error: '文件名不合法' }); return }
  const 文件 = join(背景目录, name)
  let st
  try { st = statSync(文件) } catch { 发JSON(res, 404, { ok: false, error: '文件不存在' }); return }
  const 总 = st.size
  const type = 类型表[extname(name).toLowerCase()] || 'application/octet-stream'
  let status = 200, start = 0, end = Math.max(0, 总 - 1)
  const range = req.headers.range
  if (range && 总 > 0) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim())
    if (m) {
      if (m[1] === '') start = Math.max(0, 总 - Number(m[2]))
      else {
        start = Number(m[1])
        if (m[2] !== '') end = Math.min(总 - 1, Number(m[2]))
      }
      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= 总) {
        res.writeHead(416, { 'content-range': 'bytes */' + 总 })
        res.end()
        return
      }
      status = 206
    }
  }
  const headers = {
    'content-type': type, 'accept-ranges': 'bytes',
    'content-length': end - start + 1, 'cache-control': 'private, max-age=3600',
  }
  if (status === 206) headers['content-range'] = `bytes ${start}-${end}/${总}`
  res.writeHead(status, headers)
  if (req.method === 'HEAD') { res.end(); return }
  const 流 = createReadStream(文件, { start, end })
  流.on('error', () => { try { res.destroy() } catch {} })
  流.pipe(res)
}

/* ── 本机小窗服务（仅 127.0.0.1，带 token） ───────────────────────── */
async function 处理本地请求(req, res) {
  const u = new URL(req.url || '/', 'http://127.0.0.1')
  if (u.searchParams.get('t') !== token) { 发JSON(res, 403, { ok: false, error: 'bad token' }); return }
  const 路径 = u.pathname
  try {
    if (req.method === 'GET' && (路径 === '/' || 路径 === '/window')) {
      const html = readFileSync(小窗页面, 'utf8')
        .replaceAll('__DSH_TOKEN__', token)
        .replaceAll('__DSH_SESSION__', 会话名)
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      res.end(html)
      return
    }
    if (req.method === 'GET' && 路径 === '/api/state') {
      发JSON(res, 200, {
        ok: true, bg: 当前.bg, text: 当前.text, seq: 序号,
        bounds: 小窗设置.bounds, alwaysOnTop: 小窗设置.alwaysOnTop, focus: 小窗设置.focus,
      })
      return
    }
    if (req.method === 'POST' && 路径 === '/api/patch') {
      const body = await 读JSON(req)
      const plugin = body.plugin === 'text' ? 'text' : (body.plugin === 'bg' ? 'bg' : '')
      if (!plugin || !body.state || typeof body.state !== 'object' || Array.isArray(body.state)) {
        发JSON(res, 400, { ok: false, error: '参数不对' }); return
      }
      当前[plugin] = Object.assign({}, 当前[plugin] || {}, body.state)
      待推送[plugin] = 当前[plugin]
      序号 += 1
      写状态()
      发JSON(res, 200, { ok: true, seq: 序号, bg: 当前.bg, text: 当前.text })
      return
    }
    if (req.method === 'POST' && 路径 === '/api/bounds') {
      const body = await 读JSON(req)
      const b = 规整bounds({ x: body.x, y: body.y, w: body.w, h: body.h })
      if (b) { 小窗设置.bounds = b; 写状态() }
      发JSON(res, 200, { ok: true, bounds: 小窗设置.bounds })
      return
    }
    if (req.method === 'POST' && 路径 === '/api/action') {
      const body = await 读JSON(req)
      if (body.action === 'topmost') {
        小窗设置.alwaysOnTop = !!body.value
        写状态()
        try {
          await 跑助手(['-Action', 'topmost', '-Title', 标题, '-ProcessName', 浏览器进程名(), '-Topmost', 小窗设置.alwaysOnTop ? '1' : '0'], 4500)
        } catch (e) { 记日志('topmost失败 ' + String(e && e.message || e)) }
        发JSON(res, 200, { ok: true, alwaysOnTop: 小窗设置.alwaysOnTop })
        return
      }
      发JSON(res, 400, { ok: false, error: '不认识的 action' }); return
    }
    if (req.method === 'POST' && 路径 === '/api/heartbeat') {
      最后心跳 = Date.now()
      发JSON(res, 200, { ok: true, seq: 序号 })
      return
    }
    if (req.method === 'POST' && 路径 === '/api/closed') {
      最后心跳 = 0
      发JSON(res, 200, { ok: true })
      return
    }
    if (req.method === 'GET' && 路径 === '/api/media') {
      const kind = u.searchParams.get('kind') === 'video' ? 'video' : 'image'
      发JSON(res, 200, { ok: true, kind, items: 列媒体(kind) })
      return
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && 路径 === '/api/media-file') {
      发媒体文件(req, res, u.searchParams.get('name') || '')
      return
    }
    if (req.method === 'POST' && 路径 === '/api/upload') {
      const kind = u.searchParams.get('kind') === 'video' ? 'video' : 'image'
      const filename = u.searchParams.get('filename') || ''
      const r = await 收上传(req, kind, filename)
      发JSON(res, 200, { ok: true, ...r })
      return
    }
    发JSON(res, 404, { ok: false, error: 'not found' })
  } catch (e) {
    记日志(`本地请求 ${req.method} ${路径} 出错：${String(e && e.stack || e)}`)
    try { 发JSON(res, 500, { ok: false, error: String(e && e.message || e) }) } catch {}
  }
}

function 写运行时信息() {
  try {
    mkdirSync(数据根, { recursive: true })
    writeFileSync(join(数据根, 'runtime.json'), JSON.stringify({ port: 本地端口, token, updatedAt: new Date().toISOString() }, null, 2), 'utf8')
  } catch {}
}

function 启动本地服务() {
  if (本地服务器) return Promise.resolve(本地端口)
  return new Promise((resolve) => {
    let 端口 = 首选端口
    let 试过 = 0
    const server = createServer((req, res) => { 处理本地请求(req, res) })
    本地服务器 = server
    const 失败 = (e) => {
      if (e && e.code === 'EADDRINUSE' && 试过 < 30) { 试过 += 1; 端口 += 1; try { server.listen(端口, '127.0.0.1') } catch {} ; return }
      记日志('本地服务启动失败：' + String(e && e.message || e))
      try { server.close() } catch {}
      本地服务器 = null
      resolve(0)
    }
    server.on('error', 失败)
    server.listen(端口, '127.0.0.1', () => {
      本地端口 = Number(端口)
      try { server.unref() } catch {}
      写运行时信息()
      记日志(`小窗服务已起：http://127.0.0.1:${本地端口}（bgDir=${背景目录}）`)
      resolve(本地端口)
    })
  })
}

/* ── DSH 同源桥接接口（主窗口插件 client 用） ────────────────────── */
async function 处理DSH(req, res) {
  const u = new URL(req.url || '/', 'http://127.0.0.1')
  const 子路径 = u.pathname.replace(/^\/dsh-settings-window/, '') || '/'
  if (req.method === 'GET' && 子路径 === '/info') {
    发JSON(res, 200, { ok: true, port: 本地端口, windowOpen: 窗口活着() }); return
  }
  if (req.method === 'POST' && 子路径 === '/open') {
    const body = await 读JSON(req)
    const r = await 打开小窗(body && body.focus)
    发JSON(res, 200, { ok: true, port: 本地端口, windowOpen: true, ...r }); return
  }
  if (req.method === 'POST' && 子路径 === '/settings-login') {
    const body = await 读JSON(req)
    const raw = body && typeof body.url === 'string' ? body.url : ''
    let u = null
    try { u = new URL(raw) } catch {}
    if (!u || u.protocol !== 'http:' || (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') || !u.searchParams.get('token')) {
      发JSON(res, 400, { ok: false, error: '登录链接不合法' }); return
    }
    设置登录链接 = raw
    计划预热设置窗()
    发JSON(res, 200, { ok: true }); return
  }
  if (req.method === 'POST' && 子路径 === '/open-settings') {
    const body = await 读JSON(req)
    const r = await 打开设置窗(body && body.section, body && body.appearance)
    发JSON(res, 200, { ok: true, ...r }); return
  }
  if (req.method === 'GET' && 子路径 === '/appearance-url') {
    const focus = u.searchParams.get('focus') === 'text' ? 'text' : 'bg'
    const url = 页面地址() + '&embedded=1&focus=' + focus
    发JSON(res, 200, { ok: true, url, focus }); return
  }
  if (req.method === 'GET' && 子路径 === '/settings-info') {
    const page = await 找设置窗页面()
    发JSON(res, 200, { ok: true, open: !!page, hasLogin: !!设置登录链接, cdpPort: 设置窗端口, active: 设置窗活跃, prewarm: 设置窗已预热, bounds: 读设置窗位置() }); return
  }
  if (req.method === 'POST' && 子路径 === '/settings-bounds') {
    const body = await 读JSON(req)
    // 后台预热时窗口是藏起来的/在屏幕外，不能拿它的坐标覆盖用户记住的位置
    if (!设置窗已预热 && !设置窗预热运行 && body && typeof body.x === 'number' && typeof body.y === 'number' && typeof body.w === 'number' && typeof body.h === 'number') 存设置窗位置(body)
    发JSON(res, 200, { ok: true }); return
  }
  if (req.method === 'GET' && 子路径 === '/poll') {
    const since = Number(u.searchParams.get('since') || 0)
    if (since === 序号) 发JSON(res, 200, { ok: true, seq: 序号, bg: null, text: null })
    else 发JSON(res, 200, { ok: true, seq: 序号, bg: 待推送.bg, text: 待推送.text })
    return
  }
  if (req.method === 'POST' && 子路径 === '/report') {
    const body = await 读JSON(req)
    if (body && body.bg && typeof body.bg === 'object') 当前.bg = body.bg
    if (body && body.text && typeof body.text === 'object') 当前.text = body.text
    if (body && typeof body.seenSeq === 'number' && body.seenSeq >= 序号) {
      待推送.bg = null; 待推送.text = null
    }
    写状态()
    发JSON(res, 200, { ok: true, seq: 序号 }); return
  }
  发JSON(res, 404, { ok: false, error: 'not found' })
}

/* ── 插件入口 ─────────────────────────────────────────────────────── */
export function apply(ctx) {
  try {
    mkdirSync(数据根, { recursive: true })
    记日志('［apply］dsh-appearance-window 宿主半边已起')
    启动本地服务()
    启动设置窗守护()
    if (typeof ctx.inject === 'function') {
      ctx.inject(['webServer'], (webCtx) => {
        webCtx.effect(() => webCtx.webServer.register({
          kind: 'prefix',
          path: '/dsh-settings-window',
          handler: async (req, res) => {
            try { await 处理DSH(req, res) } catch (e) {
              记日志(`处理 ${req.method} ${req.url} 出错：${String(e && e.stack || e)}`)
              try { 发JSON(res, 500, { ok: false, error: String(e && e.message || e) }) } catch {}
            }
          },
        }), 'dsh-appearance-window: web api')
      })
    }
    try {
      if (ctx && typeof ctx.on === 'function') {
        ctx.on('dispose', () => { try { 本地服务器?.close() } catch {} })
      }
    } catch {}
  } catch (e) {
    记日志('注册失败：' + String(e && e.stack || e))
  }
}