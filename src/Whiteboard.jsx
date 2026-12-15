import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import katex from 'katex'
import { load, save } from './lib'

const COLORS = ['#1e293b', '#2563eb', '#dc2626', '#16a34a', '#9333ea', '#ea580c']
const SIZES = [2, 4, 8]
const TOOLS = [
  ['pen', '✎', 'Pen (P)'], ['eraser', '⌫', 'Eraser (E)'], ['line', '╱', 'Line (L)'], ['circle', '◯', 'Circle (C)'],
  ['axes', '⊹', 'Coordinate axes (A)'], ['text', 'T', 'Text / LaTeX (T)'], ['hand', '✋', 'Pan (H)'],
]
const GRID = 25
const PAPER_X = 20, PAPER_Y = 20

export default function Whiteboard({ storageKey, image, snapRef }) {
  const saved = load(storageKey, null)
  const [elements, setElements] = useState(saved?.elements ?? [])
  const [bg, setBg] = useState(saved?.bg ?? 'grid')
  const [past, setPast] = useState([]), [future, setFuture] = useState([])
  const [tool, setTool] = useState('pen'), [color, setColor] = useState(COLORS[0]), [size, setSize] = useState(4)
  const [view, setView] = useState(saved?.view ?? { x: 0, y: 0 })
  // "Draw on problem": the problem image sits on the board under your ink (for printed graphs, tables, etc.)
  const [paper, setPaper] = useState(saved?.paper ?? null) // null = off, else { w } width in board px
  const img = useRef(null), [imgReady, setImgReady] = useState(0)
  useEffect(() => { if (!image) return; const i = new Image(); i.onload = () => { img.current = i; setImgReady(n => n + 1) }; i.src = image }, [image])
  const [editing, setEditing] = useState(null) // text element being edited
  const [straighten, setStraighten] = useState(() => load('ui:straighten', true))
  useEffect(() => save('ui:straighten', straighten), [straighten])
  const [savedAt, setSavedAt] = useState(null)
  const wrap = useRef(), gridC = useRef(), inkC = useRef(), live = useRef(null), dims = useRef({ w: 0, h: 0 })

  const latest = useRef({}), group = useRef(null), idle = useRef(null)
  // Picture of the board (background, problem, ink, text) for the AI helper; null when nothing is drawn
  if (snapRef) snapRef.current = () => {
    if (!elements.length || !gridC.current) return null
    const g = gridC.current, out = document.createElement('canvas'), k = Math.min(1, 1400 / g.width)
    out.width = g.width * k; out.height = g.height * k
    const c = out.getContext('2d'); c.scale(k, k); c.drawImage(g, 0, 0); c.drawImage(inkC.current, 0, 0)
    const r = g.width / (g.clientWidth || g.width); c.scale(r, r); c.textBaseline = 'top'
    for (const t of elements) if (t.type === 'text') { c.fillStyle = t.color; c.font = `${t.size}px sans-serif`; t.text.split('\n').forEach((l, i) => c.fillText(l, t.x + view.x, t.y + view.y + i * t.size * 1.25)) }
    return out.toDataURL('image/jpeg', 0.85)
  }
  const commit = useCallback(next => { setPast(p => [...p.slice(-99), elements]); setFuture([]); setElements(next) }, [elements])
  const undo = () => past.length && (setFuture(f => [elements, ...f]), setElements(past[past.length - 1]), setPast(p => p.slice(0, -1)))
  const redo = () => future.length && (setPast(p => [...p, elements]), setElements(future[0]), setFuture(f => f.slice(1)))

  latest.current = { elements, commit }
  // ----- neaten: level a slanted line of handwriting once the writer pauses or moves on -----
  // close the current line of writing; returns the (possibly levelled) element list
  const closeGroup = els => {
    clearTimeout(idle.current)
    const g = group.current; group.current = null
    return (g && levelGroup(els, g.ids)) || els
  }
  const finishGroup = () => { // idle timer: level and save as its own undo step
    const { elements: els, commit: cm } = latest.current
    const next = closeGroup(els); if (next !== els) cm(next)
  }
  // decide whether stroke st continues the current line of writing; returns elements to build on
  const beforeStroke = (st, els) => {
    const bb = bbox(st.points), g = group.current
    const h = bb.y1 - bb.y0, cy = (bb.y0 + bb.y1) / 2
    const fits = g && Date.now() - g.t < 2500 && Math.abs(cy - g.cy) < Math.max(g.h, h) * 1.2 + (bb.x0 - g.x0) * 0.45 && bb.x0 < g.x1 + Math.max(g.h, 30) * 2.5 && bb.x1 > g.x0 - 10
    return g && !fits ? closeGroup(els) : els
  }
  const trackWriting = st => {
    const bb = bbox(st.points), now = Date.now()
    const h = bb.y1 - bb.y0, cy = (bb.y0 + bb.y1) / 2
    if (h > 160) return // big drawings are not handwriting
    const cur = group.current
    if (cur) { cur.ids.push(st.id); cur.t = now; cur.x1 = Math.max(cur.x1, bb.x1); cur.cy = cy; cur.h = Math.max(cur.h * 0.7, h) }
    else group.current = { ids: [st.id], t: now, x0: bb.x0, x1: bb.x1, cy, h }
    clearTimeout(idle.current); idle.current = setTimeout(finishGroup, 1500)
  }
  useEffect(() => () => clearTimeout(idle.current), [])

  // autosave
  useEffect(() => { const t = setTimeout(() => { save(storageKey, { elements, bg, view, paper }); setSavedAt(new Date()) }, 300); return () => clearTimeout(t) }, [elements, bg, view, paper])

  // ----- drawing -----
  const drawGrid = () => {
    const c = gridC.current, { w, h } = dims.current, ctx = c.getContext('2d')
    ctx.clearRect(0, 0, w, h); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h)
    if (bg === 'blank') return
    const ox = ((view.x % GRID) + GRID) % GRID, oy = ((view.y % GRID) + GRID) % GRID
    ctx.lineWidth = 1
    if (bg === 'grid') {
      for (let x = ox, i = Math.round((ox - view.x) / GRID); x < w; x += GRID, i++) { ctx.strokeStyle = i % 4 ? '#e2e8f0' : '#cbd5e1'; line(ctx, x, 0, x, h) }
      for (let y = oy, i = Math.round((oy - view.y) / GRID); y < h; y += GRID, i++) { ctx.strokeStyle = i % 4 ? '#e2e8f0' : '#cbd5e1'; line(ctx, 0, y, w, y) }
    } else {
      const L = 32, oy2 = ((view.y % L) + L) % L
      ctx.strokeStyle = '#bfdbfe'; for (let y = oy2; y < h; y += L) line(ctx, 0, y, w, y)
      ctx.strokeStyle = '#fecaca'; line(ctx, 60 + view.x, 0, 60 + view.x, h)
    }
    if (paper && img.current) {
      const i = img.current, pw = paper.w, ph = pw * i.naturalHeight / i.naturalWidth
      ctx.save(); ctx.shadowColor = 'rgba(15,23,42,.18)'; ctx.shadowBlur = 12; ctx.fillStyle = '#fff'
      ctx.fillRect(PAPER_X + view.x, PAPER_Y + view.y, pw, ph); ctx.restore()
      ctx.imageSmoothingQuality = 'high'; ctx.drawImage(i, PAPER_X + view.x, PAPER_Y + view.y, pw, ph)
    }
  }
  const drawInk = () => {
    const c = inkC.current, ctx = c.getContext('2d'), { w, h } = dims.current
    ctx.clearRect(0, 0, w, h); ctx.save(); ctx.translate(view.x, view.y)
    for (const el of elements) drawEl(ctx, el)
    if (live.current) drawEl(ctx, live.current)
    ctx.restore()
  }
  const resize = () => {
    const r = wrap.current.getBoundingClientRect(), dpr = devicePixelRatio || 1
    dims.current = { w: r.width, h: r.height }
    for (const c of [gridC.current, inkC.current]) { c.width = r.width * dpr; c.height = r.height * dpr; c.style.width = r.width + 'px'; c.style.height = r.height + 'px'; c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0) }
    drawGrid(); drawInk()
  }
  useLayoutEffect(() => { const ro = new ResizeObserver(resize); ro.observe(wrap.current); return () => ro.disconnect() })
  useEffect(drawGrid, [bg, view, paper, imgReady])
  useEffect(drawInk, [elements, view])

  // ----- pointer handling -----
  const pos = e => { const r = wrap.current.getBoundingClientRect(); return { x: e.clientX - r.left - view.x, y: e.clientY - r.top - view.y, p: e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5 } }
  const down = e => {
    if (e.button === 2 || (live.current && live.current.pid !== e.pointerId)) return
    const p = pos(e)
    if (tool === 'text') { e.preventDefault(); finishText(); setEditing({ type: 'text', id: Date.now(), x: p.x, y: p.y, text: '', color, size: 12 + size * 2, isNew: true }); return }
    wrap.current.setPointerCapture(e.pointerId)
    if (tool === 'hand') live.current = { pan: true, sx: e.clientX, sy: e.clientY, v: view }
    else if (tool === 'pen' || tool === 'eraser') live.current = { type: tool === 'pen' ? 'stroke' : 'erase', color, size: tool === 'eraser' ? size * 4 : size, pen: e.pointerType === 'pen', points: [[p.x, p.y, p.p]] }
    else live.current = { type: tool, color, size, a: p, b: p }
    live.current.pid = e.pointerId
    drawInk()
  }
  const move = e => {
    const L = live.current; if (!L || L.pid !== e.pointerId) return
    if (L.pan) return setView({ x: L.v.x + e.clientX - L.sx, y: L.v.y + e.clientY - L.sy })
    const evs = e.getCoalescedEvents?.() ?? [e]
    if (L.points) for (const ev of evs) { const p = pos(ev); L.points.push([p.x, p.y, p.p]) }
    else { let b = pos(e); if (e.shiftKey && L.type === 'line') b = snap45(L.a, b); L.b = b }
    drawInk()
  }
  const up = e => {
    const L = live.current; if (!L || L.pid !== e.pointerId) return
    live.current = null; if (L.pan) return
    delete L.pid
    if (straighten && L.type === 'stroke') {
      const ln = toLine(L); if (ln) return commit([...closeGroup(elements), ln])
      L.points = smooth(L.points); L.id = Date.now() + Math.random()
      commit([...beforeStroke(L, elements), L]); return trackWriting(L)
    }
    if (L.points ? L.points.length > 0 : Math.hypot(L.b.x - L.a.x, L.b.y - L.a.y) > 3) commit([...elements, L]); else drawInk()
  }
  const finishText = () => {
    if (!editing) return
    const t = editing.text.trim(), { isNew, ...el } = editing
    if (isNew) { if (t) commit([...elements, el]) }
    else commit(t ? elements.map(x => x.id === el.id ? el : x) : elements.filter(x => x.id !== el.id))
    setEditing(null)
  }

  useEffect(() => {
    const h = e => {
      if (editing || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return
      const k = e.key.toLowerCase()
      if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo() }
      else if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redo() }
      else if (!e.ctrlKey && !e.metaKey) { const t = { p: 'pen', e: 'eraser', l: 'line', c: 'circle', a: 'axes', t: 'text', h: 'hand' }[k]; if (t) setTool(t) }
    }
    addEventListener('keydown', h); return () => removeEventListener('keydown', h)
  })

  const texts = elements.filter(e => e.type === 'text' && e.id !== editing?.id)
  return (
    <div className="h-full flex flex-col bg-slate-50">
      <div className="flex flex-wrap items-center gap-1 px-2 py-1.5 border-b bg-white">
        {TOOLS.map(([t, icon, label]) => <button key={t} title={label} className={`btn w-9 font-semibold ${tool === t ? 'btn-on' : ''}`} onClick={() => { finishText(); setTool(t) }}>{icon}</button>)}
        <Sep />
        {COLORS.map(c => <button key={c} title={c} onClick={() => setColor(c)} className={`w-6 h-6 rounded-full border-2 ${color === c ? 'border-indigo-500 scale-110' : 'border-white'} shadow-sm`} style={{ background: c }} />)}
        <label title="Custom color" className="w-6 h-6 rounded-full overflow-hidden border shadow-sm cursor-pointer" style={{ background: 'conic-gradient(red,yellow,lime,cyan,blue,magenta,red)' }}>
          <input type="color" value={color} onChange={e => setColor(e.target.value)} className="opacity-0 w-0 h-0" />
        </label>
        <Sep />
        {SIZES.map(s => <button key={s} title={`Thickness ${s}`} className={`btn w-9 ${size === s ? 'btn-on' : ''}`} onClick={() => setSize(s)}><span className="inline-block rounded-full bg-current align-middle" style={{ width: s + 3, height: s + 3 }} /></button>)}
        <Sep />
        {image && <button className={`btn ${paper ? 'btn-on' : ''}`} title="Put the problem on the board and draw right on it (graphs, tables…)"
          onClick={() => setPaper(p => p ? null : { w: Math.min((dims.current.w || 800) - PAPER_X * 2, Math.max(500, (img.current?.naturalWidth || 800) / 2)) })}>🖼 Draw on problem</button>}
        {paper && <>
          <button className="btn" title="Make the problem smaller" onClick={() => setPaper(p => ({ w: Math.max(200, p.w / 1.2) }))}>−</button>
          <button className="btn" title="Make the problem bigger" onClick={() => setPaper(p => ({ w: Math.min(4000, p.w * 1.2) }))}>+</button>
        </>}
        <Sep />
        <select value={bg} onChange={e => setBg(e.target.value)} className="text-sm border rounded-md px-1.5 py-1 bg-white" title="Background">
          <option value="blank">Blank</option><option value="grid">Graph paper</option><option value="lined">Lined</option>
        </select>
        <Sep />
        <button className={`btn ${straighten ? 'btn-on' : ''}`} onClick={() => setStraighten(v => !v)} title="Neaten: straighten lines, smooth strokes, level slanted handwriting">✨ Neaten</button>
        <Sep />
        <button className="btn" onClick={undo} disabled={!past.length} title="Undo (Ctrl+Z)">↶</button>
        <button className="btn" onClick={redo} disabled={!future.length} title="Redo (Ctrl+Shift+Z)">↷</button>
        <button className="btn text-red-600" disabled={!elements.length} onClick={() => commit([])}>Clear</button>
        <span className="ml-auto text-xs text-slate-400 pr-2">{savedAt ? 'Saved' : ''}</span>
      </div>
      <div ref={wrap} className="relative flex-1 overflow-hidden touch-none"
        style={{ cursor: { hand: 'grab', text: 'text', eraser: 'cell' }[tool] ?? 'crosshair' }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <canvas ref={gridC} className="absolute inset-0" />
        <canvas ref={inkC} className="absolute inset-0" />
        {texts.map(t => (
          <div key={t.id} className={`absolute whitespace-pre ${tool === 'text' ? 'hover:outline outline-1 outline-indigo-300 cursor-text' : 'pointer-events-none'}`}
            style={{ left: t.x + view.x, top: t.y + view.y, color: t.color, fontSize: t.size }}
            onPointerDown={e => { if (tool !== 'text') return; e.stopPropagation(); finishText(); setEditing(t) }}
            dangerouslySetInnerHTML={{ __html: renderText(t.text) }} />
        ))}
        {editing && <TextEditor el={editing} view={view} onChange={setEditing} onDone={finishText} />}
        {!elements.length && !editing && <div className="absolute inset-0 grid place-items-center pointer-events-none text-slate-300 text-sm">Work it out here · type $x^2$ with the T tool for LaTeX</div>}
      </div>
    </div>
  )
}

