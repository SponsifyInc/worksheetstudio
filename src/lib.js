// legacy build: works on older browsers (e.g. Android-based interactive boards)
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

// Any PDF dropped into /pdfs is bundled and listed automatically.
const folder = import.meta.env.MODE === 'artifact' ? {} : import.meta.glob('/pdfs/*.pdf', { query: '?url', import: 'default', eager: true })
export const folderPdfs = import.meta.env.MODE === 'artifact' ? ['Algebra Practice', 'Functions Table', 'Geometry & Trig', 'Calculus Warm-up'].map(name => ({ id: 'folder:/pdfs/' + name + '.pdf', name, source: 'folder', generate: true })) : Object.entries(folder).map(([path, url]) => ({
  id: 'folder:' + path, name: decodeURIComponent(path.split('/').pop().replace(/\.pdf$/i, '')), url, source: 'folder',
}))

// ---------- IndexedDB for uploaded PDFs ----------
const dbp = new Promise((res, rej) => {
  const r = indexedDB.open('mws', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('pdfs', { keyPath: 'id' })
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error)
})
const tx = async (mode, fn) => { const db = await dbp; return new Promise((res, rej) => { const t = db.transaction('pdfs', mode); const r = fn(t.objectStore('pdfs')); t.oncomplete = () => res(r?.result); t.onerror = () => rej(t.error) }) }
export const listUploads = () => tx('readonly', s => s.getAll())
export const saveUpload = rec => tx('readwrite', s => s.put(rec))
export const deleteUpload = id => tx('readwrite', s => s.delete(id))

// ---------- localStorage helpers ----------
export const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } }
export const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) { console.warn('storage full', e) } }

// ---------- PDF ----------
const cache = new Map()
export function openPdf(entry) {
  if (!cache.has(entry.id)) {
    if (entry.generate) { cache.set(entry.id, import('./samples.js').then(m => m.makeSample(entry.name)).then(data => pdfjs.getDocument({ data }).promise)); return cache.get(entry.id) }
    const src = entry.url ? { url: entry.url } : { data: entry.data.slice(0) }
    cache.set(entry.id, pdfjs.getDocument(src).promise)
  }
  return cache.get(entry.id)
}

export function renderPage(page, canvas, scale) {
  const vp = page.getViewport({ scale })
  const dpr = Math.min(window.devicePixelRatio || 1, 4096 / vp.width, 2)
  canvas.width = vp.width * dpr; canvas.height = vp.height * dpr
  canvas.style.width = vp.width + 'px'; canvas.style.height = vp.height + 'px'
  const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  const task = page.render({ canvasContext: ctx, viewport: vp })
  return { vp, task }
}

// Crisp crop of a normalized region {x,y,w,h in 0..1}
export async function cropRegion(pdf, region) {
  if (region.context) {
    const [a, b] = await Promise.all([cropCanvas(pdf, region.context, Math.max(region.w, region.context.w)), cropCanvas(pdf, { ...region, context: null }, Math.max(region.w, region.context.w))])
    const c = document.createElement('canvas'), gap = 24
    c.width = Math.max(a.width, b.width); c.height = a.height + gap + b.height
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
    ctx.drawImage(a, 0, 0); ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, a.height + gap / 2); ctx.lineTo(c.width, a.height + gap / 2); ctx.stroke()
    ctx.drawImage(b, 0, a.height + gap)
    return c.toDataURL('image/png')
  }
  return (await cropCanvas(pdf, region)).toDataURL('image/png')
}
// scaleW: normalized width that sets the render scale (so context and question share one scale)
async function cropCanvas(pdf, region, scaleW) {
  const page = await pdf.getPage(region.page)
  const base = page.getViewport({ scale: 1 })
  const scale = Math.min(5, 1600 / (Math.max(region.w, scaleW || 0, 0.35) * base.width))
  const vp = page.getViewport({ scale })
  const c = document.createElement('canvas')
  c.width = Math.ceil(region.w * vp.width); c.height = Math.ceil(region.h * vp.height)
  const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
  await page.render({ canvasContext: ctx, viewport: vp, transform: [1, 0, 0, 1, -region.x * vp.width, -region.y * vp.height] }).promise
  return c
}

