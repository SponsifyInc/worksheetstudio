import { useEffect, useRef, useState } from 'react'
import { load, save } from './lib'
import { renderText } from './Whiteboard'

// Put your Cloudflare Worker URL here (or set VITE_HELPER_URL when building)
export const HELPER_URL = import.meta.env.VITE_HELPER_URL || 'https://worksheet-helper.sponsifyapp.workers.dev/'

// Shrink a picture to a JPEG data URL so uploads stay small
function shrink(src, max = 1400) {
  return new Promise((res, rej) => {
    const i = new Image(); i.onerror = rej
    i.onload = () => {
      const k = Math.min(1, max / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas')
      c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k)
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height)
      res(c.toDataURL('image/jpeg', 0.85))
    }
    i.src = src
  })
}

export default function Helper({ storageKey, image, snapRef, onClose }) {
  const [msgs, setMsgs] = useState(() => load(storageKey, []))
  useEffect(() => save(storageKey, msgs), [msgs])
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [q, setQ] = useState('')
  const end = useRef()
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) }, [msgs, busy])

  const ask = async (mode, question) => {
    if (busy) return
    const text = question || (mode === 'check' ? 'Check my work' : "I'm stuck")
    const history = msgs
    setMsgs(m => [...m, { role: 'user', text }]); setErr(''); setQ(''); setBusy(true)
    try {
      const work = snapRef.current?.() || null
      const r = await fetch(HELPER_URL, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, question, problem: await shrink(image), work, history }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d.reply) throw new Error(d.error || `Helper error (${r.status})`)
      setMsgs(m => [...m, { role: 'assistant', text: d.reply }])
    } catch (e) {
      setErr(e.message === 'Failed to fetch' ? "Can't reach the helper. Check your internet." : e.message)
      setMsgs(m => m.slice(0, -1)); setQ(question || '')
    } finally { setBusy(false) }
  }

  return (
    <div className="absolute z-30 right-3 bottom-3 w-[min(380px,calc(100%-24px))] max-h-[70%] flex flex-col bg-white rounded-xl shadow-2xl border border-amber-300 overflow-hidden">
      <div className="flex items-center gap-2 px-3 py-2 bg-amber-50 border-b border-amber-200">
        <span className="font-semibold text-amber-800 flex-1">💡 Helper <span className="font-normal text-xs text-amber-700">hints, not answers</span></span>
        {msgs.length > 0 && <button className="btn text-xs" onClick={() => setMsgs([])} title="Start over">Reset</button>}
        <button className="btn" onClick={onClose} title="Close">✕</button>
      </div>
      {!HELPER_URL ? (
        <p className="p-4 text-sm text-slate-600">The helper isn't set up yet. It needs the helper server URL (see <b>worker/README.md</b>).</p>
      ) : <>
        <div className="flex-1 min-h-0 overflow-auto p-3 space-y-2 text-sm">
          {!msgs.length && <p className="text-slate-500">Work the problem on the board. If you get stuck or want a second look, tap a button below. I'll look at your board and give you a hint.</p>}
          {msgs.map((m, i) => (
            <div key={i} className={m.role === 'user' ? 'ml-8 text-right' : 'mr-4'}>
              <div className={`inline-block text-left rounded-lg px-3 py-2 whitespace-pre-wrap ${m.role === 'user' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-800'}`}
                dangerouslySetInnerHTML={{ __html: m.role === 'user' ? esc(m.text) : renderText(m.text) }} />
            </div>
          ))}
          {busy && <div className="text-slate-400 animate-pulse">Looking at your work…</div>}
          {err && <div className="text-red-600">{err}</div>}
          <div ref={end} />
        </div>
        <div className="p-2 border-t space-y-2">
          <div className="flex gap-2">
            <button className="btn border flex-1" disabled={busy} onClick={() => ask('stuck')}>🤔 I'm stuck</button>
            <button className="btn border flex-1" disabled={busy} onClick={() => ask('check')}>✔ Check my work</button>
          </div>
          <form className="flex gap-2" onSubmit={e => { e.preventDefault(); q.trim() && ask('question', q.trim()) }}>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Ask a question…" className="flex-1 min-w-0 border rounded-md px-2 py-1 text-sm" />
            <button className="btn border" disabled={busy || !q.trim()}>Ask</button>
          </form>
        </div>
      </>}
    </div>
  )
}

const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
