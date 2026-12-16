import { useEffect, useRef, useState } from 'react'
import Whiteboard from './Whiteboard'
import { load, save } from './lib'
import Fullscreen from './Fullscreen'

export default function SolveView({ region, image, pdfId, pdfName, onBack, index = 0, total = 1, onPrev, onNext }) {
  const doneKey = `done:${pdfId}:${region.id}`
  const [done, setDone] = useState(() => load(doneKey, false))
  useEffect(() => save(doneKey, done), [done])
  // ← / → for previous/next question, Esc back to the PDF (not while typing)
  useEffect(() => {
    const h = e => {
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey) return
      if (e.key === 'ArrowLeft' && index > 0) onPrev?.()
      else if (e.key === 'ArrowRight' && index < total - 1) onNext?.()
      else if (e.key === 'Escape') onBack()
    }
    addEventListener('keydown', h); return () => removeEventListener('keydown', h)
  })
  const [zoom, setZoom] = useState(1)
  // panel: docked on the left, or a floating card you can drag/resize over the whiteboard
  const [panel, setPanel] = useState(() => load('ui:panel', { float: false, min: false, x: 24, y: 72, w: 440, h: 300 }))
  useEffect(() => save('ui:panel', panel), [panel])
  const area = useRef()
  const [calc, setCalc] = useState(() => load('ui:desmos', false))
  useEffect(() => save('ui:desmos', calc), [calc])

  const problem = (
    <div className="flex-1 min-h-0 overflow-auto p-3">
      <img src={image} alt="Selected problem" draggable={false} className="rounded-lg border shadow-sm max-w-none select-none" style={{ width: `${zoom * 100}%` }} />
    </div>
  )
  const zoomBtns = (
    <span className="flex items-center">
      <button className="btn" onClick={() => setZoom(z => Math.max(0.5, z - 0.25))} title="Smaller">−</button>
      <button className="btn" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
      <button className="btn" onClick={() => setZoom(z => Math.min(4, z + 0.25))} title="Larger">+</button>
    </span>
  )

  return (
    <div className="h-full flex flex-col zoom-in">
      <header className="h-14 shrink-0 border-b bg-white flex items-center gap-3 px-3">
        <button className="btn border" onClick={onBack}>← Back to PDF</button>
        <div className="flex items-center gap-1">
          <button className="btn border" disabled={index <= 0} onClick={onPrev} title="Previous question (←)">◀ Prev</button>
          <span className="text-xs text-slate-500 w-12 text-center">{index + 1} / {total}</span>
          <button className="btn border" disabled={index >= total - 1} onClick={onNext} title="Next question (→)">Next ▶</button>
        </div>
        <div className="text-sm text-slate-500 truncate flex-1 max-md:hidden">{pdfName} · page {region.page}{region.label && region.auto ? ` · ${region.label}` : ''}</div>
        <button className={`btn border ${done ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700' : ''}`} onClick={() => setDone(d => !d)} title="Mark this question as finished">
          {done ? '✓ Done' : '○ Mark done'}
        </button>
        <button className={`btn border ${calc ? 'btn-on' : ''}`} onClick={() => setCalc(c => !c)} title="Show or hide the Desmos graphing calculator">📈 Desmos</button>
        <Fullscreen />
        <button className="btn border" onClick={() => setPanel(p => ({ ...p, float: !p.float, min: false }))}>
          {panel.float ? '⇤ Dock problem' : '⇱ Float problem'}
        </button>
      </header>
      <div ref={area} className="relative flex-1 min-h-0 flex max-md:flex-col">
        {!panel.float && (
          <section className="md:w-[38%] max-md:h-[32%] shrink-0 border-r max-md:border-b bg-white flex flex-col">
            <div className="flex items-center justify-between px-3 py-1 text-xs uppercase tracking-wide text-slate-400">Problem<span className="normal-case">{zoomBtns}</span></div>
            {problem}
          </section>
        )}
        <section className="flex-1 min-w-0 min-h-0">
          <Whiteboard storageKey={`wb:${pdfId}:${region.id}`} image={image} />
        </section>
        {calc && (
          <section className="md:w-[36%] max-md:h-[45%] shrink-0 border-l max-md:border-t bg-white flex flex-col">
            <div className="flex items-center justify-between px-3 py-1 text-xs uppercase tracking-wide text-slate-400">
              Desmos<button className="btn normal-case" onClick={() => setCalc(false)} title="Hide calculator">✕</button>
            </div>
            <iframe title="Desmos graphing calculator" src="https://www.desmos.com/calculator" className="flex-1 w-full border-0" allow="clipboard-write" />
          </section>
        )}
        {panel.float && <FloatCard panel={panel} setPanel={setPanel} area={area} zoomBtns={zoomBtns}>{problem}</FloatCard>}
      </div>
    </div>
  )
}

function FloatCard({ panel, setPanel, area, zoomBtns, children }) {
  const drag = useRef(null)
  const clamp = p => {
    const r = area.current?.getBoundingClientRect(); if (!r) return p
    const w = Math.min(Math.max(220, p.w), r.width), h = Math.min(Math.max(140, p.h), r.height)
    return { ...p, w, h, x: Math.min(Math.max(0, p.x), r.width - 80), y: Math.min(Math.max(0, p.y), r.height - 48) }
  }
  useEffect(() => { const f = () => setPanel(p => clamp(p)); f(); addEventListener('resize', f); return () => removeEventListener('resize', f) }, [])
  const start = (e, kind) => {
    if (e.target.closest('button') && kind === 'move') return
    e.preventDefault(); e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { kind, sx: e.clientX, sy: e.clientY, p: panel }
  }
  const move = e => {
    const d = drag.current; if (!d) return
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy
    setPanel(clamp(d.kind === 'move' ? { ...d.p, x: d.p.x + dx, y: d.p.y + dy } : { ...d.p, w: d.p.w + dx, h: d.p.h + dy }))
  }
  const end = () => { drag.current = null }
  return (
    <div className="absolute z-20 flex flex-col bg-white/95 backdrop-blur rounded-xl shadow-2xl border border-slate-300 overflow-hidden"
      style={{ left: panel.x, top: panel.y, width: panel.w, height: panel.min ? 'auto' : panel.h, touchAction: 'none' }}>
      <div className="flex items-center gap-1 pl-3 pr-1 py-1 bg-slate-100 border-b cursor-move select-none touch-none"
        onPointerDown={e => start(e, 'move')} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
        <span className="text-slate-400 mr-1">⠿</span>
        <span className="text-xs uppercase tracking-wide text-slate-500 flex-1">Problem · drag to move</span>
        {!panel.min && zoomBtns}
        <button className="btn" title={panel.min ? 'Expand' : 'Minimize'} onClick={() => setPanel(p => ({ ...p, min: !p.min }))}>{panel.min ? '▢' : '▁'}</button>
        <button className="btn" title="Dock to the side" onClick={() => setPanel(p => ({ ...p, float: false }))}>⇤</button>
      </div>
      {!panel.min && children}
      {!panel.min && (
        <div className="absolute right-0 bottom-0 w-8 h-8 cursor-nwse-resize touch-none flex items-end justify-end p-1 text-slate-400"
          title="Drag to resize" onPointerDown={e => start(e, 'size')} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>◢</div>
      )}
    </div>
  )
}
