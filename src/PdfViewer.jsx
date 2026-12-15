import { useEffect, useRef, useState } from 'react'
import Fullscreen from './Fullscreen'
import { openPdf, renderPage, detectQuestions, cropRegion, load, save } from './lib'

export default function PdfViewer({ entry, onOpen, onToggleSidebar }) {
  const [pdf, setPdf] = useState(null)
  const [err, setErr] = useState(null)
  const [scale, setScale] = useState(1.3)
  const [auto, setAuto] = useState([])
  const [snips, setSnips] = useState(() => load('snips:' + entry.id, []))
  const [snipMode, setSnipMode] = useState(false)
  // auto boxes the user replaced with their own snip (the detector "learns" from corrections, per worksheet)
  const [hidden, setHidden] = useState(() => load('hidden:' + entry.id, []))
  useEffect(() => save('hidden:' + entry.id, hidden), [hidden])
  const [showAuto, setShowAuto] = useState(true)

  useEffect(() => {
    openPdf(entry).then(async d => { setPdf(d); setAuto(await detectQuestions(d)) }).catch(e => setErr(e.message))
  }, [entry])
  useEffect(() => save('snips:' + entry.id, snips), [snips])

  const ordered = () => [...regions].sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x)
  const open = async (region, el) => onOpen(region, await cropRegion(pdf, region), el.getBoundingClientRect(), ordered())
  const regions = [...(showAuto ? auto.filter(a => !hidden.includes(a.id)) : []), ...snips]
  const isDone = id => !!load('done:' + entry.id + ':' + id, false)
  // remember how many questions this worksheet has, for the sidebar's progress count
  useEffect(() => { if (pdf) save('count:' + entry.id, regions.length) }, [pdf, regions.length])
  const progress = id => (load('wb:' + entry.id + ':' + id, null)?.elements?.length ? '✓' : '')

  return (
    <div className="h-full flex flex-col">
      <header className="h-14 shrink-0 border-b bg-white flex items-center gap-1 px-3">
        <button className="btn" onClick={onToggleSidebar} title="Toggle library">☰</button>
        <div className="font-medium truncate mr-auto">{entry.name}</div>
        <button className={`btn ${snipMode ? 'btn-on' : ''}`} onClick={() => setSnipMode(s => !s)}>✂ {snipMode ? 'Drag to select…' : 'Snip question'}</button>
        {hidden.length > 0 && <button className="btn text-slate-500" title="Bring back auto boxes you replaced with snips" onClick={() => setHidden([])}>↺ Reset fixes</button>}
        <button className={`btn ${showAuto ? 'btn-on' : ''}`} onClick={() => setShowAuto(s => !s)} title="Show auto-detected questions">⚡ Auto ({auto.length})</button>
        <div className="w-px h-6 bg-slate-200 mx-1" />
        <button className="btn" onClick={() => setScale(s => Math.max(0.6, s - 0.2))}>−</button>
        <span className="text-xs w-10 text-center">{Math.round(scale * 100)}%</span>
        <button className="btn" onClick={() => setScale(s => Math.min(3, s + 0.2))}>+</button>
        <Fullscreen />
      </header>
      <div className="flex-1 overflow-auto bg-slate-100">
        {err && <div className="p-8 text-red-600">Could not open PDF: {err}</div>}
        {!pdf && !err && <div className="p-8 text-slate-400">Loading…</div>}
        {pdf && <div className="py-6 flex flex-col items-center gap-6">
          {Array.from({ length: pdf.numPages }, (_, i) => (
            <Page key={i} pdf={pdf} num={i + 1} scale={scale} snipMode={snipMode}
              regions={regions.filter(r => r.page === i + 1)} progress={progress} isDone={isDone} onOpen={open}
              onSnip={r => {
                const s = { ...r, id: 'snip-' + Date.now(), label: 'Snip' }
                // a snip drawn over a detected box replaces it
                const replaced = auto.filter(a => a.page === r.page && overlap(a, r) > 0.4).map(a => a.id)
                if (replaced.length) setHidden(h => [...new Set([...h, ...replaced])])
                setSnips(x => [...x, s]); setSnipMode(false)
              }}
              onDelete={id => setSnips(x => x.filter(s => s.id !== id))} />
          ))}
        </div>}
      </div>
      {snipMode && <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-slate-800 text-white text-sm px-4 py-2 rounded-full shadow">Drag a box around a problem · Esc to cancel</div>}
      <Esc on={() => setSnipMode(false)} />
    </div>
  )
}

