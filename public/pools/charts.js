// Live numbers and charts for the pool pages. Data: the pool-stats service, from the chains' own blocks and the pool.
{
  const API = location.hostname === '127.0.0.1' ? location.origin : 'https://pool-stats.wattxchange.app'
  const NS = 'http://www.w3.org/2000/svg'
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e }
  const svg = (tag, a) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); return e }

  // ── numbers ──
  const num = (v, d = 0) => v.toLocaleString('en-US', { maximumFractionDigits: d })
  const rate = (h, unit = 'H/s') => {
    if (h == null) return null
    if (h === 0) return `0 ${unit}`
    const u = ['', 'k', 'M', 'G', 'T', 'P', 'E']
    let i = 0
    while (h >= 1000 && i < u.length - 1) { h /= 1000; i++ }
    return `${h >= 100 ? h.toFixed(0) : h >= 10 ? h.toFixed(1) : h.toFixed(2)} ${u[i]}${unit}`
  }
  const secs = s => s == null ? null : s < 100 ? `${num(s, s < 10 ? 1 : 0)} sec` : s < 7200 ? `${num(s / 60, 1)} min` : `${num(s / 3600, 1)} hr`
  const ago = t => {
    const m = Math.max(0, Math.round((Date.now() / 1000 - t) / 60))
    return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} hr ago` : `${Math.round(m / 1440)} days ago`
  }
  const lang = () => document.documentElement.lang || 'en'
  const time = (t, range, long) => new Date(t * 1000).toLocaleString(lang(), long
    ? { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }
    : range === '24h' ? { weekday: 'short', hour: 'numeric' } : { month: 'short', day: 'numeric' })

  const get = async path => {
    const r = await fetch(API + path)
    if (!r.ok) throw new Error(r.status)
    return r.json()
  }

  // ── one chart ──
  // Clean steps from zero: 1, 2, 2.5 or 5 times a power of ten.
  const ticks = (max, kind) => {
    if (kind === 'block' && max > 60) { // minutes and hours, not decimals of them
      const s = [30, 60, 120, 300, 600, 1200, 1800, 3600, 7200, 14400, 28800, 86400].find(s => s * 3 >= max) ?? 172800
      return Array.from({ length: Math.ceil(max / s) + 1 }, (_, i) => i * s)
    }
    const raw = (max || 1) / 3, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].find(m => m * p >= raw) * p
    const out = []
    for (let v = 0; out.length < 2 || out.at(-1) < max; v += s) out.push(v)
    return out
  }
  const KINDS = {
    net: { title: 'Network hashrate', key: 'net', fmt: rate },
    pool: { title: 'This pool’s hashrate', key: 'pool', fmt: rate, empty: 'The pool’s hashrate has been recorded since December 24, 2026. The first points are on their way.' },
    block: { title: 'Average time between blocks', key: 'block', fmt: secs },
    won: { title: 'WTX blocks won by the pool', key: 'won', fmt: v => v == null ? null : num(v), bars: true },
  }

  function draw(box, kind, data, unit) {
    const k = KINDS[kind], rows = k.bars ? data.bars : data.points, fmt = v => k.fmt(v, unit)
    const vals = rows.map(r => r[k.key] ?? null), have = vals.filter(v => v != null)
    const plot = box.querySelector('.plot'), read = box.querySelector('output')
    const at = r => k.bars ? `${time(r.t, data.range, data.range !== '30d')}${data.range === '30d' ? '' : ` – ${time(r.t + data.bar, '24h')}`}` : time(r.t, data.range, true)
    const total = have.reduce((a, b) => a + b, 0)
    const rest = () => { read.textContent = !have.length ? '' : k.bars ? `${num(total)} in total` : fmt(have.at(-1)) }
    rest()
    plot.replaceChildren()
    box.querySelector('tbody').replaceChildren(...rows.filter((r, i) => vals[i] != null).reverse().map(r => {
      const tr = el('tr'); tr.append(el('td', '', at(r)), el('td', 'num', fmt(r[k.key]))); return tr
    }))
    box.querySelector('details').hidden = !have.length
    if (!have.length) { plot.append(el('p', 'none', k.empty ?? 'No data for this period yet.')); return }

    const W = Math.max(240, plot.clientWidth), H = 190, L = 74, R = 12, T = 10, B = 26
    const ty = ticks(Math.max(...have), kind), top = ty.at(-1)
    const bw = (W - L - R) / rows.length
    const x = i => k.bars ? L + bw * (i + .5) : L + (W - L - R) * i / (rows.length - 1)
    const y = v => T + (H - T - B) * (1 - v / top)
    const s = svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', tabindex: 0,
      'aria-label': `${k.title}. ${k.bars ? `${num(total)} in total` : `Latest ${fmt(have.at(-1))}, lowest ${fmt(Math.min(...have))}, highest ${fmt(Math.max(...have))}`}. Use the arrow keys to read each point.` })
    for (const v of ty) {
      s.append(svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }))
      const t = svg('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }); t.textContent = v === 0 ? '0' : kind === 'block' && v === 60 ? '1 min' : fmt(v).replace(/(\.\d*?)0+ /, '$1 ').replace('. ', ' '); s.append(t)
    }
    const n = Math.max(2, Math.min(5, Math.floor((W - L) / 105)))
    for (let j = 0; j < n; j++) {
      const i = Math.round((rows.length - 1) * j / (n - 1))
      const t = svg('text', { x: x(i), y: H - 6, 'text-anchor': k.bars ? 'middle' : j === 0 ? 'start' : j === n - 1 ? 'end' : 'middle' })
      t.textContent = time(rows[i].t, data.range); s.append(t)
    }
    const marks = []
    if (k.bars) {
      const w = Math.min(24, Math.max(2, bw - 2))
      vals.forEach((v, i) => {
        if (!v) return
        const h = H - B - y(v), r = Math.min(4, w / 2, h), x0 = x(i) - w / 2, b = H - B
        s.append(marks[i] = svg('path', { class: 'bar1', d: `M${x0},${b}v${-(h - r)}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}v${h - r}z` }))
      })
    } else {
      // A gap in the data is a gap in the line.
      let run = []
      const flush = () => {
        if (run.length > 1) {
          const d = run.map(i => `${x(i).toFixed(1)},${y(vals[i]).toFixed(1)}`).join('L')
          s.append(svg('path', { class: 'wash', d: `M${x(run[0])},${H - B}L${d}L${x(run.at(-1))},${H - B}Z` }), svg('path', { class: 'line1', d: `M${d}` }))
        } else if (run.length) s.append(svg('circle', { class: 'dot', cx: x(run[0]), cy: y(vals[run[0]]), r: 4 }))
        run = []
      }
      vals.forEach((v, i) => v == null ? flush() : run.push(i)); flush()
      const e = vals.findLastIndex(v => v != null)
      s.append(svg('circle', { class: 'dot', cx: x(e), cy: y(vals[e]), r: 4 }))
    }
    const hair = svg('line', { class: 'hair', y1: T, y2: H - B, visibility: 'hidden' }), dot = svg('circle', { class: 'dot', r: 5, visibility: 'hidden' })
    s.append(hair, dot)
    const tip = el('div', 'tip'), tv = el('b'), tl = el('span'); tip.append(tv, tl); tip.hidden = true
    let cur = -1
    const show = i => {
      cur = Math.max(0, Math.min(rows.length - 1, i))
      const v = vals[cur], px = x(cur)
      tv.textContent = v == null ? 'No data' : fmt(v) + (k.bars && rows[cur].all ? ` of ${num(rows[cur].all)}` : ''); tl.textContent = at(rows[cur])
      tip.hidden = false
      tip.style.left = `${Math.max(0, Math.min(W - tip.offsetWidth, px - tip.offsetWidth / 2))}px`
      marks.forEach((m, j) => m.classList.toggle('on', j === cur))
      if (k.bars) return
      hair.setAttribute('x1', px); hair.setAttribute('x2', px); hair.setAttribute('visibility', 'visible')
      dot.setAttribute('visibility', v == null ? 'hidden' : 'visible')
      if (v != null) { dot.setAttribute('cx', px); dot.setAttribute('cy', y(v)) }
    }
    const hide = () => { tip.hidden = true; hair.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); marks.forEach(m => m.classList.remove('on')) }
    const move = e => { const px = e.clientX - s.getBoundingClientRect().left; show(k.bars ? Math.floor((px - L) / bw) : Math.round((px - L) / (W - L - R) * (rows.length - 1))) }
    s.addEventListener('pointermove', move); s.addEventListener('pointerdown', move)
    s.addEventListener('pointerleave', hide); s.addEventListener('blur', hide)
    s.addEventListener('focus', () => { if (s.matches(':focus-visible')) show(cur < 0 ? rows.length - 1 : cur) })
    s.addEventListener('keydown', e => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
      if (step) { e.preventDefault(); show((cur < 0 ? rows.length : cur) + step) }
      else if (e.key === 'Escape') hide()
    })
    plot.append(s, tip)
  }

  function frame(kind) {
    const b = el('figure', 'chart'), cap = el('figcaption'), d = el('details'), t = el('table'), h = el('tr')
    cap.append(el('span', '', KINDS[kind].title), el('output'))
    h.append(el('th', '', 'Time'), el('th', 'num', KINDS[kind].title))
    t.append(el('thead'), el('tbody')); t.tHead.append(h)
    d.append(el('summary', '', 'Show as a table'), t); d.hidden = true
    b.append(cap, el('div', 'plot'), d)
    return b
  }

  // ── every group of charts on the page: <div class="charts" data-chain data-charts="net,pool" data-unit> ──
  let range = '24h'
  const groups = [...document.querySelectorAll('.charts')].map(box => {
    const kinds = box.dataset.charts.split(','), figs = kinds.map(frame)
    box.append(...figs)
    return { box, kinds, figs, seen: false, data: null }
  })
  const paint = g => g.kinds.forEach((k, i) => draw(g.figs[i], k, g.data, g.box.dataset.unit))
  const load = async g => {
    const want = range
    g.box.classList.add('busy')
    try {
      const d = await get(`/api/chart?chain=${g.box.dataset.chain}&range=${want}`)
      if (want !== range) return
      g.data = d; paint(g)
    } catch {
      if (want === range && g.data?.range !== want) { g.data = null; for (const f of g.figs) { f.querySelector('output').textContent = ''; f.querySelector('details').hidden = true; f.querySelector('.plot').replaceChildren(el('p', 'none', 'The stats service isn’t answering. Trying again every minute.')) } }
    }
    if (want === range) g.box.classList.remove('busy')
  }
  const eye = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { const g = groups.find(g => g.box === e.target); if (!g.seen) { g.seen = true; load(g) } } }, { rootMargin: '300px' })
  groups.forEach(g => eye.observe(g.box))
  addEventListener('wx-language', () => { groups.forEach(g => g.data && paint(g)); if (document.querySelector('[data-live]')) now() })
  let wait
  addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(() => groups.forEach(g => g.data && paint(g)), 150) })
  document.addEventListener('change', e => {
    if (e.target.name !== 'range') return
    range = e.target.value
    groups.forEach(g => g.seen && load(g))
  })

  // ── current numbers ──
  const put = (key, chain, value) => { for (const e of document.querySelectorAll(`[data-live="${key}"]${chain ? `[data-chain="${chain}"]` : ''}`)) { e.textContent = value ?? '–'; const row = e.closest('[data-optional]'); if (row) row.hidden = value == null } }
  const now = async () => {
    try {
      const s = await get('/api/stats')
      let miners = 0
      for (const c of s.chains) {
        const off = c.state === 'offline' ? 'Offline' : c.state === 'syncing' ? 'Catching up' : null
        put('net', c.id, off ?? rate(c.net, c.unit))
        put('height', c.id, c.height == null ? null : num(c.height))
        put('block', c.id, off ? null : secs(c.blockTime))
        put('blocks24h', c.id, c.blocks24h == null || off ? null : num(c.blocks24h))
        put('pool', c.id, !s.pool.ok || !c.pool ? null : c.pool.hash == null ? 'Measuring' : rate(c.pool.hash, c.unit))
        put('miners', c.id, s.pool.ok && c.pool ? num(c.pool.miners) : null)
        if (c.pool) miners += c.pool.miners
        if (c.won24h != null) { put('won24h', '', num(c.won24h)); put('lastWon', '', c.lastWon ? ago(c.lastWon) : null); put('share', '', c.blocks24h ? `${num(c.won24h / c.blocks24h * 100, 1)}%` : null) }
      }
      put('allminers', '', s.pool.ok ? num(miners) : 'Offline')
      put('updated', '', `Updated ${new Date(s.updated * 1000).toLocaleTimeString(lang(), { hour: 'numeric', minute: '2-digit' })}`)
    } catch { put('updated', '', 'The stats service isn’t answering right now.') }
  }
  if (document.querySelector('[data-live]')) now()
  setInterval(() => { if (document.hidden) return; now(); groups.forEach(g => g.seen && load(g)) }, 60000)
}
