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

    async function openSettingsWindow(remoteConn, section, appearance) {
      const url = await getSettingsLoginUrl(remoteConn)
      await api('/settings-login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url }),
      })
      return api('/open-settings', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ section: typeof section === 'string' ? section : '', appearance: typeof appearance === 'string' ? appearance : '' }),
      })
    }

    // 主窗口一启动就把登录链接交给宿主：宿主会在后台把设置窗预热好，点设置时直接显示
    function primeSettingsLogin(getConn) {
      let tries = 0
      let timer = null
      let done = false
      const attempt = () => {
        if (done) return
        tries += 1
        const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('登录链接等待超时')), 5000))
        Promise.race([getSettingsLoginUrl(typeof getConn === 'function' ? getConn() : getConn), timeout])
          .then((url) => api('/settings-login', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ url }),
          }))
          .then(() => { done = true })
          .catch(() => {
            if (tries < 90) timer = setTimeout(() => { timer = null; attempt() }, 2000)
          })
      }
      attempt()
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
        '.dshQuickAppearance{margin:8px 4px 4px!important;width:calc(100% - 8px)!important;min-height:56px;box-sizing:border-box;display:flex;align-items:center;gap:10px;padding:8px 12px;border-radius:14px;border:1px solid rgba(255,255,255,.18);background:linear-gradient(135deg,rgba(109,93,252,.95),rgba(228,91,180,.9));color:#fff;cursor:pointer;text-align:left;box-shadow:0 4px 14px rgba(0,0,0,.28),inset 0 1px 0 rgba(255,255,255,.25);flex:0 0 auto!important;transition:filter .15s,transform .15s}',
        '.dshQuickAppearance:hover{filter:brightness(1.08);transform:translateY(-1px)}',
        '.dshQuickAppearance:active{transform:translateY(0)}',
        '.dshQuickAppearance[data-busy="1"]{opacity:.78;cursor:wait}',
        '.dshQuickAppearanceIcon{font-size:20px;line-height:1;flex:0 0 auto}',
        '.dshQuickAppearanceText{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1 1 auto}',
        '.dshQuickAppearanceTitle{font-size:14px;font-weight:700;line-height:19px;color:#fff;white-space:nowrap}',
        '.dshQuickAppearanceSub{font-size:11.5px;line-height:15px;color:rgba(255,255,255,.92);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
        '.dshQuickAppearanceArrow{font-size:20px;line-height:1;opacity:.85;flex:0 0 auto}',
      ].join('\n')
      document.head.appendChild(style)
    }

    // 主窗口侧栏里的显眼快捷入口：一点直接进设置窗的外观页（背景 + 文字颜色）
    function installQuickAppearance(getConn) {
      if (typeof document === 'undefined') return () => {}
      const ensure = () => {
        const sides = [...document.querySelectorAll('[class*="sidebarCol"]')].filter((el) => el.getBoundingClientRect().width > 0)
        const side = sides.find((el) => el.getBoundingClientRect().width > 120) || sides[0]
        let btn = document.getElementById('dsh-quick-appearance')
        if (!side) { if (btn) btn.style.display = 'none'; return }
        if (!btn) {
          btn = document.createElement('button')
          btn.id = 'dsh-quick-appearance'
          btn.type = 'button'
          btn.className = 'dshQuickAppearance'
          btn.title = '打开外观设置：背景渐变 / 图片 / 视频 + 文字颜色 / 动态 / 描边'
          btn.innerHTML = '<span class="dshQuickAppearanceIcon">🎨</span><span class="dshQuickAppearanceText"><span class="dshQuickAppearanceTitle">外观 · 背景 &amp; 文字</span><span class="dshQuickAppearanceSub">换个背景 / 调字体颜色</span></span><span class="dshQuickAppearanceArrow">›</span>'
          btn.addEventListener('click', (ev) => {
            ev.preventDefault(); ev.stopPropagation()
            if (btn.dataset.busy === '1') return
            btn.dataset.busy = '1'
            const sub = btn.querySelector('.dshQuickAppearanceSub')
            const old = sub ? sub.textContent : ''
            if (sub) sub.textContent = '正在打开…'
            openSettingsWindow(typeof getConn === 'function' ? getConn() : getConn, '', 'all').catch((e) => {
              if (sub) sub.textContent = '打开失败，再点一次'
              setTimeout(() => { if (sub) sub.textContent = old }, 2600)
              try { console.warn('[dsh-appearance-window] 快捷外观入口打开失败：', e) } catch {}
            }).then((r) => {
              if (r && sub) { sub.textContent = '已打开'; setTimeout(() => { sub.textContent = old }, 1200) }
            }).finally(() => { btn.dataset.busy = '0' })
          })
        }
        const newBtns = [...side.querySelectorAll('button[aria-label="新建会话"]')]
        const newBtn = newBtns.find((b) => b.getBoundingClientRect().height >= 30) || side.querySelector('button[class*="newSession"]')
        const row = newBtn && newBtn.closest('[class*="newSessionRow"]')
        if (row) {
          if (row.nextElementSibling !== btn) row.insertAdjacentElement('afterend', btn)
        } else if (newBtn) {
          if (newBtn.nextElementSibling !== btn) newBtn.insertAdjacentElement('afterend', btn)
        } else if (!side.contains(btn)) {
          side.appendChild(btn)
        }
        const w = side.getBoundingClientRect().width
        btn.style.display = w < 150 ? 'none' : ''
      }
      ensure()
      let pending = false
      const mo = new MutationObserver(() => {
        if (pending) return
        pending = true
        setTimeout(() => { pending = false; try { ensure() } catch {} }, 80)
      })
      try { mo.observe(document.body, { childList: true, subtree: true }) } catch {}
      window.addEventListener('resize', ensure)
      return () => { try { mo.disconnect() } catch {}; window.removeEventListener('resize', ensure) }
    }

    function AppearanceRow() {
      const [busy, setBusy] = React.useState(false)
      const [msg, setMsg] = React.useState('')
      const [err, setErr] = React.useState('')
      const onClick = React.useCallback(() => {
        if (busy) return
        setBusy(true); setErr(''); setMsg('')
        try {
          if (typeof window.__dshSettingsShowAppearance === 'function') {
            const ok = window.__dshSettingsShowAppearance('bg')
            if (ok !== false) { setMsg('已展开外观设置（就在本设置窗里）'); setBusy(false); return }
          }
        } catch {}
        openWindow('all').then(() => {
          setMsg('已打开外观小窗')
        }).catch((e) => {
          setErr('打开失败：' + (e && e.message ? e.message : e))
        }).finally(() => setBusy(false))
      }, [busy])
      return h('div', { className: 'dshaw_row' },
        h('div', { className: 'dshaw_head' },
          h('div', { className: 'dshaw_headText' },
            h('div', { className: 'dshaw_title' }, '外观设置（背景 / 文字颜色）'),
            h('div', { className: 'dshaw_sub' }, '背景渐变 / 图片 / 视频、文字颜色 / 动态 / 描边，直接在设置窗里展开；也可以单独弹小窗。')),
          h('button', { type: 'button', className: 'dshaw_btn', disabled: busy, onClick }, busy ? '打开中…' : '打开外观…')),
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
          if (isMain) {
            // 主窗口：不再另开 432 宽的小窗，直接打开整栏设置窗并展开「外观」
            openSettingsWindow(remoteConn, '', focus).catch((e) => {
              try { console.warn('[dsh-appearance-window] 打开外观设置失败：', e) } catch {}
            })
            return
          }
          // 外部设置窗里：直接嵌在当前设置窗内展开
          try {
            if (typeof window.__dshSettingsShowAppearance === 'function') { window.__dshSettingsShowAppearance(focus); return }
          } catch {}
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

          // 4) 侧栏显眼的「🎨 外观 · 背景 & 文字」快捷按钮 + 启动时预热设置窗
          let stopQuick = null
          try { stopQuick = installQuickAppearance(() => remoteConn) } catch (e) {
            try { console.warn('[dsh-appearance-window] 快捷外观入口注入失败：', e) } catch {}
          }
          try { primeSettingsLogin(() => remoteConn) } catch {}
          try { ctx.on('dispose', () => { try { if (typeof stopQuick === 'function') stopQuick() } catch {} }) } catch {}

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
          window.__dshAppearanceWindowOpen = (focus) => {
            const f = focus === 'text' ? 'text' : (focus === 'bg' ? 'bg' : 'all')
            openWindow(f)
          }
        }
        window.addEventListener('dsh-settings-window:open', (ev) => {
          const d = (ev && ev.detail) || {}
          try { ev.preventDefault() } catch {}
          openSettingsWindow(remoteConn, d.section, d.appearance).catch((e) => {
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