/* dsh-appearance-window：主窗口桥
 * 1) 自己写的独立「外观设置」小窗：只放背景 + 文字颜色，点侧栏粉紫按钮 / 设置里的外观入口 / dsh-bg、dsh-text-color 的「设置…」都直接打开它
 * 2) 不镜像 DSH 网页版、不接管系统「设置」；主窗口只轮询小窗改动并实时套给 dsh-bg / dsh-text-color，再把当前状态回报给小窗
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
        body: JSON.stringify({ focus: focus === 'text' ? 'text' : 'bg' }),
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

    // 主窗口侧栏里的显眼快捷入口：一点直接弹我们自己写的独立外观设置窗
    function installQuickAppearance() {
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
          btn.title = '打开独立外观设置：背景渐变 / 图片 / 视频 + 文字颜色 / 动态 / 描边'
          btn.innerHTML = '<span class="dshQuickAppearanceIcon">🎨</span><span class="dshQuickAppearanceText"><span class="dshQuickAppearanceTitle">外观 · 背景 &amp; 文字</span><span class="dshQuickAppearanceSub">换个背景 / 调字体颜色</span></span><span class="dshQuickAppearanceArrow">›</span>'
          btn.addEventListener('click', (ev) => {
            ev.preventDefault(); ev.stopPropagation()
            if (btn.dataset.busy === '1') return
            btn.dataset.busy = '1'
            const sub = btn.querySelector('.dshQuickAppearanceSub')
            const old = sub ? sub.textContent : ''
            if (sub) sub.textContent = '正在打开…'
            openWindow('bg').then((r) => {
              if (r && sub) { sub.textContent = '已打开'; setTimeout(() => { if (sub) sub.textContent = old }, 1200) }
            }).catch((e) => {
              if (sub) sub.textContent = '打开失败，再点一次'
              setTimeout(() => { if (sub) sub.textContent = old }, 2600)
              try { console.warn('[dsh-appearance-window] 快捷外观入口打开失败：', e) } catch {}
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
        openWindow('bg').then(() => {
          setMsg('已打开独立外观小窗（不镜像主界面）')
        }).catch((e) => {
          setErr('打开失败：' + (e && e.message ? e.message : e))
        }).finally(() => setBusy(false))
      }, [busy])
      return h('div', { className: 'dshaw_row' },
        h('div', { className: 'dshaw_head' },
          h('div', { className: 'dshaw_headText' },
            h('div', { className: 'dshaw_title' }, '外观设置（背景 / 文字颜色）'),
            h('div', { className: 'dshaw_sub' }, '点开只弹一个干净的外观小窗：背景渐变 / 图片 / 视频，文字颜色 / 动态 / 描边，改完主窗口立即可见。')),
          h('button', { type: 'button', className: 'dshaw_btn', disabled: busy, onClick }, busy ? '打开中…' : '打开外观…')),
        msg ? h('div', { className: 'dshaw_msg' }, msg) : null,
        err ? h('div', { className: 'dshaw_err' }, err) : null)
    }

    function apply(ctx) {
      installBaseCss()
      const isMain = typeof window !== 'undefined' && (window.location.protocol === 'dsh-app:' || !!window.dshDesktop)

      // dsh-bg / dsh-text-color 的「设置…」来这里：直接打开我们自己的外观小窗，按需切到背景或文字页
      try {
        window.addEventListener('dsh-appearance-window:open', (ev) => {
          const d = (ev && ev.detail) || {}
          try { ev.preventDefault() } catch {}
          const focus = d.focus === 'text' ? 'text' : 'bg'
          openWindow(focus).catch((e) => {
            try { console.warn('[dsh-appearance-window] 打开外观小窗失败：', e) } catch {}
          })
        })
      } catch {}

      try {
        window.__dshAppearanceWindowOpen = (focus) => {
          const f = focus === 'text' ? 'text' : 'bg'
          return openWindow(f)
        }
        if (isMain) {
          // 只保留侧栏粉紫快捷按钮；不再拦截系统「设置」、不再加载 DSH 网页版
          let stopQuick = null
          try { stopQuick = installQuickAppearance() } catch (e) {
            try { console.warn('[dsh-appearance-window] 快捷外观入口注入失败：', e) } catch {}
          }
          try { ctx.on('dispose', () => { try { if (typeof stopQuick === 'function') stopQuick() } catch {} }) } catch {}
        }
      } catch {}

      // 单向轮询 + 状态回报（约 280ms 一次；都是本机回环小请求；只在 DSH 桌面主窗口跑）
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
      let stopped = false
      async function pollOnce() {
        const t0 = Date.now()
        const p = await api('/poll?since=' + encodeURIComponent(String(lastSeq)) + '&wait=900')
        if (stopped) return
        let changed = false
        if (p && typeof p.seq === 'number' && p.seq !== lastSeq) {
          lastSeq = p.seq
          changed = true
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
        // 兼容没实现长轮询的旧宿主：没变化且秒回时轻睡一下，别空转
        if (!changed && Date.now() - t0 < 150) await new Promise((r) => setTimeout(r, 120))
      }
      ;(async () => {
        while (!stopped) {
          try {
            await pollOnce()
          } catch {
            if (stopped) break
            await new Promise((r) => setTimeout(r, 350))
          }
        }
      })()
      if (ctx && typeof ctx.on === 'function') {
        ctx.on('dispose', () => { stopped = true })
      }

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
    exports.inject = ['slots']
    return module.exports
  },
})