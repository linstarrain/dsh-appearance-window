/* dsh-appearance-window / assets/glow-core.js
 * 左下角账号小光效系统（可组合、可扩展；纯装饰层，pointer-events:none，不挡点击）
 *
 * 设计成「配方 = 一个定义对象 + 通用画法」：
 *   - 画法 kind：glow 静光 / band 光带 / particles 粒子 / meteor 流星 / sun 太阳 / moon 月亮 / object 小物件 / none 关
 *   - 参数：recipe 配方、palette 色板、color 自选色、speed 速度、count 数量、size 大小、
 *           brightness 亮度、path 轨迹（float/linear/diagonal/orbit）、twinkle 闪、sway 摆、posX/posY 位置
 *   - 新配方只要在 RECIPE_LIST 里加一条定义，或用 __dshGlowCore.registerRecipe(def) 注册，
 *     设置页的按钮和主窗口渲染会自动出现，不用改渲染代码。
 * 所有动效只用 transform / opacity（CSS 动画），数量有上限，开在左下角很轻。
 */
(function (root, factory) {
  const api = factory()
  if (typeof module === 'object' && module.exports) module.exports = api
  if (root) root.__dshGlowCore = api
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict'

  const VERSION = '1.6.0'
  const HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/
  const STYLE_ID = 'dsh-glow-core-style'

  const PALETTES = {
    warm: { name: '暖金', colors: ['#ffe7b3', '#ffc76b', '#fff6dd', '#ff9f68'] },
    sakura: { name: '樱粉', colors: ['#ff9ecb', '#ffc7e2', '#ff7fb5', '#fff0f7'] },
    ice: { name: '冰蓝', colors: ['#9fe8ff', '#6ec3ff', '#e6f9ff', '#8ea8ff'] },
    mint: { name: '薄荷', colors: ['#8ff5cf', '#5fe3b3', '#defff3', '#a8f0c0'] },
    leaf: { name: '叶绿', colors: ['#83de8e', '#4fc27a', '#c9f7a8', '#2f9e6b'] },
    violet: { name: '梦紫', colors: ['#c9adff', '#a882ff', '#f1e6ff', '#ff9ee8'] },
    rainbow: { name: '彩虹', colors: ['#ff8fa3', '#ffd166', '#b8f2a6', '#7ee8fa', '#c4b5fd'] },
    custom: { name: '自选', colors: null },
  }

  const PATH_NAMES = { float: '漂浮', linear: '横穿', diagonal: '斜穿', orbit: '环绕' }
  const PATH_ORDER = ['float', 'linear', 'diagonal', 'orbit']

  const DEFAULT = {
    recipe: 'still', palette: 'warm', color: '#fff1d6', speed: 100, count: 2, size: 100,
    brightness: 100, path: 'float', twinkle: true, sway: true, posX: 0, posY: 0,
    lightStyle: 'below', lightMotion: 'stream', lightMusic: false, avatarDecor: 'none', avatarBrightness: 100, pets: false, petGroup: 0, petCount: 4, petCountRandom: false, petMotion: true, petPlay: true, petRate: 2,
  }

  /* ── 左下角主光效三样式（可切换、可扩展；加新样式只加定义 + client 里的一层 CSS） ── */
  const LIGHT_STYLE_LIST = [
    {
      id: 'above', name: '① 只上', icon: '△',
      desc: '只亮头像上方：一束从头像向上升起的极光帘幕/光羽，上端渐隐、左右收窄；账号行下方完全不亮。',
    },
    {
      id: 'below', name: '② 只下', icon: '▽',
      desc: '只亮头像和账号行：做成一张贴着头像右侧的圆角玻璃名片，加一道小流星高光沿着名片滑过；头像上方完全不亮。',
    },
    {
      id: 'both', name: '③ 上下都有', icon: '◇',
      desc: '上方极光帘幕 + 下方玻璃名片同时亮，在头像处用柔光接起来；不是把同一块光切开，而是两样独立形态叠在一起。',
    },
  ]
  const LIGHT_STYLES = {}
  const LIGHT_STYLE_ORDER = []
  function registerLightStyle(def) {
    if (!def || typeof def !== 'object' || typeof def.id !== 'string' || !def.id) return ''
    const id = def.id
    LIGHT_STYLES[id] = Object.assign({ name: id, icon: '✦', desc: '' }, def)
    if (LIGHT_STYLE_ORDER.indexOf(id) < 0) LIGHT_STYLE_ORDER.push(id)
    return id
  }
  LIGHT_STYLE_LIST.forEach(registerLightStyle)

  /* ── 左下角主光效的动态模式（6 种一眼可辨 + 关；可继续扩展） ── */
  const LIGHT_MOTION_LIST = [
    { id: 'stream', name: '流动白光', icon: '≈', desc: '银白/冰蓝的柔光像水一样连续往侧栏上方流，头像和账号行是一整片，不割裂。' },
    { id: 'aurora', name: '渐变流光', icon: '🌈', desc: '粉、紫、青、金多色渐变缓慢连续流过侧栏下部和账号行，一眼就能看出和纯白光不同。' },
    { id: 'rain', name: '心碎流星雨', icon: '☄', desc: '斜落的细亮流星 + 一点碎心小光点不断划过侧栏下部，偏热闹的小特效。' },
    { id: 'comet', name: '星尘流光', icon: '✦', desc: '深蓝银河底色上，星尘和几道柔光一起缓缓流动，像一条小星河贴着侧栏下部。' },
    { id: 'breathe', name: '柔光呼吸', icon: '◌', desc: '很淡的奶白/冰蓝光晕一呼一吸，像月光慢慢铺开又收拢；最安静、最不抢眼。' },
    { id: 'veil', name: '极光帘幕', icon: '〰', desc: '头像上方拉起粉紫青三道竖帘，左右轻摆、向上流动；下方名片跟着泛对应彩边。' },
    { id: 'stardust', name: '星尘上升', icon: '✧', desc: '细碎银蓝星尘从头像处往上升、越往上越淡，上方像开了一扇小星窗；下方名片边框撒一点星屑。' },
    { id: 'prism', name: '棱镜渐变', icon: '◈', desc: '头像上方一束柔和棱镜彩光斜斜展开，下方名片边框做同色系渐变流光，上下各自成景又互相呼应。' },
    { id: 'off', name: '关掉光', icon: '○', desc: '不画左下角主 DLC，只留头像（亮度/装饰）和宠物；想安静时选这个。' },
  ]
  const LIGHT_MOTIONS = {}
  const LIGHT_MOTION_ORDER = []
  function registerLightMotion(def) {
    if (!def || typeof def !== 'object' || typeof def.id !== 'string' || !def.id) return ''
    const id = def.id
    LIGHT_MOTIONS[id] = Object.assign({ name: id, icon: '✦', desc: '' }, def)
    if (LIGHT_MOTION_ORDER.indexOf(id) < 0) LIGHT_MOTION_ORDER.push(id)
    return id
  }
  LIGHT_MOTION_LIST.forEach(registerLightMotion)

  /* ── 头像装饰（外圈/上沿，不盖脸；2026-12-22 大改：7 原有 + 41 原创款，全是内联 SVG/CSS 矢量，不抄任何版权角色） ── */
// 2026-12-22 11:20 头像装饰扩充：再原创 53 款，加上原有 48 款共 101 款（含「无」）；全是本插件现画的 SVG/CSS，不抄任何版权角色
  const EXTRA_DECOR_DEFS = [
    { id: 'x-cel-0', name: '日冕', icon: '☀', desc: '头像上方一圈细金日芒，像小太阳从背后露出来。' },
    { id: 'x-cel-1', name: '耀斑', icon: '✹', desc: '橙金火舌从头顶向上翻卷，暖色小耀斑。' },
    { id: 'x-cel-2', name: '月摇篮', icon: '🌙', desc: '一弯银月贴在左上外圈，伴着两颗小星。' },
    { id: 'x-cel-3', name: '土星环', icon: '🪐', desc: '斜斜的星环绕过外圈，右上挂一颗小行星。' },
    { id: 'x-cel-4', name: '双月', icon: '🌙', desc: '左右各一弯小月牙，安静对称。' },
    { id: 'x-cel-5', name: '流星弧', icon: '☄', desc: '一道细亮流星从左上划过，尾巴带金粉。' },
    { id: 'x-cel-6', name: '彗星尾', icon: '☄', desc: '右上小彗星拖着三条长尾，慢慢闪。' },
    { id: 'x-cel-7', name: '星冠', icon: '✦', desc: '五颗小星沿头顶排成弧形星冠。' },
    { id: 'x-cel-8', name: '星系旋臂', icon: '🌀', desc: '紫蓝旋臂绕着头像转，边上有星点。' },
    { id: 'x-cel-9', name: '北极星', icon: '✧', desc: '头顶一颗四角大星，旁边两颗小星陪衬。' },
    { id: 'x-cel-10', name: '日食', icon: '◉', desc: '外圈一弯金色日冕，像日食边缘的光。' },
    { id: 'x-cel-11', name: '星云环', icon: '◎', desc: '三段粉紫青虚线星云围在外圈。' },
    { id: 'x-flo-0', name: '玫瑰', icon: '🌹', desc: '左上角一朵层叠小玫瑰，带两片绿叶。' },
    { id: 'x-flo-1', name: '郁金香', icon: '🌷', desc: '右上角一杯粉郁金香，花茎轻摆。' },
    { id: 'x-flo-2', name: '向日葵', icon: '🌻', desc: '左上角一朵小向日葵，花瓣会呼吸。' },
    { id: 'x-flo-3', name: '莲花', icon: '🪷', desc: '头像下沿托起一圈粉白莲花瓣。' },
    { id: 'x-flo-4', name: '樱枝', icon: '🌸', desc: '一枝樱花横过右上，五瓣小花带花苞。' },
    { id: 'x-flo-5', name: '青竹', icon: '🎋', desc: '右侧两竿细青竹，竹叶随风轻摆。' },
    { id: 'x-flo-6', name: '藤蔓', icon: '🌿', desc: '绿色细藤绕外圈，长着小叶和露珠。' },
    { id: 'x-flo-7', name: '小仙人掌', icon: '🌵', desc: '左上角一株圆滚滚仙人掌，顶着小粉花。' },
    { id: 'x-flo-8', name: '棕榈叶', icon: '🌴', desc: '右上角几片棕榈叶展开，热带风。' },
    { id: 'x-flo-9', name: '金麦穗', icon: '🌾', desc: '左侧一弯金色麦穗，颗粒会轻颤。' },
    { id: 'x-flo-10', name: '薰衣草', icon: '💜', desc: '左侧几茎紫色薰衣草，细细晃动。' },
    { id: 'x-flo-11', name: '虞美人', icon: '🌺', desc: '右上角一朵红瓣黑心小花，花瓣轻摇。' },
    { id: 'x-wth-0', name: '彩虹拱', icon: '🌈', desc: '头像上方一道细彩虹拱，两端有小云。' },
    { id: 'x-wth-1', name: '小闪电', icon: '⚡', desc: '左上小云朵旁一道金色闪电。' },
    { id: 'x-wth-2', name: '云雨', icon: '🌧', desc: '左上小云落下三滴蓝雨点。' },
    { id: 'x-wth-3', name: '雪花环', icon: '❄', desc: '五片六角雪花围在外圈，慢慢旋。' },
    { id: 'x-wth-4', name: '海浪', icon: '🌊', desc: '头像下沿两道青蓝小海浪，带白浪花。' },
    { id: 'x-wth-5', name: '极光带', icon: '🌌', desc: '绿紫极光绸带从左右绕到头顶。' },
    { id: 'x-wth-6', name: '萤火环', icon: '✨', desc: '六点暖黄萤火围着头像慢慢亮灭。' },
    { id: 'x-wth-7', name: '风铃', icon: '🎐', desc: '右上挂一串小风铃，玻璃管轻轻碰。' },
    { id: 'x-wth-8', name: '落叶旋', icon: '🍂', desc: '三片小叶子在侧面打转。' },
    { id: 'x-wth-9', name: '泡泡冠', icon: '🫧', desc: '五个透明泡泡漂在头顶和两侧。' },
    { id: 'x-wth-10', name: '露珠', icon: '💧', desc: '左下绿叶上挂两颗亮晶晶露珠。' },
    { id: 'x-wth-11', name: '薄雾', icon: '🌫', desc: '几缕很淡的白雾绕着头像上沿。' },
    { id: 'x-obj-0', name: '茶杯', icon: '🍵', desc: '左上角一只青瓷小茶杯，冒着热气。' },
    { id: 'x-obj-1', name: '咖啡杯', icon: '☕', desc: '右上角一只暖棕咖啡杯，两缕热气。' },
    { id: 'x-obj-2', name: '甜甜圈', icon: '🍩', desc: '右上角一个粉糖霜甜甜圈，带彩针。' },
    { id: 'x-obj-3', name: '冰淇淋', icon: '🍦', desc: '右下角一支甜筒，两个小冰淇淋球。' },
    { id: 'x-obj-4', name: '小蛋糕', icon: '🍰', desc: '左上角一块奶油草莓蛋糕。' },
    { id: 'x-obj-5', name: '糖果', icon: '🍬', desc: '右侧一颗粉蓝包装糖，会轻晃。' },
    { id: 'x-obj-6', name: '气球', icon: '🎈', desc: '左上飘着一只红气球，细线轻摆。' },
    { id: 'x-obj-7', name: '风筝', icon: '🪁', desc: '右上角一只菱形小风筝，尾巴打结。' },
    { id: 'x-obj-8', name: '纸飞机', icon: '✈', desc: '左上角一架纸飞机，拖着虚线尾迹。' },
    { id: 'x-obj-9', name: '小书', icon: '📖', desc: '头像下沿摊开一本小书，纸页轻翻。' },
    { id: 'x-obj-10', name: '调色盘', icon: '🎨', desc: '左侧一个木调色盘，点着四颗颜色。' },
    { id: 'x-obj-11', name: '金钥匙', icon: '🗝', desc: '右上角一把小金钥匙，会轻轻转。' },
    { id: 'x-cre-0', name: '鲸尾', icon: '🐋', desc: '右上翘起一条蓝鲸尾巴，溅起小水珠。' },
    { id: 'x-cre-1', name: '小水母', icon: '🪼', desc: '左上漂着一只粉紫小水母，触须轻摆。' },
    { id: 'x-cre-2', name: '小恐龙背鳍', icon: '🦕', desc: '一圈绿色小背鳍沿头顶排开。' },
    { id: 'x-cre-3', name: '独角兽角', icon: '🦄', desc: '左上角一根金色螺旋小角，带星屑。' },
    { id: 'x-cre-4', name: '凤凰羽', icon: '🪶', desc: '右侧一片橙红渐变凤羽，会轻轻飘。' },
  ]
  EXTRA_DECOR_DEFS.forEach((d) => { const q = d.id.split('-'); d.family = q[1]; d.idx = Number(q[2]) })
  function extraAvatarDecorSvg(id) {
    const def = EXTRA_DECOR_DEFS.find((d) => d.id === id)
    if (!def) return ''
    const W = (inner) => '<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">' + inner + '</svg>'
    const p = (d, stroke, w, op, extra) => '<path d="' + d + '" ' + ((extra || '').indexOf('fill=') >= 0 ? '' : 'fill="none" ') + 'stroke="' + stroke + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"' + (op != null ? ' opacity="' + op + '"' : '') + (extra || '') + '/>'
    const st = (x, y, s, c) => '<path d="M' + x + ' ' + (y - s) + ' L' + (x + s * .28) + ' ' + (y - s * .28) + ' L' + (x + s) + ' ' + y + ' L' + (x + s * .28) + ' ' + (y + s * .28) + ' L' + x + ' ' + (y + s) + ' L' + (x - s * .28) + ' ' + (y + s * .28) + ' L' + (x - s) + ' ' + y + ' L' + (x - s * .28) + ' ' + (y - s * .28) + ' Z" fill="' + (c || '#ffe9a6') + '"/>'
    const bloom = (x, y, cols, n, r) => {
      let out = ''
      for (let i = 0; i < n; i++) {
        const a = (Math.PI * 2 * i) / n
        out += '<ellipse cx="' + (x + Math.cos(a) * r * .62).toFixed(1) + '" cy="' + (y + Math.sin(a) * r * .62).toFixed(1) + '" rx="' + (r * .42).toFixed(1) + '" ry="' + (r * .3).toFixed(1) + '" transform="rotate(' + (a * 180 / Math.PI + 90).toFixed(0) + ' ' + (x + Math.cos(a) * r * .62).toFixed(1) + ' ' + (y + Math.sin(a) * r * .62).toFixed(1) + ')" fill="' + cols + '"/>'
      }
      return out
    }
    const CEL = [
      p('M32 4 V7 M20 6 L22 9 M44 6 L42 9 M11 13 L14.5 15 M53 13 L49.5 15 M6 24 H10 M54 24 H58', '#ffd36a', 1.6, .9) + '<circle cx="32" cy="32" r="18.5" fill="none" stroke="#ffcf62" stroke-width="1.3" opacity=".55" stroke-dasharray="3 5"/>' + st(32, 4, 2.2, '#fff0a8'),
      '<g class="dshDecoSway" style="transform-origin:32px 30px">' + p('M11 28 C8 15 19 5 32 5 C45 5 55 14 53 27', '#ff9a3d', 2.2, .95) + p('M15 27 C14 17 22 9 32 9 C42 9 50 16 49 26', '#ffe08a', 3.2, .9) + p('M19 26 C19 19 25 13 32 13 C39 13 45 19 45 25', '#fff7d6', 2, .9) + '</g>' + '<circle cx="10" cy="19" r="2" fill="#ffb14a"/><circle cx="54" cy="17" r="1.8" fill="#ffcf62"/>',
      '<g class="dshDecoFloat">' + p('M18 7 C9 14 8 29 16 39 C11 29 13 18 22 13 Z', '#dfe9ff', 1.1, 1, ' fill="#dfe9ff"') + st(48, 12, 3.4, '#fff1a8') + st(54, 22, 1.8, '#d8e8ff') + '</g>',
      '<g class="dshDecoFloat"><ellipse cx="32" cy="30" rx="28" ry="8.4" transform="rotate(-17 32 30)" fill="none" stroke="#f5c66b" stroke-width="2.2" opacity=".9"/><ellipse cx="32" cy="30" rx="24" ry="6.2" transform="rotate(-17 32 30)" fill="none" stroke="#fff0b8" stroke-width="1" opacity=".7"/><circle cx="52" cy="9" r="3.4" fill="#ffd98a"/><circle cx="51" cy="8" r="1.2" fill="#fff7d8"/></g>',
      p('M14 9 C8 15 8 27 13 35 C11 28 13 20 18 15 Z', '#dfe9ff', 1.1, 1, ' fill="#dfe9ff"') + p('M50 9 C56 15 56 27 51 35 C53 28 51 20 46 15 Z', '#ffe3b3', 1.1, 1, ' fill="#ffe3b3"') + st(32, 8, 2.4, '#fff2c2'),
      p('M7 18 C13 11 26 8 39 8', '#cfe6ff', 1.2, .35, ' stroke-dasharray="2 4"') + p('M8 14 C17 7 30 5 45 10', '#9cc8ff', 2.1, .85) + st(46, 10, 3.4, '#ffffff'),
      '<g class="dshDecoWiggle">' + p('M22 13 L38 8', '#ffd08a', 1.4, .6) + p('M24 16 L40 11', '#ffc26e', 1.2, .5) + st(46, 10, 4.2, '#fff0a8') + '</g>' + '<circle cx="53" cy="20" r="1.4" fill="#ffd27a"/>',
      st(10, 25, 3, '#ffe7a0') + st(18, 13, 3.8, '#fff0b8') + st(32, 8, 4.6, '#ffffff') + st(46, 13, 3.8, '#fff0b8') + st(54, 25, 3, '#ffe7a0'),
      '<g class="dshDecoSpin" style="transform-origin:32px 32px">' + p('M32 32 C36 20 49 16 54 24 C57 31 49 38 41 35 C36 33 37 27 43 26', '#b7a6ff', 2, .8) + p('M32 32 C28 44 15 48 10 40 C7 33 15 26 23 29 C28 31 27 37 21 38', '#8ed8ff', 1.7, .7) + '</g>' + '<circle cx="53" cy="12" r="1.1" fill="#fff"/><circle cx="10" cy="50" r="1.1" fill="#fff"/>',
      st(32, 10, 6, '#fff4c2') + st(15, 17, 2.3, '#ffe19a') + st(49, 17, 2.3, '#ffe19a') + p('M32 18 V20', '#ffe19a', 1.4, .8),
      '<g class="dshDecoPulse">' + p('M10 26 A27 27 0 0 1 54 26', '#ffd36a', 2, .9) + p('M11 40 A27 27 0 0 0 53 40', '#ffb55e', 1.6, .7) + '</g>' + p('M32 3 V6 M8 12 L10.5 14.5 M56 12 L53.5 14.5', '#ffe8a8', 1.4, .8),
      p('M8 32 A24 24 0 0 1 17 14', '#ff9ecb', 2, .8, ' stroke-dasharray="11 7"') + p('M56 32 A24 24 0 0 1 47 50', '#9ed8ff', 2, .8, ' stroke-dasharray="11 7"') + p('M32 8 A24 24 0 0 1 49 17', '#c8a8ff', 1.7, .75, ' stroke-dasharray="8 8"') + p('M20 52 A24 24 0 0 1 12 39', '#ffe19e', 1.6, .7, ' stroke-dasharray="7 9"'),
    ]
    const FLO = [
      '<g class="dshDecoSway" style="transform-origin:18px 24px"><path d="M10 19 C14 13 22 13 25 18 C22 23 14 24 10 19 Z" fill="#e9869c" stroke="#a14e65" stroke-width=".7"/><circle cx="16" cy="13" r="4.2" fill="#f4a7b9" stroke="#a14e65" stroke-width=".7"/><circle cx="16" cy="12" r="1.8" fill="#ffd6de"/><path d="M22 18 C27 20 29 24 28 27 C24 25 22 22 22 18 Z" fill="#6fb479"/></g>',
      '<g class="dshDecoSway" style="transform-origin:50px 29px">' + p('M50 17 C50 23 51 27 52 30', '#5c9a62', 1.8, .95) + '<path d="M44 9 C44 14 45 17 49 19 C53 17 54 14 54 9 C52 11 51 11 49 8 C47 11 46 11 44 9 Z" fill="#f59bb1" stroke="#a9556c" stroke-width=".7"/><path d="M55 21 C59 19 61 22 60 25 C57 25 55 24 55 21 Z" fill="#78b980"/></g>',
      '<g class="dshDecoBloom" style="transform-origin:16px 16px">' + bloom(16, 15, '#ffd45e', 9, 7) + '<circle cx="16" cy="15" r="3.2" fill="#9b6428"/><circle cx="15" cy="14" r="1.2" fill="#d9a04a"/></g>',
      '<g class="dshDecoBloom" style="transform-origin:32px 56px">' + p('M32 57 C29 50 22 49 18 53 C23 54 27 57 29 60 Z', '#ffc3d6', .8, 1, ' fill="#ffc3d6"') + p('M32 57 C35 50 42 49 46 53 C41 54 37 57 35 60 Z', '#ffc3d6', .8, 1, ' fill="#ffc3d6"') + p('M32 58 C30 52 27 48 24 49 C26 54 28 58 30 61 Z', '#ffe3ee', .8, 1, ' fill="#ffe3ee"') + p('M32 58 C34 52 37 48 40 49 C38 54 36 58 34 61 Z', '#ffe3ee', .8, 1, ' fill="#ffe3ee"') + '<path d="M32 46 C36 50 36 55 32 59 C28 55 28 50 32 46 Z" fill="#fff2f7"/></g>',
      '<g class="dshDecoSway" style="transform-origin:12px 12px">' + p('M8 9 C20 11 34 10 44 16 M24 12 C27 9 31 7 35 6', '#8a5a4a', 1.8, .95) + bloom(18, 12, '#ffc0d4', 5, 4) + bloom(32, 14, '#ffe1ec', 5, 4.4) + bloom(42, 17, '#ffb3cb', 5, 3.6) + '<circle cx="10" cy="8" r="1.5" fill="#ffc0d4"/></g>',
      '<g class="dshDecoSway" style="transform-origin:55px 45px"><rect x="50" y="8" width="4.6" height="34" rx="2" fill="#73b77c" stroke="#3d7a4c" stroke-width=".7"/><rect x="56" y="13" width="3.6" height="29" rx="1.8" fill="#8dc97e" stroke="#3d7a4c" stroke-width=".7"/><path d="M50 17 H54.6 M50 27 H54.6 M50 37 H54.6 M56 21 H59.6 M56 31 H59.6" stroke="#3d7a4c" stroke-width=".7"/><path d="M50 12 C44 9 42 12 44 15 C47 15 49 14 50 12 Z" fill="#8fc97f"/><path d="M59.5 18 C63.5 16 65 19 62 21 C60 21 59 20 59.5 18 Z" fill="#8fc97f"/></g>',
      p('M9 28 C11 19 19 13 28 11', '#6ab277', 1.5, .9) + p('M55 28 C53 19 45 13 36 11', '#6ab277', 1.5, .9) + '<ellipse cx="11" cy="24" rx="3.2" ry="1.7" transform="rotate(-35 11 24)" fill="#8fd08d"/><ellipse cx="53" cy="24" rx="3.2" ry="1.7" transform="rotate(35 53 24)" fill="#8fd08d"/><ellipse cx="15" cy="15" rx="2.8" ry="1.5" transform="rotate(-50 15 15)" fill="#a3dc97"/><ellipse cx="49" cy="15" rx="2.8" ry="1.5" transform="rotate(50 49 15)" fill="#a3dc97"/><circle cx="20" cy="11" r="1.2" fill="#d8f5ff"/>',
      '<g class="dshDecoFloat"><rect x="9" y="14" width="9" height="15" rx="4.5" fill="#7cc68a" stroke="#3f7d52" stroke-width=".8"/><rect x="4.5" y="18" width="6" height="5" rx="2.5" fill="#7cc68a" stroke="#3f7d52" stroke-width=".8"/><rect x="16.5" y="16" width="6" height="5" rx="2.5" fill="#7cc68a" stroke="#3f7d52" stroke-width=".8"/><circle cx="13.5" cy="12.5" r="2.6" fill="#ff9fbd"/><circle cx="13" cy="12" r="1" fill="#fff0a8"/></g>',
      '<g class="dshDecoSway" style="transform-origin:44px 22px">' + p('M43 23 C48 14 53 9 60 7', '#4e9f69', 1.8, .95) + '<path d="M44 21 C40 13 46 6 57 5 C56 13 52 19 44 21 Z" fill="#6ec483" stroke="#377a4f" stroke-width=".7"/><path d="M43 22 C49 23 55 20 59 14 C54 11 48 13 43 22 Z" fill="#8bd69a" stroke="#377a4f" stroke-width=".7"/><path d="M44 22 L56 7 M44 22 L57 15" stroke="#377a4f" stroke-width=".6" opacity=".7"/></g>',
      '<g class="dshDecoSway" style="transform-origin:10px 44px">' + p('M10 46 C9 35 8 23 9 12', '#c79a4b', 1.6, .95) + '<ellipse cx="8.5" cy="12" rx="1.7" ry="3.2" fill="#ffd978"/><ellipse cx="9.5" cy="17" rx="1.8" ry="3" fill="#ffd36a"/><ellipse cx="8.5" cy="22" rx="1.8" ry="3" fill="#ffe08c"/><ellipse cx="9.5" cy="27" rx="1.7" ry="2.8" fill="#ffd36a"/><ellipse cx="8.5" cy="32" rx="1.7" ry="2.8" fill="#ffe08c"/><path d="M10 40 C6 38 4 40 5 43 C7 43 9 42 10 40 Z" fill="#e2b967"/></g>',
      '<g class="dshDecoSway" style="transform-origin:12px 48px">' + p('M12 49 C11 36 10 25 11 14', '#7b82a8', 1.2, .9) + '<circle cx="10.5" cy="13" r="2.2" fill="#b99cf2"/><circle cx="11.5" cy="18" r="2" fill="#a98bea"/><circle cx="10.5" cy="23" r="1.9" fill="#c8aeff"/><circle cx="11.5" cy="28" r="1.7" fill="#a98bea"/><path d="M12 46 C15 42 18 42 19 45 C16 46 14 47 12 46 Z" fill="#8bbfb4"/></g>',
      '<g class="dshDecoSway" style="transform-origin:47px 22px">' + bloom(48, 14, '#ff7466', 5, 6.2) + '<circle cx="48" cy="14" r="2.2" fill="#39212a"/>' + p('M48 20 C49 24 50 27 50 31', '#5f9b67', 1.5, .9) + '<path d="M50 26 C54 24 56 26 55 29 C52 29 51 28 50 26 Z" fill="#7fc184"/></g>',
    ]
    const WTH = [
      p('M10 30 C12 17 21 8 32 8 C43 8 52 17 54 30', '#ff8c9e', 2) + p('M13.5 30 C15 19.5 22 12 32 12 C42 12 49 19.5 50.5 30', '#ffd166', 2) + p('M17 30 C18.5 22 24 16 32 16 C40 16 45.5 22 47 30', '#8ee6a3', 1.8) + '<ellipse cx="9" cy="30" rx="4" ry="2.8" fill="#f4fbff"/><ellipse cx="55" cy="30" rx="4" ry="2.8" fill="#f4fbff"/>',
      '<g class="dshDecoFloat"><path d="M16 8 C10 8 7 13 9 17 C11 20 16 20 22 19 C26 18 27 13 24 10 C22 8 19 8 16 8 Z" fill="#dbe8f8" stroke="#7f9cc4" stroke-width=".8"/><path d="M46 10 L40 20 H46 L41 31 L53 17 H46.5 L51 10 Z" fill="#ffd84f" stroke="#a97816" stroke-width=".8" stroke-linejoin="round"/></g>',
      '<g class="dshDecoFloat"><path d="M16 8 C9 8 6 14 9 18 C11 21 16 21 22 20 C26 19 27 14 24 10 C22 8 19 8 16 8 Z" fill="#e6edf8" stroke="#8aa2c4" stroke-width=".8"/><path d="M13 24 L11 27 M19 24 V28 M25 24 L27 27" stroke="#7fc6ff" stroke-width="1.8" stroke-linecap="round"/></g>',
      p('M32 4 V9 M32 55 V60 M4 32 H9 M55 32 H60 M12.5 12.5 L16 16 M51.5 12.5 L48 16 M12.5 51.5 L16 48 M51.5 51.5 L48 48', '#d9f1ff', 1.4, .9) + '<g stroke="#b9e2ff" stroke-width="1" opacity=".85"><path d="M32 18 V23 M30 20 L34 20"/><path d="M14 33 H19 M16.5 30.5 V35.5"/><path d="M45 33 H50 M47.5 30.5 V35.5"/></g>',
      '<g class="dshDecoFloat">' + p('M6 53 C12 49 16 57 22 53 C27 49 31 56 36 53', '#6fd4ff', 2.2, .9) + p('M28 59 C34 55 38 62 44 58 C49 55 53 60 59 57', '#4aaee8', 1.9, .85) + '<circle cx="18" cy="49" r="1.2" fill="#d6f6ff"/><circle cx="46" cy="54" r="1.1" fill="#d6f6ff"/></g>',
      '<g class="dshDecoFloat">' + p('M8 25 C10 13 19 6 32 5 C23 9 16 16 14 27 Z', '#7ff0c0', 1.2, 1, ' fill="#7ff0c0"') + p('M56 25 C54 13 45 6 32 5 C41 9 48 16 50 27 Z', '#b9a2ff', 1.2, 1, ' fill="#b9a2ff"') + p('M17 9 C23 6 28 5 32 5', '#c9fff0', 1.4, .9) + '</g>',
      '<g class="dshDecoSpark"><circle cx="9" cy="24" r="1.7" fill="#fff0a0"/><circle cx="16" cy="11" r="1.5" fill="#ffe27a"/><circle cx="32" cy="6" r="1.8" fill="#fff4b8"/><circle cx="48" cy="11" r="1.5" fill="#ffe27a"/><circle cx="55" cy="24" r="1.7" fill="#fff0a0"/><circle cx="51" cy="45" r="1.4" fill="#ffe27a"/></g>',
      '<g class="dshDecoSway" style="transform-origin:49px 7px"><path d="M49 5 V10" stroke="#b7c8e6" stroke-width="1.1"/><rect x="38" y="9" width="22" height="2.2" rx="1.1" fill="#cbb08a"/><path d="M42 11 V23 M47 11 V27 M52 11 V21 M56 11 V25" stroke="#bfe6ff" stroke-width="1.8" stroke-linecap="round" opacity=".9"/><circle cx="49" cy="5" r="1.6" fill="#ffd57e"/></g>',
      '<g class="dshDecoFloat"><ellipse cx="11" cy="20" rx="4.4" ry="2.4" transform="rotate(-35 11 20)" fill="#f2a65a"/><ellipse cx="53" cy="17" rx="4.2" ry="2.3" transform="rotate(40 53 17)" fill="#e98a4a"/><ellipse cx="52" cy="48" rx="3.8" ry="2.1" transform="rotate(-20 52 48)" fill="#d9b95c"/></g>',
      '<g fill="rgba(190,232,255,.28)" stroke="rgba(225,246,255,.85)" stroke-width="1"><circle cx="10" cy="28" r="5"/><circle cx="20" cy="12" r="4"/><circle cx="37" cy="6" r="3"/><circle cx="51" cy="15" r="4.6"/><circle cx="55" cy="34" r="3"/></g>',
      '<g class="dshDecoFloat"><path d="M10 47 C13 41 22 40 27 44 C31 47 34 47 36 45 C31 51 20 53 12 50 Z" fill="#6cb97b" stroke="#3f7a51" stroke-width=".7"/><path d="M15 46 C17 43 20 42 23 43" fill="none" stroke="#b7e6b5" stroke-width=".9"/><path d="M15 40 C17 37 20 37 21 40 C19 42 17 42 15 40 Z" fill="#8fd6ff" stroke="#4a9cd6" stroke-width=".6"/><path d="M25 40 C26.5 38 29 38 30 40 C28.5 42 26.5 42 25 40 Z" fill="#b7e6ff" stroke="#4a9cd6" stroke-width=".6"/></g>',
      '<g class="dshDecoFloat" opacity=".78"><path d="M7 26 C12 16 22 10 32 9 C24 13 16 19 12 28 Z" fill="#eef8ff"/><path d="M57 26 C52 16 42 10 32 9 C40 13 48 19 52 28 Z" fill="#dcefff"/></g>',
    ]
    const OBJ = [
      '<g class="dshDecoFloat"><path d="M9 15 H24 V22 C24 26 21 28 16.5 28 C12 28 9 26 9 22 Z" fill="#bfe8e0" stroke="#4f8f86" stroke-width=".9"/><path d="M24 17 C30 17 30 25 24 24" fill="none" stroke="#4f8f86" stroke-width="1.4"/><ellipse cx="16.5" cy="29" rx="10" ry="2.2" fill="#dff4ef" stroke="#4f8f86" stroke-width=".7"/><path d="M13 11 C11 8 15 7 13 4 M19 11 C17 8 21 7 19 4" fill="none" stroke="#e9fbff" stroke-width="1.2" stroke-linecap="round" opacity=".8"/></g>',
      '<g class="dshDecoFloat"><path d="M44 12 H58 V21 C58 26 55 28 51 28 C47 28 44 26 44 21 Z" fill="#c98a5e" stroke="#6e422a" stroke-width=".9"/><path d="M44 15 C39 15 39 23 44 22" fill="none" stroke="#6e422a" stroke-width="1.4"/><ellipse cx="51" cy="29" rx="9" ry="2" fill="#e5c4a8" stroke="#6e422a" stroke-width=".7"/><path d="M48 9 C46 6 50 5 48 2 M53 9 C51 6 55 5 53 2" fill="none" stroke="#f5e4d4" stroke-width="1.1" stroke-linecap="round" opacity=".75"/></g>',
      '<g class="dshDecoFloat"><circle cx="49" cy="14" r="9" fill="#e9a3b6" stroke="#9b566b" stroke-width=".9"/><circle cx="49" cy="14" r="3.4" fill="#2b2730"/><path d="M42 12 L44 10 M46 8 L47.5 10 M51 8 L52 10 M55 11 L53.4 12.5 M56 16 L54 15.5 M51 20 L50 18.4 M45 19 L46.5 17.5" stroke="#fff0a8" stroke-width="1.4" stroke-linecap="round"/></g>',
      '<g class="dshDecoFloat"><path d="M44 41 L50 56 H56 L50 39 Z" fill="#e2b06b" stroke="#8f6230" stroke-width=".8"/><path d="M45 44 L52 42 M47 49 L54 47" stroke="#b98245" stroke-width=".7"/><circle cx="48" cy="36" r="5" fill="#ffc3d6" stroke="#a76078" stroke-width=".7"/><circle cx="53" cy="37" r="4.5" fill="#ffe6b8" stroke="#a77a45" stroke-width=".7"/><circle cx="50" cy="32" r="1.5" fill="#ff7c92"/></g>',
      '<g class="dshDecoFloat"><path d="M8 20 L25 15 V27 L8 29 Z" fill="#ffe6b8" stroke="#a77c43" stroke-width=".8"/><path d="M8 24 L25 21 V25 L8 27 Z" fill="#f6a5b9"/><circle cx="21" cy="13" r="3.1" fill="#e85a67"/><circle cx="20.2" cy="12.2" r="1" fill="#ffd0d4"/><path d="M21 11 C22 8 24 8 25 9" fill="none" stroke="#5c9a62" stroke-width="1.1"/></g>',
      '<g class="dshDecoSway" style="transform-origin:52px 17px"><ellipse cx="52" cy="16" rx="6.4" ry="5" fill="#ffb3c7" stroke="#98506a" stroke-width=".8"/><path d="M46 16 L40 12 L42 19 Z M58 16 L63 12 L61 20 Z" fill="#9bd8f2" stroke="#477f99" stroke-width=".7"/><path d="M47 14 C50 13 54 13 57 15" fill="none" stroke="#fff2f7" stroke-width="1.1" opacity=".8"/></g>',
      '<g class="dshDecoSway" style="transform-origin:16px 8px"><ellipse cx="15" cy="13" rx="6.2" ry="8" fill="#ff7d8f" stroke="#963847" stroke-width=".8"/><ellipse cx="13" cy="10" rx="1.8" ry="2.6" fill="#ffd0d6" opacity=".8"/><path d="M15 21 C17 27 12 30 15 35 C13 31 18 28 16 23" fill="none" stroke="#ffd6a6" stroke-width="1" stroke-linecap="round"/></g>',
      '<g class="dshDecoFloat"><path d="M49 5 L57 15 L49 25 L41 15 Z" fill="#8fd8ff" stroke="#39779e" stroke-width=".8"/><path d="M49 5 V25 M41 15 H57" stroke="#d6f4ff" stroke-width=".8"/><path d="M49 25 C46 30 52 32 49 38 C47 41 50 43 49 46" fill="none" stroke="#ffd28a" stroke-width="1.1" stroke-linecap="round"/><path d="M49 34 l-2.6 -1.2 v2.6 Z M50 42 l2.6 -1.2 v2.6 Z" fill="#ff9db5"/></g>',
      '<g class="dshDecoFloat"><path d="M7 13 L25 9 L17 21 Z" fill="#f1f6ff" stroke="#8ba5ca" stroke-width=".8"/><path d="M7 13 L17 21 L14 16 Z" fill="#d7e6fb"/><path d="M25 9 L18 15 L24 20" fill="none" stroke="#a7bdd9" stroke-width=".7" stroke-dasharray="2 3"/></g>',
      '<g class="dshDecoFloat"><path d="M20 52 C24 49 29 49 32 52 C35 49 40 49 44 52 V58 C40 55 35 55 32 58 C29 55 24 55 20 58 Z" fill="#fff3df" stroke="#8b6b4b" stroke-width=".9"/><path d="M32 52 V58 M23 53.5 C26 52 29 52 31 53.5 M33 53.5 C35 52 38 52 41 53.5" fill="none" stroke="#c9a87f" stroke-width=".7"/></g>',
      '<g class="dshDecoSway" style="transform-origin:13px 41px"><path d="M6 36 C10 31 19 32 20 38 C21 44 15 48 10 46 C7 45 6 41 8 39 C10 38 12 40 11 42" fill="#d7b28a" stroke="#7f5b38" stroke-width=".8"/><circle cx="9" cy="36" r="1.8" fill="#ff8d9e"/><circle cx="15" cy="35" r="1.6" fill="#8fd8ff"/><circle cx="17" cy="42" r="1.7" fill="#ffe27a"/><circle cx="12" cy="44" r="1.4" fill="#9fe0a2"/></g>',
      '<g class="dshDecoSway" style="transform-origin:46px 8px"><circle cx="48" cy="10" r="5.8" fill="none" stroke="#ffd36a" stroke-width="2.2"/><path d="M53 14 L59 22" stroke="#ffd36a" stroke-width="2.2" stroke-linecap="round"/><path d="M57 20 L55 23 M59 23 L57 26" stroke="#ffd36a" stroke-width="1.6" stroke-linecap="round"/><circle cx="48" cy="10" r="1.4" fill="#fff5c4"/></g>',
    ]
    const CRE = [
      '<g class="dshDecoFloat"><path d="M44 15 C43 9 46 5 50 8 C52 10 52 13 51 16 C54 12 59 8 63 10 C60 16 56 19 51 19 C48 19 45 18 44 15 Z" fill="#70b8e8" stroke="#34688f" stroke-width=".8"/><path d="M52 21 C50 25 54 28 51 32" fill="none" stroke="#a9dcf7" stroke-width="1" stroke-linecap="round" stroke-dasharray="2 3"/><circle cx="56" cy="14" r="1.2" fill="#d6f4ff"/></g>',
      '<g class="dshDecoFloat"><path d="M7 16 C7 10 12 7 17 7 C22 7 27 10 27 16 C27 18 24 19 17 19 C10 19 7 18 7 16 Z" fill="#f3b6da" stroke="#9a5f85" stroke-width=".8"/><path d="M11 19 C10 23 12 27 10 30 M16 20 C15 24 18 27 16 32 M21 20 C22 24 20 27 22 30 M25 19 C26 22 25 25 26 27" fill="none" stroke="#e79ac8" stroke-width="1.1" stroke-linecap="round" opacity=".85"/><circle cx="12" cy="14" r="1.1" fill="#fff2fa"/></g>',
      '<g fill="#7fce8a" stroke="#3f7d52" stroke-width=".7"><path d="M10 24 L13 15 L17 22 Z"/><path d="M19 17 L23 8 L27 15 Z"/><path d="M28 13 L32 5 L36 13 Z"/><path d="M38 15 L42 8 L46 17 Z"/><path d="M47 22 L51 15 L54 24 Z"/></g>',
      '<g class="dshDecoFloat"><path d="M26 23 L32 4 L38 23 Z" fill="#ffe08a" stroke="#aa7820" stroke-width=".8"/><path d="M29.6 21 C30.7 16 31.5 11.6 32 7.6 M33.4 19.6 C33.3 15.8 32.9 12.8 32.4 10" fill="none" stroke="#fff6cf" stroke-width="1" opacity=".9"/><ellipse cx="32" cy="23" rx="7.5" ry="2" fill="#ffd36a" opacity=".9"/><g class="dshDecoSpark" fill="#fff2b8">' + st(15, 15, 2.2, '#fff2b8') + st(49, 14, 2, '#ffe7a2') + '</g></g>',
      '<g class="dshDecoSway" style="transform-origin:51px 12px"><path d="M49 9 C57 13 57 27 51 45 C52 34 49 26 45 20 C48 22 51 19 49 9 Z" fill="#ff9b52" stroke="#a84624" stroke-width=".8"/><path d="M49 15 C53 22 53 31 51 40" fill="none" stroke="#ffe1a0" stroke-width="1.1"/><path d="M47 23 C50 28 50 34 49 39" fill="none" stroke="#e85b4a" stroke-width=".8" opacity=".8"/></g>',
    ]
    const maps = { cel: CEL, flo: FLO, wth: WTH, obj: OBJ, cre: CRE }
    const idx = EXTRA_DECOR_DEFS.indexOf(def)
    return W(maps[def.family][def.idx])
  }

  const AVATAR_DECOR_LIST = [
    { id: 'none', name: '无', icon: '○', desc: '不加头像装饰；只保留白光和头像本身。' },
    { id: 'crown', name: '王冠', icon: '♛', desc: '小皇冠戴在头像上沿，只碰外圈，不盖脸、不挡点击。' },
    { id: 'cloud', name: '云', icon: '☁', desc: '云团托在头像外圈/下沿，中间圆洞留空，不挡脸。' },
    
    { id: 'blackhole', name: '黑洞', icon: '◉', desc: '卡冈图雅黑洞 v6c：黑核只比头像大一小圈、不压脸，贴左不裁；横向扁平吸积盘（左冷蓝白/右暖金）加厚提亮做主角，只留一条从盘左端绕上再落回盘右端的后方弯折光弧，去掉独立顶环和底环；带细光子环、尘流、亮粒和轨道点。' },
    { id: 'tree', name: '小树', icon: '🌿', desc: '头像外圈下沿长出一棵小树，会随风轻摆、叶间光点轻颤；中间圆洞留空不挡脸。' },
    { id: 'flower', name: '小花', icon: '✿', desc: '头像外圈围着小花，会轻轻摇摆、花瓣呼吸开合；中间留空不挡脸。' },
    { id: 'stars', name: '星星', icon: '✦', desc: '几颗小星星沿头像外圈慢慢绕行、轮流闪动；不挡脸、不挡点击。' },
    { id: 'cat-ears', name: '猫耳', icon: '🐱', desc: '一对会轻抖的猫耳，外圈还有几根细胡须。' },
    { id: 'dog-ears', name: '垂耳狗', icon: '🐶', desc: '两只软垂狗耳 + 头顶小呆毛，会轻轻晃。' },
    { id: 'bunny-ears', name: '兔耳', icon: '🐰', desc: '两只长兔耳，粉粉内耳，左右错开轻摆。' },
    { id: 'bear-ears', name: '熊耳', icon: '🐻', desc: '圆熊耳 + 下沿小领结，憨憨的。' },
    { id: 'fox-ears', name: '狐耳', icon: '🦊', desc: '尖狐耳带白绒耳尖，边上两撮小绒毛。' },
    { id: 'deer-antlers', name: '鹿角', icon: '🦌', desc: '一对枝状小鹿角，角上挂嫩叶。' },
    { id: 'dragon-horns', name: '小龙角', icon: '🐉', desc: '青玉色弯弯小龙角，旁边一点星屑。' },
    { id: 'halo', name: '天使光环', icon: '😇', desc: '头顶金色柔光环，轻轻上下浮动。' },
    { id: 'wizard-hat', name: '巫师帽', icon: '🧙', desc: '紫尖帽 + 金边星星，帽尖会晃。' },
    { id: 'beret', name: '贝雷帽', icon: '🎨', desc: '珊瑚红贝雷帽，斜戴在头顶。' },
    { id: 'top-hat', name: '礼帽', icon: '🎩', desc: '深蓝礼帽配金缎带，绅士款。' },
    { id: 'straw-hat', name: '草帽', icon: '👒', desc: '宽檐草帽 + 红丝带，夏天气息。' },
    { id: 'party-hat', name: '派对帽', icon: '🥳', desc: '彩条尖顶派对帽 + 绒球，会晃晃。' },
    { id: 'winter-hat', name: '毛线帽', icon: '🧶', desc: '绒球毛线帽 + 护耳，暖呼呼。' },
    { id: 'scholar-cap', name: '学士帽', icon: '🎓', desc: '方顶学士帽 + 金流苏。' },
    { id: 'flower-crown', name: '花环', icon: '🌼', desc: '一圈小雏菊和绿叶，会轻轻呼吸开合。' },
    { id: 'laurel', name: '月桂冠', icon: '🌿', desc: '金色叶冠沿两侧围拢，叶片会轻轻摆。' },
    { id: 'headphones', name: '耳机', icon: '🎧', desc: '头戴耳机 + 飘起来的小音符。' },
    { id: 'glasses', name: '圆框眼镜', icon: '👓', desc: '细金圆框眼镜，镜片透明不挡脸。' },
    { id: 'sunglasses', name: '墨镜', icon: '🕶', desc: '推到头顶的酷墨镜，带一点镜面高光。' },
    { id: 'bow', name: '蝴蝶结', icon: '🎀', desc: '粉色大蝴蝶结，会轻轻摆。' },
    { id: 'antenna', name: '小天线', icon: '📡', desc: '两根发光触角，左右错开晃。' },
    { id: 'sprout', name: '小豆芽', icon: '🌱', desc: '头顶一株摇摆小豆芽，带露珠。' },
    { id: 'mushroom', name: '小蘑菇', icon: '🍄', desc: '红伞白点小蘑菇，长在左上角。' },
    { id: 'citrus', name: '小橘子', icon: '🍊', desc: '一片带叶小橘子挂饰，会轻晃。' },
    { id: 'planet', name: '小星球', icon: '🪐', desc: '带环小星球，环会慢慢转。' },
    { id: 'crescent', name: '月牙', icon: '🌙', desc: '弯月 + 小星点，安静地亮着。' },
    { id: 'snowflake', name: '雪花', icon: '❄', desc: '雪花与冰晶围边，慢慢旋。' },
    { id: 'flame', name: '小火焰', icon: '🔥', desc: '蓝金小火焰，一跳一跳。' },
    { id: 'ice-crown', name: '冰晶冠', icon: '🧊', desc: '冰蓝棱晶皇冠，会闪冷光。' },
    { id: 'clover', name: '四叶草', icon: '🍀', desc: '四叶草 + 小风线，转好运。' },
    { id: 'bubbles', name: '泡泡', icon: '🫧', desc: '透明泡泡沿外缘漂浮，会轻轻破又生。' },
    { id: 'music-notes', name: '音符', icon: '🎵', desc: '绕着头像转的小音符，慢慢飘。' },
    { id: 'scarf', name: '围巾', icon: '🧣', desc: '暖色围巾绕下沿，流苏会轻摆。' },
    { id: 'bowtie', name: '小领结', icon: '🎗', desc: '底部小领结 + 衬衫领，精神款。' },
    { id: 'butterfly', name: '蝴蝶', icon: '🦋', desc: '停在右上角扇翅的小蝴蝶。' },
    { id: 'bee', name: '小蜜蜂', icon: '🐝', desc: '绕着外圈飞的小蜜蜂，翅膀会抖。' },
    { id: 'rainbow', name: '彩虹', icon: '🌈', desc: '小彩虹拱在头像上方，两端有小云。' },
    { id: 'lantern', name: '小灯笼', icon: '🏮', desc: '暖光小灯笼挂在右上，带流苏。' },
    { id: 'umbrella', name: '小伞', icon: '☂', desc: '头顶小伞和两滴雨，会轻晃。' },
    { id: 'maple', name: '枫叶', icon: '🍁', desc: '两片秋叶在两侧轻摆。' },
  ]
  AVATAR_DECOR_LIST.push(...EXTRA_DECOR_DEFS.map((d) => ({ id: d.id, name: d.name, icon: d.icon, desc: d.desc })))
  const AVATAR_DECORS = {}
  const AVATAR_DECOR_ORDER = []
  function registerAvatarDecor(def) {
    if (!def || typeof def !== 'object' || typeof def.id !== 'string' || !def.id) return ''
    const id = def.id
    AVATAR_DECORS[id] = Object.assign({ name: id, icon: '✦', desc: '' }, def)
    if (AVATAR_DECOR_ORDER.indexOf(id) < 0) AVATAR_DECOR_ORDER.push(id)
    return id
  }
  AVATAR_DECOR_LIST.forEach(registerAvatarDecor)

  /* ── 小动物宠物（2026-12-22 12:55 透明贴纸版）：主池子 42 只表情包/抽象猫狗鼠等梗图，已逐张去掉背景/原字/方框，透明底、按主体比例保存（assets/pets/SOURCES-stickers.json）；+ 11 只经典表情 = 共 53 只 ──
   * 上一版 89 张整张表情包方块里抠不干净的（残字、糊、缺半只）不再挂出；old 素材仍在备份里，不删。
   * 分组：0 全部混养；1 猫猫梗图；2 狗狗/鼠鼠；3 搞怪抽象；4 经典表情。 */
  const MEME_PETS = [
    { id: "meme-01", name: "圣诞暗黑猫", kind: "cat", weird: true, file: "meme-01.png", overlay: "meme-01.png", ratio: 0.873, size: 46 },
    { id: "meme-03", name: "委屈小狗", kind: "dog", weird: true, file: "meme-03.png", overlay: "meme-03.png", ratio: 1.34, size: 46 },
    { id: "meme-04", name: "背带仓鼠", kind: "meme", weird: true, file: "meme-04.png", overlay: "meme-04.png", ratio: 0.889, size: 46 },
    { id: "meme-05", name: "歪头小奶猫", kind: "cat", weird: true, file: "meme-05.png", overlay: "meme-05.png", ratio: 0.524, size: 46 },
    { id: "meme-10", name: "番茄猫", kind: "cat", weird: true, file: "meme-10.png", overlay: "meme-10.png", ratio: 1.212, size: 46 },
    { id: "meme-11", name: "粉皮小猫", kind: "cat", weird: true, file: "meme-11.png", overlay: "meme-11.png", ratio: 1.024, size: 46 },
    { id: "meme-14", name: "汤姆猫", kind: "cat", weird: true, file: "meme-14.png", overlay: "meme-14.png", ratio: 0.675, size: 46 },
    { id: "meme-19", name: "红耳白鼠", kind: "meme", weird: true, file: "meme-19.png", overlay: "meme-19.png", ratio: 0.817, size: 46 },
    { id: "meme-20", name: "杰瑞鼠", kind: "meme", weird: true, file: "meme-20.png", overlay: "meme-20.png", ratio: 0.968, size: 46 },
    { id: "meme-21", name: "尖叫花栗鼠", kind: "meme", weird: true, file: "meme-21.png", overlay: "meme-21.png", ratio: 1.125, size: 46 },
    { id: "meme-22", name: "杰瑞生气", kind: "meme", weird: true, file: "meme-22.png", overlay: "meme-22.png", ratio: 0.873, size: 46 },
    { id: "meme-23", name: "飞天猫番茄", kind: "cat", weird: true, file: "meme-23.png", overlay: "meme-23.png", ratio: 1.223, size: 46 },
    { id: "meme-25", name: "眼镜土拨鼠", kind: "meme", weird: true, file: "meme-25.png", overlay: "meme-25.png", ratio: 1.355, size: 46 },
    { id: "meme-28", name: "热狗猫", kind: "cat", weird: true, file: "meme-28.png", overlay: "meme-28.png", ratio: 0.873, size: 46 },
    { id: "meme-31", name: "食蚁兽", kind: "meme", weird: true, file: "meme-31.png", overlay: "meme-31.png", ratio: 0.944, size: 46 },
    { id: "meme-32", name: "尖叫白团", kind: "meme", weird: true, file: "meme-32.png", overlay: "meme-32.png", ratio: 1.059, size: 46 },
    { id: "meme-33", name: "抬爪松鼠", kind: "meme", weird: true, file: "meme-33.png", overlay: "meme-33.png", ratio: 0.881, size: 46 },
    { id: "meme-34", name: "顶猫猫", kind: "cat", weird: true, file: "meme-34.png", overlay: "meme-34.png", ratio: 1.068, size: 46 },
    { id: "meme-35", name: "眼镜灰猫", kind: "cat", weird: true, file: "meme-35.png", overlay: "meme-35.png", ratio: 0.683, size: 46 },
    { id: "meme-38", name: "蛋黄小蛇", kind: "meme", weird: true, file: "meme-38.png", overlay: "meme-38.png", ratio: 1.909, size: 46 },
    { id: "meme-39", name: "站立土拨鼠", kind: "meme", weird: true, file: "meme-39.png", overlay: "meme-39.png", ratio: 0.635, size: 46 },
    { id: "meme-40", name: "圣诞白猫", kind: "cat", weird: true, file: "meme-40.png", overlay: "meme-40.png", ratio: 1.024, size: 46 },
    { id: "meme-44", name: "黄色小鼠", kind: "meme", weird: true, file: "meme-44.png", overlay: "meme-44.png", ratio: 1.465, size: 46 },
    { id: "meme-48", name: "蓝帽猫猫", kind: "cat", weird: true, file: "meme-48.png", overlay: "meme-48.png", ratio: 0.984, size: 46 },
    { id: "meme-49", name: "捂脸橘猫", kind: "cat", weird: true, file: "meme-49.png", overlay: "meme-49.png", ratio: 0.778, size: 46 },
    { id: "meme-52", name: "橘猫招手", kind: "cat", weird: true, file: "meme-52.png", overlay: "meme-52.png", ratio: 0.968, size: 46 },
    { id: "meme-54", name: "抬头白橘猫", kind: "cat", weird: true, file: "meme-54.png", overlay: "meme-54.png", ratio: 0.849, size: 46 },
    { id: "meme-55", name: "草帽猫猫", kind: "cat", weird: true, file: "meme-55.png", overlay: "meme-55.png", ratio: 1.178, size: 46 },
    { id: "meme-58", name: "伸手猫猫", kind: "cat", weird: true, file: "meme-58.png", overlay: "meme-58.png", ratio: 0.968, size: 46 },
    { id: "meme-60", name: "白色团子", kind: "cat", weird: true, file: "meme-60.png", overlay: "meme-60.png", ratio: 3.231, size: 46 },
    { id: "meme-61", name: "张嘴橘猫", kind: "cat", weird: true, file: "meme-61.png", overlay: "meme-61.png", ratio: 1.041, size: 46 },
    { id: "meme-62", name: "黄豆大笑", kind: "meme", weird: true, file: "meme-62.png", overlay: "meme-62.png", ratio: 1.2, size: 46 },
    { id: "meme-65", name: "哆啦A梦", kind: "meme", weird: true, file: "meme-65.png", overlay: "meme-65.png", ratio: 1.286, size: 46 },
    { id: "meme-75", name: "粉色抱抱怪", kind: "meme", weird: true, file: "meme-75.png", overlay: "meme-75.png", ratio: 0.817, size: 46 },
    { id: "meme-77", name: "Loopy站立", kind: "meme", weird: true, file: "meme-77.png", overlay: "meme-77.png", ratio: 0.452, size: 46 },
    { id: "meme-79", name: "Loopy大脸", kind: "meme", weird: true, file: "meme-79.png", overlay: "meme-79.png", ratio: 0.944, size: 46 },
    { id: "meme-80", name: "Loopy戴花", kind: "meme", weird: true, file: "meme-80.png", overlay: "meme-80.png", ratio: 0.698, size: 46 },
    { id: "meme-82", name: "粉团比心", kind: "meme", weird: true, file: "meme-82.png", overlay: "meme-82.png", ratio: 1.059, size: 46 },
    { id: "meme-85", name: "小熊抱心", kind: "meme", weird: true, file: "meme-85.png", overlay: "meme-85.png", ratio: 0.857, size: 46 },
    { id: "meme-87", name: "绿衣小狗", kind: "dog", weird: true, file: "meme-87.png", overlay: "meme-87.png", ratio: 1.189, size: 46 },
    { id: "meme-89", name: "忍者胖蛙", kind: "meme", weird: true, file: "meme-89.png", overlay: "meme-89.png", ratio: 0.921, size: 46 },
    { id: "online-banana", name: "香蕉猫", kind: "cat", weird: true, file: "online-banana.png", overlay: "online-banana.png", ratio: 0.667, size: 46 },
    { id: "online-maodie", name: "耄耋猫", kind: "cat", weird: true, file: "online-maodie.png", overlay: "online-maodie.png", ratio: 1.105, size: 46 },
    { id: "online-hakimi", name: "哈基米", kind: "cat", weird: true, file: "online-hakimi.png", overlay: "online-hakimi.png", ratio: 0.992, size: 46 },
    { id: "online-pepe", name: "悲伤蛙", kind: "meme", weird: true, file: "online-pepe.png", overlay: "online-pepe.png", ratio: 1.077, size: 46 },
    { id: "online-rabbit", name: "线条兔兔", kind: "meme", weird: true, file: "online-rabbit.png", overlay: "online-rabbit.png", ratio: 0.889, size: 46 },
    { id: "online-tongue-pup", name: "吐舌小狗", kind: "dog", weird: true, file: "online-tongue-pup.png", overlay: "online-tongue-pup.png", ratio: 1.024, size: 46 },
    { id: "online-tabby", name: "狸花盯", kind: "cat", weird: true, file: "online-tabby.png", overlay: "online-tabby.png", ratio: 1.024, size: 46 },
    { id: "online-funny-cat", name: "滑稽橘白", kind: "cat", weird: true, file: "online-funny-cat.png", overlay: "online-funny-cat.png", ratio: 1.024, size: 46 },
    { id: "online-capybara", name: "卡皮巴拉", kind: "meme", weird: true, file: "online-capybara.png", overlay: "online-capybara.png", ratio: 1.167, size: 46 },
    { id: "online-thumb-cat", name: "点赞猫", kind: "cat", weird: true, file: "online-thumb-cat.png", overlay: "online-thumb-cat.png", ratio: 1.167, size: 46 },
  ]
  const REAL_PETS = MEME_PETS
  const ORIGINAL_PETS = MEME_PETS
  const LEGACY_PETS = [
    { id: 'grumpy-cat', name: '不爽猫', kind: 'cat', weird: true, file: 'grumpy-cat.png', overlay: 'grumpy-cat.png', size: 54 },
    { id: 'doge', name: 'Doge', kind: 'dog', file: 'doge.png', overlay: 'doge.png', size: 44 },
    { id: 'crying-cat', name: '哭哭猫', kind: 'cat', weird: true, file: 'crying-cat.png', overlay: 'crying-cat.png', size: 48 },
    { id: 'cheems', name: 'Cheems', kind: 'dog', weird: true, file: 'cheems.png', overlay: 'cheems.png', size: 50 },
    { id: 'polite-cat', name: '礼貌猫', kind: 'cat', weird: true, file: 'polite-cat.png', overlay: 'polite-cat.png', size: 42 },
    { id: 'sad-hamster', name: '委屈仓鼠', kind: 'hamster', weird: true, file: 'sad-hamster.png', overlay: 'sad-hamster.png', size: 46 },
    { id: 'persian-cat', name: '波斯猫', kind: 'cat', file: 'persian-cat.png', overlay: 'persian-cat.png', size: 54 },
    { id: 'surprised-koala', name: '惊讶考拉', kind: 'koala', weird: true, file: 'surprised-koala.png', overlay: 'surprised-koala.png', size: 44 },
    { id: 'nyan-cat', name: '彩虹猫', kind: 'cat', file: 'nyan-cat.png', overlay: 'nyan-cat.png', size: 52 },
    { id: 'swole-doge', name: '肌肉Doge', kind: 'dog', weird: true, file: 'real-swole-doge.png', overlay: 'real-swole-doge.png', ratio: 0.86, size: 54 },
    { id: 'big-chungus', name: 'Big Chungus', kind: 'rabbit', weird: true, file: 'real-big-chungus.png', overlay: 'real-big-chungus.png', ratio: 0.64, size: 50 },
  ]
  
  /* 宠物创意装扮挂件（2026-12-22 v0.9.5）：纯内联 SVG 挂在宠物 actor 头上，不依赖外部图片；随机佩戴，个别热门款固定挂件。 */
  const PET_ACCESSORY_NAMES = { crown:'小皇冠', cape:'小披风', sunglasses:'墨镜', sleepcap:'睡帽', partyhat:'派对帽', halo:'天使光环', wreath:'花环', scarf:'围巾', detectivehat:'侦探帽', wings:'小翅膀', santahat:'圣诞帽', hardhat:'安全帽', chefhat:'厨师帽', wizardhat:'巫师帽', bow:'蝴蝶结', roundglasses:'圆眼镜', headphones:'耳机', eyemask:'英雄眼罩', medal:'金牌', antenna:'小天线', sweatdrop:'汗滴', frogband:'青蛙头箍', melonhat:'瓜皮帽', ahoge:'呆毛', horn:'恶魔角', cap:'鸭舌帽', kasa:'斗笠', bowtie:'领结', chain:'墨镜链' }
  const PET_ACCESSORY_SVGS = {
    crown: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M10 22 L8 10 L15 15 L20 7 L25 15 L32 10 L30 22 Z" fill="#ffd35c" stroke="#b0741d" stroke-width="1" stroke-linejoin="round"/><rect x="9.5" y="20.5" width="21" height="3" rx="1.4" fill="#ffe08a" stroke="#b0741d" stroke-width=".8"/><circle cx="20" cy="8" r="1.7" fill="#fff8d8"/><circle cx="15" cy="22" r="1.1" fill="#ff8fb0"/><circle cx="20" cy="22" r="1.2" fill="#8fd8ff"/><circle cx="25" cy="22" r="1.1" fill="#ff8fb0"/></svg>',
    cape: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M13 13 C10 19 10 28 13 34 L20 31 L27 34 C30 28 30 19 27 13 Z" fill="#e25555" stroke="#a83232" stroke-width="1" stroke-linejoin="round"/><circle cx="20" cy="15.5" r="1.8" fill="#ffe08a"/><path d="M14 22 C17 24 23 24 26 22" stroke="#f28a8a" stroke-width="1" fill="none"/></svg>',
    sunglasses: '<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="6" y="15" width="12" height="8.5" rx="3" fill="#1c2230"/><rect x="22" y="15" width="12" height="8.5" rx="3" fill="#1c2230"/><path d="M18 18 h4" stroke="#1c2230" stroke-width="2"/><path d="M8.5 17.5 l3.5 -1.6 M24.5 17.5 l3.5 -1.6" stroke="#6b7690" stroke-width="1.1" stroke-linecap="round"/></svg>',
    sleepcap: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M12 22 C12 14 18 9 24 10 C29 11 31 15 30 19 C28 17 24 16 20 18 C16 20 14 22 12 22 Z" fill="#9ec7f0" stroke="#6a97c4" stroke-width="1" stroke-linejoin="round"/><circle cx="29" cy="11.5" r="2.4" fill="#e8f2fc" stroke="#6a97c4" stroke-width=".8"/><path d="M15 19 C18 17 23 17 26 19" stroke="#e8f2fc" stroke-width="1" fill="none"/></svg>',
    partyhat: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 7 L13 28 L27 28 Z" fill="#ff8fb0" stroke="#d96488" stroke-width="1" stroke-linejoin="round"/><path d="M16 18 h8 M14.5 23 h11" stroke="#fff" stroke-width="1.4" opacity=".8"/><circle cx="20" cy="5.5" r="2.2" fill="#ffe08a"/><circle cx="17" cy="14" r=".9" fill="#fff"/><circle cx="23.5" cy="21" r=".9" fill="#fff"/></svg>',
    halo: '<svg viewBox="0 0 40 40" aria-hidden="true"><ellipse cx="20" cy="9" rx="9" ry="3" fill="none" stroke="#ffe98a" stroke-width="2.2"/><ellipse cx="20" cy="9" rx="5.5" ry="1.6" fill="none" stroke="#fff6cf" stroke-width="1"/></svg>',
    wreath: '<svg viewBox="0 0 40 40" aria-hidden="true"><g fill="#7cc47f"><circle cx="10" cy="16" r="3"/><circle cx="15" cy="10" r="3.2"/><circle cx="25" cy="10" r="3.2"/><circle cx="30" cy="16" r="3"/></g><g fill="#ff9fc8"><circle cx="12.5" cy="12.5" r="1.8"/><circle cx="27.5" cy="12.5" r="1.8"/><circle cx="20" cy="9" r="1.8"/></g></svg>',
    scarf: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M9 19 C13 16.5 27 16.5 31 19 L31 24.5 C27 22 13 22 9 24.5 Z" fill="#e86a6a"/><path d="M25.5 23.5 L28.5 33 L23.5 32 L21.5 24.5 Z" fill="#d45555"/><path d="M12 20.5 h16" stroke="#f6b0b0" stroke-width="1.2" opacity=".8"/></svg>',
    detectivehat: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M9 18 C10 12 16 9 20 9 C24 9 30 12 31 18 Z" fill="#5a4632" stroke="#3d2f20" stroke-width="1" stroke-linejoin="round"/><rect x="6" y="17" width="28" height="3" rx="1.5" fill="#4a3826"/><path d="M20 9 v9" stroke="#3d2f20" stroke-width="1"/><circle cx="16" cy="14" r=".9" fill="#8a7157"/><circle cx="24" cy="14" r=".9" fill="#8a7157"/></svg>',
    wings: '<svg viewBox="0 0 40 40" aria-hidden="true"><g fill="#f2f6ff" stroke="#c6d4ee" stroke-width=".8" stroke-linejoin="round"><path d="M11 20 C5 17 4 11 7 8 C10 11 13 13 15 15 Z"/><path d="M29 20 C35 17 36 11 33 8 C30 11 27 13 25 15 Z"/></g><path d="M9 16 l3 2 M31 16 l-3 2" stroke="#c6d4ee" stroke-width=".8" stroke-linecap="round"/></svg>',
    santahat: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M11 21 C12 12 19 7 27 8 C30 8.5 31 11 30 13 C26 11 19 13 15 21 Z" fill="#e23b3b" stroke="#a82222" stroke-width="1" stroke-linejoin="round"/><circle cx="29.5" cy="9" r="2.6" fill="#fff" stroke="#dfe6f2" stroke-width=".8"/><rect x="9" y="19.5" width="14" height="4" rx="2" fill="#fff" stroke="#dfe6f2" stroke-width=".8"/></svg>',
    hardhat: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M10 20 C10 13 15 9 20 9 C25 9 30 13 30 20 Z" fill="#ffcf3d" stroke="#c8941a" stroke-width="1" stroke-linejoin="round"/><rect x="6" y="19" width="28" height="3.4" rx="1.7" fill="#f2b92e" stroke="#c8941a" stroke-width=".8"/><path d="M20 9 v10" stroke="#c8941a" stroke-width="1.2"/></svg>',
    chefhat: '<svg viewBox="0 0 40 40" aria-hidden="true"><g fill="#fff" stroke="#c9d2e2" stroke-width=".9"><circle cx="13" cy="13" r="4.6"/><circle cx="20" cy="10.5" r="5.2"/><circle cx="27" cy="13" r="4.6"/><path d="M13 14 h14 v9 h-14 Z"/></g><path d="M14 18 h12" stroke="#c9d2e2" stroke-width=".8"/></svg>',
    wizardhat: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 5 L13 24 L27 24 Z" fill="#7a5cc9" stroke="#4c358f" stroke-width="1" stroke-linejoin="round"/><ellipse cx="20" cy="24" rx="10" ry="2.4" fill="#5f449f" stroke="#4c358f" stroke-width=".9"/><circle cx="20" cy="13" r="1.2" fill="#ffe98a"/><circle cx="16.5" cy="19" r=".9" fill="#ffe98a"/><circle cx="23.5" cy="18" r=".9" fill="#ffe98a"/></svg>',
    bow: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 16 L11 10 L11 22 Z" fill="#ff6f91" stroke="#d9486c" stroke-width="1" stroke-linejoin="round"/><path d="M20 16 L29 10 L29 22 Z" fill="#ff6f91" stroke="#d9486c" stroke-width="1" stroke-linejoin="round"/><circle cx="20" cy="16" r="2.6" fill="#e8486f"/></svg>',
    roundglasses: '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="13" cy="18" r="6" fill="none" stroke="#3a2f22" stroke-width="1.6"/><circle cx="27" cy="18" r="6" fill="none" stroke="#3a2f22" stroke-width="1.6"/><path d="M19 18 h2" stroke="#3a2f22" stroke-width="1.6"/><circle cx="11.5" cy="16.5" r="1.4" fill="#fff" opacity=".7"/></svg>',
    headphones: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M9 22 C9 12 14 8 20 8 C26 8 31 12 31 22" fill="none" stroke="#3a4258" stroke-width="2.4"/><rect x="7" y="19" width="5.5" height="9" rx="2.4" fill="#5a6480"/><rect x="27.5" y="19" width="5.5" height="9" rx="2.4" fill="#5a6480"/></svg>',
    eyemask: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M7 15 C11 13 15 13 20 15 C25 13 29 13 33 15 L33 21 C29 19 25 19 20 21 C15 19 11 19 7 21 Z" fill="#1c2230"/><circle cx="13" cy="18" r="1.4" fill="#8fc6ff"/><circle cx="27" cy="18" r="1.4" fill="#8fc6ff"/></svg>',
    medal: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M15 6 L20 16 L25 6 Z" fill="#5a8fd9"/><circle cx="20" cy="22" r="6" fill="#ffd35c" stroke="#c8941a" stroke-width="1"/><circle cx="20" cy="22" r="3.2" fill="#ffe9a8"/><path d="M17.5 22 h5 M20 19.5 v5" stroke="#c8941a" stroke-width=".8"/></svg>',
    antenna: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M15 16 C14 11 12 9 10 7 M25 16 C26 11 28 9 30 7" stroke="#5a6480" stroke-width="1.4" fill="none"/><circle cx="10" cy="6.5" r="2" fill="#ff8fb0"/><circle cx="30" cy="6.5" r="2" fill="#8fd8ff"/><path d="M13 16 h14" stroke="#5a6480" stroke-width="1.4"/></svg>',
    sweatdrop: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M30 8 C33 13 34 16 34 18.5 a4 4 0 0 1 -8 0 C26 16 27 13 30 8 Z" fill="#8fd0ff" stroke="#5aa8d9" stroke-width="1"/><ellipse cx="28.5" cy="18" r="1.2" fill="#fff" opacity=".7"/></svg>',
    frogband: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M9 18 C13 15 27 15 31 18" fill="none" stroke="#5aa86a" stroke-width="2"/><circle cx="12" cy="13" r="4" fill="#7cc47f" stroke="#4e9a5e" stroke-width="1"/><circle cx="28" cy="13" r="4" fill="#7cc47f" stroke="#4e9a5e" stroke-width="1"/><circle cx="12" cy="12.5" r="1.3" fill="#1c2230"/><circle cx="28" cy="12.5" r="1.3" fill="#1c2230"/></svg>',
    melonhat: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M11 22 C11 13 16 9 20 9 C24 9 29 13 29 22 Z" fill="#b3402f" stroke="#7e2a1e" stroke-width="1" stroke-linejoin="round"/><rect x="10" y="20.5" width="20" height="3" rx="1.4" fill="#8f3123" stroke="#7e2a1e" stroke-width=".8"/><circle cx="20" cy="8.4" r="1.7" fill="#ffd9c8" stroke="#7e2a1e" stroke-width=".7"/></svg>',
    ahoge: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 13 C18 8 21 4 25 4 C27.2 4 28.4 5.6 27.6 7.4" fill="none" stroke="#4a3527" stroke-width="1.7" stroke-linecap="round"/><circle cx="20" cy="13.5" r="1.6" fill="#4a3527"/></svg>',
    horn: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M13 17 C10 14 10 9.5 13 7 C15.2 10 15.2 14 15 17 Z" fill="#5a3a2a" stroke="#3a2418" stroke-width="1" stroke-linejoin="round"/><path d="M27 17 C30 14 30 9.5 27 7 C24.8 10 24.8 14 25 17 Z" fill="#5a3a2a" stroke="#3a2418" stroke-width="1" stroke-linejoin="round"/></svg>',
    cap: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M12 20 C12 12 17 9 20 9 C23 9 28 12 28 20 Z" fill="#3a6ea5" stroke="#274c72" stroke-width="1" stroke-linejoin="round"/><path d="M12 19.5 L4 21.6 L12 23.2 Z" fill="#274c72" stroke="#1c3754" stroke-width=".7" stroke-linejoin="round"/><circle cx="20" cy="8.6" r="1.5" fill="#bcd6ee" stroke="#274c72" stroke-width=".7"/></svg>',
    kasa: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M8 22 C12 13 16 9 20 9 C24 9 28 13 32 22 Z" fill="#d9b878" stroke="#a8863f" stroke-width="1" stroke-linejoin="round"/><rect x="12" y="18.6" width="16" height="2.8" rx="1.2" fill="#a8863f" stroke="#86672c" stroke-width=".7"/><circle cx="20" cy="8.4" r="1.5" fill="#f2ddaa" stroke="#a8863f" stroke-width=".7"/></svg>',
    bowtie: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 15.5 L10 10.5 L10 21.5 Z" fill="#ff5d7a" stroke="#d93f5c" stroke-width="1" stroke-linejoin="round"/><path d="M20 15.5 L30 10.5 L30 21.5 Z" fill="#ff5d7a" stroke="#d93f5c" stroke-width="1" stroke-linejoin="round"/><circle cx="20" cy="15.5" r="2.5" fill="#e84563" stroke="#d93f5c" stroke-width=".8"/></svg>',
    chain: '<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="6" y="15" width="12" height="8.5" rx="3" fill="#1c2230"/><rect x="22" y="15" width="12" height="8.5" rx="3" fill="#1c2230"/><path d="M18 18 h4" stroke="#1c2230" stroke-width="2"/><path d="M11 21.5 C10 26 12 30 15 32 M29 21.5 C30 26 28 30 25 32" fill="none" stroke="#c9a86a" stroke-width="1.1" stroke-linecap="round"/></svg>',
  }
  const PET_ACC_FIXED = { 'online-banana':'partyhat', 'online-maodie':'halo', 'online-hakimi':'wreath', doge:'sunglasses', cheems:'scarf', 'nyan-cat':'wings', 'online-pepe':'sweatdrop', 'online-rabbit':'bow' }
  function petAccessorySvg(id) { return PET_ACCESSORY_SVGS[id] || '' }
  function listPetAccessories() { return Object.keys(PET_ACCESSORY_SVGS).map((k) => ({ id: k, name: PET_ACCESSORY_NAMES[k] || k })) }

  const PET_GROUP_NAMES = ['全部混养', '猫猫梗图', '狗狗/鼠鼠', '搞怪抽象', '经典表情']
  const PET_GROUPS = []
  const clonePets = (arr) => arr.map((p) => Object.assign({}, p))
  PET_GROUPS.push(clonePets(MEME_PETS.concat(LEGACY_PETS)))
  PET_GROUPS.push(clonePets(MEME_PETS.filter((p) => p.kind === 'cat').concat(LEGACY_PETS.filter((p) => p.kind === 'cat'))))
  PET_GROUPS.push(clonePets(MEME_PETS.filter((p) => p.kind !== 'cat').concat(LEGACY_PETS.filter((p) => p.kind !== 'cat'))))
  PET_GROUPS.push(clonePets(MEME_PETS.concat(LEGACY_PETS.filter((p) => p.weird))))
  PET_GROUPS.push(clonePets(LEGACY_PETS))

    const MAX_PET_COUNT = 15
  const PET_ACTION_LIST = [
    { id: 'run', name: '小跑', kind: 'window' },
    { id: 'dash', name: '冲刺', kind: 'window' },
    { id: 'hop', name: '连跳', kind: 'window' },
    { id: 'leap', name: '扑跳', kind: 'window' },
    { id: 'bounce', name: '原地弹', kind: 'window' },
    { id: 'sway', name: '左右摇', kind: 'window' },
    { id: 'march', name: '踏步', kind: 'window' },
    { id: 'tiptoe', name: '踮脚走', kind: 'window' },
    { id: 'sneak', name: '潜行', kind: 'window' },
    { id: 'crawl', name: '爬行', kind: 'window' },
    { id: 'moonwalk', name: '太空步', kind: 'window' },
    { id: 'slide', name: '滑步', kind: 'window' },
    { id: 'glide', name: '飘移', kind: 'window' },
    { id: 'float', name: '悬浮', kind: 'window' },
    { id: 'spin', name: '转圈', kind: 'window' },
    { id: 'twirl', name: '跳起转圈', kind: 'window' },
    { id: 'roll', name: '侧滚翻', kind: 'window' },
    { id: 'backflip', name: '后空翻', kind: 'window' },
    { id: 'tumble', name: '翻滚', kind: 'window' },
    { id: 'circle', name: '绕圈', kind: 'window' },
    { id: 'chase', name: '追尾巴', kind: 'window' },
    { id: 'billiard', name: '台球弹', kind: 'window' },
    { id: 'screenBounce', name: '屏幕弹跳', kind: 'window' },
    { id: 'diagonal', name: '斜穿', kind: 'window' },
    { id: 'updown', name: '上下巡逻', kind: 'window' },
    { id: 'wave', name: '摇摆招手', kind: 'window' },
    { id: 'lookAround', name: '左顾右盼', kind: 'window' },
    { id: 'peekaboo', name: '躲猫猫', kind: 'window' },
    { id: 'nod', name: '点头', kind: 'window' },
    { id: 'bow', name: '鞠躬', kind: 'window' },
    { id: 'stretch', name: '伸懒腰', kind: 'window' },
    { id: 'stretchTall', name: '拉长', kind: 'window' },
    { id: 'squashRound', name: '缩成团', kind: 'window' },
    { id: 'shake', name: '抖抖', kind: 'window' },
    { id: 'wobble', name: '晃悠悠', kind: 'window' },
    { id: 'hiccup', name: '打嗝', kind: 'window' },
    { id: 'blink', name: '眨眼', kind: 'window' },
    { id: 'cheer', name: '欢呼', kind: 'window' },
    { id: 'pounce', name: '蓄力扑', kind: 'window' },
    { id: 'doze', name: '打盹', kind: 'window' },
    { id: 'sleep', name: '睡觉', kind: 'window' },
    { id: 'climb', name: '爬边栏', kind: 'window' },
    { id: 'fall', name: '掉下来', kind: 'window' },
    { id: 'squash', name: '落地压扁', kind: 'window' },
    { id: 'bump', name: '撞一下', kind: 'window' },
    { id: 'poof', name: '烟散', kind: 'window' },
    { id: 'revive', name: '复活', kind: 'window' },
    { id: 'peek', name: '窗口探头', kind: 'window' },
    { id: 'combo', name: '挤屏探头', kind: 'window' },
    { id: 'screen-fullscreen', name: '整屏大脸靠近', kind: 'screen' },
    { id: 'screen-edge-top', name: '上边缘探头', kind: 'screen' },
    { id: 'screen-edge-bottom', name: '下边缘探头', kind: 'screen' },
    { id: 'screen-edge-left', name: '左边缘探头', kind: 'screen' },
    { id: 'screen-edge-right', name: '右边缘探头', kind: 'screen' },
    { id: 'screen-corner', name: '角落探头', kind: 'screen' },
    { id: 'screen-zoomies', name: '横穿屏幕', kind: 'screen' },
  ]
  function listPetActions() { return PET_ACTION_LIST.map((a) => Object.assign({}, a)) }
  function listPetGroups() {
    return PET_GROUPS.map((group) => group.map((p) => Object.assign({}, p)))
  }
  function petCount() {
    const seen = {}
    let n = 0
    for (const group of PET_GROUPS) for (const p of group) if (p && p.file && !seen[p.file]) { seen[p.file] = 1; n += 1 }
    return n
  }

  /* 头像装饰 SVG：统一 64×64，头像圆心在 (32,32)、半径 12；中间留洞/放外圈，不遮脸 */
  function avatarDecorSvg(kind) {
    const id = AVATAR_DECORS[kind] ? kind : 'none'
    const wrap = (inner) => '<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">' + inner + '</svg>'
    if (id === 'crown') {
      return '<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">'
        + '<defs><linearGradient id="dshCrownG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff5b8"/><stop offset=".48" stop-color="#ffd35c"/><stop offset="1" stop-color="#e29427"/></linearGradient></defs>'
        + '<g transform="translate(0,-2)" filter="drop-shadow(0 1px 2px rgba(45,26,6,.55))">'
        + '<path d="M18.5 20.6 L16 8.6 L24.5 13.6 L32 4.6 L39.5 13.6 L48 8.6 L45.5 20.6 Z" fill="url(#dshCrownG)" stroke="#b0741d" stroke-width="1" stroke-linejoin="round"/>'
        + '<rect x="18.2" y="19" width="27.6" height="4.1" rx="2" fill="#ffe08a" stroke="#b0741d" stroke-width=".9"/>'
        + '<circle cx="32" cy="5.2" r="2.1" fill="#fff8d8" stroke="#c68a2c" stroke-width=".7"/>'
        + '<circle cx="16.2" cy="8.8" r="1.5" fill="#ffe9a8"/><circle cx="47.8" cy="8.8" r="1.5" fill="#ffe9a8"/>'
        + '<circle cx="24.4" cy="21" r="1.25" fill="#ff8fb0"/><circle cx="32" cy="21" r="1.35" fill="#8fd8ff"/><circle cx="39.6" cy="21" r="1.25" fill="#ff8fb0"/>'
        + '</g></svg>'
    }
    if (id === 'cloud') {
      return '<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">'
        + '<defs><radialGradient id="dshCloudG" cx="45%" cy="38%" r="65%"><stop offset="0" stop-color="#ffffff"/><stop offset=".62" stop-color="#e7f2ff"/><stop offset="1" stop-color="#c9dcf6"/></radialGradient>'
        + '<mask id="dshCloudMask"><rect width="64" height="64" fill="#fff"/><circle cx="32" cy="32" r="12.8" fill="#000"/></mask></defs>'
        + '<g mask="url(#dshCloudMask)" opacity=".97" filter="drop-shadow(0 2px 3px rgba(24,38,72,.4))">'
        + '<g class="dshDecoCloudShift" fill="url(#dshCloudG)">'
        + '<circle cx="15" cy="28.5" r="6"/><circle cx="20.5" cy="24" r="5"/>'
        + '<circle cx="15.5" cy="44" r="7.2"/><circle cx="23.5" cy="48.5" r="7.8"/><circle cx="33" cy="50" r="7"/><circle cx="42.5" cy="47.8" r="7.8"/><circle cx="49.5" cy="41.5" r="6.2"/>'
        + '<circle cx="48.2" cy="25" r="5.4"/><circle cx="42.8" cy="20" r="4.2"/>'
        + '</g>'
        + '<path d="M11 41 C15 46 21 48.5 28 49.5" fill="none" stroke="rgba(255,255,255,.8)" stroke-width="1.2" stroke-linecap="round"/>'
        + '</g></svg>'
    }
if (id === 'blackhole') {
      // 卡冈图雅 v8（2026-12-23 0.10）：76×76 1:1；黑核 r15 对准头像（viewBox x=26，贴左不裁）；
      // 头像叠极浅径向暗影 + 吸积盘薄雾（同向缓缓飘过下半脸）；黑核球面明暗；上盘提亮；前盘半透明压过头像。
      return '<svg class="dshBhBackSvg" viewBox="0 0 76 76" width="76" height="76" aria-hidden="true">'
        + '<defs>'
        + '<radialGradient id="dshBhAura" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffd28e" stop-opacity=".46"/><stop offset=".36" stop-color="#e98f52" stop-opacity=".22"/><stop offset=".7" stop-color="#6f82c8" stop-opacity=".09"/><stop offset="1" stop-color="#0a1226" stop-opacity="0"/></radialGradient>'
        + '<radialGradient id="dshBhCoreG" cx="22%" cy="16%" r="72%"><stop offset="0" stop-color="#3b6b9f"/><stop offset=".12" stop-color="#1f426c"/><stop offset=".32" stop-color="#08172b"/><stop offset=".52" stop-color="#01050c"/><stop offset=".72" stop-color="#000206"/><stop offset=".9" stop-color="#000104"/><stop offset="1" stop-color="#000104"/></radialGradient>'
        + '<linearGradient id="dshBhCoreLightG" gradientUnits="userSpaceOnUse" x1="13" y1="26" x2="31" y2="43"><stop offset="0" stop-color="#a4d3ff" stop-opacity=".54"/><stop offset=".35" stop-color="#4f82bd" stop-opacity=".22"/><stop offset="1" stop-color="#0a1628" stop-opacity="0"/></linearGradient>'
        + '<linearGradient id="dshBhCoreShadowG" gradientUnits="userSpaceOnUse" x1="23" y1="33" x2="41" y2="52"><stop offset="0" stop-color="#000000" stop-opacity="0"/><stop offset=".58" stop-color="#000000" stop-opacity=".18"/><stop offset="1" stop-color="#000000" stop-opacity=".72"/></linearGradient>'
        + '<linearGradient id="dshBhDiskG" gradientUnits="userSpaceOnUse" x1="1" y1="41" x2="72" y2="41"><stop offset="0" stop-color="#8fc6ff" stop-opacity="0"/><stop offset=".05" stop-color="#c4e6ff" stop-opacity=".6"/><stop offset=".15" stop-color="#ffffff" stop-opacity="1"/><stop offset=".34" stop-color="#fffaf0"/><stop offset=".55" stop-color="#ffe9bd"/><stop offset=".73" stop-color="#ffd08a"/><stop offset=".9" stop-color="#ffad5a" stop-opacity=".72"/><stop offset="1" stop-color="#ff9a42" stop-opacity="0"/></linearGradient>'
        + '<linearGradient id="dshBhFlowG" gradientUnits="userSpaceOnUse" x1="2" y1="0" x2="70" y2="0"><stop offset="0" stop-color="#9ed2ff" stop-opacity=".08"/><stop offset=".14" stop-color="#dff1ff" stop-opacity=".9"/><stop offset=".42" stop-color="#ffffff" stop-opacity=".98"/><stop offset=".62" stop-color="#fff0c8" stop-opacity=".95"/><stop offset=".84" stop-color="#ffd696" stop-opacity=".86"/><stop offset="1" stop-color="#ffb562" stop-opacity=".18"/></linearGradient>'
        + '<linearGradient id="dshBhArcG" gradientUnits="userSpaceOnUse" x1="3.5" y1="0" x2="48" y2="0"><stop offset="0" stop-color="#9fd4ff" stop-opacity=".2"/><stop offset=".2" stop-color="#f3f8ff" stop-opacity=".96"/><stop offset=".46" stop-color="#ffffff" stop-opacity="1"/><stop offset=".7" stop-color="#fff4d9" stop-opacity="1"/><stop offset="1" stop-color="#ffd28c" stop-opacity=".74"/></linearGradient>'
        + '<linearGradient id="dshBhPhotonG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c8ebff"/><stop offset=".3" stop-color="#ffffff"/><stop offset=".62" stop-color="#ffe7b4"/><stop offset="1" stop-color="#8ab4ff"/></linearGradient>'
        + '<radialGradient id="dshBhDotG" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#ffefc8"/><stop offset="1" stop-color="#ffac52" stop-opacity="0"/></radialGradient>'
        + '<linearGradient id="dshBhLensFrontG" gradientUnits="userSpaceOnUse" x1="8" y1="0" x2="47" y2="0"><stop offset="0" stop-color="#a5d4ff" stop-opacity="0"/><stop offset=".3" stop-color="#eaf5ff" stop-opacity=".55"/><stop offset=".55" stop-color="#fff4d9" stop-opacity=".72"/><stop offset=".8" stop-color="#ffcf88" stop-opacity=".5"/><stop offset="1" stop-color="#ff932f" stop-opacity="0"/></linearGradient>'
        + '<filter id="dshBhB1" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation=".7"/></filter>'
        + '<filter id="dshBhB2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2"/></filter>'
        + '<filter id="dshBhB3" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="3.1"/></filter>'
        + '</defs>'
        + '<g class="dshBhTilt">'
        + '<g class="dshBhBreath">'
        + '<ellipse class="dshBhAuraShift" cx="30" cy="39" rx="27" ry="25" fill="url(#dshBhAura)" opacity=".52"/>'
        + '<ellipse cx="35" cy="43" rx="35" ry="7.2" fill="#ffc475" opacity=".18" filter="url(#dshBhB3)"/>'
        + '<ellipse cx="26" cy="23.4" rx="21" ry="4.8" fill="#ffd9a0" opacity=".13" filter="url(#dshBhB3)"/>'
        + '</g>'
        + '<g class="dshBhLensBack" fill="none" stroke-linecap="round">'
        + '<path d="M4 42 C6 31.4 14.2 19 26 17.8 C37.8 19 46 31.4 48 42" stroke="#ffd698" stroke-width="4.8" opacity=".34" filter="url(#dshBhB3)"/>'
        + '<path d="M4.3 41.6 C6.4 30.8 14.5 18.6 26 17.4 C37.5 18.6 45.6 30.8 47.7 41.6" stroke="#fff4d6" stroke-width="2.1" opacity=".3" filter="url(#dshBhB2)"/>'
        + '<path d="M4.2 41.6 C6.2 31 14.4 18.6 26 17.4 C37.6 18.6 45.8 31 47.8 41.6" stroke="url(#dshBhArcG)" stroke-width="1.05" opacity="1"/>'
        + '<path d="M4.8 41.2 C7 31.8 14.8 20.2 26 19 C37.2 20.2 45 31.8 47.2 41.2" stroke="url(#dshBhArcG)" stroke-width=".5" opacity=".7"/>'
        + '<path d="M6.4 39.6 C8.8 31.4 15.8 21 26 19.8 C34.6 20 41 26.8 44.6 34" stroke="#fffdf5" stroke-width=".42" opacity=".8" filter="url(#dshBhB1)"/>'
        + '<path d="M7 37.8 C9.4 29.8 16.2 21.6 26 20.5" stroke="#ffffff" stroke-width=".34" opacity=".7"/>'
        + '<path class="dshBhArcFlow" d="M4.2 41.6 C6.2 31 14.4 18.6 26 17.4 C37.6 18.6 45.8 31 47.8 41.6" stroke="#ffffff" stroke-width=".44" stroke-dasharray=".8 1.8 2.6 3.2" opacity=".9"/>'
        + '<path class="dshBhArcFlow dshBhArcFlow2" d="M4.8 40.8 C7 31.6 14.8 19.8 26 18.6 C37.2 19.8 45 31.6 47.2 40.8" stroke="#ffe8bd" stroke-width=".32" stroke-dasharray=".55 1.4 1.8 2.6" opacity=".78"/>'
        + '<path class="dshBhArcFlow dshBhArcFlow3" d="M9.4 34.4 C11.4 28 17.4 22.2 26 21.6" stroke="#bfe4ff" stroke-width=".28" stroke-dasharray=".45 1.3 1.3 2.2" opacity=".66"/>'
        + '</g>'
        + '<g class="dshBhCore">'
        + '<circle cx="26" cy="38" r="15.9" fill="#000105" opacity=".62" filter="url(#dshBhB2)"/>'
        + '<circle cx="26" cy="38" r="15" fill="url(#dshBhCoreG)"/>'
        + '<circle cx="26" cy="38" r="15" fill="url(#dshBhCoreLightG)"/>'
        + '<circle cx="26" cy="38" r="15" fill="url(#dshBhCoreShadowG)"/>'
        + '<path d="M16.5 47.8 A14 14 0 0 0 36.2 48.4" fill="none" stroke="#ffc37a" stroke-width="1.5" opacity=".34" filter="url(#dshBhB1)"/>'
        + '<circle cx="26" cy="38" r="13.6" fill="none" stroke="#000104" stroke-width="2.6" opacity=".34" filter="url(#dshBhB1)"/>'
        + '<path d="M12.9 33.2 A14.2 14.2 0 0 1 21.2 24.8" fill="none" stroke="#b7dcff" stroke-width="1.25" opacity=".42" filter="url(#dshBhB1)"/>'
        + '<path d="M13.7 33.8 A14 14 0 0 1 20.9 25.8" fill="none" stroke="#f1f8ff" stroke-width=".48" opacity=".7"/>'
        + '<circle cx="26" cy="38" r="15.45" fill="none" stroke="#01030a" stroke-width="1.15" opacity=".96"/>'
        + '<circle cx="26" cy="38" r="17.35" fill="none" stroke="#ffd08a" stroke-width="3.2" opacity=".24" filter="url(#dshBhB1)"/>'
        + '<circle cx="26" cy="38" r="17.75" fill="none" stroke="#9cc9ff" stroke-width="1.6" opacity=".18" filter="url(#dshBhB2)"/>'
        + '<circle cx="26" cy="38" r="16.9" fill="none" stroke="url(#dshBhPhotonG)" stroke-width="1.18" opacity=".96"/>'
        + '<circle cx="26" cy="38" r="16.2" fill="none" stroke="#fff8e8" stroke-width=".38" opacity=".72"/>'
        + '<circle class="dshBhRingPulse" cx="26" cy="38" r="18.4" fill="none" stroke="url(#dshBhPhotonG)" stroke-width=".55" opacity=".6"/>'
        + '<circle class="dshBhPhotonDash" cx="26" cy="38" r="17.65" fill="none" stroke="#fff5dd" stroke-width=".36" stroke-dasharray="1.1 2.5 .6 1.8" opacity=".88"/>'
        + '<path d="M10.9 31.2 A17 17 0 0 1 26 21" fill="none" stroke="#f0f8ff" stroke-width=".86" opacity=".76"/>'
        + '<path d="M43.5 42.8 A17 17 0 0 1 36.8 54.5" fill="none" stroke="#ffcf8a" stroke-width=".62" opacity=".6"/>'
        + '</g>'
        + '<g class="dshBhWarpLens" fill="none" stroke-linecap="round">'
        + '<path d="M7.2 43.2 C16 36.2 24 34.8 36 34.8 C48 34.8 58 37 65 42.4" stroke="url(#dshBhLensFrontG)" stroke-width="1.1" opacity=".55"/>'
        + '<path d="M13 40.4 C20 38.8 27 38.2 36 38.2 C45 38.2 53 39.2 59 41" stroke="#eaf5ff" stroke-width=".42" opacity=".46"/>'
        + '</g>'
        + '<g transform="rotate(-5 36 41.5) translate(2 0) scale(.9 1)">'
        + '<ellipse cx="36" cy="41.5" rx="35.8" ry="6.7" fill="#ffc475" opacity=".2" filter="url(#dshBhB3)"/>'
        + '<ellipse cx="36" cy="41.5" rx="35.2" ry="5.25" fill="url(#dshBhDiskG)" opacity=".99"/>'
        + '<ellipse cx="36" cy="41.5" rx="34.4" ry="4.6" fill="none" stroke="url(#dshBhFlowG)" stroke-width=".48" opacity=".42" filter="url(#dshBhB1)"/>'
        + '<ellipse cx="36" cy="41.2" rx="30.2" ry="3.15" fill="none" stroke="url(#dshBhFlowG)" stroke-width=".58" opacity=".52" filter="url(#dshBhB1)"/>'
        + '<ellipse cx="36" cy="41" rx="26.2" ry="2.05" fill="#fff7e6" opacity=".62" filter="url(#dshBhB1)"/>'
        + '<ellipse cx="36" cy="41.2" rx="33.6" ry="4.9" fill="none" stroke="url(#dshBhFlowG)" stroke-width=".45" stroke-dasharray="14 4.5 8 6.5" opacity=".5"/>'
        + '<g class="dshBhFlow" fill="none" stroke-linecap="round">'
        + '<path d="M1.2 41.6 C9 35.1 21 32.6 36 32.6 C51 32.6 63 35.1 70.8 41.6" stroke="url(#dshBhFlowG)" stroke-width=".62" stroke-dasharray=".7 1.6 3.2 4.6" opacity=".9"/>'
        + '<path d="M1.2 42.1 C10 48.7 22 50.4 36 50.4 C50 50.4 62 48.7 70.8 42.1" stroke="url(#dshBhFlowG)" stroke-width=".6" stroke-dasharray=".8 1.7 2.8 4.2" opacity=".94"/>'
        + '<path d="M5.4 41.2 C14 36.8 24 35.1 36 35.1 C48 35.1 58 36.8 66.6 41.2" stroke="#ffffff" stroke-width=".4" stroke-dasharray=".55 1.4 2.2 3.2" opacity=".86"/>'
        + '<path d="M5.4 42.2 C14 46.4 24 47.8 36 47.8 C48 47.8 58 46.4 66.6 42.2" stroke="#ffe9c2" stroke-width=".42" stroke-dasharray=".6 1.5 2 3.1" opacity=".9"/>'
        + '<path d="M11 41 C20 38.2 52 38.2 61 41" stroke="#ffffff" stroke-width=".34" stroke-dasharray=".45 1.15 1.5 2.4" opacity=".8"/>'
        + '<path d="M13 43.4 C23 45.3 49 45.3 59 43.4" stroke="#ffd8a0" stroke-width=".33" stroke-dasharray=".45 1.2 1.3 2.5" opacity=".82"/>'
        + '<path d="M18 44.9 C27 46.5 45 46.5 54 44.9" stroke="#b9dcff" stroke-width=".3" stroke-dasharray=".4 1.4 1.1 2.2" opacity=".76"/>'
        + '<path d="M22 40.2 C29 39.2 43 39.2 50 40.2" stroke="#fff8e8" stroke-width=".29" stroke-dasharray=".37 1 1.3 2" opacity=".78"/>'
        + '</g>'
        + '<g class="dshBhOrbit" fill="#ffe8bf">'
        + '<g><circle r="1.15" fill="url(#dshBhDotG)"/><animateMotion dur="5.1s" repeatCount="indefinite" begin="-.3s" path="M36 41.5 m-33.4 0 a33.4 4.55 0 1 0 66.8 0 a33.4 4.55 0 1 0 -66.8 0"/></g>'
        + '<g><circle r=".68" fill="#ffd28c" opacity=".95"/><animateMotion dur="6.8s" repeatCount="indefinite" begin="-3.1s" path="M36 41.5 m-29.2 0 a29.2 3.85 0 1 0 58.4 0 a29.2 3.85 0 1 0 -58.4 0"/></g>'
        + '<g><circle r=".86" fill="#ffffff"/><animateMotion dur="3.8s" repeatCount="indefinite" begin="-.8s" path="M36 41.3 m-21.4 0 a21.4 2.55 0 1 1 42.8 0 a21.4 2.55 0 1 1 -42.8 0"/></g>'
        + '<g><circle r=".48" fill="#cfe7ff"/><animateMotion dur="4.6s" repeatCount="indefinite" begin="-1.7s" path="M36 41.5 m-25.2 0 a25.2 3.15 0 1 1 50.4 0 a25.2 3.15 0 1 1 -50.4 0"/></g>'
        + '<g><circle r=".58" fill="#fff4d6"/><animateMotion dur="7.8s" repeatCount="indefinite" begin="-5.2s" path="M36 41.5 m-31.2 0 a31.2 4.2 0 1 0 62.4 0 a31.2 4.2 0 1 0 -62.4 0"/></g>'
        + '<g><circle r=".42" fill="#ffd9a2"/><animateMotion dur="9.2s" repeatCount="indefinite" begin="-2.4s" path="M36 41.5 m-34.2 0 a34.2 4.85 0 1 1 68.4 0 a34.2 4.85 0 1 1 -68.4 0"/></g>'
        + '</g>'
        + '<g class="dshBhSparkles" fill="#fff6dc">'
        + '<circle cx="6.8" cy="40.9" r=".55" opacity=".72"/><circle cx="14.6" cy="38.4" r=".48" opacity=".86"/><circle cx="24.2" cy="43.6" r=".42" opacity=".7"/><circle cx="44.8" cy="39.2" r=".5" opacity=".84"/><circle cx="56.2" cy="43.1" r=".46" opacity=".72"/><circle cx="64.8" cy="41.4" r=".54" opacity=".64"/>'
        + '</g>'
        + '</g>'
        + '<g class="dshBhInfall" fill="none" stroke-linecap="round">'
        + '<path d="M1.8 20 C8.4 25.2 16.2 31.4 22.3 36.2" stroke="#9cc8ff" stroke-width=".45" stroke-dasharray=".6 1.8 1.2 2.8" opacity=".56"/>'
        + '<path d="M71.4 18.6 C62.4 25 51.8 31.4 40.2 36.8" stroke="#ffcf8e" stroke-width=".46" stroke-dasharray=".65 1.9 1.5 3" opacity=".54"/>'
        + '<path d="M2.4 58.4 C10.8 52.4 18.2 46.2 23.2 42.2" stroke="#ffd9a8" stroke-width=".4" stroke-dasharray=".55 2 1.1 2.9" opacity=".5"/>'
        + '<path d="M61.2 60.2 C52.4 54.6 42.6 48.4 35.6 44.2" stroke="#bcdcff" stroke-width=".38" stroke-dasharray=".5 1.9 1 2.7" opacity=".46"/>'
        + '<path d="M14 12.2 C15.2 18.4 18.2 26 22.6 32.8" stroke="#fff0d2" stroke-width=".32" stroke-dasharray=".4 1.6 .9 2.2" opacity=".5"/>'
        + '<path d="M49 12.4 C41.8 18.2 34.6 25.2 29.8 32.6" stroke="#ffe0b2" stroke-width=".32" stroke-dasharray=".4 1.55 .85 2.3" opacity=".46"/>'
        + '</g>'
        + '<g class="dshBhDust">'
        + '<circle cx="68.2" cy="23" r=".72" fill="#fff2d2" opacity=".86"/><circle cx="72" cy="47.6" r=".54" fill="#ffe2b0" opacity=".74"/>'
        + '<circle cx="6.4" cy="29.2" r=".56" fill="#cfe4ff" opacity=".7"/><circle cx="11.8" cy="54" r=".5" fill="#fff3d6" opacity=".7"/>'
        + '<circle cx="58.2" cy="61.6" r=".46" fill="#ffe4b2" opacity=".62"/><circle cx="3.2" cy="14.8" r=".5" fill="#d9ebff" opacity=".62"/>'
        + '<circle cx="68.8" cy="63.4" r=".38" fill="#ffd69a" opacity=".56"/><circle cx="47.8" cy="6.4" r=".44" fill="#fff1cd" opacity=".66"/>'
        + '</g>'
        + '</g>'
        + '</svg>'
        + '<svg class="dshBhFrontSvg" viewBox="0 0 76 76" aria-hidden="true">'
        + '<defs>'
        + '<linearGradient id="dshBhFrontFade" gradientUnits="userSpaceOnUse" x1="0" y1="40.8" x2="0" y2="46.2"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="1"/></linearGradient>'
        + '<mask id="dshBhFrontMask"><rect x="0" y="0" width="76" height="56" fill="url(#dshBhFrontFade)"/></mask>'
        + '<clipPath id="dshBhCoreClip"><circle cx="26" cy="38" r="15"/></clipPath>'
        + '<radialGradient id="dshBhShadeG" cx="42%" cy="35%" r="64%"><stop offset="0" stop-color="#060b16" stop-opacity=".09"/><stop offset=".55" stop-color="#04070e" stop-opacity=".18"/><stop offset=".82" stop-color="#01030a" stop-opacity=".45"/><stop offset="1" stop-color="#000205" stop-opacity=".8"/></radialGradient>'
        + '<radialGradient id="dshBhSeamG" cx="50%" cy="50%" r="50%"><stop offset=".52" stop-color="#01030a" stop-opacity="0"/><stop offset=".72" stop-color="#01030a" stop-opacity=".3"/><stop offset=".88" stop-color="#01030a" stop-opacity=".12"/><stop offset="1" stop-color="#01030a" stop-opacity="0"/></radialGradient>'
        + '<linearGradient id="dshBhHazeG" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="62" y2="0"><stop offset="0" stop-color="#b7d9ff" stop-opacity="0"/><stop offset=".14" stop-color="#e7f4ff" stop-opacity=".78"/><stop offset=".42" stop-color="#fff5df" stop-opacity=".95"/><stop offset=".72" stop-color="#ffd797" stop-opacity=".82"/><stop offset=".9" stop-color="#ffbe6e" stop-opacity=".5"/><stop offset="1" stop-color="#ffb058" stop-opacity="0"/></linearGradient>'
        + '<filter id="dshBhHazeBlur" x="-25%" y="-90%" width="150%" height="280%"><feGaussianBlur stdDeviation="1.55"/></filter>'
        + '<filter id="dshBhHazeBlur2" x="-25%" y="-90%" width="150%" height="280%"><feGaussianBlur stdDeviation="1.15"/></filter>'
        + '</defs>'
        + '<g clip-path="url(#dshBhCoreClip)">'
        + '<circle cx="26" cy="38" r="15" fill="url(#dshBhShadeG)"/>'
        + '<circle cx="26" cy="38" r="13.6" fill="url(#dshBhSeamG)"/>'
        + '</g>'
        + '<g class="dshBhHaze" opacity=".52">'
        + '<g class="dshBhHazeLayer" filter="url(#dshBhHazeBlur)">'
        + '<ellipse cx="25" cy="40.2" rx="26" ry="4.1" fill="url(#dshBhHazeG)" opacity=".82"/>'
        + '<path d="M1.4 41.4 C12 38.8 24 38.5 38 40.1 C49 41.3 59 41.8 67 40.8" fill="none" stroke="url(#dshBhHazeG)" stroke-width="1.35" opacity=".38"/>'
        + '</g>'
        + '<g class="dshBhHazeLayer dshBhHazeLayer2" filter="url(#dshBhHazeBlur2)">'
        + '<ellipse cx="31" cy="43.2" rx="19.5" ry="2.5" fill="url(#dshBhHazeG)" opacity=".72"/>'
        + '</g>'
        + '</g>'
        + '<path d="M13.2 31.6 A14.8 14.8 0 0 1 21.4 24.2" fill="none" stroke="#d6ebff" stroke-width="1" opacity=".26" filter="url(#dshBhB1)"/>'
        + '<path d="M14.1 32.2 A14.5 14.5 0 0 1 21 25.4" fill="none" stroke="#f4f9ff" stroke-width=".34" opacity=".5"/>'
        + '<g mask="url(#dshBhFrontMask)">'
        + '<g transform="rotate(-5 36 41.5) translate(2 0) scale(.9 1)">'
        + '<ellipse cx="36" cy="41.5" rx="35.2" ry="5.25" fill="url(#dshBhDiskG)" opacity=".46"/>'
        + '<ellipse cx="36" cy="41.5" rx="33.6" ry="4.85" fill="none" stroke="url(#dshBhFlowG)" stroke-width=".95" opacity=".92"/>'
        + '<ellipse cx="36" cy="41.8" rx="30" ry="3.5" fill="none" stroke="#fff4d6" stroke-width=".62" opacity=".78"/>'
        + '<g class="dshBhFlow" fill="none" stroke-linecap="round">'
        + '<path d="M1.2 41.6 C9 35.1 21 32.6 36 32.6 C51 32.6 63 35.1 70.8 41.6" stroke="url(#dshBhFlowG)" stroke-width=".56" stroke-dasharray=".7 1.5 2.4 3.4" opacity=".88"/>'
        + '<path d="M1.2 42.1 C10 48.7 22 50.4 36 50.4 C50 50.4 62 48.7 70.8 42.1" stroke="url(#dshBhFlowG)" stroke-width=".62" stroke-dasharray=".8 1.7 2.8 4" opacity=".95"/>'
        + '<path d="M5.4 41.2 C14 36.8 24 35.1 36 35.1 C48 35.1 58 36.8 66.6 41.2" stroke="#ffffff" stroke-width=".36" stroke-dasharray=".55 1.2 1.8 2.8" opacity=".85"/>'
        + '<path d="M5.4 42.2 C14 46.4 24 47.8 36 47.8 C48 47.8 58 46.4 66.6 42.2" stroke="#ffe9c2" stroke-width=".4" stroke-dasharray=".65 1.3 2.1 3.1" opacity=".92"/>'
        + '<path d="M11 41 C20 38.2 52 38.2 61 41" stroke="#fff6df" stroke-width=".32" stroke-dasharray=".5 1.1 1.6 2.4" opacity=".78"/>'
        + '<path d="M13 43.4 C23 45.3 49 45.3 59 43.4" stroke="#ffdca4" stroke-width=".32" stroke-dasharray=".5 1.2 1.8 2.9" opacity=".85"/>'
        + '<path d="M18 44.9 C27 46.5 45 46.5 54 44.9" stroke="#ffeccb" stroke-width=".3" stroke-dasharray=".45 1.25 1.5 2.4" opacity=".8"/>'
        + '<path d="M22 40.2 C29 39.2 43 39.2 50 40.2" stroke="#fff8e8" stroke-width=".28" stroke-dasharray=".4 1.05 1.3 2.2" opacity=".8"/>'
        + '</g></g></g></svg>'
    }
    if (id === 'tree') {
      return '<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">'
        + '<defs><radialGradient id="dshTreeLeafG" cx="38%" cy="30%" r="72%"><stop offset="0" stop-color="#d6f8b4"/><stop offset=".55" stop-color="#72d08c"/><stop offset="1" stop-color="#2c9868"/></radialGradient>'
        + '<mask id="dshTreeMask"><rect width="64" height="64" fill="#fff"/><circle cx="32" cy="32" r="12.8" fill="#000"/></mask></defs>'
        + '<g mask="url(#dshTreeMask)">'
        + '<g class="dshDecoSway" filter="drop-shadow(0 2px 3px rgba(10,28,22,.42))">'
        + '<path d="M21 57 C20 50 21 45 23.5 39" fill="none" stroke="#9a6a45" stroke-width="3.4" stroke-linecap="round"/>'
        + '<path d="M23 46 C19 44 16.5 41 15 38" fill="none" stroke="#9a6a45" stroke-width="2.2" stroke-linecap="round"/>'
        + '<g fill="url(#dshTreeLeafG)">'
        + '<circle cx="14.5" cy="35" r="6.6"/><circle cx="22" cy="29.5" r="6"/><circle cx="28.5" cy="37" r="5.2"/>'
        + '<circle cx="13.5" cy="43.5" r="4.8"/><circle cx="21.5" cy="49.5" r="5.4"/><circle cx="32" cy="49" r="5.8"/>'
        + '<circle cx="41" cy="50" r="6"/><circle cx="48.5" cy="43.5" r="4.8"/><circle cx="35.5" cy="41" r="4.4"/>'
        + '</g>'
        + '<g class="dshDecoSpark" fill="#ffe38a"><circle cx="19" cy="31" r="1.5"/><circle cx="39" cy="47" r="1.4"/><circle cx="46" cy="41" r="1.2"/><circle cx="27" cy="46" r="1.1"/></g>'
        + '</g></g></svg>'
    }
    if (id === 'flower') {
      const flower = (x, y, scale, color, delay) => '<g class="dshDecoSway" style="animation-delay:' + delay + 's">'
        + '<path d="M' + (x) + ' 58 C' + (x - 1) + ' 50 ' + (x + 1) + ' 45 ' + x + ' ' + y + '" fill="none" stroke="#64c98a" stroke-width="1.8" stroke-linecap="round"/>'
        + '<g transform="translate(' + x + ' ' + y + ')"><g class="dshDecoBloom" style="animation-delay:' + delay + 's"><g transform="scale(' + scale + ')">'
        + '<circle cx="0" cy="-3.6" r="2.6" fill="' + color + '"/><circle cx="3.4" cy="-1.1" r="2.6" fill="' + color + '"/><circle cx="2.1" cy="2.9" r="2.6" fill="' + color + '"/>'
        + '<circle cx="-2.1" cy="2.9" r="2.6" fill="' + color + '"/><circle cx="-3.4" cy="-1.1" r="2.6" fill="' + color + '"/>'
        + '<circle cx="0" cy="0" r="2" fill="#ffe98a"/></g></g></g></g>'
      return '<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">'
        + '<defs><mask id="dshFlowerMask"><rect width="64" height="64" fill="#fff"/><circle cx="32" cy="32" r="12.8" fill="#000"/></mask></defs>'
        + '<g mask="url(#dshFlowerMask)" filter="drop-shadow(0 2px 3px rgba(24,12,30,.4))">'
        + flower(15, 39, 1.05, '#ff9fc8', 0) + flower(49, 41, 1.0, '#c9b0ff', -.7) + flower(32, 52, 1.15, '#ffd0e2', -1.3)
        + '<g class="dshDecoSpark" fill="#fff3b8"><circle cx="23" cy="54" r="1.2"/><circle cx="42" cy="55" r="1.1"/></g>'
        + '</g></svg>'
    }
    if (id === 'stars') {
      const star = (x, y, s, color, delay) => '<g transform="translate(' + x + ' ' + y + ')"><g class="dshDecoStar" style="animation-delay:' + delay + 's">'
        + '<path d="M0 -4.6 L1.2 -1.2 L4.6 0 L1.2 1.2 L0 4.6 L-1.2 1.2 L-4.6 0 L-1.2 -1.2 Z" fill="' + color + '" transform="scale(' + s + ')"/>'
        + '</g></g>'
      return '<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">'
        + '<defs><mask id="dshStarsMask"><rect width="64" height="64" fill="#fff"/><circle cx="32" cy="32" r="13.4" fill="#000"/></mask>'
        + '<filter id="dshStarsGlow" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="1.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>'
        + '<g mask="url(#dshStarsMask)"><g class="dshDecoOrbit" filter="url(#dshStarsGlow)">'
        + star(14, 43, 1.05, '#fff1b8', 0) + star(25, 52, .85, '#ffe09a', -.6) + star(42, 52, 1.0, '#d8ecff', -1.2)
        + star(51, 40, .9, '#ffe8b0', -1.8) + star(47, 20, .75, '#e5dcff', -2.4) + star(19, 20, .7, '#cdeeff', -3.0)
        + '</g></g></svg>'
    }
    if (id === 'cat-ears') {
      return wrap('<g class="dshDecoWiggle"><path d="M18 23 L15 7 L28 16 Z" fill="#f7b8cc" stroke="#7c4459" stroke-width="1" stroke-linejoin="round"/><path d="M18.6 19 L17.2 11.6 L24 16.2 Z" fill="#ffe5ef"/><path d="M46 23 L49 7 L36 16 Z" fill="#f7b8cc" stroke="#7c4459" stroke-width="1" stroke-linejoin="round"/><path d="M45.4 19 L46.8 11.6 L40 16.2 Z" fill="#ffe5ef"/></g>'
        + '<g fill="none" stroke="rgba(255,246,250,.72)" stroke-width=".8" stroke-linecap="round"><path d="M12 32 L4 30.5"/><path d="M12 35 L4.5 36"/><path d="M52 32 L60 30.5"/><path d="M52 35 L59.5 36"/></g>')
    }
    if (id === 'dog-ears') {
      return wrap('<g class="dshDecoWiggle"><path d="M19 20 C10 20 6 30 10.5 40 C13.5 44.5 18.5 38 20 31 Z" fill="#b97b4d" stroke="#6c4327" stroke-width="1"/><path d="M45 20 C54 20 58 30 53.5 40 C50.5 44.5 45.5 38 44 31 Z" fill="#b97b4d" stroke="#6c4327" stroke-width="1"/><path d="M27 18 C27 12 31 9 35 11 C37 12 37.5 15 36.5 18 Z" fill="#c98b5b" stroke="#6c4327" stroke-width=".9"/></g>')
    }
    if (id === 'bunny-ears') {
      return wrap('<g class="dshDecoWiggle"><g transform="rotate(-9 25 12)" style="animation-delay:-.4s"><ellipse cx="25" cy="11" rx="5.2" ry="12" fill="#fff8fb" stroke="#b789a0" stroke-width="1"/><ellipse cx="25" cy="11.5" rx="2.2" ry="7.6" fill="#ffc6da"/></g><g transform="rotate(9 39 12)" style="animation-delay:-1.1s"><ellipse cx="39" cy="11" rx="5.2" ry="12" fill="#fff8fb" stroke="#b789a0" stroke-width="1"/><ellipse cx="39" cy="11.5" rx="2.2" ry="7.6" fill="#ffc6da"/></g></g>')
    }
    if (id === 'bear-ears') {
      return wrap('<g class="dshDecoWiggle"><circle cx="19.5" cy="16.5" r="7.2" fill="#b97b4d" stroke="#6c4327" stroke-width="1"/><circle cx="19.5" cy="16.5" r="3.8" fill="#e7b88d"/><circle cx="44.5" cy="16.5" r="7.2" fill="#b97b4d" stroke="#6c4327" stroke-width="1"/><circle cx="44.5" cy="16.5" r="3.8" fill="#e7b88d"/></g>'
        + '<g transform="translate(32 54)"><g class="dshDecoFloat"><path d="M0 0 L-8 -4.5 L-8 4.5 Z" fill="#e66b7c" stroke="#7a2d3a" stroke-width=".8"/><path d="M0 0 L8 -4.5 L8 4.5 Z" fill="#e66b7c" stroke="#7a2d3a" stroke-width=".8"/><circle r="2.1" fill="#ffd0d8" stroke="#7a2d3a" stroke-width=".7"/></g></g>')
    }
    if (id === 'fox-ears') {
      return wrap('<g class="dshDecoWiggle"><path d="M18 24 L12 6 L28 15 Z" fill="#ef8a4c" stroke="#7c3f1d" stroke-width="1" stroke-linejoin="round"/><path d="M12 6 L16 14 L22 12 Z" fill="#fff4e4"/><path d="M46 24 L52 6 L36 15 Z" fill="#ef8a4c" stroke="#7c3f1d" stroke-width="1" stroke-linejoin="round"/><path d="M52 6 L48 14 L42 12 Z" fill="#fff4e4"/></g>'
        + '<path d="M11 37 L4 40 L10 41 Z M53 37 L60 40 L54 41 Z" fill="#fff4e4" opacity=".92"/>')
    }
    if (id === 'deer-antlers') {
      return wrap('<g class="dshDecoWiggle" fill="none" stroke="#c08f58" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M24 20 C22 14 18 10 15 5"/><path d="M19 11 L12 12"/><path d="M21 15 L16 17"/><path d="M40 20 C42 14 46 10 49 5"/><path d="M45 11 L52 12"/><path d="M43 15 L48 17"/></g>'
        + '<g class="dshDecoSpark" fill="#b7e78d"><circle cx="13" cy="6" r="2.1"/><circle cx="51" cy="6" r="2.1"/><circle cx="53" cy="12" r="1.5"/></g>')
    }
    if (id === 'dragon-horns') {
      return wrap('<defs><linearGradient id="dshDgHorn" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#2fa9a0"/><stop offset=".6" stop-color="#7ce7d0"/><stop offset="1" stop-color="#e8fff8"/></linearGradient></defs>'
        + '<g class="dshDecoWiggle"><path d="M22 21 C16 14 17 8 24 4 C23 10 26 15 30 18 Z" fill="url(#dshDgHorn)" stroke="#1b6f78" stroke-width=".9"/><path d="M42 21 C48 14 47 8 40 4 C41 10 38 15 34 18 Z" fill="url(#dshDgHorn)" stroke="#1b6f78" stroke-width=".9"/></g>'
        + '<g class="dshDecoSpark" fill="#fff4bf"><path d="M52 12 l1 2 2 1-2 1-1 2-1-2-2-1 2-1z"/><circle cx="11" cy="15" r="1.2"/></g>')
    }
    if (id === 'halo') {
      return wrap('<g class="dshDecoFloat"><ellipse cx="32" cy="11" rx="12.5" ry="4.2" fill="none" stroke="#ffcf62" stroke-width="4.4" opacity=".38"/><ellipse cx="32" cy="11" rx="12.5" ry="4.2" fill="none" stroke="#fff1b0" stroke-width="2.1"/><path d="M19 9.5 C23 7 28 6 33 6" fill="none" stroke="#ffffff" stroke-width="1.1" stroke-linecap="round" opacity=".9"/></g>'
        + '<g class="dshDecoSpark" fill="#fff6c8"><path d="M49 8 l.9 2 2 .9-2 .9-.9 2-.9-2-2-.9 2-.9z"/><circle cx="14" cy="12" r="1.2"/></g>')
    }
    if (id === 'wizard-hat') {
      return wrap('<defs><linearGradient id="dshWizG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b79aff"/><stop offset=".6" stop-color="#6f4fd0"/><stop offset="1" stop-color="#3f2a8c"/></linearGradient></defs>'
        + '<g class="dshDecoWiggle"><path d="M17.5 23 C22 17 27 9 35 3 C37 11 42 18 47 23 Z" fill="url(#dshWizG)" stroke="#2d1d66" stroke-width="1" stroke-linejoin="round"/><path d="M35 3 C37 9 39 13 42 16" fill="none" stroke="#d8c7ff" stroke-width="1" opacity=".7"/><path d="M20 20 C27 22.5 38 22.5 45 20 L47.5 23.5 C38 26 26 26 16.5 23.5 Z" fill="#ffd76a" stroke="#8d5d12" stroke-width=".8"/><path d="M20 26 C27 29 37 29 44 26" fill="none" stroke="#35206f" stroke-width="2" stroke-linecap="round"/><path d="M31.5 10 l1.2 2.6 2.8 .4-2 2 .5 2.8-2.5-1.3-2.5 1.3.5-2.8-2-2 2.8-.4z" fill="#fff0a8"/></g>')
    }
    if (id === 'beret') {
      return wrap('<g class="dshDecoWiggle"><ellipse cx="31" cy="15" rx="18.5" ry="8.5" transform="rotate(-8 31 15)" fill="#e86871" stroke="#8f2f3a" stroke-width="1"/><path d="M14.5 18 C22 22 38 21.5 47.5 16.5" fill="none" stroke="#ffb6bd" stroke-width="1.2" opacity=".75"/><path d="M33 6.5 C33 3.5 35 2.5 36.5 4" fill="none" stroke="#8f2f3a" stroke-width="1.6" stroke-linecap="round"/><circle cx="31.5" cy="11" r="1.2" fill="#ffd5d9"/></g>')
    }
    if (id === 'top-hat') {
      return wrap('<g class="dshDecoWiggle"><rect x="21.5" y="4.5" width="21" height="16.5" rx="2.2" fill="#1f2a48" stroke="#0c1224" stroke-width="1"/><rect x="21.5" y="15.3" width="21" height="4.2" fill="#d9b45b"/><rect x="21.5" y="4.5" width="4" height="16.5" rx="1.5" fill="#ffffff" opacity=".12"/><ellipse cx="32" cy="22.2" rx="17" ry="3.7" fill="#263252" stroke="#0c1224" stroke-width=".9"/><path d="M18 21.8 C25 23.6 39 23.6 46 21.8" fill="none" stroke="#8fa3d4" stroke-width=".8" opacity=".6"/></g>')
    }
    if (id === 'straw-hat') {
      return wrap('<defs><linearGradient id="dshStrawG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7e2a6"/><stop offset="1" stop-color="#d9ae62"/></linearGradient></defs>'
        + '<g class="dshDecoWiggle"><ellipse cx="32" cy="22" rx="23" ry="6.2" fill="url(#dshStrawG)" stroke="#98703a" stroke-width="1"/><path d="M21.5 22 C22.5 13 26 8.5 32 8.5 C38 8.5 41.5 13 42.5 22 Z" fill="url(#dshStrawG)" stroke="#98703a" stroke-width="1"/><path d="M21.8 18.2 C28 20.4 36 20.4 42.2 18.2" fill="none" stroke="#d94b57" stroke-width="2.4"/><path d="M12 23.2 C20 26 44 26 52 23.2" fill="none" stroke="#b1834a" stroke-width=".8" opacity=".75"/><path d="M26 10 L27 19 M32 8.5 L32 19 M38 10 L37 19" stroke="#b78b4f" stroke-width=".6" opacity=".7"/></g>')
    }
    if (id === 'party-hat') {
      return wrap('<g class="dshDecoWiggle"><path d="M25 23 L32 3.5 L39 23 Z" fill="#42b9e8" stroke="#1c648b" stroke-width="1" stroke-linejoin="round"/><path d="M28 15 L36 10 L37.5 14 L29.5 19 Z" fill="#ffe06a"/><path d="M26.5 21.5 L42 15.5" stroke="#ff87b5" stroke-width="2" opacity=".9"/><path d="M32 3.5 L32 7" stroke="#1c648b" stroke-width="1"/><circle cx="32" cy="3" r="2.8" fill="#ff87b5" stroke="#9e3e66" stroke-width=".7"/><circle cx="27.5" cy="10.5" r="1" fill="#fff5ba"/><circle cx="36.5" cy="8" r=".9" fill="#fff5ba"/></g>')
    }
    if (id === 'winter-hat') {
      return wrap('<defs><linearGradient id="dshWinG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fb3f0"/><stop offset="1" stop-color="#4778cf"/></linearGradient></defs>'
        + '<g class="dshDecoWiggle"><path d="M17 21 C17 11.5 24 6.5 32 6.5 C40 6.5 47 11.5 47 21 Z" fill="url(#dshWinG)" stroke="#274d8e" stroke-width="1"/><rect x="15.5" y="18.5" width="33" height="5.4" rx="2.7" fill="#eef5ff" stroke="#9bb7df" stroke-width=".8"/><path d="M24 9 L24 19 M32 6.5 L32 19 M40 9 L40 19" stroke="#c9deff" stroke-width=".9" opacity=".65"/><circle cx="32" cy="5.2" r="4.4" fill="#ffffff" stroke="#9bb7df" stroke-width=".8"/><path d="M18 23 C15 28 15 33 18 36" fill="none" stroke="#6b9ce4" stroke-width="3.2" stroke-linecap="round"/><path d="M46 23 C49 28 49 33 46 36" fill="none" stroke="#6b9ce4" stroke-width="3.2" stroke-linecap="round"/></g>')
    }
    if (id === 'scholar-cap') {
      return wrap('<g class="dshDecoWiggle"><path d="M32 5.5 L56 15 L32 24.5 L8 15 Z" fill="#242d4a" stroke="#0e1427" stroke-width="1"/><path d="M22 19 L22 25 C27 29 37 29 42 25 L42 19" fill="#1b233c" stroke="#0e1427" stroke-width=".9"/><path d="M32 5.5 L56 15" stroke="#6e82b7" stroke-width=".8" opacity=".7"/><path d="M51 16 C53 21 54 26 53 31" fill="none" stroke="#ffd76a" stroke-width="1.5" stroke-linecap="round"/><circle cx="53" cy="32.5" r="2.1" fill="#ffd76a" stroke="#9a6a15" stroke-width=".6"/></g>')
    }
    if (id === 'flower-crown') {
      const fl = (x, y, col, delay) => '<g transform="translate(' + x + ' ' + y + ')"><g class="dshDecoBloom" style="animation-delay:' + delay + 's"><circle cx="0" cy="-2.4" r="1.8" fill="' + col + '"/><circle cx="2.3" cy="-.7" r="1.8" fill="' + col + '"/><circle cx="1.4" cy="1.9" r="1.8" fill="' + col + '"/><circle cx="-1.4" cy="1.9" r="1.8" fill="' + col + '"/><circle cx="-2.3" cy="-.7" r="1.8" fill="' + col + '"/><circle r="1.25" fill="#ffe57a"/></g></g>'
      return wrap('<g class="dshDecoFloat"><path d="M13 31 C15 20 24 12 32 12 C40 12 49 20 51 31" fill="none" stroke="#69b57a" stroke-width="2.2" stroke-linecap="round" opacity=".9"/>'
        + '<path d="M18 27 C19 22 23 18 26 18 M38 18 C42 19 45 23 46 27" fill="none" stroke="#8ed58f" stroke-width="2.1" stroke-linecap="round"/>'
        + fl(14, 31, '#ff9fc8', 0) + fl(20, 20.5, '#fff1a8', -.5) + fl(27, 15.5, '#d6b8ff', -1.0) + fl(37, 15.5, '#ffc2dd', -1.5) + fl(44, 20.5, '#b9e6ff', -2.0) + fl(50, 31, '#ffb0c8', -2.5) + '</g>')
    }
    if (id === 'laurel') {
      const leaf = (x, y, rot, delay) => '<g transform="translate(' + x + ' ' + y + ') rotate(' + rot + ')"><g class="dshDecoSway" style="animation-delay:' + delay + 's"><ellipse cx="0" cy="-3.2" rx="1.6" ry="3.6" fill="#ffd873"/><ellipse cx="0" cy="-3.2" rx=".6" ry="2.2" fill="#fff3ba" opacity=".7"/></g></g>'
      return wrap('<g class="dshDecoFloat"><path d="M28 54 C16 48 10 37 11 23 C12 17 15 11 21 7" fill="none" stroke="#c79b3e" stroke-width="1.7" stroke-linecap="round"/><path d="M36 54 C48 48 54 37 53 23 C52 17 49 11 43 7" fill="none" stroke="#c79b3e" stroke-width="1.7" stroke-linecap="round"/>'
        + leaf(11.5, 23, -46, 0) + leaf(14.5, 34, -34, -.5) + leaf(19.5, 43, -22, -1.0) + leaf(26, 50, -8, -1.5)
        + leaf(52.5, 23, 46, 0) + leaf(49.5, 34, 34, -.5) + leaf(44.5, 43, 22, -1.0) + leaf(38, 50, 8, -1.5)
        + '<path d="M32 53 l2 3 4 1-4 1-2 3-2-3-4-1 4-1z" fill="#ffe38a"/></g>')
    }
    if (id === 'headphones') {
      return wrap('<g class="dshDecoFloat"><path d="M11 33 C11 15 21 7 32 7 C43 7 53 15 53 33" fill="none" stroke="#6f7bf2" stroke-width="4.2" stroke-linecap="round"/><path d="M13 32 C13 17 22 10 32 10 C42 10 51 17 51 32" fill="none" stroke="#d9ddff" stroke-width="1.1" opacity=".8"/>'
        + '<rect x="6.5" y="27" width="8" height="14" rx="4" fill="#4453c9" stroke="#202c85" stroke-width="1"/><rect x="49.5" y="27" width="8" height="14" rx="4" fill="#4453c9" stroke="#202c85" stroke-width="1"/>'
        + '<rect x="8.2" y="29.5" width="4.6" height="8.5" rx="2.3" fill="#a9b6ff" opacity=".6"/><rect x="51.2" y="29.5" width="4.6" height="8.5" rx="2.3" fill="#a9b6ff" opacity=".6"/></g>'
        + '<g class="dshDecoSpark" fill="#fff3b0"><path d="M50 10 l1 2.2 2.2 1-2.2 1-1 2.2-1-2.2-2.2-1 2.2-1z"/><circle cx="14" cy="15" r="1.1"/></g>')
    }
    if (id === 'glasses') {
      return wrap('<g class="dshDecoFloat" fill="rgba(255,255,255,.10)" stroke="#efc96f" stroke-width="1.75"><circle cx="24.6" cy="31.5" r="8.3"/><circle cx="39.4" cy="31.5" r="8.3"/><path d="M32.9 30.8 C33.5 29.5 35.1 29.5 35.7 30.8" fill="none" stroke-linecap="round"/><path d="M16.3 31.2 L9.2 29.2 M47.7 31.2 L54.8 29.2" fill="none" stroke-linecap="round"/><path d="M20.6 28.4 C22 26.6 24 26.2 25.8 26.5 M35.4 28.4 C36.8 26.6 38.8 26.2 40.6 26.5" fill="none" stroke="rgba(255,255,255,.75)" stroke-width=".9" stroke-linecap="round"/></g>')
    }
    if (id === 'sunglasses') {
      return wrap('<g class="dshDecoFloat"><path d="M12 10 C16 8 24 8 29.5 9.5 L27.5 20 C24 23 17 23 14.5 19.5 Z" fill="#24345c" stroke="#0b1222" stroke-width="1"/><path d="M52 10 C48 8 40 8 34.5 9.5 L36.5 20 C40 23 47 23 49.5 19.5 Z" fill="#24345c" stroke="#0b1222" stroke-width="1"/><path d="M29.5 9.5 C31 10.2 33 10.2 34.5 9.5" fill="none" stroke="#0b1222" stroke-width="1.6"/><path d="M14.5 12 L20 18 M37 12 L43 18" stroke="rgba(190,220,255,.75)" stroke-width="1.2"/><path d="M7 10 L12 10.5 M57 10 L52 10.5" stroke="#0b1222" stroke-width="1.4" stroke-linecap="round"/></g>')
    }
    if (id === 'bow') {
      return wrap('<g class="dshDecoWiggle"><path d="M30 15 C23 8 12 8 10 14 C8.5 20 17 24 30 18 Z" fill="#ff9fc8" stroke="#9c3e68" stroke-width="1"/><path d="M34 15 C41 8 52 8 54 14 C55.5 20 47 24 34 18 Z" fill="#ff9fc8" stroke="#9c3e68" stroke-width="1"/><path d="M27 19 C24 25 22 29 20 33 L25 31 C26 27 28 23 30 20 Z" fill="#ff86b8" stroke="#9c3e68" stroke-width=".8"/><path d="M37 19 C40 25 42 29 44 33 L39 31 C38 27 36 23 34 20 Z" fill="#ff86b8" stroke="#9c3e68" stroke-width=".8"/><rect x="28.8" y="12.8" width="6.4" height="7.4" rx="3" fill="#ffc2dd" stroke="#9c3e68" stroke-width=".9"/></g>')
    }
    if (id === 'antenna') {
      return wrap('<g fill="none" stroke="#8ba9ff" stroke-width="1.7" stroke-linecap="round"><path class="dshDecoWiggle" d="M26 21 C22 15 20 10 19 6"/><path class="dshDecoWiggle" style="animation-delay:-1.1s" d="M38 21 C42 15 44 10 45 6"/></g>'
        + '<g class="dshDecoSpark"><circle cx="19" cy="5.5" r="3.4" fill="#9bd8ff" opacity=".35"/><circle cx="19" cy="5.5" r="1.9" fill="#fff3b0"/><circle cx="45" cy="5.5" r="3.4" fill="#ffb8e0" opacity=".32"/><circle cx="45" cy="5.5" r="1.9" fill="#ffd7ef"/></g>')
    }
    if (id === 'sprout') {
      return wrap('<g class="dshDecoSway"><path d="M32 21 C32 16 31.5 12 32 8" fill="none" stroke="#66c47e" stroke-width="2" stroke-linecap="round"/><path d="M32 12 C26 11 21 8 20 4 C25 3 30 5 32 9 Z" fill="#8fe38d" stroke="#3e9559" stroke-width=".8"/><path d="M32 12 C38 11 43 8 44 4 C39 3 34 5 32 9 Z" fill="#b5f09d" stroke="#3e9559" stroke-width=".8"/><circle cx="43" cy="13" r="1.6" fill="#cdeeff" opacity=".9"/></g>')
    }
    if (id === 'mushroom') {
      return wrap('<g class="dshDecoFloat"><path d="M19 18 C19 12 24 7 30 7 C36 7 41 12 41 18 Z" fill="#e55f66" stroke="#7d2830" stroke-width="1"/><rect x="27" y="17" width="6" height="8" rx="2.6" fill="#fff0d8" stroke="#9c6b4a" stroke-width=".8"/><circle cx="24" cy="12.5" r="1.8" fill="#fff6e8"/><circle cx="31" cy="10.5" r="1.4" fill="#fff6e8"/><circle cx="36" cy="14" r="1.5" fill="#fff6e8"/><circle cx="28" cy="15.2" r="1" fill="#fff6e8"/></g>')
    }
    if (id === 'citrus') {
      return wrap('<g transform="translate(47 14)"><g class="dshDecoFloat"><circle r="7.5" fill="#ffb648" stroke="#a96516" stroke-width=".9"/><circle r="5.6" fill="#ffe08a"/><path d="M0-5.4 V5.4 M-4.8-2.5 L4.8 2.5 M-4.8 2.5 L4.8-2.5" stroke="#ffb648" stroke-width=".8"/><path d="M2-7 C5-11 9-11 11-9 C8-7 5-6 2-6.4 Z" fill="#6ecb7d" stroke="#368c52" stroke-width=".7"/><circle r="1.2" fill="#fff6d0"/></g></g>')
    }
    if (id === 'planet') {
      return wrap('<g transform="translate(46 14)"><g class="dshDecoFloat"><circle r="6.2" fill="#7d8cff" stroke="#3b479f" stroke-width=".8"/><path d="M-4-2 C-1-4 2-3 4-1" stroke="#c9d6ff" stroke-width="1" fill="none" opacity=".8"/><g class="dshDecoSpin" style="transform-origin:0 0;animation-duration:7s"><ellipse rx="10.5" ry="3" fill="none" stroke="#ffcf6e" stroke-width="1.5" transform="rotate(-22)"/></g><circle cx="-3.8" cy="-2.4" r="1" fill="#fff"/></g></g>')
    }
    if (id === 'crescent') {
      return wrap('<g class="dshDecoFloat"><path d="M49 5 C42 6 38 11 38.5 17 C39 22 44 25 50 23 C46 20 45 15 46.5 11 C47.4 8.5 48.6 6.5 49 5 Z" fill="#ffe391" stroke="#a77a24" stroke-width=".8"/><g class="dshDecoSpark" fill="#fff4bd"><path d="M37 8 l1 2.2 2.2 1-2.2 1-1 2.2-1-2.2-2.2-1 2.2-1z"/><circle cx="53" cy="25" r="1.1"/><circle cx="17" cy="12" r="1.2"/></g></g>')
    }
    if (id === 'snowflake') {
      const sf = (x, y, s, d) => '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')"><g class="dshDecoSpin" style="animation-duration:12s;animation-delay:' + d + 's"><path d="M0-4 V4 M-3.5-2 L3.5 2 M-3.5 2 L3.5-2 M0-4 L-1.2-2.7 M0-4 L1.2-2.7" stroke="#dff4ff" stroke-width=".9" stroke-linecap="round"/></g></g>'
      return wrap('<g class="dshDecoFloat" opacity=".95">' + sf(13, 24, 1.1, 0) + sf(51, 24, 1.1, -3) + sf(19, 12, .85, -6) + sf(45, 12, .85, -9) + '<circle cx="32" cy="6" r="1.2" fill="#eaf8ff"/><circle cx="56" cy="38" r=".9" fill="#cfeaff"/></g>')
    }
    if (id === 'flame') {
      return wrap('<g class="dshDecoPulse"><path d="M32 3 C38 8 43 13 42 19 C41 23 37 25 32 25 C27 25 23 22 23 18 C23 14 26 12 27 8 C29 10 30 11 31 12 C31 8 31 5 32 3 Z" fill="#ff9942" stroke="#a84a12" stroke-width=".8"/><path d="M32 10 C35 13 37.5 15.5 37 19 C36.6 22 34.6 23.4 32 23.4 C29 23.4 27.4 21.3 27.6 18.6 C27.8 16 30 14 32 10 Z" fill="#ffe078"/><path d="M32 16 C33.6 18 34.4 19.4 34 21 C33.6 22.2 32.8 22.8 32 22.8 C30.8 22.8 30 22 30 20.8 C30 19.4 31.2 18 32 16 Z" fill="#fff7d0"/></g>'
        + '<g class="dshDecoSpark" fill="#bfe6ff"><circle cx="21" cy="9" r="1.1"/><circle cx="44" cy="10" r="1"/></g>')
    }
    if (id === 'ice-crown') {
      return wrap('<defs><linearGradient id="dshIceG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f2fdff"/><stop offset=".5" stop-color="#8de4ff"/><stop offset="1" stop-color="#4a9fe8"/></linearGradient></defs>'
        + '<g class="dshDecoFloat"><path d="M17 22 L15 7 L24 13 L32 3.5 L40 13 L49 7 L47 22 Z" fill="url(#dshIceG)" stroke="#327fc0" stroke-width="1" stroke-linejoin="round" opacity=".96"/><path d="M18.5 20.8 L26 15.5 L32 7 L38 15.5 L45.5 20.8" fill="none" stroke="#ffffff" stroke-width="1" opacity=".8"/><rect x="17" y="20.5" width="30" height="3.2" rx="1.6" fill="#d8f6ff" stroke="#327fc0" stroke-width=".7"/></g>'
        + '<g class="dshDecoSpark" fill="#ffffff"><path d="M51 13 l.8 1.8 1.8 .8-1.8 .8-.8 1.8-.8-1.8-1.8-.8 1.8-.8z"/><circle cx="13" cy="15" r="1"/></g>')
    }
    if (id === 'clover') {
      return wrap('<g transform="translate(46 15)"><g class="dshDecoFloat"><g class="dshDecoSpin" style="animation-duration:10s"><path d="M0 0 C-5-4 -8-8 -4-10 C-1-11 0-7 0-3 Z" fill="#76d38b"/><path d="M0 0 C5-4 8-8 4-10 C1-11 0-7 0-3 Z" fill="#8ce39b"/><path d="M0 0 C4 5 8 8 10 4 C11 1 7 0 3 0 Z" fill="#69c982"/><path d="M0 0 C-4 5 -8 8 -10 4 C-11 1 -7 0 -3 0 Z" fill="#7dd891"/><circle r="1.3" fill="#e8ffd8"/></g><path d="M0 3 C1 8 3 11 6 13" fill="none" stroke="#3f9a5e" stroke-width="1.4" stroke-linecap="round"/></g></g>'
        + '<path d="M10 12 C14 9 18 8 22 9" fill="none" stroke="rgba(220,255,226,.65)" stroke-width="1" stroke-linecap="round" stroke-dasharray="2 4"/>')
    }
    if (id === 'bubbles') {
      return wrap('<g fill="rgba(190,230,255,.16)" stroke="rgba(230,248,255,.8)" stroke-width="1"><g class="dshDecoFloat"><circle cx="14" cy="20" r="5.5"/><path d="M11.5 17.5 C12.5 16 14 15.5 15.5 16" fill="none" stroke="rgba(255,255,255,.9)" stroke-width="1.1" stroke-linecap="round"/></g>'
        + '<g class="dshDecoFloat" style="animation-delay:-1.2s"><circle cx="51" cy="19" r="4.2"/><path d="M49 17 C49.8 16 50.8 15.6 51.8 16" fill="none" stroke="rgba(255,255,255,.9)" stroke-width=".9" stroke-linecap="round"/></g>'
        + '<g class="dshDecoFloat" style="animation-delay:-2.1s"><circle cx="56" cy="37" r="3.2"/><circle cx="7" cy="37" r="2.7"/></g></g>')
    }
    if (id === 'music-notes') {
      return wrap('<g class="dshDecoOrbit" style="animation-duration:16s"><g transform="translate(47 13)"><path d="M0 4 V-5 L6-6.5 V2" fill="none" stroke="#fff0b0" stroke-width="1.5" stroke-linecap="round"/><ellipse cx="-1.6" cy="4" rx="2.2" ry="1.6" fill="#fff0b0"/><ellipse cx="4.4" cy="2" rx="2.2" ry="1.6" fill="#fff0b0"/></g><g transform="translate(15 22) scale(.8)"><path d="M0 4 V-4 L5-5.2 V2.6" fill="none" stroke="#bfe4ff" stroke-width="1.5" stroke-linecap="round"/><ellipse cx="-1.5" cy="4" rx="2.1" ry="1.6" fill="#bfe4ff"/></g></g>')
    }
    if (id === 'scarf') {
      return wrap('<g class="dshDecoFloat"><path d="M13 43 C19 49.5 45 49.5 51 43 C48 53 42 57 32 57 C22 57 16 53 13 43 Z" fill="#ec6d70" stroke="#8e2c35" stroke-width="1"/><path d="M17 47 C24 52 40 52 47 47" fill="none" stroke="#ffd0c8" stroke-width="1.3" opacity=".85"/><path d="M42 51 C46 54 48 58 47 62 L40 60 C41 56 40 53 38 51 Z" fill="#ec6d70" stroke="#8e2c35" stroke-width=".9"/><path d="M42 61 L41 64 M44 61.5 L44 64.5 M46 61 L47 64" stroke="#ffd0c8" stroke-width="1" stroke-linecap="round"/></g>')
    }
    if (id === 'bowtie') {
      return wrap('<g class="dshDecoFloat"><path d="M22 47 L28 51 L27 57 L20 53 Z" fill="#fff8ef" stroke="#9a8b78" stroke-width=".8"/><path d="M42 47 L36 51 L37 57 L44 53 Z" fill="#fff8ef" stroke="#9a8b78" stroke-width=".8"/><path d="M32 53 L23 48.5 V59 Z" fill="#e65f72" stroke="#862b3a" stroke-width=".9"/><path d="M32 53 L41 48.5 V59 Z" fill="#e65f72" stroke="#862b3a" stroke-width=".9"/><circle cx="32" cy="53.5" r="2.3" fill="#ffc0c8" stroke="#862b3a" stroke-width=".7"/></g>')
    }
    if (id === 'butterfly') {
      return wrap('<g transform="translate(47 14)"><g class="dshDecoFloat"><g class="dshDecoFlutter"><path d="M0 0 C-7-7 -12-4 -10 1 C-9 4 -4 4 0 1 Z" fill="#ff9fc8" stroke="#8e3e66" stroke-width=".8"/><path d="M0 1 C-6 5 -9 9 -5 11 C-2 12 0 8 0 4 Z" fill="#ffc0dc" stroke="#8e3e66" stroke-width=".8"/><path d="M0 0 C7-7 12-4 10 1 C9 4 4 4 0 1 Z" fill="#9fd8ff" stroke="#3e6b99" stroke-width=".8"/><path d="M0 1 C6 5 9 9 5 11 C2 12 0 8 0 4 Z" fill="#c7e8ff" stroke="#3e6b99" stroke-width=".8"/><path d="M0-1 V5" stroke="#3a2a3e" stroke-width="1.2" stroke-linecap="round"/><path d="M-1-1 C-3-4 -5-4 -6-3 M1-1 C3-4 5-4 6-3" fill="none" stroke="#3a2a3e" stroke-width=".7" stroke-linecap="round"/></g></g></g>')
    }
    if (id === 'bee') {
      return wrap('<g class="dshDecoOrbit" style="animation-duration:13s"><g transform="translate(48 14)"><g class="dshDecoFloat" style="animation-duration:1.6s"><ellipse cx="-2.5" cy="-2.5" rx="3.2" ry="2" transform="rotate(-25 -2.5 -2.5)" fill="rgba(225,246,255,.72)" stroke="#9bc6e8" stroke-width=".6"/><ellipse cx="2.5" cy="-2.5" rx="3.2" ry="2" transform="rotate(25 2.5 -2.5)" fill="rgba(225,246,255,.72)" stroke="#9bc6e8" stroke-width=".6"/><ellipse cx="0" cy="0" rx="4.6" ry="3.2" fill="#ffd45e" stroke="#8e6414" stroke-width=".8"/><path d="M-1.4-3 V3 M1-3 V3" stroke="#3a2c12" stroke-width="1.1"/><circle cx="4" cy="-.4" r="1" fill="#2f2511"/><path d="M3.8-1.8 C4.5-3 5.5-3.2 6.2-2.7" fill="none" stroke="#3a2c12" stroke-width=".6"/></g></g></g>'
        + '<path d="M8 24 C14 10 26 7 40 8" fill="none" stroke="rgba(255,236,160,.45)" stroke-width=".9" stroke-dasharray="2 4" stroke-linecap="round"/>')
    }
    if (id === 'rainbow') {
      return wrap('<g class="dshDecoFloat" fill="none" stroke-linecap="round"><path d="M9 29 C11 17 20 8 32 8 C44 8 53 17 55 29" stroke="#ff8c9e" stroke-width="2.2"/><path d="M12 29 C14 19 21.5 11.5 32 11.5 C42.5 11.5 50 19 52 29" stroke="#ffd166" stroke-width="2.1"/><path d="M15 29 C17 21 23 15 32 15 C41 15 47 21 49 29" stroke="#8ee6a3" stroke-width="2"/><path d="M18 29 C20 23 25 18.5 32 18.5 C39 18.5 44 23 46 29" stroke="#82d4ff" stroke-width="1.9"/></g>'
        + '<g fill="#f4fbff" opacity=".95"><ellipse cx="10" cy="30" rx="5.2" ry="3.4"/><ellipse cx="54" cy="30" rx="5.2" ry="3.4"/><circle cx="7" cy="29" r="2.6"/><circle cx="57" cy="29" r="2.6"/></g>')
    }
    if (id === 'lantern') {
      return wrap('<g class="dshDecoSway" style="transform-origin:48px 5px"><path d="M48 5 V10" stroke="#c9924a" stroke-width="1.2"/><rect x="44" y="9" width="8" height="2.4" rx="1" fill="#ffd477"/><ellipse cx="48" cy="18" rx="7.5" ry="8.4" fill="#e9574f" stroke="#842423" stroke-width="1"/><path d="M43 13 C45.5 11 50.5 11 53 13 M43 23 C45.5 25 50.5 25 53 23" fill="none" stroke="#ffcf70" stroke-width="1.1"/><path d="M44.5 18 C44.5 14.5 46 12.5 48 12.5 C50 12.5 51.5 14.5 51.5 18 C51.5 21.5 50 23.5 48 23.5 C46 23.5 44.5 21.5 44.5 18 Z" fill="#ffb15c" opacity=".7"/><rect x="45" y="25.5" width="6" height="2" rx=".8" fill="#ffd477"/><path d="M48 27.5 V32 M46.8 32 L45.8 35 M48 32 V35.6 M49.2 32 L50.2 35" stroke="#ffb85e" stroke-width="1" stroke-linecap="round"/></g>')
    }
    if (id === 'umbrella') {
      return wrap('<g class="dshDecoFloat"><g class="dshDecoSway" style="transform-origin:44px 20px"><path d="M24 21 C26 10 36 5 44 5 C52 5 59 12 59 21 C54 18 50 18 46 21 C42 18 37 18 33 21 C30 18 27 18 24 21 Z" fill="#8f7df2" stroke="#43358f" stroke-width="1"/><path d="M44 5 C40 10 36 15 33 21 M44 5 V21 M44 5 C48 10 53 15 59 21" fill="none" stroke="#d9d2ff" stroke-width=".8" opacity=".75"/><path d="M44 5 V4 C44 2 46 2 46 4" fill="none" stroke="#43358f" stroke-width="1.1" stroke-linecap="round"/><path d="M44 21 V34 C44 38 40 38 39 35" fill="none" stroke="#6e5ed0" stroke-width="1.7" stroke-linecap="round"/></g>'
        + '<path d="M14 16 l-2 4 M10 29 l-2 3.6 M18 35 l-1.5 3" stroke="#bfe4ff" stroke-width="1.3" stroke-linecap="round" opacity=".85"/></g>')
    }
    if (id === 'maple') {
      return wrap('<g class="dshDecoSway" style="transform-origin:12px 44px"><path d="M11 45 L6 33 L12 35 L8 24 L15 29 L15 21 L20 30 L26 27 L22 36 L26 39 L16 41 Z" fill="#e98645" stroke="#8e4a1e" stroke-width=".8" stroke-linejoin="round"/><path d="M15 41 L14 49" stroke="#8e4a1e" stroke-width="1.2" stroke-linecap="round"/></g>'
        + '<g class="dshDecoSway" style="transform-origin:52px 42px;animation-delay:-1.2s"><path d="M53 43 L58 31 L52 33 L56 22 L49 27 L49 19 L44 28 L38 25 L42 34 L38 37 L48 39 Z" fill="#d65f4a" stroke="#7d2b20" stroke-width="1.8" stroke-linejoin="round"/><path d="M49 39 L50 47" stroke="#7d2b20" stroke-width="1.2" stroke-linecap="round"/></g>')
    }
    return extraAvatarDecorSvg(id)
  }

  /* ── 配方（加新效果只改这里；也可以 registerRecipe） ─────────────── */
  const RECIPE_LIST = [
    {
      id: 'still', name: '静光', icon: '◉', group: '基础', kind: 'glow',
      desc: '原来那团柔光的升级版：会轻轻呼吸的光晕，可调层数、大小、颜色和亮度。',
      paths: ['float'], pathNames: { float: '原地' }, countLabel: '光晕层数', countMin: 1, countMax: 3,
      defaults: { palette: 'warm', color: '#fff1d6', speed: 100, count: 2, size: 100, brightness: 100, path: 'float', twinkle: true, sway: true, posX: 0, posY: 0 },
    },
    {
      id: 'off', name: '关', icon: '○', group: '基础', kind: 'none',
      desc: '关掉光效；账号头像保留一个低调的深色玻璃小圆，用户名照常显示。',
      paths: ['float'], pathNames: { float: '原地' }, countLabel: '数量', countMin: 1, countMax: 1,
      defaults: { palette: 'warm', color: '#fff1d6', speed: 100, count: 1, size: 100, brightness: 100, path: 'float', twinkle: false, sway: false, posX: 0, posY: 0 },
    },
    {
      id: 'flow', name: '流光', icon: '🌈', group: '光与星', kind: 'band',
      desc: '渐变光带从左往右（或斜着 / 绕着）流过去，默认从账号头上扫过。',
      paths: ['linear', 'diagonal', 'orbit'], countLabel: '光带数量', countMin: 1, countMax: 4,
      defaults: { palette: 'sakura', color: '#ffd0e6', speed: 100, count: 2, size: 100, brightness: 100, path: 'linear', twinkle: true, sway: false, posX: 0, posY: 0 },
    },
    {
      id: 'meteor', name: '流星', icon: '☄️', group: '光与星', kind: 'meteor',
      desc: '拖着尾巴的小流星划过，斜着 / 横着飞，可调数量和快慢。',
      paths: ['diagonal', 'linear'], countLabel: '流星数量', countMin: 1, countMax: 8,
      defaults: { palette: 'ice', color: '#bfe9ff', speed: 110, count: 4, size: 100, brightness: 100, path: 'diagonal', twinkle: true, sway: false, posX: 0, posY: 0 },
    },
    {
      id: 'stars', name: '星星闪', icon: '✨', group: '光与星', kind: 'particles', shape: 'stars',
      desc: '一闪一闪的小星星：可以围着飘、绕圈转，也能成群飞过。',
      paths: ['float', 'orbit', 'linear', 'diagonal'], countLabel: '星星数量', countMin: 1, countMax: 24,
      defaults: { palette: 'warm', color: '#ffe4a8', speed: 90, count: 10, size: 100, brightness: 100, path: 'float', twinkle: true, sway: false, posX: 0, posY: 0 },
    },
    {
      id: 'sun', name: '太阳', icon: '☀️', group: '光与星', kind: 'sun',
      desc: '暖色光晕 + 一圈会慢慢转的太阳光，数量就是光芒条数，可调快慢。',
      paths: ['float', 'orbit'], countLabel: '光芒条数', countMin: 6, countMax: 24,
      defaults: { palette: 'warm', color: '#ffd27a', speed: 80, count: 12, size: 105, brightness: 105, path: 'float', twinkle: true, sway: true, posX: 0, posY: 0 },
    },
    {
      id: 'moon', name: '月亮', icon: '🌙', group: '光与星', kind: 'moon',
      desc: '一弯小月牙带着几颗小星星，围着账号慢慢绕或停在右上角。',
      paths: ['orbit', 'float'], countLabel: '伴星数量', countMin: 1, countMax: 10,
      defaults: { palette: 'violet', color: '#d9c8ff', speed: 70, count: 4, size: 100, brightness: 100, path: 'orbit', twinkle: true, sway: true, posX: 0, posY: 0 },
    },
    {
      id: 'firefly', name: '萤火虫', icon: '🧚', group: '光与星', kind: 'particles', shape: 'firefly',
      desc: '一呼一吸的小光点，像萤火虫一样在账号旁飘。',
      paths: ['float', 'orbit', 'linear'], countLabel: '萤火数量', countMin: 1, countMax: 16,
      defaults: { palette: 'leaf', color: '#d7ff9a', speed: 90, count: 8, size: 100, brightness: 100, path: 'float', twinkle: true, sway: false, posX: 0, posY: 0 },
    },
    {
      id: 'flower', name: '会动的花', icon: '🌸', group: '小花园', kind: 'object', object: 'flower',
      desc: '小花围在账号边上轻轻摇；数量 1–6 朵，可绕着转。',
      paths: ['float', 'orbit'], countLabel: '花朵数量', countMin: 1, countMax: 6,
      defaults: { palette: 'sakura', color: '#ff9ecb', speed: 90, count: 3, size: 100, brightness: 100, path: 'float', twinkle: false, sway: true, posX: 0, posY: 0 },
    },
    {
      id: 'tree', name: '会动的树', icon: '🌳', group: '小花园', kind: 'object', object: 'tree',
      desc: '一棵小树在账号旁摇叶子，换色板还能变成粉色花树、金色秋树。',
      paths: ['float', 'orbit'], countLabel: '树的数量', countMin: 1, countMax: 4,
      defaults: { palette: 'leaf', color: '#7ed88f', speed: 70, count: 1, size: 100, brightness: 100, path: 'float', twinkle: false, sway: true, posX: 0, posY: 0 },
    },
    {
      id: 'house', name: '小房子', icon: '🏠', group: '小花园', kind: 'object', object: 'house',
      desc: '一栋带烟囱的小屋，窗灯会一亮一暗；也会轻轻晃。',
      paths: ['float', 'orbit'], countLabel: '房子数量', countMin: 1, countMax: 3,
      defaults: { palette: 'warm', color: '#ffb86b', speed: 80, count: 1, size: 100, brightness: 100, path: 'float', twinkle: true, sway: true, posX: 0, posY: 0 },
    },
    {
      id: 'doll', name: '小玩偶', icon: '🧸', group: '小花园', kind: 'object', object: 'doll',
      desc: '一只会摇头晃脑的小熊玩偶，可换配色 / 数量 / 绕着转。',
      paths: ['float', 'orbit'], countLabel: '玩偶数量', countMin: 1, countMax: 3,
      defaults: { palette: 'sakura', color: '#ffb3c7', speed: 100, count: 1, size: 100, brightness: 100, path: 'float', twinkle: false, sway: true, posX: 0, posY: 0 },
    },
    {
      id: 'petal', name: '花瓣飘', icon: '🌷', group: '小花园', kind: 'particles', shape: 'petal',
      desc: '小花瓣边转边飘，可改成横着或斜着飞过。',
      paths: ['float', 'linear', 'diagonal', 'orbit'], countLabel: '花瓣数量', countMin: 1, countMax: 16,
      defaults: { palette: 'sakura', color: '#ffb3c7', speed: 85, count: 8, size: 100, brightness: 100, path: 'float', twinkle: false, sway: true, posX: 0, posY: 0 },
    },
    {
      id: 'snow', name: '飘雪', icon: '❄️', group: '小花园', kind: 'particles', shape: 'snow',
      desc: '小雪花慢慢飘落 / 飘过，数量、大小、速度都能调。',
      paths: ['float', 'linear', 'diagonal', 'orbit'], countLabel: '雪花数量', countMin: 1, countMax: 24,
      defaults: { palette: 'ice', color: '#e8f7ff', speed: 75, count: 10, size: 100, brightness: 100, path: 'float', twinkle: true, sway: true, posX: 0, posY: 0 },
    },
  ]

  const RECIPES = {}
  const RECIPE_ORDER = []
  function registerRecipe(def) {
    if (!def || typeof def !== 'object' || typeof def.id !== 'string' || !def.id) return ''
    const id = def.id
    const merged = Object.assign({
      name: id, icon: '✦', group: '自定义', kind: 'particles', shape: 'stars',
      desc: '', paths: ['float', 'linear', 'diagonal', 'orbit'], countLabel: '数量', countMin: 1, countMax: 24,
    }, def)
    if (!Array.isArray(merged.paths) || !merged.paths.length) merged.paths = ['float']
    merged.paths = merged.paths.filter((p) => PATH_NAMES[p])
    if (!merged.paths.length) merged.paths = ['float']
    merged.countMin = Math.max(1, Math.round(Number(merged.countMin) || 1))
    merged.countMax = Math.max(merged.countMin, Math.round(Number(merged.countMax) || merged.countMin))
    merged.defaults = Object.assign({}, DEFAULT, merged.defaults || {})
    if (merged.defaults.path && merged.paths.indexOf(merged.defaults.path) < 0) merged.defaults.path = merged.paths[0]
    RECIPES[id] = merged
    if (RECIPE_ORDER.indexOf(id) < 0) RECIPE_ORDER.push(id)
    return id
  }
  const EXTRA_RECIPE_LIST = [
    {id: 'hearts',name: '爱心雨',icon: '💗',group: '梦幻粒子',kind: 'particles',shape: 'hearts',desc: '一排粉红小爱心斜斜飘过，像偷偷冒出来的小心心。',paths: ['float','linear','diagonal','orbit'],countLabel: '数量',countMin: 1,countMax: 16,defaults: {palette: 'sakura',color: '#ff9ecb',speed: 88,count: 7,size: 100,brightness: 100,path: 'diagonal',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'bubbles',name: '泡泡飘',icon: '🫧',group: '梦幻粒子',kind: 'particles',shape: 'bubbles',desc: '透明肥皂泡横着慢慢飘，会轻轻闪一下。',paths: ['float','linear','diagonal','orbit'],countLabel: '数量',countMin: 1,countMax: 16,defaults: {palette: 'ice',color: '#c6f0ff',speed: 88,count: 8,size: 100,brightness: 100,path: 'linear',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'leaves',name: '落叶旋',icon: '🍂',group: '梦幻粒子',kind: 'particles',shape: 'leaves',desc: '几片秋叶边转边飘落，暖橙配色。',paths: ['float','linear','diagonal','orbit'],countLabel: '数量',countMin: 1,countMax: 16,defaults: {palette: 'warm',color: '#ffb86b',speed: 88,count: 7,size: 100,brightness: 100,path: 'diagonal',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'clovers',name: '四叶草',icon: '🍀',group: '梦幻粒子',kind: 'particles',shape: 'clovers',desc: '四叶草围着头像慢慢转圈，带好运。',paths: ['float','linear','diagonal','orbit'],countLabel: '数量',countMin: 1,countMax: 16,defaults: {palette: 'leaf',color: '#9fe6a0',speed: 88,count: 6,size: 100,brightness: 100,path: 'orbit',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'notes',name: '音符飘',icon: '🎵',group: '梦幻粒子',kind: 'particles',shape: 'notes',desc: '小音符在头像旁上下飘，像在放轻音乐。',paths: ['float','linear','diagonal','orbit'],countLabel: '数量',countMin: 1,countMax: 16,defaults: {palette: 'violet',color: '#c9b6ff',speed: 88,count: 7,size: 100,brightness: 100,path: 'float',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'paws',name: '猫爪印',icon: '🐾',group: '梦幻粒子',kind: 'particles',shape: 'paws',desc: '一串小猫爪印斜着走过，软乎乎的。',paths: ['float','linear','diagonal','orbit'],countLabel: '数量',countMin: 1,countMax: 16,defaults: {palette: 'sakura',color: '#ffc2d8',speed: 88,count: 6,size: 100,brightness: 100,path: 'diagonal',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'butterflies',name: '蝴蝶飞',icon: '🦋',group: '梦幻粒子',kind: 'particles',shape: 'butterflies',desc: '几只小蝴蝶绕着账号飞，翅膀慢慢扇。',paths: ['float','linear','diagonal','orbit'],countLabel: '数量',countMin: 1,countMax: 16,defaults: {palette: 'aurora',color: '#9be8ff',speed: 88,count: 5,size: 100,brightness: 100,path: 'float',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'flames',name: '小火焰',icon: '🔥',group: '梦幻粒子',kind: 'particles',shape: 'flames',desc: '几簇小火焰一跳一跳，暖橙色。',paths: ['float','linear','diagonal','orbit'],countLabel: '数量',countMin: 1,countMax: 16,defaults: {palette: 'ember',color: '#ffb04a',speed: 88,count: 6,size: 100,brightness: 100,path: 'float',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'drops',name: '水珠滴',icon: '💧',group: '梦幻粒子',kind: 'particles',shape: 'drops',desc: '一串浅蓝水珠横着滑过，清凉感。',paths: ['float','linear','diagonal','orbit'],countLabel: '数量',countMin: 1,countMax: 16,defaults: {palette: 'ocean',color: '#8fdcff',speed: 88,count: 7,size: 100,brightness: 100,path: 'linear',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'flowers',name: '小花仙',icon: '🌸',group: '梦幻粒子',kind: 'particles',shape: 'flowers',desc: '各种颜色的小花在账号旁打转。',paths: ['float','linear','diagonal','orbit'],countLabel: '数量',countMin: 1,countMax: 16,defaults: {palette: 'sakura',color: '#ffb3d1',speed: 88,count: 8,size: 100,brightness: 100,path: 'diagonal',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'mushrooms',name: '小蘑菇',icon: '🍄',group: '梦幻粒子',kind: 'particles',shape: 'mushrooms',desc: '红伞小蘑菇围着账号探头，森林感。',paths: ['float','linear','diagonal','orbit'],countLabel: '数量',countMin: 1,countMax: 16,defaults: {palette: 'warm',color: '#ff9d7a',speed: 88,count: 5,size: 100,brightness: 100,path: 'float',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'fruits',name: '水果糖',icon: '🍊',group: '梦幻粒子',kind: 'particles',shape: 'fruits',desc: '小橘子草莓樱桃飘在四周，甜甜的。',paths: ['float','linear','diagonal','orbit'],countLabel: '数量',countMin: 1,countMax: 16,defaults: {palette: 'warm',color: '#ffd07a',speed: 88,count: 6,size: 100,brightness: 100,path: 'float',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'candies',name: '糖果雨',icon: '🍬',group: '梦幻粒子',kind: 'particles',shape: 'candies',desc: '彩纸糖果从斜上方撒下来。',paths: ['float','linear','diagonal','orbit'],countLabel: '数量',countMin: 1,countMax: 16,defaults: {palette: 'rainbow',color: '#ffb3d9',speed: 88,count: 8,size: 100,brightness: 100,path: 'diagonal',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'planets',name: '迷你星球',icon: '🪐',group: '梦幻粒子',kind: 'particles',shape: 'planets',desc: '小行星绕着账号转一圈，像小宇宙。',paths: ['float','linear','diagonal','orbit'],countLabel: '数量',countMin: 1,countMax: 16,defaults: {palette: 'galaxy',color: '#b9a6ff',speed: 88,count: 5,size: 100,brightness: 100,path: 'orbit',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'bees',name: '小蜜蜂',icon: '🐝',group: '梦幻粒子',kind: 'particles',shape: 'bees',desc: '小蜜蜂在账号旁嗡嗡飞，黄黑配色。',paths: ['float','linear','diagonal','orbit'],countLabel: '数量',countMin: 1,countMax: 16,defaults: {palette: 'warm',color: '#ffd45e',speed: 88,count: 5,size: 100,brightness: 100,path: 'float',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'fish',name: '小鱼游',icon: '🐟',group: '梦幻粒子',kind: 'particles',shape: 'fish',desc: '几条小鱼横着游过账号，蓝色水感。',paths: ['float','linear','diagonal','orbit'],countLabel: '数量',countMin: 1,countMax: 16,defaults: {palette: 'ocean',color: '#7fd4ff',speed: 88,count: 6,size: 100,brightness: 100,path: 'linear',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'birds',name: '小鸟飞',icon: '🐦',group: '梦幻粒子',kind: 'particles',shape: 'birds',desc: '几只小鸟从左上斜飞到右下。',paths: ['float','linear','diagonal','orbit'],countLabel: '数量',countMin: 1,countMax: 16,defaults: {palette: 'aurora',color: '#b7e6ff',speed: 88,count: 5,size: 100,brightness: 100,path: 'diagonal',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'cats',name: '猫猫头',icon: '🐱',group: '梦幻粒子',kind: 'particles',shape: 'cats',desc: '一排猫猫头在头像边探头，可可爱爱。',paths: ['float','linear','diagonal','orbit'],countLabel: '数量',countMin: 1,countMax: 16,defaults: {palette: 'warm',color: '#ffcf9a',speed: 88,count: 6,size: 100,brightness: 100,path: 'float',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'dogs',name: '狗狗头',icon: '🐶',group: '梦幻粒子',kind: 'particles',shape: 'dogs',desc: '几只狗狗头围着账号转，摇摇晃晃。',paths: ['float','linear','diagonal','orbit'],countLabel: '数量',countMin: 1,countMax: 16,defaults: {palette: 'warm',color: '#f6c28b',speed: 88,count: 5,size: 100,brightness: 100,path: 'float',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'crowns',name: '小皇冠',icon: '👑',group: '梦幻粒子',kind: 'particles',shape: 'crowns',desc: '几顶金色小皇冠在头顶飘着，贵气款。',paths: ['float','linear','diagonal','orbit'],countLabel: '皇冠数量',countMin: 1,countMax: 6,defaults: {palette: 'warm',color: '#ffd66b',speed: 88,count: 4,size: 100,brightness: 100,path: 'float',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'gems',name: '宝石光',icon: '💎',group: '梦幻粒子',kind: 'particles',shape: 'gems',desc: '透亮小宝石沿轨道旋转，会闪冷光。',paths: ['float','linear','diagonal','orbit'],countLabel: '数量',countMin: 1,countMax: 16,defaults: {palette: 'ice',color: '#a9e3ff',speed: 88,count: 5,size: 100,brightness: 100,path: 'orbit',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'ribbons',name: '蝴蝶结',icon: '🎀',group: '梦幻粒子',kind: 'particles',shape: 'ribbons',desc: '粉蓝蝴蝶结在四周轻轻飘。',paths: ['float','linear','diagonal','orbit'],countLabel: '数量',countMin: 1,countMax: 16,defaults: {palette: 'sakura',color: '#ffb3c7',speed: 88,count: 5,size: 100,brightness: 100,path: 'float',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'balls',name: '球球跳',icon: '⚽',group: '梦幻粒子',kind: 'particles',shape: 'balls',desc: '几个小球斜着弹过账号，运动感。',paths: ['float','linear','diagonal','orbit'],countLabel: '数量',countMin: 1,countMax: 16,defaults: {palette: 'ice',color: '#e6f4ff',speed: 88,count: 5,size: 100,brightness: 100,path: 'diagonal',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'heartbeat',name: '爱心光晕',icon: '💗',group: '光与星',kind: 'glow',desc: '粉红双爱心光晕一呼一吸，比普通静光更甜。',paths: ['float'],countLabel: '光晕层数',countMin: 1,countMax: 3,defaults: {palette: 'sakura',color: '#ff8fb5',speed: 90,count: 2,size: 100,brightness: 105,path: 'float',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'aurora-veil',name: '极光帘',icon: '🌌',group: '光与星',kind: 'band',desc: '青绿紫三条光带绕着账号慢慢流，像一小片极光。',paths: ['linear','diagonal','orbit'],countLabel: '光带数量',countMin: 1,countMax: 3,defaults: {palette: 'aurora',color: '#7ff0c8',speed: 75,count: 2,size: 100,brightness: 100,path: 'orbit',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'prism-rainbow',name: '棱镜彩虹',icon: '🌈',group: '光与星',kind: 'band',desc: '彩虹渐变斜着扫过头像，亮而不刺眼。',paths: ['diagonal','linear'],countLabel: '光带数量',countMin: 1,countMax: 4,defaults: {palette: 'rainbow',color: '#ffc2e2',speed: 95,count: 2,size: 100,brightness: 100,path: 'diagonal',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'shooting-pair',name: '双流星',icon: '☄️',group: '光与星',kind: 'meteor',desc: '两颗冰蓝流星一起划过，尾部带长亮线。',paths: ['diagonal','linear'],countLabel: '流星数量',countMin: 1,countMax: 6,defaults: {palette: 'ice',color: '#bfe9ff',speed: 120,count: 2,size: 100,brightness: 100,path: 'diagonal',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'stardust-swirl',name: '星尘漩涡',icon: '🌀',group: '光与星',kind: 'particles',shape: 'stars',desc: '一圈小星星绕着账号慢慢旋，像小星尘漩涡。',paths: ['orbit','float'],countLabel: '星尘数量',countMin: 1,countMax: 20,defaults: {palette: 'violet',color: '#d9c8ff',speed: 75,count: 12,size: 100,brightness: 100,path: 'orbit',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'diamond-dust',name: '钻石尘',icon: '✧',group: '光与星',kind: 'particles',shape: 'stars',desc: '细碎冰蓝亮尘斜斜飘过，很轻很闪。',paths: ['diagonal','linear'],countLabel: '亮尘数量',countMin: 1,countMax: 18,defaults: {palette: 'ice',color: '#e6f7ff',speed: 86,count: 10,size: 100,brightness: 100,path: 'diagonal',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'moonlight',name: '月华',icon: '🌕',group: '光与星',kind: 'glow',desc: '奶蓝月光光晕，比普通静光更清冷柔和。',paths: ['float'],countLabel: '月晕层数',countMin: 1,countMax: 3,defaults: {palette: 'ice',color: '#cfe6ff',speed: 70,count: 2,size: 100,brightness: 105,path: 'float',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'flow-river',name: '流光河',icon: '🌊',group: '光与星',kind: 'band',desc: '青蓝光带横着流过头像，像一条小河。',paths: ['linear','diagonal'],countLabel: '光带数量',countMin: 1,countMax: 4,defaults: {palette: 'ocean',color: '#7fe6df',speed: 80,count: 2,size: 100,brightness: 100,path: 'linear',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'flow-sakura',name: '樱吹雪',icon: '🌸',group: '光与星',kind: 'band',desc: '粉白光带斜斜掠过，像一阵樱吹雪。',paths: ['diagonal','linear'],countLabel: '光带数量',countMin: 1,countMax: 3,defaults: {palette: 'sakura',color: '#ffd0e6',speed: 82,count: 1,size: 100,brightness: 100,path: 'diagonal',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'flow-galaxy',name: '银河带',icon: '🌠',group: '光与星',kind: 'band',desc: '紫蓝银河光带绕着头像转，带一点金粉。',paths: ['orbit','diagonal'],countLabel: '光带数量',countMin: 1,countMax: 3,defaults: {palette: 'galaxy',color: '#b9a6ff',speed: 78,count: 2,size: 100,brightness: 100,path: 'orbit',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'firefly-forest',name: '萤火森林',icon: '🧚',group: '光与星',kind: 'particles',shape: 'firefly',desc: '黄绿萤火在头像周围慢慢飘，森系安静。',paths: ['float','orbit'],countLabel: '萤火数量',countMin: 1,countMax: 16,defaults: {palette: 'leaf',color: '#d7ff9a',speed: 78,count: 9,size: 100,brightness: 100,path: 'float',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'firefly-blue',name: '蓝萤',icon: '💙',group: '光与星',kind: 'particles',shape: 'firefly',desc: '冰蓝萤火绕着头像转，像小小的蓝色星点。',paths: ['orbit','float'],countLabel: '蓝萤数量',countMin: 1,countMax: 14,defaults: {palette: 'ice',color: '#a9e6ff',speed: 88,count: 8,size: 100,brightness: 100,path: 'orbit',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'snow-globe',name: '雪球',icon: '❄️',group: '光与星',kind: 'particles',shape: 'snow',desc: '更细更密的雪在头像边慢慢飘，安静的冬日款。',paths: ['float','linear'],countLabel: '雪花数量',countMin: 1,countMax: 24,defaults: {palette: 'ice',color: '#f0fbff',speed: 68,count: 14,size: 100,brightness: 100,path: 'float',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'sun-gold',name: '金色朝阳',icon: '🌅',group: '光与星',kind: 'sun',desc: '重做后的太阳：多层柔光 + 细长短交错金芒 + 暖白核，不再像硬齿轮。',paths: ['float','orbit'],countLabel: '光芒条数',countMin: 8,countMax: 24,defaults: {palette: 'warm',color: '#ffc96b',speed: 62,count: 16,size: 100,brightness: 100,path: 'float',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'moon-stars',name: '月伴星',icon: '🌙',group: '光与星',kind: 'moon',desc: '一弯亮月带六颗小星，慢慢绕着头像走。',paths: ['orbit','float'],countLabel: '伴星数量',countMin: 2,countMax: 10,defaults: {palette: 'violet',color: '#d9c8ff',speed: 65,count: 6,size: 100,brightness: 100,path: 'orbit',twinkle: true,sway: true,posX: 0,posY: 0}},
    {id: 'lantern',name: '小灯笼',icon: '🏮',group: '小花园',kind: 'object',object: 'lantern',desc: '暖红小灯笼挂在账号边，灯芯轻轻闪。',paths: ['float','orbit'],countLabel: '数量',countMin: 1,countMax: 3,defaults: {palette: 'warm',color: '#ff8c6b',speed: 82,count: 1,size: 100,brightness: 100,path: 'float',twinkle: false,sway: true,posX: 0,posY: 0}},
    {id: 'mushroom-house',name: '蘑菇屋',icon: '🍄',group: '小花园',kind: 'object',object: 'mushroom',desc: '红伞白点小蘑菇屋，圆窗亮着暖光。',paths: ['float','orbit'],countLabel: '数量',countMin: 1,countMax: 3,defaults: {palette: 'sakura',color: '#ff9c7d',speed: 82,count: 1,size: 100,brightness: 100,path: 'float',twinkle: false,sway: true,posX: 0,posY: 0}},
    {id: 'teacup',name: '下午茶',icon: '🍵',group: '小花园',kind: 'object',object: 'teacup',desc: '青瓷小茶杯冒着两缕热气，可绕着转。',paths: ['float','orbit'],countLabel: '数量',countMin: 1,countMax: 3,defaults: {palette: 'leaf',color: '#9fe0c0',speed: 82,count: 1,size: 100,brightness: 100,path: 'float',twinkle: false,sway: true,posX: 0,posY: 0}},
    {id: 'gift-box',name: '礼物盒',icon: '🎁',group: '小花园',kind: 'object',object: 'gift',desc: '系着缎带的小礼盒，盒盖会轻轻晃。',paths: ['float','orbit'],countLabel: '数量',countMin: 1,countMax: 3,defaults: {palette: 'sakura',color: '#ff9cba',speed: 82,count: 1,size: 100,brightness: 100,path: 'float',twinkle: false,sway: true,posX: 0,posY: 0}},
    {id: 'storybook',name: '故事书',icon: '📖',group: '小花园',kind: 'object',object: 'book',desc: '摊开的奶白小书，书页会慢慢翻。',paths: ['float','orbit'],countLabel: '数量',countMin: 1,countMax: 3,defaults: {palette: 'warm',color: '#ffd28c',speed: 82,count: 1,size: 100,brightness: 100,path: 'float',twinkle: false,sway: true,posX: 0,posY: 0}},
    {id: 'camera',name: '小相机',icon: '📷',group: '小花园',kind: 'object',object: 'camera',desc: '复古小相机绕着账号转，镜头会反光。',paths: ['float','orbit'],countLabel: '数量',countMin: 1,countMax: 3,defaults: {palette: 'ice',color: '#9fd6ff',speed: 82,count: 1,size: 100,brightness: 100,path: 'orbit',twinkle: false,sway: true,posX: 0,posY: 0}},
    {id: 'rocket',name: '小火箭',icon: '🚀',group: '小花园',kind: 'object',object: 'rocket',desc: '胖胖小火箭围着头像转圈，尾焰亮亮的。',paths: ['float','orbit'],countLabel: '数量',countMin: 1,countMax: 3,defaults: {palette: 'aurora',color: '#8fe0ff',speed: 82,count: 1,size: 100,brightness: 100,path: 'orbit',twinkle: false,sway: true,posX: 0,posY: 0}},
    {id: 'saturn',name: '土星',icon: '🪐',group: '小花园',kind: 'object',object: 'saturn',desc: '带环小土星停在头像旁，星环慢慢摆。',paths: ['float','orbit'],countLabel: '数量',countMin: 1,countMax: 3,defaults: {palette: 'violet',color: '#d7b8ff',speed: 82,count: 1,size: 100,brightness: 100,path: 'float',twinkle: false,sway: true,posX: 0,posY: 0}},
    {id: 'crystal',name: '水晶',icon: '🔮',group: '小花园',kind: 'object',object: 'crystal',desc: '紫蓝水晶簇会反光，绕着头像转。',paths: ['float','orbit'],countLabel: '数量',countMin: 1,countMax: 3,defaults: {palette: 'violet',color: '#c7a8ff',speed: 82,count: 1,size: 100,brightness: 100,path: 'orbit',twinkle: false,sway: true,posX: 0,posY: 0}},
    {id: 'kite',name: '风筝',icon: '🪁',group: '小花园',kind: 'object',object: 'kite',desc: '菱形小风筝拖着尾巴在账号边飘。',paths: ['float','orbit'],countLabel: '数量',countMin: 1,countMax: 3,defaults: {palette: 'ice',color: '#9fe0ff',speed: 82,count: 1,size: 100,brightness: 100,path: 'float',twinkle: false,sway: true,posX: 0,posY: 0}},
    {id: 'balloon',name: '气球',icon: '🎈',group: '小花园',kind: 'object',object: 'balloon',desc: '三只彩色小气球轻轻上下晃。',paths: ['float','orbit'],countLabel: '数量',countMin: 1,countMax: 3,defaults: {palette: 'sakura',color: '#ff9fbf',speed: 82,count: 1,size: 100,brightness: 100,path: 'float',twinkle: false,sway: true,posX: 0,posY: 0}},
    {id: 'rose',name: '玫瑰',icon: '🌹',group: '小花园',kind: 'object',object: 'rose',desc: '一朵红玫瑰带两片叶，安静地摇。',paths: ['float','orbit'],countLabel: '数量',countMin: 1,countMax: 3,defaults: {palette: 'sakura',color: '#ff7d9a',speed: 82,count: 1,size: 100,brightness: 100,path: 'float',twinkle: false,sway: true,posX: 0,posY: 0}},
  ]
  RECIPE_LIST.push(...EXTRA_RECIPE_LIST)
  RECIPE_LIST.forEach(registerRecipe)

  const SHAPES = {
    stars: { glyphs: ['✦', '✧', '★', '⋆', '✩'], sizeMin: 9, sizeMax: 16, glow: 5, tw: [1.6, 3.2], floatDur: [2.6, 4.8], crossDur: [1.8, 3.4], rotate: false },
    petal: { glyphs: ['❀', '✿', '❁'], sizeMin: 8, sizeMax: 14, glow: 2.5, tw: [2.2, 3.8], floatDur: [3.0, 5.2], crossDur: [2.6, 4.4], rotate: true },
    snow: { glyphs: ['❄', '❅', '•'], sizeMin: 5, sizeMax: 13, glow: 4, tw: [2.0, 3.8], floatDur: [3.4, 6.0], crossDur: [3.0, 5.2], rotate: true },
    firefly: { glyphs: ['●'], sizeMin: 4, sizeMax: 8, glow: 6, tw: [1.4, 2.8], floatDur: [3.2, 5.8], crossDur: [2.8, 4.6], rotate: false },
    hearts: {glyphs: ['♥','♡','❤'],sizeMin: 8,sizeMax: 14,glow: 4,tw: [1.8,3.2],floatDur: [2.8,4.6],crossDur: [2.2,3.8],rotate: true},
    bubbles: {glyphs: ['○','◯','◦'],sizeMin: 7,sizeMax: 15,glow: 3,tw: [2.2,4],floatDur: [3.4,6],crossDur: [3,5.2],rotate: false},
    leaves: {glyphs: ['🍃','🍂','🌿'],sizeMin: 8,sizeMax: 14,glow: 2,tw: [2.4,4.2],floatDur: [3,5.4],crossDur: [2.8,4.8],rotate: true},
    clovers: {glyphs: ['🍀','☘'],sizeMin: 8,sizeMax: 13,glow: 3,tw: [2,3.6],floatDur: [2.8,4.8],crossDur: [2.4,4],rotate: true},
    notes: {glyphs: ['♪','♫','♩'],sizeMin: 9,sizeMax: 15,glow: 4,tw: [1.8,3.4],floatDur: [2.8,5],crossDur: [2.2,4],rotate: true},
    paws: {glyphs: ['🐾'],sizeMin: 8,sizeMax: 13,glow: 3,tw: [2.2,3.8],floatDur: [2.8,4.8],crossDur: [2.4,4.2],rotate: true},
    butterflies: {glyphs: ['🦋'],sizeMin: 8,sizeMax: 14,glow: 3,tw: [2,3.6],floatDur: [2.8,5],crossDur: [2.4,4.2],rotate: true},
    flames: {glyphs: ['🔥'],sizeMin: 8,sizeMax: 13,glow: 5,tw: [1.5,2.8],floatDur: [2.4,4],crossDur: [1.8,3.2],rotate: false},
    drops: {glyphs: ['💧','💦'],sizeMin: 7,sizeMax: 12,glow: 4,tw: [1.8,3.2],floatDur: [2.8,4.8],crossDur: [2.2,3.8],rotate: true},
    flowers: {glyphs: ['🌸','🌺','🌼','🌻'],sizeMin: 8,sizeMax: 14,glow: 3,tw: [2,3.6],floatDur: [3,5.2],crossDur: [2.6,4.4],rotate: true},
    mushrooms: {glyphs: ['🍄'],sizeMin: 8,sizeMax: 13,glow: 3,tw: [2,3.6],floatDur: [2.8,4.8],crossDur: [2.2,4],rotate: false},
    fruits: {glyphs: ['🍊','🍓','🍒','🍋'],sizeMin: 8,sizeMax: 13,glow: 3,tw: [2,3.6],floatDur: [2.8,4.8],crossDur: [2.2,4],rotate: false},
    candies: {glyphs: ['🍬','🍭','🍩'],sizeMin: 8,sizeMax: 14,glow: 3,tw: [1.8,3.4],floatDur: [2.8,5],crossDur: [2.2,4],rotate: true},
    planets: {glyphs: ['🪐','🌕','🌙','⭐'],sizeMin: 8,sizeMax: 14,glow: 4,tw: [2,3.8],floatDur: [3,5.2],crossDur: [2.6,4.4],rotate: true},
    bees: {glyphs: ['🐝'],sizeMin: 8,sizeMax: 13,glow: 3,tw: [1.6,2.8],floatDur: [2.4,4.2],crossDur: [2,3.4],rotate: false},
    fish: {glyphs: ['🐟','🐠','🐡'],sizeMin: 8,sizeMax: 14,glow: 3,tw: [2,3.6],floatDur: [3,5.2],crossDur: [2.6,4.4],rotate: false},
    birds: {glyphs: ['🕊','🐦','🐤'],sizeMin: 8,sizeMax: 14,glow: 3,tw: [1.8,3.2],floatDur: [2.8,4.8],crossDur: [2.2,3.8],rotate: false},
    cats: {glyphs: ['🐱','😺','😸'],sizeMin: 8,sizeMax: 14,glow: 3,tw: [2,3.6],floatDur: [2.8,4.6],crossDur: [2.2,3.8],rotate: false},
    dogs: {glyphs: ['🐶','🐕'],sizeMin: 8,sizeMax: 14,glow: 3,tw: [2,3.6],floatDur: [2.8,4.6],crossDur: [2.2,3.8],rotate: false},
    crowns: {glyphs: ['👑'],sizeMin: 8,sizeMax: 13,glow: 5,tw: [2,3.4],floatDur: [2.6,4.4],crossDur: [2,3.4],rotate: true},
    gems: {glyphs: ['💎'],sizeMin: 8,sizeMax: 13,glow: 6,tw: [1.6,3],floatDur: [2.6,4.6],crossDur: [2,3.6],rotate: true},
    ribbons: {glyphs: ['🎀'],sizeMin: 8,sizeMax: 14,glow: 3,tw: [2,3.6],floatDur: [2.8,4.8],crossDur: [2.4,4],rotate: true},
    balls: {glyphs: ['⚽','🏀','🎾','🏐'],sizeMin: 8,sizeMax: 14,glow: 2,tw: [2,3.6],floatDur: [2.6,4.4],crossDur: [2,3.4],rotate: true},
  }

  /* ── 小工具 ─────────────────────────────────────────────────────── */
  const clamp = (n, lo, hi, dft) => {
    const v = Number(n)
    return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : dft
  }
  function toHex6(v) {
    let c = String(v || '').replace('#', '')
    if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2]
    if (c.length === 4) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2]
    if (c.length === 8) c = c.slice(0, 6)
    return /^[0-9a-fA-F]{6}$/.test(c) ? '#' + c.toLowerCase() : '#ffffff'
  }
  function rgbOf(hex) {
    const h = toHex6(hex).slice(1)
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) }
  }
  function rgba(hex, a) {
    const c = rgbOf(hex)
    return `rgba(${c.r},${c.g},${c.b},${Math.max(0, Math.min(1, a))})`
  }
  function hash(str) {
    let h = 2166136261
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) }
    return h >>> 0
  }
  function rng(seed) {
    let t = seed >>> 0
    return function () {
      t += 0x6D2B79F5
      let r = Math.imul(t ^ (t >>> 15), 1 | t)
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296
    }
  }
  const deg = (rad) => rad * 180 / Math.PI

  /* ── 配置规整 ───────────────────────────────────────────────────── */
  function normalize(raw) {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
    // 旧版状态（没有 lightStyle 字段）第一次升级时，把上一版那团偏到上面的流光收回到默认样式①，
    // 否则旧配置里的 flow/posY:-40/brightness:160 会继续糊出一整条白光；之后用户再选配方会照常保留。
    const legacy = raw && typeof raw === 'object' && !Array.isArray(raw)
      && !('lightStyle' in src) && ('recipe' in src || 'palette' in src || 'brightness' in src || 'posY' in src)
    const use = legacy ? Object.assign({}, src, { recipe: 'still', speed: 100, size: 100, brightness: 100, posX: 0, posY: 0 }) : src
    const rid = typeof use.recipe === 'string' && RECIPES[use.recipe] ? use.recipe : DEFAULT.recipe
    const rec = RECIPES[rid] || RECIPES.still
    const d = Object.assign({}, DEFAULT, rec.defaults || {})
    const pick = (k) => (use[k] !== undefined ? use[k] : d[k])
    const palette = (typeof use.palette === 'string' && PALETTES[use.palette]) ? use.palette : (PALETTES[d.palette] ? d.palette : DEFAULT.palette)
    const rawColor = typeof pick('color') === 'string' && HEX_RE.test(pick('color')) ? pick('color').toLowerCase() : (HEX_RE.test(d.color) ? d.color : DEFAULT.color)
    const reqPath = pick('path')
    const path = rec.paths.indexOf(reqPath) >= 0 ? reqPath : (rec.paths.indexOf(d.path) >= 0 ? d.path : rec.paths[0] || 'float')
    const count = Math.round(clamp(pick('count'), rec.countMin || 1, rec.countMax || 24, d.count || 1))
    const lightStyle = (typeof use.lightStyle === 'string' && LIGHT_STYLES[use.lightStyle]) ? use.lightStyle : DEFAULT.lightStyle
    const lightMotion = (typeof use.lightMotion === 'string' && LIGHT_MOTIONS[use.lightMotion]) ? use.lightMotion : DEFAULT.lightMotion
    const avatarDecor = (typeof use.avatarDecor === 'string' && AVATAR_DECORS[use.avatarDecor]) ? use.avatarDecor : DEFAULT.avatarDecor
    const avatarBrightness = Math.round(clamp(pick('avatarBrightness'), 30, 150, 100))
    const petGroup = Math.round(clamp(use.petGroup, 0, Math.max(0, PET_GROUPS.length - 1), 0))
    const petCountCfg = Math.round(clamp(use.petCount, 1, MAX_PET_COUNT, DEFAULT.petCount || 4))
    const petMotion = use.petMotion !== false
    const petRate = Math.round(clamp(use.petRate, 1, 3, DEFAULT.petRate || 2))
    return {
      recipe: rid,
      palette,
      color: toHex6(rawColor),
      speed: Math.round(clamp(pick('speed'), 20, 300, d.speed || 100)),
      count,
      size: Math.round(clamp(pick('size'), 60, 180, d.size || 100)),
      brightness: Math.round(clamp(pick('brightness'), 30, 160, d.brightness || 100)),
      path,
      twinkle: pick('twinkle') !== false,
      sway: pick('sway') !== false,
      posX: Math.round(clamp(pick('posX'), -40, 40, d.posX || 0)),
      posY: Math.round(clamp(pick('posY'), -40, 40, d.posY || 0)),
      lightStyle,
      lightMotion,
      lightMusic: use.lightMusic === true,
      avatarDecor,
      avatarBrightness,
      pets: use.pets === true,
      petGroup,
      petCount: petCountCfg,
      petCountRandom: use.petCountRandom === true,
      petMotion,
      petPlay: use.petPlay !== false,
      petRate,
    }
  }

  function withRecipe(raw, id) {
    const rec = RECIPES[id] || RECIPES.still
    const cfg = normalize(raw)
    const keep = { lightStyle: cfg.lightStyle, lightMotion: cfg.lightMotion, lightMusic: cfg.lightMusic, avatarDecor: cfg.avatarDecor, avatarBrightness: cfg.avatarBrightness, pets: cfg.pets, petGroup: cfg.petGroup, petCount: cfg.petCount, petCountRandom: cfg.petCountRandom, petMotion: cfg.petMotion, petPlay: cfg.petPlay, petRate: cfg.petRate }
    const next = Object.assign({}, cfg, rec.defaults || {}, { recipe: rec.id }, keep)
    if (rec.paths.indexOf(next.path) < 0) next.path = rec.paths[0]
    next.count = clamp(next.count, rec.countMin || 1, rec.countMax || 24, (rec.defaults && rec.defaults.count) || 1)
    return normalize(next)
  }

  function colorsOf(cfg) {
    const c = cfg && typeof cfg === 'object' ? cfg : normalize(cfg)
    if (c.palette && c.palette !== 'custom' && PALETTES[c.palette] && PALETTES[c.palette].colors) return PALETTES[c.palette].colors.slice()
    return [toHex6(c.color || '#ffffff')]
  }

  /* ── 小 DOM 片段辅助 ────────────────────────────────────────────── */
  function cbox(w, h, inner, style) {
    return `<i class="gxC" style="width:${w}px;height:${h}px;margin-left:${-w / 2}px;margin-top:${-h / 2}px;${style || ''}">${inner}</i>`
  }

  function starLike(c, sz, delay, shape) {
    const glyphs = shape.glyphs
    const glyph = glyphs[Math.floor((delay * 97 + 13) % glyphs.length + glyphs.length) % glyphs.length]
    const txtShadow = `0 0 ${shape.glow}px ${rgba(c, .95)},0 0 ${shape.glow * 2}px ${rgba(c, .5)}`
    const twDur = (shape.tw[0] + (Math.abs(delay) * 0.37) % (shape.tw[1] - shape.tw[0] + 0.01)).toFixed(2)
    const rotDur = (4.2 + (Math.abs(delay) * 0.61) % 2.4).toFixed(2)
    const core = `<span class="gxTw" style="animation-duration:calc(${twDur}s * var(--gx-k,1));animation-delay:${delay.toFixed(2)}s">${glyph}</span>`
    const middle = shape.rotate
      ? `<span class="gxRot gxSw" style="animation-duration:calc(${rotDur}s * var(--gx-k,1));animation-delay:${delay.toFixed(2)}s">${core}</span>`
      : core
    return `<span class="gxBody gxGlyph" style="font-size:${sz.toFixed(1)}px;color:${c};text-shadow:${txtShadow}">${middle}</span>`
  }

  function fireflyBody(c, sz, delay, shape) {
    const twDur = (shape.tw[0] + (Math.abs(delay) * 0.4) % (shape.tw[1] - shape.tw[0] + 0.01)).toFixed(2)
    return `<span class="gxBody"><i class="gxFirefly gxTw" style="width:${sz.toFixed(1)}px;height:${sz.toFixed(1)}px;background:radial-gradient(circle at 50% 50%, #ffffff 0%, ${c} 36%, ${rgba(c, .38)} 62%, ${rgba(c, 0)} 76%);box-shadow:0 0 ${(sz * 1.5).toFixed(1)}px ${rgba(c, .82)};animation-duration:calc(${twDur}s * var(--gx-k,1));animation-delay:${delay.toFixed(2)}s"></i></span>`
  }

  /* ── 各画法 ─────────────────────────────────────────────────────── */
  function buildGlow(cfg, cols) {
    let html = ''
    const n = cfg.count
    for (let i = 0; i < n; i++) {
      const ratio = 1 - i * 0.23
      const d = Math.round(82 * ratio + i * 2)
      const c0 = cols[i % cols.length]
      const c1 = cols[(i + 1) % cols.length]
      const bg = `radial-gradient(circle, ${rgba(c0, .9)} 0%, ${rgba(c0, .5)} 28%, ${rgba(c1, .26)} 55%, ${rgba(c1, 0)} 74%)`
      html += cbox(d, d, `<i class="gxGlowHalo gxSw" style="background:${bg};animation-duration:calc(${(3.6 + i * 0.9).toFixed(1)}s * var(--gx-k,1));animation-delay:${(-i * 0.85).toFixed(2)}s;opacity:${(0.95 - i * 0.16).toFixed(2)}"></i>`)
    }
    const c0 = cols[0]
    html += cbox(26, 26, `<i class="gxGlowCore gxTw" style="background:radial-gradient(circle, ${rgba('#ffffff', .95)} 0%, ${rgba(c0, .85)} 35%, ${rgba(c0, 0)} 72%);animation-duration:calc(3.2s * var(--gx-k,1))"></i>`)
    return html
  }

  function buildBand(rec, cfg, cols) {
    let html = ''
    const n = cfg.count
    if (cfg.path === 'orbit') {
      for (let i = 0; i < n; i++) {
        const d = 58 + i * 16
        const c0 = cols[i % cols.length]
        const c1 = cols[(i + 1) % cols.length]
        const bg = `conic-gradient(from ${i * 70}deg, ${rgba(c0, 0)} 0deg, ${rgba(c0, 0)} 24deg, ${rgba(c0, .9)} 88deg, ${rgba(c1, .95)} 128deg, ${rgba(c1, 0)} 198deg, ${rgba(c1, 0)} 360deg)`
        const mask = 'radial-gradient(farthest-side, transparent calc(100% - 7px), #000 calc(100% - 6px))'
        html += cbox(d, d, `<i class="gxOrbitBand" style="background:${bg};-webkit-mask:${mask};mask:${mask};animation-duration:calc(${(3.0 + i * 0.7).toFixed(1)}s * var(--gx-k,1));animation-delay:${(-i * 0.5).toFixed(2)}s;${i % 2 ? 'animation-direction:reverse;' : ''}"></i>`)
      }
      return html
    }
    const diag = cfg.path === 'diagonal'
    for (let i = 0; i < n; i++) {
      const c0 = cols[i % cols.length]
      const c1 = cols[(i + 1) % cols.length]
      const h = 22 + (i % 2) * 10
      const yoff = (i - (n - 1) / 2) * 13
      const bg = `linear-gradient(90deg, ${rgba(c0, 0)} 0%, ${rgba(c0, .32)} 16%, ${rgba(c0, .92)} 42%, ${rgba('#ffffff', .95)} 50%, ${rgba(c1, .9)} 58%, ${rgba(c1, 0)} 100%)`
      html += `<i class="gxBandWrap" style="${diag ? 'transform:rotate(-17deg);' : ''}"><i class="gxBand gxBandMove" style="height:${h}px;top:calc(50% - ${h / 2}px + ${yoff}px);background:${bg};animation-duration:calc(${(2.5 + i * 0.45).toFixed(2)}s * var(--gx-k,1));animation-delay:${(-i * 0.7).toFixed(2)}s"></i></i>`
    }
    return html
  }

  function buildMeteor(rec, cfg, cols) {
    const n = cfg.count
    const diag = cfg.path !== 'linear'
    const rand = rng(hash('meteor|' + cfg.path + '|' + n))
    let html = ''
    for (let i = 0; i < n; i++) {
      const c = cols[i % cols.length]
      const ox = (rand() * 2 - 1) * 20
      const oy = (rand() * 2 - 1) * 26
      const dur = 1.25 + rand() * 1.55
      const delay = -rand() * dur * 2.6
      const len = 22 + rand() * 14
      const bg = `linear-gradient(90deg, ${rgba(c, 0)} 0%, ${rgba(c, .45)} 35%, ${rgba(c, .95)} 78%, #ffffff 100%)`
      html += `<i class="gxMeteor ${diag ? 'gxMeteorDiag' : 'gxMeteorLin'}" style="--ox:${ox.toFixed(1)}px;--oy:${oy.toFixed(1)}px;width:${len.toFixed(1)}px;background:${bg};box-shadow:0 0 6px ${rgba(c, .5)};animation-duration:calc(${dur.toFixed(2)}s * var(--gx-k,1));animation-delay:${delay.toFixed(2)}s"></i>`
    }
    return html
  }

  function buildParticles(rec, cfg, cols) {
    const shape = SHAPES[rec.shape] || SHAPES.stars
    const n = cfg.count
    const rand = rng(hash(rec.id + '|' + cfg.path + '|' + n))
    const bodyFor = (c, sz, delay) => rec.shape === 'firefly'
      ? fireflyBody(c, sz, delay, shape)
      : starLike(c, sz, delay, shape)
    let html = ''

    if (cfg.path === 'orbit') {
      const dur = 10.5 + Math.min(4, n * 0.15)
      html += `<i class="gxRing" style="animation-duration:calc(${dur.toFixed(1)}s * var(--gx-k,1))">`
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 360 + (rand() - 0.5) * 16
        const rad = 32 + rand() * 13
        const c = cols[i % cols.length]
        const sz = shape.sizeMin + rand() * (shape.sizeMax - shape.sizeMin)
        const delay = -rand() * 3.2
        html += `<i class="gxOrb" style="--a:${a.toFixed(1)}deg;--r:${rad.toFixed(1)}px"><i class="gxOrbFix" style="animation-duration:calc(${dur.toFixed(1)}s * var(--gx-k,1))">${bodyFor(c, sz, delay)}</i></i>`
      }
      html += '</i>'
      return html
    }

    if (cfg.path === 'float') {
      for (let i = 0; i < n; i++) {
        const ang = (i / Math.max(1, n)) * Math.PI * 2 + (rand() - 0.5) * 0.75
        const rad = 17 + rand() * 27
        const x = Math.cos(ang) * rad
        const y = Math.sin(ang) * rad * 0.86
        const dx = (rand() * 2 - 1) * 8
        const dy = -(3 + rand() * 8)
        const dur = shape.floatDur[0] + rand() * (shape.floatDur[1] - shape.floatDur[0])
        const delay = -rand() * dur
        const c = cols[i % cols.length]
        const sz = shape.sizeMin + rand() * (shape.sizeMax - shape.sizeMin)
        const twDelay = -rand() * 2.4
        html += `<i class="gxSlot" style="left:calc(50% + ${x.toFixed(1)}px);top:calc(50% + ${y.toFixed(1)}px)"><i class="gxMove gxFloat" style="--dx:${dx.toFixed(1)}px;--dy:${dy.toFixed(1)}px;animation-duration:calc(${dur.toFixed(2)}s * var(--gx-k,1));animation-delay:${delay.toFixed(2)}s">${bodyFor(c, sz, twDelay)}</i></i>`
      }
      return html
    }

    const diag = cfg.path === 'diagonal'
    for (let i = 0; i < n; i++) {
      const c = cols[i % cols.length]
      const sz = shape.sizeMin + rand() * (shape.sizeMax - shape.sizeMin)
      const dur = shape.crossDur[0] + rand() * (shape.crossDur[1] - shape.crossDur[0])
      const ox = (rand() * 2 - 1) * 22
      const oy = (rand() * 2 - 1) * 30
      const delay = -rand() * dur
      const twDelay = -rand() * 2.4
      html += `<i class="gxSlot" style="left:50%;top:50%"><i class="gxMove ${diag ? 'gxPDiag' : 'gxPLinear'}" style="--ox:${ox.toFixed(1)}px;--oy:${oy.toFixed(1)}px;animation-duration:calc(${dur.toFixed(2)}s * var(--gx-k,1));animation-delay:${delay.toFixed(2)}s">${bodyFor(c, sz, twDelay)}</i></i>`
    }
    return html
  }

  function buildSun(rec, cfg, cols) {
    // 2026-12-22 11:20 重做：不再一圈硬齿轮。三层柔光 + 细长短交错金芒 + 暖白核，旋转流畅
    const c0 = cols[0]
    const c1 = cols[1 % cols.length]
    const c2 = cols[2 % cols.length]
    const rays = Math.round(clamp(cfg.count, 8, 24, 16))
    const seg = 360 / rays
    const rayW = Math.min(3.4, seg * 0.20)
    const orbit = cfg.path === 'orbit'
    const halo1 = `radial-gradient(circle, ${rgba(c1, .58)} 0%, ${rgba(c0, .42)} 24%, ${rgba(c0, .18)} 48%, ${rgba(c0, 0)} 72%)`
    const halo2 = `radial-gradient(circle, ${rgba('#fff6dc', .5)} 0%, ${rgba(c0, .2)} 36%, transparent 66%)`
    const fineRays = `repeating-conic-gradient(from 0deg, ${rgba(c2, .88)} 0deg ${rayW.toFixed(2)}deg, ${rgba(c2, 0)} ${rayW.toFixed(2)}deg ${seg.toFixed(2)}deg)`
    const softRays = `repeating-conic-gradient(from ${(seg / 2).toFixed(2)}deg, ${rgba(c0, .55)} 0deg ${(rayW * 2.6).toFixed(2)}deg, ${rgba(c0, 0)} ${(rayW * 2.6).toFixed(2)}deg ${seg.toFixed(2)}deg)`
    const maskFine = 'radial-gradient(farthest-side, transparent 40%, #000 46%, #000 74%, transparent 86%)'
    const maskSoft = 'radial-gradient(farthest-side, transparent 34%, #000 42%, #000 68%, transparent 84%)'
    const rotate = orbit ? 9 : 20
    return cbox(108, 108, `<i class="gxSunHalo gxSw" style="background:${halo1};filter:blur(7px);animation-duration:calc(${orbit ? 4.6 : 4.0}s * var(--gx-k,1))"></i>`)
      + cbox(92, 92, `<i class="gxSunRays" style="background:${softRays};-webkit-mask:${maskSoft};mask:${maskSoft};filter:blur(1.6px);opacity:.72;animation-duration:calc(${rotate * 1.25}s * var(--gx-k,1));animation-direction:reverse"></i>`)
      + cbox(88, 88, `<i class="gxSunRays" style="background:${fineRays};-webkit-mask:${maskFine};mask:${maskFine};animation-duration:calc(${rotate}s * var(--gx-k,1))"></i>`)
      + cbox(42, 42, `<i class="gxSunCore" style="background:${halo2};filter:blur(2.4px);animation-duration:calc(3.6s * var(--gx-k,1))"></i>`)
      + cbox(27, 27, `<i class="gxSunCore gxTw" style="background:radial-gradient(circle at 42% 38%, ${rgba('#fffdf2', .98)} 0%, ${rgba(c1, .96)} 38%, ${rgba(c0, .82)} 66%, ${rgba(c0, 0)} 100%);box-shadow:0 0 18px 5px ${rgba(c1, .55)};animation-duration:calc(3.0s * var(--gx-k,1))"></i>`)
  }

    function buildMoon(rec, cfg, cols) {
    const c0 = cols[0]
    const orbit = cfg.path === 'orbit'
    const stars = Math.max(0, cfg.count - 1)
    const moonInner = `<span class="gxBody"><span class="gxMoonWrap gxTw" style="animation-duration:calc(3.4s * var(--gx-k,1))"><i class="gxMoonShape" style="background:${c0};filter:drop-shadow(0 0 6px ${rgba(c0, .85)});"></i></span></span>`
    let html = ''
    if (orbit) {
      const dur = 11
      html += `<i class="gxRing" style="animation-duration:calc(${dur}s * var(--gx-k,1))"><i class="gxOrb" style="--a:-35deg;--r:40px"><i class="gxOrbFix" style="animation-duration:calc(${dur}s * var(--gx-k,1))">${moonInner}</i></i></i>`
      if (stars > 0) {
        const sd = 17
        const rand = rng(hash('moonstars|' + stars))
        html += `<i class="gxRing" style="animation-duration:calc(${sd}s * var(--gx-k,1));animation-direction:reverse;">`
        for (let i = 0; i < stars; i++) {
          const a = (i / stars) * 360 + rand() * 20
          const rad = 28 + rand() * 12
          const c = cols[(i + 1) % cols.length]
          const sz = 5 + rand() * 5
          html += `<i class="gxOrb" style="--a:${a.toFixed(1)}deg;--r:${rad.toFixed(1)}px"><i class="gxOrbFix" style="animation-duration:calc(${sd}s * var(--gx-k,1))">${starLike(c, sz, -(rand() * 2.6), SHAPES.stars)}</i></i>`
        }
        html += '</i>'
      }
      return html
    }
    const c1 = cols[1 % cols.length]
    html += `<i class="gxSlot" style="left:calc(50% + 24px);top:calc(50% - 25px)"><i class="gxMove gxFloat" style="--dx:3px;--dy:-5px;animation-duration:calc(3.8s * var(--gx-k,1))">${moonInner}</i></i>`
    if (stars > 0) {
      const rand = rng(hash('moonstars|' + stars + '|float'))
      for (let i = 0; i < stars; i++) {
        const ang = (i / stars) * Math.PI * 2 + 0.5
        const rad = 30 + rand() * 13
        const x = Math.cos(ang) * rad
        const y = Math.sin(ang) * rad * 0.82
        const c = cols[(i + 1) % cols.length] || c1
        const sz = 5 + rand() * 5
        html += `<i class="gxSlot" style="left:calc(50% + ${x.toFixed(1)}px);top:calc(50% + ${y.toFixed(1)}px)"><i class="gxMove gxFloat" style="--dx:${((rand() * 2 - 1) * 5).toFixed(1)}px;--dy:${(-3 - rand() * 5).toFixed(1)}px;animation-duration:calc(${(3.2 + rand() * 1.8).toFixed(1)}s * var(--gx-k,1));animation-delay:${(-rand() * 3).toFixed(2)}s">${starLike(c, sz, -rand() * 2.4, SHAPES.stars)}</i></i>`
      }
    }
    return html
  }

  function objectSvg(kind, cols) {
    const c0 = cols[0]
    const c1 = cols[1 % cols.length] || c0
    const c2 = cols[2 % cols.length] || c1
    if (kind === 'flower') {
      const petals = [0, 72, 144, 216, 288].map((a) => `<ellipse cx="15" cy="6.4" rx="5.1" ry="6.3" fill="${a % 144 === 0 ? c0 : c1}" transform="rotate(${a} 15 13)"/>`).join('')
      return `<svg width="30" height="38" viewBox="0 0 30 38" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M15 18 C14.4 24 15.2 30 15 37" stroke="#77cf8d" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M15 25.5 C11 23 7 24 5 27.5 C9 28.5 12.5 27.7 15 25.5Z" fill="#6fc784"/><path d="M15 29.5 C19 27 23 28 25 31.5 C21 32.5 17.5 31.7 15 29.5Z" fill="#6fc784"/>${petals}<circle cx="15" cy="13" r="4.1" fill="#ffe9a8"/><circle cx="13.8" cy="11.9" r="1.4" fill="#ffffff" opacity=".8"/></svg>`
    }
    if (kind === 'tree') {
      return `<svg width="36" height="42" viewBox="0 0 36 42" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M18 40 C17 33 18 27 18 22" stroke="#a9744f" stroke-width="3.2" stroke-linecap="round"/><path d="M18 31 L12 26 M18 34 L24 29" stroke="#a9744f" stroke-width="2" stroke-linecap="round"/><circle cx="18" cy="15" r="10" fill="${c0}"/><circle cx="10.5" cy="20" r="7.4" fill="${c1}"/><circle cx="25.5" cy="20" r="7.4" fill="${c2}"/><circle cx="18" cy="7.5" r="6.4" fill="${c1}"/><circle cx="14" cy="14" r="2" fill="#ffffff" opacity=".28"/><circle cx="23" cy="16" r="1.5" fill="#ffffff" opacity=".22"/></svg>`
    }
    if (kind === 'house') {
      return `<svg width="40" height="40" viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><linearGradient id="gxHouseRoof${c0.slice(1)}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c0}"/><stop offset="1" stop-color="${c1}"/></linearGradient></defs><path d="M28.5 9.5 C29.5 6.6 27.2 4.8 28.2 2.6" fill="none" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round" opacity=".48"/><path d="M31.5 10 C32.2 7.8 31 6.2 31.6 4.6" fill="none" stroke="#ffffff" stroke-width=".9" stroke-linecap="round" opacity=".34"/><rect x="27" y="10" width="4.4" height="8.5" rx="1.1" fill="#c98a5e"/><rect x="26.4" y="9.2" width="5.6" height="2" rx="1" fill="#a56c47"/><path d="M4 19.4 L20 4.8 L36 19.4 Z" fill="url(#gxHouseRoof${c0.slice(1)})" stroke="#9a4e32" stroke-width=".8" stroke-linejoin="round"/><path d="M8.2 18 L20 7.4 L31.8 18" fill="none" stroke="#ffe8c0" stroke-width=".8" opacity=".55"/><rect x="8" y="19" width="24" height="16.2" rx="2" fill="#fff0dc" stroke="#b88a62" stroke-width=".7"/><path d="M8 26.2 H32" stroke="#e8c8a4" stroke-width=".7" opacity=".8"/><rect x="11.4" y="21.6" width="6" height="4.2" rx="1" fill="#ffe7a0" opacity=".92"/><path d="M14.4 21.6 V25.8 M11.4 23.7 H17.4" stroke="#b88a62" stroke-width=".6"/><rect class="gxWin gxTw" x="22.2" y="22.2" width="6" height="6.2" rx="1.3" fill="#ffdf7a" stroke="#b07a3a" stroke-width=".7"/><path d="M25.2 22.2 V28.4 M22.2 25.3 H28.2" stroke="#b07a3a" stroke-width=".65"/><path d="M16 35.2 V28.4 C16 26.3 17.7 25 18.8 25 C19.9 25 21.6 26.3 21.6 28.4 V35.2 Z" fill="#8b5e3c" stroke="#6d4629" stroke-width=".6"/><circle cx="20.3" cy="30.8" r=".6" fill="#ffe7a0"/><ellipse cx="5.5" cy="35.6" rx="4" ry="2.2" fill="#7fc184"/><ellipse cx="34.5" cy="35.6" rx="4.2" ry="2.3" fill="#6fb37a"/><path d="M14 35.4 H26" stroke="#d9c2a3" stroke-width="1.6" stroke-linecap="round"/></svg>`
    }
    if (kind === 'lantern') {
      return `<svg width="28" height="40" viewBox="0 0 28 40" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M14 4 V8" stroke="#c9915a" stroke-width="1.2"/><rect x="8" y="7.2" width="12" height="3" rx="1.4" fill="#ffd477"/><ellipse cx="14" cy="19" rx="9" ry="10" fill="${c0}" stroke="#a53d2c" stroke-width=".9"/><ellipse cx="14" cy="19" rx="5.4" ry="7.8" fill="#ffd27a" opacity=".8" class="gxTw"/><path d="M7 14 C10 17 18 17 21 14 M7 24 C10 21 18 21 21 24" fill="none" stroke="${c1}" stroke-width="1.1"/><rect x="9.5" y="28.4" width="9" height="2.6" rx="1" fill="#ffd477"/><path d="M14 31 V36 M11.8 36 L10.4 39 M14 36 V39.6 M16.2 36 L17.6 39" stroke="${c1}" stroke-width="1.1" stroke-linecap="round"/></svg>`
    }
    if (kind === 'mushroom') {
      return `<svg width="34" height="36" viewBox="0 0 34 36" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M13 31 C13 22 12.6 18 16.8 16.4 C21 18 20.6 22 20.6 31 C18.4 32.6 15.2 32.6 13 31 Z" fill="#fff2df" stroke="#b98d6a" stroke-width=".8"/><path d="M3.5 19 C4.5 10.2 10.4 5 17 5 C23.6 5 29.5 10.2 30.5 19 C24.5 22.4 9.5 22.4 3.5 19 Z" fill="${c0}" stroke="#a04d3d" stroke-width=".9"/><circle cx="11" cy="12.8" r="2.2" fill="#fff6e8"/><circle cx="20.5" cy="9.8" r="1.8" fill="#fff6e8"/><circle cx="24" cy="15.6" r="2.4" fill="#fff6e8"/><circle cx="15.5" cy="17.2" r="1.4" fill="#fff6e8"/><rect class="gxWin gxTw" x="14" y="24" width="4.6" height="5.2" rx="2.2" fill="#ffe38a" stroke="#b98d6a" stroke-width=".6"/><ellipse cx="7" cy="31.5" rx="5" ry="2.2" fill="#7fc184"/><ellipse cx="27" cy="31.5" rx="5" ry="2.2" fill="#6fb37a"/></svg>`
    }
    if (kind === 'teacup') {
      return `<svg width="34" height="32" viewBox="0 0 34 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M12 5 C10 2.8 14 2 12 .6 M18 5 C16 2.8 20 2 18 .6" fill="none" stroke="#e8fbff" stroke-width="1.2" stroke-linecap="round" opacity=".75"/><path d="M6 10 H26 V18 C26 23.8 21.8 26.8 16 26.8 C10.2 26.8 6 23.8 6 18 Z" fill="${c0}" stroke="#4d8d7d" stroke-width=".9"/><path d="M6 13 H25" stroke="#fff" stroke-width="1.2" opacity=".35"/><path d="M26 13 C32 13 32 21 26 20.5" fill="none" stroke="#4d8d7d" stroke-width="1.5"/><ellipse cx="16" cy="27" rx="12" ry="2.6" fill="#e2f7ef" stroke="#4d8d7d" stroke-width=".7"/><path d="M11 17 C14 19 18 19 21 17" fill="none" stroke="${c1}" stroke-width="1" opacity=".8"/></svg>`
    }
    if (kind === 'gift') {
      return `<svg width="34" height="34" viewBox="0 0 34 34" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect x="8" y="8" width="18" height="6" rx="1.4" fill="${c1}"/><rect x="6.5" y="14" width="21" height="14.5" rx="2" fill="${c0}" stroke="#9c4f68" stroke-width=".8"/><rect x="15.5" y="8" width="3" height="20.5" fill="#ffe38a"/><path d="M17 8 C13 3.6 9 6 12.5 9 Z M17 8 C21 3.6 25 6 21.5 9 Z" fill="#ffe38a" stroke="#b8882e" stroke-width=".7"/><circle cx="17" cy="8" r="2" fill="#fff1b2"/><path d="M6.5 20.5 H27.5" stroke="#ffffff" stroke-width=".7" opacity=".25"/></svg>`
    }
    if (kind === 'book') {
      return `<svg width="38" height="28" viewBox="0 0 38 28" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M19 8 C14 5 8 4.6 3 6 V22 C8 20.6 14 21 19 24 C24 21 30 20.6 35 22 V6 C30 4.6 24 5 19 8 Z" fill="#fff4e2" stroke="#9a7652" stroke-width=".9"/><path d="M19 8 V24" stroke="#b8926a" stroke-width="1"/><path d="M6 9.4 C10 8.6 14 9 17 10.6 M6 13 C10 12.2 14 12.6 17 14.2 M21 10.6 C24 9 28 8.6 32 9.4 M21 14.2 C24 12.6 28 12.2 32 13" fill="none" stroke="#c9a882" stroke-width=".7"/><path class="gxWin gxTw" d="M21 15.6 C24 14 28 13.6 32 14.4 V20 C28 19.2 24 19.6 21 21.2 Z" fill="${c1}" opacity=".38"/></svg>`
    }
    if (kind === 'camera') {
      return `<svg width="36" height="28" viewBox="0 0 36 28" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect x="5" y="8" width="26" height="17" rx="4" fill="${c0}" stroke="#35567a" stroke-width=".9"/><path d="M12 8 L14 5 H22 L24 8 Z" fill="${c1}"/><circle cx="18" cy="16.4" r="6.3" fill="#1e2a3a" stroke="#d6ecff" stroke-width="1.2"/><circle cx="18" cy="16.4" r="3.4" fill="#5b86b8"/><circle cx="16.5" cy="14.9" r="1.2" fill="#ffffff" opacity=".85"/><circle cx="28" cy="11.5" r="1.1" fill="#ffd477"/><rect x="8" y="10.6" width="4" height="2" rx="1" fill="#ffffff" opacity=".5"/></svg>`
    }
    if (kind === 'rocket') {
      return `<svg width="28" height="38" viewBox="0 0 28 38" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M14 3 C21 8 22 17 20 25 H8 C6 17 7 8 14 3 Z" fill="#f3f7ff" stroke="#6f8fb8" stroke-width=".9"/><path d="M14 3 C18 7 19.5 13 19.5 18 H8.5 C8.5 13 10 7 14 3 Z" fill="${c0}" stroke="#4e7fa8" stroke-width=".8"/><circle cx="14" cy="14" r="3.2" fill="#bfe9ff" stroke="#4e7fa8" stroke-width=".9"/><circle cx="13" cy="13" r="1" fill="#fff"/><path d="M8 21 C4 23 3 27 4 30 C6 27 8 26 10 25 Z M20 21 C24 23 25 27 24 30 C22 27 20 26 18 25 Z" fill="${c1}" stroke="#8f4d3a" stroke-width=".8"/><path class="gxWin gxTw" d="M10.5 26 C10.5 31 12 34 14 37 C16 34 17.5 31 17.5 26 Z" fill="#ffb14a" opacity=".92"/><path d="M12.4 27 C12.8 30 13.3 32 14 34 C14.7 32 15.2 30 15.6 27 Z" fill="#fff2b8"/></svg>`
    }
    if (kind === 'saturn') {
      return `<svg width="40" height="32" viewBox="0 0 40 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><ellipse cx="20" cy="16" rx="18" ry="6.2" transform="rotate(-16 20 16)" fill="none" stroke="${c1}" stroke-width="2" opacity=".82"/><circle cx="20" cy="16" r="8.8" fill="${c0}" stroke="#8f78c4" stroke-width=".8"/><path d="M12 14 C15 12 20 11.4 27.5 13.6" fill="none" stroke="#fff3c8" stroke-width="1.3" opacity=".55"/><path d="M5 19 C10 24 27 25 35 18.5" fill="none" stroke="${c2}" stroke-width="1.6" opacity=".92"/><circle cx="12.8" cy="13.8" r="1.2" fill="#ffffff" opacity=".7"/></svg>`
    }
    if (kind === 'crystal') {
      return `<svg width="30" height="36" viewBox="0 0 30 36" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M15 3 L21 12 L18 29 L12 29 L9 12 Z" fill="${c0}" stroke="#7960b8" stroke-width=".9"/><path d="M15 3 L15 29 M9 12 L21 12" stroke="#ffffff" stroke-width=".8" opacity=".55"/><path d="M7 16 L11 21 L10 31 L5.5 29 Z" fill="${c1}" stroke="#7960b8" stroke-width=".8" opacity=".88"/><path d="M23 15 L26 22 L24.5 30 L20.5 29 L21 21 Z" fill="${c2}" stroke="#7960b8" stroke-width=".8" opacity=".9"/><path class="gxTw" d="M17.5 8 l.8 1.8 1.8.8-1.8.8-.8 1.8-.8-1.8-1.8-.8 1.8-.8z" fill="#fff8d6"/></svg>`
    }
    if (kind === 'kite') {
      return `<svg width="32" height="40" viewBox="0 0 32 40" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M16 2 L27 15 L16 27 L5 15 Z" fill="${c0}" stroke="#3f7da8" stroke-width=".9"/><path d="M16 2 V27 M5 15 H27" stroke="#eef8ff" stroke-width=".8" opacity=".8"/><path d="M16 27 C12 31 20 33 15 38" fill="none" stroke="${c1}" stroke-width="1.2" stroke-linecap="round"/><path d="M13 31 l-2.5-1.4 v2.8 Z M18 35 l2.5-1.4 v2.8 Z" fill="#ff9db5"/></svg>`
    }
    if (kind === 'balloon') {
      return `<svg width="32" height="40" viewBox="0 0 32 40" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M11 22 C10 28 14 31 11 37" fill="none" stroke="#e4c49c" stroke-width=".8"/><path d="M21 20 C22 27 18 30 21 36" fill="none" stroke="#e4c49c" stroke-width=".8"/><ellipse cx="11" cy="14" rx="7.3" ry="8.8" fill="${c0}" stroke="#9e4f6c" stroke-width=".8"/><ellipse cx="20.5" cy="12" rx="6.6" ry="8" fill="${c1}" stroke="#8e5d9e" stroke-width=".8"/><ellipse cx="9" cy="11" rx="1.8" ry="2.4" fill="#ffffff" opacity=".5"/><path d="M11 23 l2 2.6 h-4 Z" fill="${c0}"/><path d="M20.5 20 l1.8 2.4 h-3.6 Z" fill="${c1}"/></svg>`
    }
    if (kind === 'rose') {
      return `<svg width="28" height="38" viewBox="0 0 28 38" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M14 18 C13.4 24 14.4 30 14 37" stroke="#5c9a62" stroke-width="2" stroke-linecap="round"/><path d="M14 26 C9 23 5 25 4 28 C8 29 12 28 14 26 Z" fill="#6fb879"/><path d="M14 30 C19 27 23 29 24 32 C20 33 16 32 14 30 Z" fill="#5c9a62"/><circle cx="14" cy="12" r="8.4" fill="${c0}" stroke="#9b3d51" stroke-width=".8"/><path d="M8 10 C11 6 17 6 20 10 C18 13 11 14 8 10 Z M10 15 C12 18 17 18 19 15 C17 12 12 12 10 15 Z" fill="${c1}" opacity=".85"/><path d="M14 8 C16 10 16 13 14 15 C12 13 12 10 14 8 Z" fill="#ffd4dd" opacity=".8"/></svg>`
    }
        // doll：小熊玩偶
    return `<svg width="32" height="34" viewBox="0 0 32 34" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><circle cx="7" cy="9" r="4.2" fill="${c0}"/><circle cx="25" cy="9" r="4.2" fill="${c0}"/><circle cx="7" cy="9" r="2" fill="${c1}" opacity=".65"/><circle cx="25" cy="9" r="2" fill="${c1}" opacity=".65"/><circle cx="16" cy="12" r="8.2" fill="${c0}"/><ellipse cx="16" cy="25" rx="8.4" ry="8" fill="${c1}"/><ellipse cx="11.5" cy="28" rx="3" ry="4" fill="${c0}"/><ellipse cx="20.5" cy="28" rx="3" ry="4" fill="${c0}"/><ellipse cx="16" cy="14" rx="4.2" ry="3.3" fill="#fff3e2"/><circle cx="13" cy="11" r="1.2" fill="#3a2a2a"/><circle cx="19" cy="11" r="1.2" fill="#3a2a2a"/><ellipse cx="16" cy="13.2" rx="1.5" ry="1.1" fill="#4a3030"/><path d="M16 15.6 v1.5 M14.6 17 q1.4 1 2.8 0" stroke="#6a4a4a" stroke-width=".9" fill="none" stroke-linecap="round"/></svg>`
  }

  function buildObject(rec, cfg, cols) {
    const kind = rec.object || 'flower'
    const svg = objectSvg(kind, cols)
    const n = cfg.count
    const rand = rng(hash(rec.id + '|' + cfg.path + '|' + n))
    const startAngle = { flower: 140, tree: -28, house: -38, doll: -58, lantern: -50, mushroom: 130, teacup: -28, gift: 35, book: 95, camera: -20, rocket: 25, saturn: -42, crystal: 150, kite: -32, balloon: -48, rose: 120 }[kind] || -30
    const radius = { flower: 36, tree: 34, house: 35, doll: 32, teacup: 35, book: 36, saturn: 35, balloon: 34 }[kind] || 34
    const swayDur = { flower: 2.4, tree: 3.4, house: 3.0, doll: 2.2, rocket: 2.0, balloon: 3.6, kite: 2.6 }[kind] || 2.6
    const glow = rgba(cols[0], 0.5)
    const body = (delay) => `<span class="gxObj" style="--gx-obj-glow:${glow}"><span class="gxSway gxSw" style="animation-duration:calc(${swayDur}s * var(--gx-k,1));animation-delay:${delay.toFixed(2)}s">${svg}</span></span>`
    let html = ''
    if (cfg.path === 'orbit') {
      const dur = { flower: 15, tree: 19, house: 18, doll: 14, rocket: 11, camera: 14, crystal: 15, balloon: 16 }[kind] || 16
      html += `<i class="gxRing" style="animation-duration:calc(${dur}s * var(--gx-k,1))">`
      for (let i = 0; i < n; i++) {
        const ang = startAngle + (i * 360 / n) + (rand() - 0.5) * 10
        const rad = radius + (rand() - 0.5) * 4
        const delay = -rand() * 1.4
        html += `<i class="gxOrb" style="--a:${ang.toFixed(1)}deg;--r:${rad.toFixed(1)}px"><i class="gxOrbFix" style="animation-duration:calc(${dur}s * var(--gx-k,1))">${body(delay)}</i></i>`
      }
      html += '</i>'
      return html
    }
    for (let i = 0; i < n; i++) {
      const ang = (startAngle + i * 360 / n) * Math.PI / 180
      const rad = radius + (rand() - 0.5) * 4
      const x = Math.cos(ang) * rad
      const y = Math.sin(ang) * rad
      const dur = 3.0 + rand() * 1.6
      const delay = -rand() * dur
      const swayDelay = -rand() * 1.6
      html += `<i class="gxSlot" style="left:calc(50% + ${x.toFixed(1)}px);top:calc(50% + ${y.toFixed(1)}px)"><i class="gxMove gxFloat" style="--dx:${((rand() * 2 - 1) * 2.5).toFixed(1)}px;--dy:${(-2.5 - rand() * 3.5).toFixed(1)}px;animation-duration:calc(${dur.toFixed(2)}s * var(--gx-k,1));animation-delay:${delay.toFixed(2)}s">${body(swayDelay)}</i></i>`
    }
    return html
  }

  function build(rec, cfg, cols) {
    switch (rec.kind) {
      case 'glow': return buildGlow(cfg, cols)
      case 'band': return buildBand(rec, cfg, cols)
      case 'meteor': return buildMeteor(rec, cfg, cols)
      case 'particles': return buildParticles(rec, cfg, cols)
      case 'sun': return buildSun(rec, cfg, cols)
      case 'moon': return buildMoon(rec, cfg, cols)
      case 'object': return buildObject(rec, cfg, cols)
      default: return ''
    }
  }

  /* ── 样式 ───────────────────────────────────────────────────────── */
  const CSS = `
.gxStage{position:absolute;left:0;top:0;width:132px;height:132px;pointer-events:none!important;user-select:none;-webkit-user-select:none;z-index:0;overflow:visible;line-height:0;font-size:0;transform:translate(-50%,-50%) translate(calc(6px + var(--gx-px,0px)),calc(-12px + var(--gx-py,0px))) scale(var(--gx-scale,1));transform-origin:50% 50%;opacity:var(--gx-op,1);filter:brightness(var(--gx-flt,1));transition:opacity .16s ease;contain:layout style;}
.gxStage[data-recipe="off"]{display:none!important;}
.gxStage *{box-sizing:border-box;pointer-events:none!important;}
.gxStage *::before,.gxStage *::after{pointer-events:none!important;}
.gxC{position:absolute;left:50%;top:50%;display:block;}
.gxSlot{position:absolute;display:block;width:0;height:0;}
.gxMove{position:absolute;left:0;top:0;display:block;width:0;height:0;}
.gxBody{position:absolute;left:0;top:0;display:block;transform:translate(-50%,-50%);}
.gxGlyph{display:block;line-height:1;font-family:"Segoe UI Symbol","Apple Symbols","Microsoft YaHei UI",sans-serif;font-weight:400;white-space:nowrap;}
.gxRing{position:absolute;inset:0;display:block;animation:gxSpin 10s linear infinite;}
.gxOrb{position:absolute;left:50%;top:50%;display:block;width:0;height:0;transform:rotate(var(--a,0deg)) translateY(calc(-1 * var(--r,36px)));}
.gxOrbFix{position:absolute;left:0;top:0;display:block;width:0;height:0;animation:gxSpin 10s linear infinite reverse;}
.gxObj{position:absolute;left:0;top:0;display:block;transform:translate(-50%,-50%);filter:drop-shadow(0 0 5px var(--gx-obj-glow,rgba(255,255,255,.45))) drop-shadow(0 2px 3px rgba(0,0,0,.35));}
.gxSway{display:block;transform-origin:50% 88%;animation:gxSway 2.6s ease-in-out infinite;}
.gxSway svg{display:block;overflow:visible;}
.gxTw{display:inline-block;animation:gxTwinkle 2s ease-in-out infinite;}
.gxRot{display:inline-block;animation:gxSpinSlow 5s linear infinite;}
.gxFloat{animation:gxFloat 3s ease-in-out infinite;}
.gxPLinear{animation:gxPLinear 2.6s linear infinite;}
.gxPDiag{animation:gxPDiag 2.6s linear infinite;}
.gxGlowHalo{display:block;width:100%;height:100%;border-radius:50%;filter:blur(2.4px);animation:gxBreath 3.8s ease-in-out infinite;}
.gxGlowCore{display:block;width:100%;height:100%;border-radius:50%;filter:blur(.4px);animation:gxTwinkle 3.2s ease-in-out infinite;}
.gxBandWrap{display:block;position:absolute;left:50%;top:50%;width:124px;height:54px;margin-left:-62px;margin-top:-27px;}
.gxBand{position:absolute;left:0;width:100%;border-radius:999px;filter:blur(5px);mix-blend-mode:screen;}
.gxBandMove{display:block;animation:gxBandMove 2.6s linear infinite;}
.gxOrbitBand{display:block;width:100%;height:100%;border-radius:50%;filter:blur(.3px);animation:gxSpin 3s linear infinite;}
.gxSunHalo{display:block;width:100%;height:100%;border-radius:50%;filter:blur(5px);animation:gxBreath 3.8s ease-in-out infinite;}
.gxSunRays{display:block;width:100%;height:100%;border-radius:50%;animation:gxSpin 14s linear infinite;}
.gxSunCore{display:block;width:100%;height:100%;border-radius:50%;animation:gxTwinkle 3s ease-in-out infinite;}
.gxMoonWrap{display:inline-block;line-height:0;}
.gxMoonShape{display:block;width:21px;height:21px;border-radius:50%;transform:rotate(-16deg);-webkit-mask:radial-gradient(circle at 68% 34%, transparent 47%, #000 50%);mask:radial-gradient(circle at 68% 34%, transparent 47%, #000 50%);}
.gxFirefly{display:block;border-radius:50%;}
.gxMeteor{position:absolute;left:50%;top:50%;display:block;height:2.4px;border-radius:99px;transform-origin:100% 50%;}
.gxMeteor::after{content:"";position:absolute;right:-2px;top:50%;width:5px;height:5px;margin-top:-2.5px;border-radius:50%;background:#fff;box-shadow:0 0 8px 2px rgba(255,255,255,.55);}
.gxMeteorDiag{animation:gxMeteorDiag 2s linear infinite;}
.gxMeteorLin{animation:gxMeteorLin 2s linear infinite;}
.gxWin{animation:gxFlicker 1.9s ease-in-out infinite;}
.gxStage[data-twinkle="0"] .gxTw{animation:none!important;opacity:.94!important;}
.gxStage[data-sway="0"] .gxSw{animation:none!important;}
@keyframes gxBreath{0%,100%{transform:scale(.94);opacity:.72}50%{transform:scale(1.12);opacity:1}}
@keyframes gxTwinkle{0%,100%{opacity:.28;transform:scale(.72)}50%{opacity:1;transform:scale(1.16)}}
@keyframes gxFlicker{0%,100%{opacity:.52}50%{opacity:1}}
@keyframes gxSpin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
@keyframes gxSpinSlow{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
@keyframes gxFloat{0%,100%{transform:translate3d(0,0,0)}50%{transform:translate3d(var(--dx,0px),var(--dy,0px),0)}}
@keyframes gxPLinear{0%{transform:translate3d(calc(var(--ox,0px) - 68px),var(--oy,0px),0) scale(.7);opacity:0}12%{opacity:1}86%{opacity:1}100%{transform:translate3d(calc(var(--ox,0px) + 68px),var(--oy,0px),0) scale(1);opacity:0}}
@keyframes gxPDiag{0%{transform:translate3d(calc(var(--ox,0px) - 54px),calc(var(--oy,0px) - 44px),0) scale(.7);opacity:0}12%{opacity:1}86%{opacity:1}100%{transform:translate3d(calc(var(--ox,0px) + 54px),calc(var(--oy,0px) + 44px),0) scale(1);opacity:0}}
@keyframes gxSway{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(6deg)}}
@keyframes gxBandMove{0%{transform:translateX(-100%) scaleX(.55);opacity:0}15%{opacity:.95}82%{opacity:.95}100%{transform:translateX(100%) scaleX(1);opacity:0}}
@keyframes gxMeteorDiag{0%{transform:translate3d(calc(var(--ox,0px) - 68px),calc(var(--oy,0px) - 40px),0) rotate(30deg);opacity:0}10%{opacity:1}72%{opacity:1}100%{transform:translate3d(calc(var(--ox,0px) + 68px),calc(var(--oy,0px) + 40px),0) rotate(30deg);opacity:0}}
@keyframes gxMeteorLin{0%{transform:translate3d(calc(var(--ox,0px) - 72px),var(--oy,0px),0);opacity:0}10%{opacity:1}72%{opacity:1}100%{transform:translate3d(calc(var(--ox,0px) + 72px),var(--oy,0px),0);opacity:0}}
@media (prefers-reduced-motion:reduce){.gxStage *{animation-duration:1ms!important;animation-iteration-count:1!important;}}
/* 头像装饰动效（云/树/花/星星；主窗口与外观窗预览共用） */
.dshDecoCloudShift{animation:dshDecoCloudShift 5.2s ease-in-out infinite}
.dshDecoSway{transform-box:fill-box;transform-origin:50% 100%;animation:dshDecoSway 3.4s ease-in-out infinite}
.dshDecoBloom{transform-box:fill-box;transform-origin:50% 50%;animation:dshDecoBloom 2.8s ease-in-out infinite}
.dshDecoSpark{animation:dshDecoSpark 2.4s ease-in-out infinite}
.dshDecoOrbit{transform-origin:32px 32px;transform-box:view-box;animation:dshDecoOrbit 24s linear infinite}
.dshDecoStar{transform-box:fill-box;transform-origin:50% 50%;animation:dshDecoTwinkle 2.2s ease-in-out infinite}
@keyframes dshDecoCloudShift{0%,100%{transform:translateX(-1.2px)}50%{transform:translateX(1.4px)}}
@keyframes dshDecoSway{0%,100%{transform:rotate(-2.4deg)}50%{transform:rotate(2.4deg)}}
@keyframes dshDecoBloom{0%,100%{transform:scale(.94)}50%{transform:scale(1.08)}}
@keyframes dshDecoSpark{0%,100%{opacity:.35}50%{opacity:1}}
@keyframes dshDecoOrbit{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
@keyframes dshDecoTwinkle{0%,100%{opacity:.35;transform:scale(.72) rotate(-8deg)}50%{opacity:1;transform:scale(1.15) rotate(8deg)}}
`

  function ensureStyle(doc) {
    const d = doc || (typeof document !== 'undefined' ? document : null)
    if (!d || !d.head) return
    let el = d.getElementById(STYLE_ID)
    if (!el) {
      el = d.createElement('style')
      el.id = STYLE_ID
      el.textContent = CSS
      d.head.appendChild(el)
    }
  }

  /* ── 渲染 ───────────────────────────────────────────────────────── */
  function applyVars(stage, cfg) {
    const s = stage.style
    if (!s || typeof s.setProperty !== 'function') return
    s.setProperty('--gx-scale', String(cfg.size / 100))
    s.setProperty('--gx-k', String(100 / cfg.speed))
    const b = cfg.brightness / 100
    s.setProperty('--gx-op', String(Math.min(1, b)))
    s.setProperty('--gx-flt', String(Math.max(1, b)))
    s.setProperty('--gx-px', cfg.posX + 'px')
    s.setProperty('--gx-py', cfg.posY + 'px')
    if (stage.dataset) {
      stage.dataset.path = cfg.path
      stage.dataset.twinkle = cfg.twinkle ? '1' : '0'
      stage.dataset.sway = cfg.sway ? '1' : '0'
      stage.dataset.recipe = cfg.recipe
      stage.dataset.palette = cfg.palette
    }
  }

  function render(stage, raw) {
    const cfg = normalize(raw)
    if (!stage) return cfg
    applyVars(stage, cfg)
    const rec = RECIPES[cfg.recipe] || RECIPES.still
    const sig = [cfg.recipe, cfg.palette, cfg.color, cfg.path, cfg.count, rec.kind].join('|')
    if (stage.__gxSig !== sig) {
      stage.__gxSig = sig
      if (rec.kind === 'none') stage.innerHTML = ''
      else {
        try { stage.innerHTML = build(rec, cfg, colorsOf(cfg)) }
        catch (e) {
          stage.innerHTML = ''
          try { console.warn('[dsh-glow-core] 渲染失败', e) } catch {}
        }
      }
    }
    return cfg
  }

  function listRecipes() {
    return RECIPE_ORDER.map((id) => {
      const r = RECIPES[id]
      return Object.assign({}, r, { defaults: Object.assign({}, r.defaults) })
    })
  }
  function getRecipe(id) { return RECIPES[id] || null }
  function listPalettes() {
    return Object.keys(PALETTES).map((id) => ({ id, name: PALETTES[id].name, colors: PALETTES[id].colors ? PALETTES[id].colors.slice() : null }))
  }

  const listLightStyles = () => LIGHT_STYLE_ORDER.map((id) => Object.assign({}, LIGHT_STYLES[id]))
  const getLightStyle = (id) => LIGHT_STYLES[id] || null
  const listLightMotions = () => LIGHT_MOTION_ORDER.map((id) => Object.assign({}, LIGHT_MOTIONS[id]))
  const getLightMotion = (id) => LIGHT_MOTIONS[id] || null
  const listAvatarDecors = () => AVATAR_DECOR_ORDER.map((id) => Object.assign({}, AVATAR_DECORS[id]))
  const getAvatarDecor = (id) => AVATAR_DECORS[id] || null

  return {
    VERSION, STYLE_ID, CSS,
    DEFAULT, PALETTES, RECIPES, RECIPE_LIST, RECIPE_ORDER, PATH_NAMES, PATH_ORDER, SHAPES,
    LIGHT_STYLE_LIST, LIGHT_STYLES, LIGHT_STYLE_ORDER, registerLightStyle, listLightStyles, getLightStyle,
    LIGHT_MOTION_LIST, LIGHT_MOTIONS, LIGHT_MOTION_ORDER, registerLightMotion, listLightMotions, getLightMotion,
    AVATAR_DECOR_LIST, AVATAR_DECORS, AVATAR_DECOR_ORDER, registerAvatarDecor, listAvatarDecors, getAvatarDecor, avatarDecorSvg,
    PET_GROUPS, PET_GROUP_NAMES, PET_ACCESSORY_NAMES, PET_ACCESSORY_SVGS, PET_ACC_FIXED, petAccessorySvg, listPetAccessories, REAL_PETS, ORIGINAL_PETS, LEGACY_PETS, MAX_PET_COUNT, PET_ACTION_LIST, listPetGroups, petCount, listPetActions,
    registerRecipe, listRecipes, getRecipe, listPalettes,
    normalize, withRecipe, colorsOf, rgba, toHex6,
    ensureStyle, applyVars, render,
  }
})