function TextEditor({ el, view, onChange, onDone }) {
  const ref = useRef()
  useEffect(() => { setTimeout(() => ref.current?.focus(), 0) }, [])
  return (
    <div className="absolute z-10" style={{ left: el.x + view.x, top: el.y + view.y }} onPointerDown={e => e.stopPropagation()}>
      <textarea ref={ref} autoFocus value={el.text} rows={Math.max(1, el.text.split('\n').length)} placeholder="Text or $\frac{a}{b}$"
        onChange={e => onChange({ ...el, text: e.target.value })}
        onKeyDown={e => { if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) { e.preventDefault(); onDone() } }}
        className="bg-white/90 border border-indigo-400 rounded px-1 outline-none resize min-w-[220px] font-mono" style={{ color: el.color, fontSize: el.size * 0.8 }} />
      {el.text.includes('$') && <div className="mt-1 bg-white border rounded px-2 py-1 shadow text-slate-800" style={{ fontSize: el.size }} dangerouslySetInnerHTML={{ __html: renderText(el.text) }} />}
      <div className="text-[10px] text-slate-400">Enter to place · Shift+Enter new line · wrap math in $…$ or $$…$$</div>
    </div>
  )
}

const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
export function renderText(text) {
  return text.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g).map(part => {
    const disp = part.startsWith('$$') && part.endsWith('$$') && part.length > 4
    const inl = !disp && part.startsWith('$') && part.endsWith('$') && part.length > 2
    if (!disp && !inl) return esc(part)
    try { return katex.renderToString(part.slice(disp ? 2 : 1, disp ? -2 : -1), { displayMode: disp, throwOnError: false }) } catch { return esc(part) }
  }).join('')
}

