import { useState } from 'react'
import Whiteboard from './Whiteboard'

export default function SolveView({ region, image, pdfId, pdfName, onBack }) {
  const [zoom, setZoom] = useState(1)
  return (
    <div className="h-full flex flex-col zoom-in">
      <header className="h-14 shrink-0 border-b bg-white flex items-center gap-3 px-3">
        <button className="btn border" onClick={onBack}>← Back to PDF</button>
        <div className="text-sm text-slate-500 truncate">{pdfName} · page {region.page}{region.label && region.auto ? ` · ${region.label}` : ''}</div>
      </header>
      <div className="flex-1 min-h-0 flex max-md:flex-col">
        <section className="md:w-[38%] max-md:h-[32%] shrink-0 border-r max-md:border-b bg-white flex flex-col">
          <div className="flex items-center justify-between px-4 py-2 text-xs uppercase tracking-wide text-slate-400">
            Problem
            <span className="normal-case tracking-normal">
              <button className="btn" onClick={() => setZoom(z => Math.max(0.5, z - 0.25))}>−</button>
              <button className="btn" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
              <button className="btn" onClick={() => setZoom(z => Math.min(4, z + 0.25))}>+</button>
            </span>
          </div>
          <div className="flex-1 overflow-auto px-4 pb-4">
            <img src={image} alt="Selected problem" className="rounded-lg border shadow-sm max-w-none" style={{ width: `${zoom * 100}%` }} />
          </div>
        </section>
        <section className="flex-1 min-w-0 min-h-0">
          <Whiteboard storageKey={`wb:${pdfId}:${region.id}`} />
        </section>
      </div>
    </div>
  )
}