// how much of box a is covered by box b (0..1), also counting b mostly inside a
function overlap(a, b) {
  const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
  const inter = w * h
  return Math.max(inter / (a.w * a.h), inter / (b.w * b.h))
}

function Esc({ on }) { useEffect(() => { const h = e => e.key === 'Escape' && on(); addEventListener('keydown', h); return () => removeEventListener('keydown', h) }); return null }

function Page({ pdf, num, scale, regions, snipMode, onSnip, onOpen, onDelete, progress, isDone }) {
  const canvas = useRef(), wrap = useRef()
  const [size, setSize] = useState(null)
  const [drag, setDrag] = useState(null)
  const [visible, setVisible] = useState(num <= 2)
  useEffect(() => { pdf.getPage(num).then(pg => { const v = pg.getViewport({ scale }); setSize({ w: v.width, h: v.height }) }) }, [pdf, num, scale])
  // only render pages near the screen (saves memory on big/4K displays)
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: '800px' })
    io.observe(wrap.current); return () => io.disconnect()
  }, [])
  useEffect(() => {
    if (!visible) { const c = canvas.current; c.width = c.height = 0; return }
    let task, dead = false
    pdf.getPage(num).then(page => { if (dead) return; task = renderPage(page, canvas.current, scale).task; task.promise.catch(() => {}) })
    return () => { dead = true; task?.cancel() }
  }, [pdf, num, scale, visible])

  const pt = e => { const r = wrap.current.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) } }
  const box = drag && { x: Math.min(drag.a.x, drag.b.x), y: Math.min(drag.a.y, drag.b.y), w: Math.abs(drag.a.x - drag.b.x), h: Math.abs(drag.a.y - drag.b.y) }

  return (
    <div ref={wrap} className={`relative bg-white shadow-md select-none ${snipMode ? 'cursor-crosshair' : ''}`} style={size ? { width: size.w, height: size.h } : { width: 600, height: 780 }}
      onPointerDown={e => { if (!snipMode) return; e.currentTarget.setPointerCapture(e.pointerId); const p = pt(e); setDrag({ a: p, b: p }) }}
      onPointerMove={e => drag && setDrag(d => ({ ...d, b: pt(e) }))}
      onPointerUp={() => { if (box && box.w > 0.02 && box.h > 0.01) onSnip({ ...box, page: num }); setDrag(null) }}>
      <canvas ref={canvas} className="block" />
      {!snipMode && regions.map((r, i) => (
        <div key={r.id} onClick={e => onOpen(r, e.currentTarget)}
          className={`group absolute cursor-zoom-in rounded border-2 transition ${r.auto ? 'border-dashed border-indigo-200 hover:border-solid hover:border-indigo-400 hover:bg-indigo-400/10' : 'border-amber-400/70 hover:bg-amber-300/10'}`}
          style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }}>
          <span className={`absolute -left-0.5 -top-5 text-[11px] px-1.5 rounded-t ${r.auto ? 'bg-indigo-500 opacity-0 group-hover:opacity-100' : 'bg-amber-500'} text-white`}>
            {r.auto ? 'Solve' : 'Snip'} {progress(r.id)}
          </span>
          {isDone(r.id) ? <span className="absolute right-1 top-1 text-xs bg-emerald-600 text-white rounded-full px-2 py-0.5 shadow">✓ Done</span>
            : progress(r.id) && <span className="absolute right-1 top-1 text-xs bg-amber-500 text-white rounded-full px-1.5">✎ started</span>}
          {!r.auto && <button className="absolute -right-2 -top-2 w-5 h-5 rounded-full bg-white shadow text-xs text-slate-500 hover:text-red-500 hidden group-hover:block"
            onClick={e => { e.stopPropagation(); onDelete(r.id) }}>✕</button>}
        </div>
      ))}
      {box && <div className="absolute border-2 border-dashed border-indigo-500 bg-indigo-400/10" style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }} />}
    </div>
  )
}