const Sep = () => <div className="w-px h-6 bg-slate-200 mx-1" />
function line(ctx, x1, y1, x2, y2) { ctx.beginPath(); ctx.moveTo(x1 + 0.5, y1 + 0.5); ctx.lineTo(x2 + 0.5, y2 + 0.5); ctx.stroke() }
// Turn a hand-drawn stroke into a straight line if it is close enough to one.
// Nearly horizontal/vertical lines snap exactly level/plumb.
function bbox(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  return { x0, y0, x1, y1 }
}
// light smoothing: two passes of a 5-point moving average (ends kept), removes jitter but keeps letter shapes
function smooth(pts) {
  if (pts.length < 6) return pts
  let p = pts
  for (let pass = 0; pass < 2; pass++) {
    p = p.map((q, i) => {
      if (i < 2 || i > p.length - 3) return q
      let x = 0, y = 0
      for (let k = -2; k <= 2; k++) { x += p[i + k][0]; y += p[i + k][1] }
      return [x / 5, y / 5, q[2]]
    })
  }
  return p
}
// rotate a group of handwriting strokes so their line of writing is level
function levelGroup(els, ids) {
  const set = new Set(ids), grp = els.filter(e => set.has(e.id) && e.points)
  if (grp.length < 3) return null
  const c = grp.map(e => { const b = bbox(e.points); return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, h: b.y1 - b.y0, x0: b.x0, x1: b.x1 } })
  const all = { x0: Math.min(...c.map(v => v.x0)), x1: Math.max(...c.map(v => v.x1)) }
  const hs = c.map(v => v.h).sort((a, b) => a - b), medH = hs[hs.length >> 1] || 1
  if (all.x1 - all.x0 < medH * 2.5) return null
  const n = c.length, mx = c.reduce((t, v) => t + v.x, 0) / n, my = c.reduce((t, v) => t + v.y, 0) / n
  let sxy = 0, sxx = 0
  for (const v of c) { sxy += (v.x - mx) * (v.y - my); sxx += (v.x - mx) ** 2 }
  const ang = Math.atan2(sxy, sxx), deg = Math.abs(ang * 180 / Math.PI)
  if (deg < 1.5 || deg > 25) return null
  const cos = Math.cos(-ang), sin = Math.sin(-ang)
  const rot = ([x, y, pr]) => [mx + (x - mx) * cos - (y - my) * sin, my + (x - mx) * sin + (y - my) * cos, pr]
  return els.map(e => set.has(e.id) && e.points ? { ...e, points: e.points.map(rot) } : e)
}
function toLine(st) {
  const pts = st.points; if (pts.length < 3) return null
  const [ax, ay] = pts[0], [bx, by] = pts[pts.length - 1]
  const len = Math.hypot(bx - ax, by - ay); if (len < 14) return null
  let maxDev = 0, path = 0
  for (let i = 1; i < pts.length; i++) {
    const [x, y] = pts[i]
    maxDev = Math.max(maxDev, Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / len)
    path += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1])
  }
  if (maxDev > Math.max(3, len * 0.06) || path > len * 1.15) return null
  let a = { x: ax, y: ay }, b = { x: bx, y: by }
  const ang = Math.abs(Math.atan2(by - ay, bx - ax) * 180 / Math.PI)
  if (ang < 7 || ang > 173) { const y = (ay + by) / 2; a.y = b.y = y }
  else if (Math.abs(ang - 90) < 7) { const x = (ax + bx) / 2; a.x = b.x = x }
  const avgP = pts.reduce((t, p) => t + p[2], 0) / pts.length
  return { type: 'line', color: st.color, size: st.pen ? st.size * (0.3 + avgP * 1.4) : st.size, a, b }
}
function snap45(a, b) { const dx = b.x - a.x, dy = b.y - a.y, ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI / 4, d = Math.hypot(dx, dy); return { x: a.x + Math.cos(ang) * d, y: a.y + Math.sin(ang) * d } }
function arrow(ctx, x, y, ang, s) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - s * Math.cos(ang - 0.4), y - s * Math.sin(ang - 0.4)); ctx.moveTo(x, y); ctx.lineTo(x - s * Math.cos(ang + 0.4), y - s * Math.sin(ang + 0.4)); ctx.stroke() }

