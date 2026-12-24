/* dsh-appearance-window：独立外观设置小窗 · 宿主半边（只调背景 + 文字颜色）
 * 本机回环 HTTP 小窗（Edge --app 独立窗口）直接加载我们自己的外观页，不镜像 DSH 网页版/设置页
 * 数据：默认 $DSH_HOME/appearance-window（可用环境变量 DSH_APPEARANCE_DIR 覆盖）
 * 背景媒体目录：优先环境变量 / config.json 的 bgDir / 默认 $DSH_HOME/background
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
import { fileURLToPath, pathToFileURL } from 'node:url'
import { homedir } from 'node:os'

const 插件目录 = dirname(dirname(fileURLToPath(import.meta.url)))
const 资源目录 = join(插件目录, 'assets')
const 小窗脚本 = join(资源目录, 'window-helper.ps1')
const 小窗页面 = join(资源目录, 'window.html')
const 整屏脚本 = join(资源目录, 'pet-overlay.ps1')
const DSH_HOME = process.env.DSH_HOME || join(homedir(), '.dsh')
const 数据根 = process.env.DSH_APPEARANCE_DIR || join(DSH_HOME, 'appearance-window')
const 默认背景目录 = join(DSH_HOME, 'background')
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
let 当前 = { bg: null, text: null, glow: null }
let 待推送 = { bg: null, text: null, glow: null }
let 序号 = 0
let 小窗设置 = { bounds: null, alwaysOnTop: true, focus: 'all' }
let 轮询等待 = new Set()

function 响应轮询(req, res, since) {
  if (!res || res.writableEnded) return
  if (since === 序号) 发JSON(res, 200, { ok: true, seq: 序号, bg: null, text: null, glow: null })
  else 发JSON(res, 200, { ok: true, seq: 序号, bg: 待推送.bg, text: 待推送.text, glow: 待推送.glow })
}
function 唤醒轮询() {
  for (const w of [...轮询等待]) {
    轮询等待.delete(w)
    try { clearTimeout(w.timer) } catch {}
    响应轮询(w.req, w.res, w.since)
  }
}
function 结束轮询() {
  for (const w of [...轮询等待]) {
    轮询等待.delete(w)
    try { clearTimeout(w.timer) } catch {}
    try { 响应轮询(w.req, w.res, w.since) } catch {}
  }
}

const 状态文件 = join(数据根, 'state.json')
try {
  const s = JSON.parse(readFileSync(状态文件, 'utf8')) || {}
  if (s.bg && typeof s.bg === 'object') 当前.bg = s.bg
  if (s.text && typeof s.text === 'object') 当前.text = s.text
  if (s.glow && typeof s.glow === 'object') 当前.glow = s.glow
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
      bg: 当前.bg, text: 当前.text, glow: 当前.glow, seq: 序号,
      bounds: 小窗设置.bounds, alwaysOnTop: 小窗设置.alwaysOnTop, focus: 小窗设置.focus,
    }, null, 2)
    const tmp = 状态文件 + '.tmp'
    writeFileSync(tmp, 文本, 'utf8')
    try { renameSync(tmp, 状态文件) } catch { writeFileSync(状态文件, 文本, 'utf8'); try { unlinkSync(tmp) } catch {} }
  } catch (e) { 记日志('写状态失败 ' + String(e && e.message || e)) }
}

let 待写状态 = false
let 写状态定时器 = null
function 计划写状态() {
  待写状态 = true
  if (写状态定时器) return
  写状态定时器 = setTimeout(() => {
    写状态定时器 = null
    if (!待写状态) return
    待写状态 = false
    写状态()
  }, 120)
  try { 写状态定时器.unref?.() } catch {}
}
function 立即写状态() {
  if (写状态定时器) { clearTimeout(写状态定时器); 写状态定时器 = null }
  待写状态 = false
  写状态()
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

/* ── 整屏宠物探头（独立置顶透明层，按需拉起、播放完自退） ───────── */
let 整屏进程 = null
let 整屏最近 = null
const 整屏动作 = new Set(['fullscreen', 'edge-top', 'edge-bottom', 'edge-left', 'edge-right', 'corner', 'zoomies', 'rare-swim'])
function 停整屏探头() {
  const child = 整屏进程
  整屏进程 = null
  if (child && child.exitCode === null) { try { child.kill() } catch {} }
  if (整屏最近 && 整屏最近.running) 整屏最近 = Object.assign({}, 整屏最近, { running: false })
}
function 触发整屏探头(body) {
  const b = body && typeof body === 'object' ? body : {}
  const action = String(b.action || 'fullscreen')
  if (!整屏动作.has(action)) throw new Error('不认识的整屏动作：' + action)
  const file = String(b.file || '')
  if (!/^[a-z0-9][a-z0-9_-]*\.png$/i.test(file)) throw new Error('整屏探头只接受 assets/pets 下的 PNG 文件名')
  const imgPath = join(资源目录, 'pets', file)
  if (!existsSync(imgPath)) throw new Error('找不到宠物图：' + file)
  const scale = Math.max(0.6, Math.min(2.0, Number.isFinite(Number(b.scale)) ? Number(b.scale) : 1))
  const duration = Math.max(2500, Math.min(12000, Number.isFinite(Number(b.duration)) ? Number(b.duration) : 5600))
  if (!existsSync(整屏脚本)) throw new Error('缺少 pet-overlay.ps1')
  停整屏探头()
  const logPath = join(数据根, 'pet-overlay.log')
  let logFd = -1
  try { logFd = openSync(logPath, 'a') } catch {}
  const 参数 = [
    '-NoProfile', '-NonInteractive', '-STA', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass',
    '-File', 整屏脚本, '-Action', action, '-Image', imgPath,
    '-Scale', String(scale), '-DurationMs', String(Math.round(duration)), '-LogPath', logPath,
  ]
  const child = spawn('powershell.exe', 参数, { windowsHide: true, stdio: ['ignore', 'ignore', logFd >= 0 ? logFd : 'ignore'] })
  if (logFd >= 0) { try { closeSync(logFd) } catch {} }
  整屏进程 = child
  整屏最近 = { running: true, action, file, scale, duration, pid: child.pid || 0, startedAt: Date.now() }
  child.on('error', (e) => {
    记日志('整屏探头启动失败 ' + String(e && e.message || e))
    if (整屏进程 === child) 整屏进程 = null
    if (整屏最近) 整屏最近 = Object.assign({}, 整屏最近, { running: false, error: String(e && e.message || e) })
  })
  child.on('exit', (code) => {
    记日志(`整屏探头退出 action=${action} file=${file} code=${code}`)
    if (整屏进程 === child) 整屏进程 = null
    if (整屏最近) 整屏最近 = Object.assign({}, 整屏最近, { running: false, exitCode: code })
  })
  try { child.unref() } catch {}
  记日志(`整屏探头启动 action=${action} file=${file} scale=${scale.toFixed(2)} dur=${Math.round(duration)} pid=${child.pid || 0}`)
  return { running: true, action, file, scale, duration, pid: child.pid || 0 }
}

