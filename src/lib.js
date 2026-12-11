import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

// Any PDF dropped into /pdfs is bundled and listed automatically.
const folder = import.meta.env.MODE === 'artifact' ? {} : import.meta.glob('/pdfs/*.pdf', { query: '?url', import: 'default', eager: true })
export const folderPdfs = import.meta.env.MODE === 'artifact' ? ['Algebra Practice', 'Geometry & Trig', 'Calculus Warm-up'].map(name => ({ id: 'folder:/pdfs/' + name + '.pdf', name, source: 'folder', generate: true })) : Object.entries(folder).map(([path, url]) => ({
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

export async function renderPage(page, canvas, scale) {
  const vp = page.getViewport({ scale })
  const dpr = window.devicePixelRatio || 1
  canvas.width = vp.width * dpr; canvas.height = vp.height * dpr
  canvas.style.width = vp.width + 'px'; canvas.style.height = vp.height + 'px'
  const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  await page.render({ canvasContext: ctx, viewport: vp }).promise
  return vp
}

// Crisp crop of a normalized region {x,y,w,h in 0..1}
export async function cropRegion(pdf, region) {
  const page = await pdf.getPage(region.page)
  const base = page.getViewport({ scale: 1 })
  const scale = Math.min(5, 1600 / (region.w * base.width))
  const vp = page.getViewport({ scale })
  const c = document.createElement('canvas')
  c.width = Math.ceil(region.w * vp.width); c.height = Math.ceil(region.h * vp.height)
  const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
  await page.render({ canvasContext: ctx, viewport: vp, transform: [1, 0, 0, 1, -region.x * vp.width, -region.y * vp.height] }).promise
  return c.toDataURL('image/png')
}

// Auto-detect question blocks from text layout: lines that start with "1." "2)" "Q3" "Problem 4" etc.
const x0Min = blk => Math.min(...blk.map(l => l.x0))
const START = /^\s*(\(?\d{1,3}\s*[.)]|Q\s*\d+|Problem\s+\d+|Question\s+\d+|Exercise\s+\d+|\(?[a-h]\)\s)/i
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
    // group into lines
    const lines = []
    items.sort((a, b) => a.y - b.y || a.x - b.x).forEach(it => {
      const l = lines.find(l => Math.abs(l.y - it.y) < it.h * 0.5)
      if (l) { l.items.push(it); l.x0 = Math.min(l.x0, it.x); l.x1 = Math.max(l.x1, it.x + it.w); l.top = Math.min(l.top, it.top) }
      else lines.push({ y: it.y, top: it.top, x0: it.x, x1: it.x + it.w, items: [it] })
    })
    lines.forEach(l => { l.items.sort((a, b) => a.x - b.x); l.text = l.items.map(i => i.str).join(' ') })
    const starts = lines.map((l, i) => (START.test(l.text) && !/^(\(?[a-h]\))/i.test(l.text) ? i : -1)).filter(i => i >= 0)
    starts.forEach((si, k) => {
      const next = starts[k + 1]
      const top = lines[si].top - 6
      const blk = lines.slice(si, next ?? lines.length)
      const lastY = Math.max(...blk.map(l => l.y))
      const bottom = Math.min(next != null ? lines[next].top - 4 : vp.height - 20, lastY + 40)
      const x0 = Math.max(0, Math.min(...blk.map(l => l.x0)) - 12)
      const x1 = Math.min(vp.width, Math.max(x0Min(blk) + 260, ...blk.map(l => l.x1 + 30)))
      out.push({ id: `auto-${p}-${k}`, auto: true, page: p, label: lines[si].text.slice(0, 60),
        x: x0 / vp.width, y: Math.max(0, top) / vp.height, w: (x1 - x0) / vp.width, h: (bottom - top) / vp.height })
    })
  }
  return out
}
