import { useEffect, useState } from 'react'
import { folderPdfs, listUploads, saveUpload, deleteUpload } from './lib'
import PdfViewer from './PdfViewer'
import SolveView from './SolveView'

export default function App() {
  const [uploads, setUploads] = useState([])
  const [current, setCurrent] = useState(null)
  const [solving, setSolving] = useState(null) // {region, image}
  const [zoom, setZoom] = useState(null)       // transition state
  const [sidebar, setSidebar] = useState(true)

  useEffect(() => { listUploads().then(setUploads) }, [])
  useEffect(() => { if (!current && folderPdfs[0]) setCurrent(folderPdfs[0]) }, [])

  const onFiles = async files => {
    for (const f of files) {
      if (f.type !== 'application/pdf' && !f.name.toLowerCase().endsWith('.pdf')) continue
      const rec = { id: 'up:' + Date.now() + Math.random().toString(36).slice(2, 6), name: f.name.replace(/\.pdf$/i, ''), data: await f.arrayBuffer(), source: 'upload' }
      await saveUpload(rec); setCurrent(rec)
    }
    setUploads(await listUploads())
  }

  // FLIP-style zoom: animate the crop from its on-page rect to the reference panel
  const openQuestion = (region, image, fromRect) => {
    const isWide = window.innerWidth >= 768
    const to = isWide ? { left: 16, top: 72, width: window.innerWidth * 0.38 - 32 } : { left: 16, top: 72, width: window.innerWidth - 32 }
    to.height = to.width * (fromRect.height / fromRect.width)
    setZoom({ image, style: rectStyle(fromRect) })
    requestAnimationFrame(() => requestAnimationFrame(() => setZoom({ image, style: rectStyle(to), go: true })))
    setTimeout(() => { setSolving({ region, image, pdfId: current.id }); setZoom(null) }, 450)
  }

  const all = [...folderPdfs, ...uploads]
  return (
    <div className="h-full flex text-slate-800" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); onFiles(e.dataTransfer.files) }}>
      {!solving && sidebar && (
        <aside className="w-64 shrink-0 border-r bg-white flex flex-col max-md:absolute max-md:z-30 max-md:h-full max-md:shadow-xl">
          <div className="p-4 border-b">
            <h1 className="font-semibold text-lg">∑ Worksheet Studio</h1>
            <p className="text-xs text-slate-500">Pick a problem and work it out</p>
          </div>
          <label className="m-3 border-2 border-dashed rounded-lg p-3 text-center text-sm text-slate-500 cursor-pointer hover:border-indigo-400 hover:text-indigo-600">
            <input type="file" accept="application/pdf" multiple hidden onChange={e => onFiles(e.target.files)} />
            Upload PDF<br /><span className="text-xs">or drop files anywhere</span>
          </label>
          <div className="flex-1 overflow-auto px-2 pb-4 text-sm">
            <Section title="Worksheets folder" items={folderPdfs} current={current} onPick={setCurrent}
              empty="Add PDFs to the /pdfs folder of the repo" />
            <Section title="Uploaded" items={uploads} current={current} onPick={setCurrent} empty="Nothing uploaded yet"
              onDelete={async id => { await deleteUpload(id); setUploads(await listUploads()); if (current?.id === id) setCurrent(null) }} />
          </div>
        </aside>
      )}
      <main className="flex-1 min-w-0 relative">
        {solving
          ? <SolveView key={solving.region.id} {...solving} pdfName={all.find(p => p.id === solving.pdfId)?.name} onBack={() => setSolving(null)} />
          : current
            ? <PdfViewer key={current.id} entry={current} onOpen={openQuestion} onToggleSidebar={() => setSidebar(s => !s)} />
            : <div className="h-full grid place-items-center text-slate-400">Upload or select a PDF to begin</div>}
      </main>
      {zoom && (
        <div className="fixed inset-0 z-50 pointer-events-none">
          <div className={`absolute inset-0 bg-slate-50 transition-opacity duration-[400ms] ${zoom.go ? 'opacity-100' : 'opacity-0'}`} />
          <img src={zoom.image} className="absolute rounded-lg shadow-2xl bg-white transition-all duration-[400ms] ease-in-out" style={zoom.style} />
        </div>
      )}
    </div>
  )
}
const rectStyle = r => ({ left: r.left, top: r.top, width: r.width, height: r.height })

function Section({ title, items, current, onPick, onDelete, empty }) {
  return (
    <div className="mt-3">
      <div className="px-2 py-1 text-xs font-medium uppercase tracking-wide text-slate-400">{title}</div>
      {!items.length && <div className="px-2 text-xs text-slate-400">{empty}</div>}
      {items.map(p => (
        <div key={p.id} className={`group flex items-center rounded-md ${current?.id === p.id ? 'bg-indigo-50 text-indigo-700' : 'hover:bg-slate-100'}`}>
          <button className="flex-1 text-left px-2 py-1.5 truncate" onClick={() => onPick(p)}>📄 {p.name}</button>
          {onDelete && <button className="px-2 opacity-0 group-hover:opacity-100 text-slate-400 hover:text-red-500" onClick={() => onDelete(p.id)}>✕</button>}
        </div>
      ))}
    </div>
  )
}