function 跑助手一次性(额外参数, 超时 = 13000) {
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

/* 常驻窗口助手：PowerShell + Win32 只启动/编译一次，之后每次摆窗/置顶/隐藏约 10ms（原来每次重起约 1s） */
let 窗口助手 = null
let 助手就绪 = false
let 助手启动中 = null
let 助手序号 = 0
let 助手缓冲 = ''
const 助手等待 = new Map()

function 助手出错(child, err) {
  if (窗口助手 === child) {
    窗口助手 = null
    助手就绪 = false
    助手缓冲 = ''
  }
  for (const [id, p] of 助手等待) {
    try { clearTimeout(p.timer) } catch {}
    try { p.reject(err || new Error('窗口助手已退出')) } catch {}
    助手等待.delete(id)
  }
}

function 启动助手服务() {
  if (助手就绪 && 窗口助手 && 窗口助手.exitCode === null) return Promise.resolve(true)
  if (助手启动中) return 助手启动中
  const 任务 = new Promise((resolve) => {
    let settled = false
    const done = (v) => { if (!settled) { settled = true; resolve(v) } }
    try {
      const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', 小窗脚本, '-Action', 'serve'], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
      try { child.stdin.on('error', () => {}) } catch {}
      窗口助手 = child
      助手就绪 = false
      助手缓冲 = ''
      const 超时 = setTimeout(() => { if (!助手就绪) { try { child.kill() } catch {}; done(false) } }, 6000)
      try { 超时.unref?.() } catch {}
      child.stdout.on('data', (d) => {
        助手缓冲 += d.toString('utf8')
        let idx
        while ((idx = 助手缓冲.indexOf('\n')) >= 0) {
          const line = 助手缓冲.slice(0, idx).replace(/\r$/, '').trim()
          助手缓冲 = 助手缓冲.slice(idx + 1)
          if (!line) continue
          let j = null
          try { j = JSON.parse(line) } catch { continue }
          if (j && j.ready) { 助手就绪 = true; clearTimeout(超时); done(true); continue }
          if (j && j.id != null) {
            const p = 助手等待.get(j.id)
            if (p) {
              助手等待.delete(j.id)
              clearTimeout(p.timer)
              try { p.resolve(j) } catch {}
            }
          }
        }
      })
      child.stderr.on('data', () => {})
      child.on('error', (e) => { clearTimeout(超时); done(false); 助手出错(child, e) })
      child.on('exit', () => { clearTimeout(超时); done(false); 助手出错(child) })
    } catch (e) { done(false) }
  })
  助手启动中 = 任务
  任务.finally(() => { if (助手启动中 === 任务) 助手启动中 = null })
  return 任务
}

async function 发给助手服务(额外参数, 超时) {
  if (!(await 启动助手服务())) throw new Error('窗口助手服务未起')
  const req = { id: String(++助手序号) }
  for (let i = 0; i + 1 < 额外参数.length; i += 2) {
    const k = String(额外参数[i]).replace(/^-+/, '')
    req[k] = 额外参数[i + 1]
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      助手等待.delete(req.id)
      reject(new Error('窗口助手超时'))
    }, 超时 + 1200)
    try { timer.unref?.() } catch {}
    助手等待.set(req.id, { resolve, reject, timer })
    try {
      窗口助手.stdin.write(JSON.stringify(req) + '\n', 'utf8', (e) => {
        if (!e) return
        const p = 助手等待.get(req.id)
        if (p) { 助手等待.delete(req.id); clearTimeout(p.timer); reject(e) }
      })
    } catch (e) {
      助手等待.delete(req.id); clearTimeout(timer); reject(e)
    }
  })
}

