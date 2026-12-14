import { useEffect, useRef, useState } from 'react'
import Whiteboard from './Whiteboard'
import { load, save } from './lib'

export default function SolveView({ region, image, pdfId, pdfName, onBack }) {
  const [zoom, setZoom] = useState(1)
  // panel: docked on the left, or a floating card you can drag/resize over the whiteboard
  const [panel, setPanel] = useState(() => load('ui:panel', { float: false, min: false, x: 24, y: 72, w: 440, h: 300 }))
  useEffect(() => save('ui:panel', panel), [panel])
  const area = useRef()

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
        <div className="text-sm text-slate-500 truncate flex-1">{pdfName} · page {region.page}{region.label && region.auto ? ` · ${region.label}` : ''}</div>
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