function drawEl(ctx, el) {
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = el.color; ctx.fillStyle = el.color; ctx.lineWidth = el.size
  if (el.type === 'stroke' || el.type === 'erase') {
    if (el.type === 'erase') { ctx.globalCompositeOperation = 'destination-out'; ctx.strokeStyle = ctx.fillStyle = '#000' }
    const pts = el.points
    if (pts.length === 1) { ctx.beginPath(); ctx.arc(pts[0][0], pts[0][1], el.size / 2, 0, 7); ctx.fill() }
    else if (!el.pen) { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length - 1; i++) { const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2; ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my) } ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]); ctx.stroke() }
    else for (let i = 1; i < pts.length; i++) { ctx.lineWidth = el.size * (0.3 + pts[i][2] * 1.4); ctx.beginPath(); ctx.moveTo(pts[i - 1][0], pts[i - 1][1]); ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke() }
  } else if (el.type === 'line') { ctx.beginPath(); ctx.moveTo(el.a.x, el.a.y); ctx.lineTo(el.b.x, el.b.y); ctx.stroke() }
  else if (el.type === 'circle') { ctx.beginPath(); ctx.arc(el.a.x, el.a.y, Math.hypot(el.b.x - el.a.x, el.b.y - el.a.y), 0, Math.PI * 2); ctx.stroke() }
  else if (el.type === 'axes') {
    const x0 = Math.min(el.a.x, el.b.x), x1 = Math.max(el.a.x, el.b.x), y0 = Math.min(el.a.y, el.b.y), y1 = Math.max(el.a.y, el.b.y)
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, lw = Math.min(el.size, 3); ctx.lineWidth = lw
    ctx.beginPath(); ctx.moveTo(x0, cy); ctx.lineTo(x1, cy); ctx.moveTo(cx, y1); ctx.lineTo(cx, y0); ctx.stroke()
    arrow(ctx, x1, cy, 0, 10); arrow(ctx, x0, cy, Math.PI, 10); arrow(ctx, cx, y0, -Math.PI / 2, 10); arrow(ctx, cx, y1, Math.PI / 2, 10)
    ctx.lineWidth = 1; ctx.font = '10px sans-serif'; ctx.textAlign = 'center'
    for (let i = 1; cx + i * GRID < x1 - 8; i++) for (const s of [1, -1]) { const x = cx + s * i * GRID; line(ctx, x, cy - 4, x, cy + 4); ctx.fillText(s * i, x, cy + 15) }
    ctx.textAlign = 'right'
    for (let i = 1; cy + i * GRID < y1 - 8; i++) for (const s of [1, -1]) { const y = cy + s * i * GRID; line(ctx, cx - 4, y, cx + 4, y); ctx.fillText(-s * i, cx - 7, y + 3) }
    ctx.font = 'italic 13px serif'; ctx.textAlign = 'left'; ctx.fillText('x', x1 - 8, cy - 8); ctx.fillText('y', cx + 8, y0 + 10)
  }
  ctx.restore()
}