async function 跑助手(额外参数, 超时 = 13000) {
  try {
    return await 发给助手服务(额外参数, 超时)
  } catch (e) {
    const msg = String(e && e.message || e)
    if (msg.includes('超时')) throw e
    try { return await 跑助手一次性(额外参数, 超时) } catch (e2) { throw e2 }
  }
}

function 关闭助手服务(立刻 = false) {
  const child = 窗口助手
  窗口助手 = null
  助手就绪 = false
  助手缓冲 = ''
  for (const [, p] of 助手等待) { try { clearTimeout(p.timer) } catch {}; try { p.reject(new Error('窗口助手已关闭')) } catch {} }
  助手等待.clear()
  if (!child) return
  try { child.stdin.write(JSON.stringify({ id: 'quit', Action: 'quit' }) + '\n', 'utf8') } catch {}
  if (立刻) { try { child.kill() } catch {}; return }
  setTimeout(() => { try { child.kill() } catch {} }, 300).unref?.()
}

/* ── 打开 / 聚焦 / 关闭小窗（只开我们自己的外观设置页，不加载 DSH 网页版） ── */
const 默认窗宽 = 480
const 默认窗高 = 840
let 最后心跳 = 0
let 当前窗口号 = ''
let 打开中 = null
let 预热中 = null
let 预热定时器 = null
let 守护定时器 = null
let 小窗可见 = false