// Auto-detect question blocks from text layout.
// Every numbered marker ("1.", "2)", "Q3", "Problem 4") starts a question, even several on one line (tables),
// and a short instruction line right above a row ("If f(x)=..., find each value.") is attached as context.
const MARK = /^\s*(\(?\d{1,3}[.)](?=\s|$)|Q\s*\d+\b|Problem\s+\d+|Question\s+\d+|Exercise\s+\d+)/i
export async function detectQuestions(pdf) {
  const out = []
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p)
    const vp = page.getViewport({ scale: 1 })
    const tc = await page.getTextContent()
    const items = tc.items.filter(i => i.str.trim()).map(i => {
      const [x, y] = vp.convertToViewportPoint(i.transform[4], i.transform[5])
      const h = Math.hypot(i.transform[2], i.transform[3]) || 10
      return { x, y, top: y - h, w: i.width, h, str: i.str }
    })
    const lines = []
    items.sort((a, b) => a.y - b.y || a.x - b.x).forEach(it => {
      const l = lines.find(l => Math.abs(l.y - it.y) < Math.max(l.h, it.h) * 0.5)
      if (l) { l.items.push(it); l.x0 = Math.min(l.x0, it.x); l.x1 = Math.max(l.x1, it.x + it.w); l.top = Math.min(l.top, it.top); l.h = Math.max(l.h, it.h) }
      else lines.push({ y: it.y, h: it.h, top: it.top, x0: it.x, x1: it.x + it.w, items: [it] })
    })
    lines.sort((a, b) => a.y - b.y)
    const right = Math.max(...lines.map(l => l.x1), 0)
    lines.forEach(l => {
      l.items.sort((a, b) => a.x - b.x)
      l.text = l.items.map(i => i.str).join(' ')
      // markers: items that begin with a number marker (first item may carry "Problem 3" etc.)
      l.marks = l.items.filter((it, i) => MARK.test(it.str) && (i === 0 || /^[_\s]+$/.test(l.items[i - 1].str) || it.x - (l.items[i - 1].x + l.items[i - 1].w) > it.h * 0.8))
    })
    // group markers into rows by position (fractions can push one marker a little lower than its neighbours)
    const rows = []
    lines.forEach((l, li) => l.marks.forEach(m => {
      m.li = li
      const r = rows.find(r => Math.abs(r.y - m.y) < Math.max(r.h, m.h) * 1.3)
      if (r) { r.marks.push(m); r.lis.add(li) } else rows.push({ y: m.y, h: m.h, marks: [m], lis: new Set([li]) })
    }))
    rows.forEach((row, ri) => {
      row.marks.sort((a, b) => a.x - b.x)
      const firstLi = Math.min(...row.lis), lastLi = Math.max(...row.lis)
      const nextRow = rows[ri + 1]
      row.marks.forEach((m, k) => {
        const ms = row.marks
        const x0 = m.x - 8
        const x1 = k + 1 < ms.length ? ms[k + 1].x - 10 : k > 0 ? Math.min(vp.width, x0 + (m.x - ms[k - 1].x)) : Math.max(right + 10, x0 + 200)
        const inCol = n => n.items.some(it => it.x < x1 && it.x + it.w > x0)
        // top: include stacked bits (numerators) just above the marker
        let top = m.top
        for (const n of lines) if (n.y > m.y - m.h * 2.2 && n.y < m.y + m.h * 1.5 && !n.marks.some(o => o !== m) && !(n.x0 <= ms[0].x + 2 && !n.marks.length)) for (const it of n.items) if (it.x < x1 && it.x + it.w > x0) top = Math.min(top, it.top)
        top -= 6
        // bottom: walk down to the next row of questions / an instruction line
        let last = m.y, stop = null
        for (const n of lines.slice(lastLi + 1)) {
          if (n.marks.length || n.x0 <= ms[0].x + 2) { stop = n; break }
          if (inCol(n)) last = Math.max(last, n.y)
        }
        const bottom = stop ? Math.min(stop.top - 4, last + 300) : Math.min(vp.height - 10, last + Math.max(40, m.h * 3))
        const q = { id: `auto-${p}-${m.li}-${Math.round(m.x)}`, auto: true, page: p, label: lines[m.li].items.filter(it => it.x >= m.x && it.x < x1).map(i => i.str).join(' ').slice(0, 60),
          x: Math.max(0, x0) / vp.width, y: Math.max(0, top) / vp.height, w: (Math.min(vp.width, x1) - Math.max(0, x0)) / vp.width, h: (bottom - top) / vp.height }
        // shared instruction just above this row (skip stray fraction digits)
        for (let i = firstLi - 1; i >= 0; i--) {
          const pl = lines[i]
          if (pl.marks.length || m.top - pl.y > m.h * 2.6) break
          if (pl.text.replace(/\s/g, '').length > 8) {
            const cx0 = pl.x0 - 6, cx1 = pl.x1 + 6
            q.context = { page: p, x: cx0 / vp.width, y: (pl.top - 4) / vp.height, w: (cx1 - cx0) / vp.width, h: (pl.y - pl.top + 10) / vp.height }
            q.label = pl.text.slice(0, 40) + ' → ' + q.label
            break
          }
        }
        out.push(q)
      })
    })
  }
  return out
}
