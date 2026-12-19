/* dsh-appearance-window：主窗口桥
 * 1) 设置 → 通用里多一行「外观设置（独立小窗）」；背景 / 文字颜色行也会把「设置…」交给小窗
 * 2) 同源轮询小窗的改动，转给 dsh-bg / dsh-text-color 实时套用；再把当前状态回报给小窗
 */
window.__ModuleLoader__.load({
  id: 'dsh-appearance-window',
  factory: (require) => {
    const module = { exports: {} }
    const exports = module.exports
    const React = require('react')
    const h = React.createElement
    const API = '/dsh-settings-window'
    const BG_KEY = 'dsh-bg:state:v1'
    const TX_KEY = 'dsh-text-color:state:v1'

    async function api(path, opts) {
      const init = Object.assign({ credentials: 'same-origin' }, opts || {})
      if (init.body && !init.headers) init.headers = { 'content-type': 'application/json' }
      const res = await fetch(API + path, init)
      const data = await res.json().catch(() => null)
      if (!res.ok || !data || data.ok === false) {
        throw new Error((data && data.error) || ('HTTP ' + res.status))
      }
      return data
    }

    function openWindow(focus) {
      return api('/open', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ focus: focus || 'all' }),
      })
    }

    // 向 DSH 主人身份要一个本机网页登录链接（只在内存里转给宿主用，不落盘、不打印）
    async function getSettingsLoginUrl(remoteConn) {
      const rc = remoteConn
      if (!rc || typeof rc.loginUrl !== 'function') throw new Error('DSH 远程连接接口还没就绪')
      const r = await rc.loginUrl()
      if (r && r.ok && typeof r.value === 'string' && /^http:\/\/127\.0\.0\.1:\d+\//.test(r.value)) return r.value
      const msg = r && r.error && (r.error.message || r.error.code)
      throw new Error(msg || '拿不到本机网页登录链接')
    }

    async function openSettingsWindow(remoteConn, section) {
      const url = await getSettingsLoginUrl(remoteConn)
      await api('/settings-login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url }),
      })
      return api('/open-settings', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ section: typeof section === 'string' ? section : '' }),
      })
    }

    function readStore(key) {
      try {
        const raw = window.localStorage.getItem(key)
        if (!raw) return null
        const v = JSON.parse(raw)
        return v && typeof v === 'object' ? v : null
      } catch { return null }
    }

    function installBaseCss() {
      if (typeof document === 'undefined') return
      if (document.getElementById('dsh-appearance-window-base-style')) return
      const style = document.createElement('style')
      style.id = 'dsh-appearance-window-base-style'
      style.textContent = [
        '.dshaw_row{border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,140,.25));display:flex;flex-direction:column;gap:8px;padding:16px 0}',
        '.dshaw_head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}',
        '.dshaw_headText{display:flex;flex-direction:column;gap:2px;min-width:0}',
        '.dshaw_title{color:var(--dsw-alias-label-primary,#e8e8ee);font-size:14px;font-weight:400;line-height:22px}',
        '.dshaw_sub{color:var(--dsw-alias-label-tertiary,#9aa0aa);font-size:12px;line-height:18px}',
        '.dshaw_btn{background:rgba(128,128,140,.18);height:32px;padding:0 12px;border:none;border-radius:var(--dsw-radius-md,8px);color:var(--dsw-alias-label-primary,#e8e8ee);cursor:pointer;font:inherit;font-size:13px;line-height:1;white-space:nowrap}',
        '.dshaw_btn:hover:not(:disabled){background:rgba(128,128,140,.3)}',
        '.dshaw_btn:disabled{opacity:.6;cursor:default}',
        '.dshaw_msg{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,#9aa0aa)}',
        '.dshaw_err{font-size:12px;line-height:18px;color:#e07a86}',
      ].join('\n')
      document.head.appendChild(style)
    }

    function AppearanceRow() {
      const [busy, setBusy] = React.useState(false)
      const [msg, setMsg] = React.useState('')
      const [err, setErr] = React.useState('')
      const onClick = React.useCallback(() => {
        if (busy) return
        setBusy(true); setErr(''); setMsg('')
        openWindow('all').then(() => {
          setMsg('已打开外观小窗，边看主窗口边调')
        }).catch((e) => {
          setErr('打开失败：' + (e && e.message ? e.message : e))
        }).finally(() => setBusy(false))
      }, [busy])
      return h('div', { className: 'dshaw_row' },
        h('div', { className: 'dshaw_head' },
          h('div', { className: 'dshaw_headText' },
            h('div', { className: 'dshaw_title' }, '外观设置（独立小窗）'),
            h('div', { className: 'dshaw_sub' }, '把背景和文字颜色搬到 DSH 外面的独立小窗：自动停在屏幕空的一侧，可拖动、缩放、置顶；边调滑杆边看聊天区。')),
          h('button', { type: 'button', className: 'dshaw_btn', disabled: busy, onClick }, busy ? '打开中…' : '打开小窗…')),
        msg ? h('div', { className: 'dshaw_msg' }, msg) : null,
        err ? h('div', { className: 'dshaw_err' }, err) : null)
    }

    function apply(ctx) {
      installBaseCss()
      const isMain = typeof window !== 'undefined' && (window.location.protocol === 'dsh-app:' || !!window.dshDesktop)
      let remoteConn = null
      try {
        ctx.inject(['remote.remoteConnection'], (scope) => { remoteConn = scope.remote.remoteConnection })
      } catch (e) {
        try { console.warn('[dsh-appearance-window] 注入远程连接接口失败：', e) } catch {}
      }

      // 背景 / 文字颜色行的「设置…」先来问小窗插件；没装小窗插件时它们仍走原来的内嵌弹窗
      try {
        window.addEventListener('dsh-appearance-window:open', (ev) => {
          const d = (ev && ev.detail) || {}
          try { ev.preventDefault() } catch {}
          const focus = d.focus === 'text' ? 'text' : (d.focus === 'bg' ? 'bg' : 'all')
          openWindow(focus).catch((e) => {
            try { console.warn('[dsh-appearance-window] 打开小窗失败：', e) } catch {}
          })
        })
      } catch {}

      // 给主窗口 / 外部设置窗一个入口：整栏设置搬到外面开的 Edge 小窗
      try {
        if (isMain) {
          window.__dshSettingsWindowOpen = (section) => openSettingsWindow(remoteConn, section)
          window.__dshSettingsOpenExternal = (section) => openSettingsWindow(remoteConn, section)

          // 1) 账号菜单里的「设置」、侧栏设置按钮：拦截，不在主窗口里弹
          document.addEventListener('click', (ev) => {
            const t = ev.target
            const el = t && t.closest ? t.closest('button[role="menuitem"], button[aria-label="设置"], button[aria-haspopup="dialog"]') : null
            if (!el) return
            const txt = (el.innerText || '').replace(/\s+/g, ' ').trim()
            const isMenuItem = el.getAttribute('role') === 'menuitem' && /^设置(\s|$|Ctrl|⌘)/.test(txt)
            const isGear = (el.getAttribute('aria-label') === '设置' || txt === '设置') && el.getAttribute('aria-haspopup') === 'dialog'
            if (!isMenuItem && !isGear) return
            ev.preventDefault()
            ev.stopImmediatePropagation()
            openSettingsWindow(remoteConn, '').catch((e) => {
              try { console.warn('[dsh-appearance-window] 打开整个设置窗失败：', e) } catch {}
            })
          }, true)

          // 2) 快捷键 Ctrl+, （设置）
          window.addEventListener('keydown', (ev) => {
            if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && !ev.shiftKey && (ev.key === ',' || ev.code === 'Comma')) {
              ev.preventDefault()
              ev.stopImmediatePropagation()
              openSettingsWindow(remoteConn, '').catch((e) => {
                try { console.warn('[dsh-appearance-window] 快捷键打开设置窗失败：', e) } catch {}
              })
            }
          }, true)

          // 3) 兜底：别的入口（设置提醒、旧逻辑）真把内嵌设置弹出来了，就关掉它、改开外部窗
          let redirectingAt = 0
          const mo = new MutationObserver(() => {
            const panel = document.querySelector('[data-shortcut-modal="settings"]')
            if (!panel || Date.now() - redirectingAt < 800) return
            redirectingAt = Date.now()
            const active = panel.querySelector('nav button[aria-current="true"]')
            const section = active ? (active.textContent || '').trim() : ''
            const closeBtn = [...panel.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '关闭')
            try { if (closeBtn) closeBtn.click() } catch {}
            openSettingsWindow(remoteConn, section).catch((e) => {
              try { console.warn('[dsh-appearance-window] 兜底外部设置窗失败：', e) } catch {}
            })
          })
          try { mo.observe(document.body, { childList: true, subtree: true }) } catch {}
          try { ctx.on('dispose', () => { try { mo.disconnect() } catch {} }) } catch {}
          // 加载时如果内嵌设置已经开着，也转出去
          const opened = document.querySelector('[data-shortcut-modal="settings"]')
          if (opened) setTimeout(() => mo.takeRecords(), 0)
        } else {
          window.__dshAppearanceWindowOpen = (focus) => openWindow(focus)
        }
        window.addEventListener('dsh-settings-window:open', (ev) => {
          const d = (ev && ev.detail) || {}
          try { ev.preventDefault() } catch {}
          openSettingsWindow(remoteConn, d.section).catch((e) => {
            try { console.warn('[dsh-appearance-window] 打开设置窗失败：', e) } catch {}
          })
        })
      } catch {}

      // 单向轮询 + 状态回报（约 280ms 一次；都是本机回环小请求；只在 DSH 桌面主窗口跑，外部网页设置窗不碰）
      if (!isMain) {
        try {
          ctx.slots.inject('settings.general.item', () => ctx.slots.register({
            name: 'settings.general.item',
            id: 'dsh-appearance-window',
            order: 12,
            registrant: 'dsh-appearance-window',
          }, AppearanceRow))
        } catch {}
        return
      }
      let lastSeq = 0
      let lastReport = ''
      let busy = false
      async function tick() {
        if (busy) return
        busy = true
        try {
          const p = await api('/poll?since=' + encodeURIComponent(String(lastSeq)))
          if (p && typeof p.seq === 'number' && p.seq !== lastSeq) {
            lastSeq = p.seq
            if (p.bg && typeof p.bg === 'object') {
              try { window.dispatchEvent(new CustomEvent('dsh-appearance:apply', { detail: { plugin: 'bg', state: p.bg } })) } catch {}
            }
            if (p.text && typeof p.text === 'object') {
              try { window.dispatchEvent(new CustomEvent('dsh-appearance:apply', { detail: { plugin: 'text', state: p.text } })) } catch {}
            }
          }
          const bg = readStore(BG_KEY)
          const text = readStore(TX_KEY)
          const reportKey = JSON.stringify([bg, text, lastSeq])
          if (reportKey !== lastReport && (bg || text)) {
            lastReport = reportKey
            await api('/report', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ bg, text, seenSeq: lastSeq }),
            })
          }
        } catch { /* DSH 刚启动/重启中，下一轮再来 */ } finally {
          busy = false
        }
      }
      let timer = null
      try {
        timer = setInterval(tick, 280)
        if (timer && typeof timer.unref === 'function') timer.unref()
        tick()
        if (ctx && typeof ctx.on === 'function') {
          ctx.on('dispose', () => { try { clearInterval(timer) } catch {} })
        }
      } catch {}

      try {
        ctx.slots.inject('settings.general.item', () => ctx.slots.register({
          name: 'settings.general.item',
          id: 'dsh-appearance-window',
          order: 12,
          registrant: 'dsh-appearance-window',
        }, AppearanceRow))
      } catch (e) {
        try { console.warn('[dsh-appearance-window] 注册设置行失败：', e) } catch {}
      }
    }

    exports.apply = apply
    exports.inject = ['slots', 'remote']
    return module.exports
  },
})