function 窗口活着() { return !!当前窗口号 && 最后心跳 > 0 && Date.now() - 最后心跳 < 6500 }
function 预热禁用() {
  // 2026-12-23：后台自动预热的 Edge 小窗会冒出来闪一下（黑窗看不清），容易碍事。
  // 停掉自动预热和守护；点外观按钮时仍然按需冷启动，不影响手动使用。
  return true
}
function 规整focus(focus) {
  return focus === 'text' ? 'text' : (focus === 'glow' ? 'glow' : 'bg')
}
function 页面地址(focus) {
  const f = 规整focus(focus)
  return `http://127.0.0.1:${本地端口}/?t=${token}&focus=${f}&wid=${当前窗口号}`
}
function 新窗目标() {
  return { x: null, y: null, w: 默认窗宽, h: 默认窗高 }
}
function 当前窗目标() {
  return 规整bounds(小窗设置.bounds) || 新窗目标()
}
function 摆窗参数(目标, 超时 = 9000) {
  const 参数 = ['-Action', 'place', '-Title', 标题, '-ProcessName', 浏览器进程名(), '-Topmost', 小窗设置.alwaysOnTop ? '1' : '0', '-TimeoutMs', String(超时), '-IncludeHidden', '1']
  if (目标 && 目标.x !== null && 目标.y !== null) {
    参数.push('-X', String(目标.x), '-Y', String(目标.y), '-Width', String(目标.w), '-Height', String(目标.h))
  } else {
    参数.push('-Width', String(目标 && 目标.w || 默认窗宽), '-Height', String(目标 && 目标.h || 默认窗高))
  }
  return 参数
}
function 启动外观窗(隐藏 = false) {
  const 浏览器 = 当前浏览器()
  if (!浏览器) throw new Error('没找到 Edge / Chrome 浏览器')
  mkdirSync(join(数据根, 'edge-profile'), { recursive: true })
  当前窗口号 = randomBytes(4).toString('hex')
  最后心跳 = 0
  const 目标 = 当前窗目标()
  const 参数 = [
    '--app=' + 页面地址(小窗设置.focus),
    '--user-data-dir=' + join(数据根, 'edge-profile'),
    '--no-first-run', '--no-default-browser-check', '--disable-sync',
    '--disable-features=Translate,msEdgeTranslate,CalculateNativeWinOcclusion',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--window-size=' + 目标.w + ',' + 目标.h,
  ]
  if (隐藏) 参数.push('--window-position=-32000,-32000')
  else if (目标.x !== null && 目标.y !== null) 参数.push('--window-position=' + 目标.x + ',' + 目标.y)
  const child = spawn(浏览器, 参数, { detached: true, stdio: 'ignore', windowsHide: false })
  child.on('error', (e) => 记日志('启动外观窗失败 ' + String(e && e.message || e)))
  child.unref()
}
async function 关闭旧外观窗() {
  try { await 跑助手(['-Action', 'closeall', '-Title', 标题, '-ProcessName', 浏览器进程名()], 2500) } catch {}
}
async function 摆并显示外观窗(目标) {
  try {
    const r = await 跑助手(摆窗参数(目标), 14000)
    if (r && r.ok) {
      // 首次打开按主窗口空侧自动定位；记住实际位置
      if (!目标 || 目标.x === null || 目标.y === null) {
        const 新 = 规整bounds({ x: r.x, y: r.y, w: r.width, h: r.height })
        if (新) { 小窗设置.bounds = 新; 计划写状态() }
      }
      记日志('外观窗 place ' + JSON.stringify(r))
      return r
    }
  } catch (e) { 记日志('外观窗 place失败 ' + String(e && e.message || e)) }
  return null
}
async function 聚焦外观窗() {
  try {
    const r = await 跑助手(['-Action', 'focus', '-Title', 标题, '-ProcessName', 浏览器进程名(), '-Topmost', 小窗设置.alwaysOnTop ? '1' : '0'], 4500)
    return !!(r && r.ok)
  } catch (e) {
    记日志('聚焦外观窗失败 ' + String(e && e.message || e))
    return false
  }
}
function 清预热定时器() {
  if (预热定时器) { clearTimeout(预热定时器); 预热定时器 = null }
}

async function 预热小窗() {
  if (预热禁用()) return { skipped: true }
  if (预热中) return 预热中
  if (!本地端口) return { skipped: true }
  if (窗口活着()) return { already: true }
  const 任务 = (async () => {
    const t0 = Date.now()
    try {
      await 关闭旧外观窗()
      await 睡(80)
      启动外观窗(true)
      const 截止 = Date.now() + 9000
      while (Date.now() < 截止 && !窗口活着()) await 睡(100)
      if (!窗口活着()) throw new Error('页面心跳超时')
      await 跑助手(['-Action', 'hide', '-Title', 标题, '-ProcessName', 浏览器进程名()], 2500).catch(() => {})
      小窗可见 = false
      记日志(`外观窗预热完成 ${Date.now() - t0}ms`)
      return { prewarmed: true, ms: Date.now() - t0 }
    } catch (e) {
      记日志('外观窗预热失败 ' + String(e && e.message || e))
      try { await 关闭旧外观窗() } catch {}
      throw e
    } finally { 预热中 = null }
  })()
  预热中 = 任务
  return 任务
}
function 计划预热(延迟 = 2200) {
  if (预热禁用()) return
  if (!本地端口 || 预热定时器 || 打开中 || 预热中 || 窗口活着()) return
  预热定时器 = setTimeout(() => {
    预热定时器 = null
    if (打开中 || 预热中 || 窗口活着()) return
    预热小窗().catch(() => {})
  }, 延迟)
  try { 预热定时器.unref?.() } catch {}
}
function 启动守护() {
  if (守护定时器 || 预热禁用()) return
  守护定时器 = setInterval(() => {
    if (!本地端口 || 打开中 || 预热中 || 预热定时器) return
    if (窗口活着()) return
    // 正在显示的窗即使心跳短暂丢了也不抢：只记一笔，等用户关窗/再点按钮时再冷启替换
    if (小窗可见) return
    计划预热(1400)
  }, 11000)
  try { 守护定时器.unref?.() } catch {}
}

async function 冷启动外观窗(t0, focus) {
  清预热定时器()
  await 关闭旧外观窗()
  await 睡(60)
  小窗可见 = true
  启动外观窗(false)
  const r = await 摆并显示外观窗(当前窗目标())
  记日志(`外观窗冷启动 ${Date.now() - t0}ms (${focus}${r ? '' : '，摆窗失败'})`)
  return { focused: false, opened: true, fast: false, visible: !!r, ms: Date.now() - t0 }
}

async function 打开小窗(focus) {
  const f = 规整focus(focus)
  小窗设置.focus = f
  计划写状态()
  if (打开中) return 打开中
  打开中 = (async () => {
    const t0 = Date.now()
    try {
      // 正在预热就等它跑完（本机页面一般不到 1 秒）
      if (预热中) { try { await 预热中 } catch {} }
      if (窗口活着()) {
        if (!小窗可见) {
          // 后台预热好的隐藏窗：直接摆到记住的位置并显示
          清预热定时器()
          小窗可见 = true
          const r = await 摆并显示外观窗(当前窗目标())
          if (r) {
            记日志(`外观窗唤起 ${Date.now() - t0}ms (${f}，预热)`)
            return { focused: false, opened: true, fast: true, prewarmed: true, ms: Date.now() - t0 }
          }
          最后心跳 = 0
          小窗可见 = false
        } else {
          const ok = await 聚焦外观窗()
          if (ok) {
            记日志(`外观窗唤起 ${Date.now() - t0}ms (${f})`)
            return { focused: true, opened: false, fast: true, ms: Date.now() - t0 }
          }
          // 窗口可能已经关了但心跳还没过期：清掉状态，走冷启动
          最后心跳 = 0
          小窗可见 = false
        }
      }
      return await 冷启动外观窗(t0, f)
    } finally { 打开中 = null }
  })()
  return 打开中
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
    if (req.method === 'GET' && 路径 === '/glow-core.js') {
      const js = readFileSync(join(资源目录, 'glow-core.js'), 'utf8')
      res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-store' })
      res.end(js)
      return
    }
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
        ok: true, bg: 当前.bg, text: 当前.text, glow: 当前.glow, seq: 序号,
        bounds: 小窗设置.bounds, alwaysOnTop: 小窗设置.alwaysOnTop, focus: 小窗设置.focus,
      })
      return
    }
    if (req.method === 'POST' && 路径 === '/api/patch') {
      const body = await 读JSON(req)
      const plugin = body.plugin === 'text' ? 'text' : (body.plugin === 'glow' ? 'glow' : (body.plugin === 'bg' ? 'bg' : ''))
      if (!plugin || !body.state || typeof body.state !== 'object' || Array.isArray(body.state)) {
        发JSON(res, 400, { ok: false, error: '参数不对' }); return
      }
      当前[plugin] = Object.assign({}, 当前[plugin] || {}, body.state)
      待推送[plugin] = 当前[plugin]
      序号 += 1
      计划写状态()
      唤醒轮询()
      发JSON(res, 200, { ok: true, seq: 序号, bg: 当前.bg, text: 当前.text, glow: 当前.glow })
      return
    }
    if (req.method === 'POST' && 路径 === '/api/bounds') {
      const body = await 读JSON(req)
      const b = 规整bounds({ x: body.x, y: body.y, w: body.w, h: body.h })
      if (b) { 小窗设置.bounds = b; 计划写状态() }
      发JSON(res, 200, { ok: true, bounds: 小窗设置.bounds })
      return
    }
    if (req.method === 'POST' && 路径 === '/api/pet-overlay') {
      try {
        const body = await 读JSON(req)
        const r = 触发整屏探头(body)
        发JSON(res, 200, { ok: true, ...r })
      } catch (e) {
        发JSON(res, 400, { ok: false, error: String(e && e.message || e) })
      }
      return
    }
    if (req.method === 'POST' && 路径 === '/api/pet-overlay/stop') {
      停整屏探头()
      发JSON(res, 200, { ok: true })
      return
    }
    if (req.method === 'GET' && 路径 === '/api/pet-overlay/status') {
      发JSON(res, 200, { ok: true, running: !!(整屏进程 && 整屏进程.exitCode === null), last: 整屏最近 })
      return
    }
    if (req.method === 'POST' && 路径 === '/api/we-export') {
      // 2026-12-24：导出到 Wallpaper Engine（复用 dsh-bg 的 we-export.mjs；body 里带小窗手上最新的 bg 状态）
      try {
        const body = await 读JSON(req)
        const 模块 = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dsh-bg', 'lib', 'we-export.mjs')
        const m = await import(pathToFileURL(模块).href)
        const 状态 = body && body.state && typeof body.state === 'object' ? body.state : 当前.bg
        const r = m.导出壁纸({ 根: 背景目录, 状态 })
        记日志(`导出到 Wallpaper Engine：${r.title} → ${r.dir}`)
        发JSON(res, 200, r)
      } catch (e) {
        记日志(`导出到 Wallpaper Engine 失败：${String(e && e.message || e)}`)
        发JSON(res, 400, { ok: false, error: String(e && e.message || e) })
      }
      return
    }
    if (req.method === 'POST' && 路径 === '/api/action') {
      const body = await 读JSON(req)
      if (body.action === 'topmost') {
        小窗设置.alwaysOnTop = !!body.value
        计划写状态()
        try {
          await 跑助手(['-Action', 'topmost', '-Title', 标题, '-ProcessName', 浏览器进程名(), '-Topmost', 小窗设置.alwaysOnTop ? '1' : '0'], 4500)
        } catch (e) { 记日志('topmost失败 ' + String(e && e.message || e)) }
        发JSON(res, 200, { ok: true, alwaysOnTop: 小窗设置.alwaysOnTop })
        return
      }
      发JSON(res, 400, { ok: false, error: '不认识的 action' }); return
    }
    if (req.method === 'POST' && 路径 === '/api/heartbeat') {
      const wid = u.searchParams.get('wid') || ''
      if (wid && wid === 当前窗口号) {
        最后心跳 = Date.now()
        发JSON(res, 200, { ok: true, seq: 序号, focus: 小窗设置.focus })
      } else {
        发JSON(res, 200, { ok: true, stale: true })
      }
      return
    }
    if (req.method === 'POST' && 路径 === '/api/closed') {
      const wid = u.searchParams.get('wid') || ''
      if (!wid || wid !== 当前窗口号) { 发JSON(res, 200, { ok: true, stale: true }); return }
      const 之前活着 = 最后心跳 > 0
      最后心跳 = 0
      当前窗口号 = ''
      小窗可见 = false
      发JSON(res, 200, { ok: true })
      if (之前活着) 计划预热(1600)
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
    发JSON(res, 200, { ok: true, port: 本地端口, windowOpen: 窗口活着(), visible: 小窗可见 }); return
  }
  // 小动物装饰图（只读本地插件的 assets/pets；严格文件名校验，不接受路径；支持原创新增的 SVG/PNG）
  if ((req.method === 'GET' || req.method === 'HEAD') && 子路径 === '/pet-file') {
    const name = String(u.searchParams.get('name') || '')
    if (!/^[a-z0-9][a-z0-9_-]*\.(png|svg)$/i.test(name)) { 发JSON(res, 404, { ok: false, error: 'not found' }); return }
    const file = join(资源目录, 'pets', name)
    const isSvg = /\.svg$/i.test(name)
    try {
      const buf = readFileSync(file)
      res.writeHead(200, { 'content-type': isSvg ? 'image/svg+xml; charset=utf-8' : 'image/png', 'content-length': buf.length, 'cache-control': 'private, max-age=3600' })
      res.end(req.method === 'HEAD' ? undefined : buf)
    } catch {
      发JSON(res, 404, { ok: false, error: 'not found' })
    }
    return
  }
  if (req.method === 'POST' && 子路径 === '/pet-overlay') {
    try {
      const body = await 读JSON(req)
      const r = 触发整屏探头(body)
      发JSON(res, 200, { ok: true, ...r })
    } catch (e) {
      发JSON(res, 400, { ok: false, error: String(e && e.message || e) })
    }
    return
  }
  if (req.method === 'POST' && 子路径 === '/pet-overlay/stop') {
    停整屏探头()
    发JSON(res, 200, { ok: true })
    return
  }
  if (req.method === 'GET' && 子路径 === '/pet-overlay/status') {
    发JSON(res, 200, { ok: true, running: !!(整屏进程 && 整屏进程.exitCode === null), last: 整屏最近 })
    return
  }
  if (req.method === 'POST' && 子路径 === '/open') {
    const body = await 读JSON(req)
    const r = await 打开小窗(body && body.focus)
    发JSON(res, 200, { ok: true, port: 本地端口, windowOpen: 窗口活着(), visible: 小窗可见, ...r }); return
  }
  if (req.method === 'GET' && 子路径 === '/poll') {
    const since = Number(u.searchParams.get('since') || 0)
    const wait = Math.max(0, Math.min(2000, Number(u.searchParams.get('wait') || 0) || 0))
    if (since !== 序号 || wait <= 0) { 响应轮询(req, res, since); return }
    const w = { req, res, since, timer: null }
    w.timer = setTimeout(() => {
      轮询等待.delete(w)
      响应轮询(req, res, since)
    }, wait)
    try { w.timer.unref?.() } catch {}
    轮询等待.add(w)
    req.on('close', () => {
      轮询等待.delete(w)
      try { clearTimeout(w.timer) } catch {}
    })
    return
  }
  if (req.method === 'POST' && 子路径 === '/report') {
    const body = await 读JSON(req)
    if (body && body.bg && typeof body.bg === 'object') 当前.bg = body.bg
    if (body && body.text && typeof body.text === 'object') 当前.text = body.text
    if (body && body.glow && typeof body.glow === 'object') 当前.glow = body.glow
    if (body && typeof body.seenSeq === 'number' && body.seenSeq >= 序号) {
      待推送.bg = null; 待推送.text = null; 待推送.glow = null
    }
    计划写状态()
    发JSON(res, 200, { ok: true, seq: 序号 }); return
  }
  发JSON(res, 404, { ok: false, error: 'not found' })
}

/* ── 插件入口 ─────────────────────────────────────────────────────── */
export function apply(ctx) {
  try {
    mkdirSync(数据根, { recursive: true })
    记日志('［apply］dsh-appearance-window 宿主半边已起（独立外观设置窗）')
    启动本地服务().then(() => {
      启动助手服务().catch(() => {})
      计划预热(1800)
      启动守护()
    })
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
        ctx.on('dispose', () => {
          try { if (守护定时器) clearInterval(守护定时器) } catch {}
          try { 清预热定时器() } catch {}
          try { 结束轮询() } catch {}
          try { 停整屏探头() } catch {}
          try { 立即写状态() } catch {}
          try { 本地服务器?.close() } catch {}
          ;(async () => {
            try { await 跑助手(['-Action', 'closeall', '-Title', 标题, '-ProcessName', 浏览器进程名()], 1800) } catch {}
            finally { try { 关闭助手服务() } catch {} }
          })()
        })
      }
    } catch {}
  } catch (e) {
    记日志('注册失败：' + String(e && e.stack || e))
  }
}
