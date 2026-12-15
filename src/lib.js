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

// ---------- ruled lines (table borders) from the PDF's vector drawing ----------
// Returns horizontal {h:1,y,a,b} and vertical {v:1,x,a,b} segments in viewport coordinates.
async function getSegments(page, vp) {
  const OPS = pdfjs.OPS, ol = await page.getOperatorList(), out = []
  let ctm = [1, 0, 0, 1, 0, 0]; const stack = []
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]]
  const pt = (x, y) => vp.convertToViewportPoint(ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5])
  const add = (p1, p2) => {
    const dx = Math.abs(p1[0] - p2[0]), dy = Math.abs(p1[1] - p2[1])
    if (dy < 2.5 && dx > 8) out.push({ h: 1, y: (p1[1] + p2[1]) / 2, a: Math.min(p1[0], p2[0]), b: Math.max(p1[0], p2[0]) })
    else if (dx < 2.5 && dy > 8) out.push({ v: 1, x: (p1[0] + p2[0]) / 2, a: Math.min(p1[1], p2[1]), b: Math.max(p1[1], p2[1]) })
  }
  for (let i = 0; i < ol.fnArray.length; i++) {
    const fn = ol.fnArray[i], args = ol.argsArray[i]
    if (fn === OPS.save) stack.push(ctm)
    else if (fn === OPS.restore) ctm = stack.pop() || ctm
    else if (fn === OPS.transform) ctm = mul(ctm, args)
    else if (fn === OPS.paintFormXObjectBegin) { stack.push(ctm); if (args[0]) ctm = mul(ctm, args[0]) }
    else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() || ctm
    else if (fn === OPS.constructPath) {
      const [ops, co, mm] = args
      // a whole path that is very thin = a ruled line (often drawn as a filled thin rectangle)
      if (mm) { const p1 = pt(mm[0], mm[1]), p2 = pt(mm[2], mm[3]); const w = Math.abs(p1[0] - p2[0]), h = Math.abs(p1[1] - p2[1]); if (Math.min(w, h) < 2.5) { add(p1, p2); continue } }
      let j = 0, cur = null, start = null
      for (const op of ops) {
        if (op === OPS.moveTo) { cur = start = pt(co[j], co[j + 1]); j += 2 }
        else if (op === OPS.lineTo) { const n = pt(co[j], co[j + 1]); j += 2; if (cur) add(cur, n); cur = n }
        else if (op === OPS.curveTo) { cur = pt(co[j + 4], co[j + 5]); j += 6 }
        else if (op === OPS.curveTo2 || op === OPS.curveTo3) { cur = pt(co[j + 2], co[j + 3]); j += 4 }
        else if (op === OPS.closePath) { if (cur && start) add(cur, start); cur = start }
        else if (op === OPS.rectangle) {
          const x = co[j], y = co[j + 1], w = co[j + 2], h = co[j + 3]; j += 4
          const c = [pt(x, y), pt(x + w, y), pt(x + w, y + h), pt(x, y + h)]
          const W = Math.abs(c[0][0] - c[2][0]), H = Math.abs(c[0][1] - c[2][1])
          if (Math.min(W, H) < 2.5) add(c[0], c[2]); else for (let k = 0; k < 4; k++) add(c[k], c[(k + 1) % 4])
        }
      }
    }
  }
  return mergeSegs(out)
}
function mergeSegs(segs) {
  const res = []
  for (const kind of ['h', 'v']) {
    const k = kind === 'h' ? 'y' : 'x'
    const list = segs.filter(s => s[kind]).sort((a, b) => a[k] - b[k] || a.a - b.a)
    const groups = []
    for (const s of list) { const g = groups.find(g => Math.abs(g.c - s[k]) < 1.5); g ? g.items.push(s) : groups.push({ c: s[k], items: [s] }) }
    for (const g of groups) {
      g.items.sort((a, b) => a.a - b.a)
      let cur = null
      for (const s of g.items) {
        if (cur && s.a <= cur.b + 3) cur.b = Math.max(cur.b, s.b)
        else { cur && res.push(cur); cur = { [kind]: 1, [k]: g.c, a: s.a, b: s.b } }
      }
      cur && res.push(cur)
    }
  }
  return res
}
const covers = (s, v, tol = 2) => s.a - tol <= v && s.b + tol >= v
// smallest ruled box around a point
function findCell(segs, px, py) {
  const pick = (cands, k, lo, hi, spanA, spanB) => {
    let below = -1, above = Infinity
    for (const s of cands) {
      if (!(covers(s, spanA, 3) && covers(s, spanB, 3))) continue
      if (s[k] <= lo && s[k] > below) below = s[k]
      if (s[k] > hi && s[k] < above) above = s[k]
    }
    return [below, above]
  }
  const H = segs.filter(s => s.h), V = segs.filter(s => s.v)
  let [T, B] = pick(H, 'y', py, py, px, px)
  if (T < 0 || B === Infinity) return null
  let [L, R] = pick(V, 'x', px, px, T + 3, B - 3)
  if (L < 0 || R === Infinity) return null
  ;[T, B] = pick(H, 'y', py, py, L + 3, R - 3) // re-check: horizontals must span the cell's width
  if (T < 0 || B === Infinity) return null
  return { L, R, T, B }
}
// grow a cell down/right over neighbouring parts of the same question (e.g. "Domain: / Range:" rows)
function growCell(c, segs, lines) {
  const textIn = (x0, x1, y0, y1) => lines.flatMap(l => l.items.filter(it => it.y > y0 + 1 && it.top < y1 - 1 && it.x + it.w > x0 + 1 && it.x < x1 - 1).map(it => ({ it, l })))
  const hasMark = t => t.some(({ it, l }) => l.marks.includes(it))
  const wide = (t, x0, x1) => t.some(({ it }) => it.x < x0 - 6 || it.x + it.w > x1 + 6)
  // a single line of sentence text above the next row = an instruction for that row, not part of this question
  const instruction = (t, y0, y1) => { const txt = t.map(({ it }) => it.str).join(' ').trim(), h = Math.max(...t.map(({ it }) => it.h)); return txt.length > 25 && y1 - y0 < h * 2.6 }
  let { L, R, T, B } = c
  for (let guard = 0; guard < 6; guard++) { // downwards
    const nb = segs.filter(s => s.h && s.y > B + 3 && covers(s, L + 4, 3) && covers(s, R - 4, 3)).sort((a, b) => a.y - b.y)[0]
    if (!nb) break
    const t = textIn(L, R, B, nb.y)
    if (!t.length || hasMark(t) || wide(t, L, R) || instruction(t, B, nb.y)) break
    B = nb.y
  }
  for (let guard = 0; guard < 4; guard++) { // rightwards
    const nr = segs.filter(s => s.v && s.x > R + 3 && covers(s, T + 4, 3) && covers(s, B - 4, 3)).sort((a, b) => a.x - b.x)[0]
    if (!nr) break
    const t = textIn(R, nr.x, T, B)
    const drawn = segs.some(s => s.h ? s.y > T + 3 && s.y < B - 3 && s.a > R - 1 && s.b < nr.x + 1 : s.x > R + 3 && s.x < nr.x - 3 && s.a > T - 1 && s.b < B + 1)
    if ((!t.length && !drawn) || hasMark(t)) break
    R = nr.x
  }
  return { L, R, T, B }
}

// pages whose question numbers are pictures: treat each row of a ruled table's left column as a question
function tableRows(segs, lines, vp, p) {
  const V = segs.filter(s => s.v && s.b - s.a > 100); if (!V.length) return []
  const edge = V.reduce((a, b) => (b.b - b.a > a.b - a.a ? b : a)) // the table's outer border is its longest vertical
  const Lx = Math.min(...V.filter(s => s.b - s.a > (edge.b - edge.a) * 0.8).map(s => s.x)), tableW = Math.max(...V.map(s => s.x)) - Lx
  const ys = segs.filter(s => s.h && covers(s, Lx + 8)).map(s => s.y).sort((a, b) => a - b)
  const out = []
  for (let i = 0; i + 1 < ys.length; i++) {
    if (ys[i + 1] - ys[i] < 40) continue
    const c = findCell(segs, Lx + 8, (ys[i] + ys[i + 1]) / 2)
    if (!c || c.R - c.L < 100 || (c.R - c.L > tableW * 0.9 && c.B - c.T < 80)) continue // skip title rows
    const g = growCell(c, segs, lines)
    out.push({ id: `auto-${p}-row-${Math.round(c.T)}`, auto: true, page: p, label: `Question ${out.length + 1}`,
      x: (g.L + 1) / vp.width, y: (g.T + 1) / vp.height, w: (g.R - g.L - 2) / vp.width, h: (g.B - g.T - 2) / vp.height })
  }
  return out.length >= 2 ? out : []
}

// Auto-detect question blocks from text layout.
// Every numbered marker ("1.", "2)", "Q3", "Problem 4") starts a question, even several on one line (tables),
// and a short instruction line right above a row ("If f(x)=..., find each value.") is attached as context.
const MARK = /^\s*(\(?\d{1,3}[.)](?=\s|$)|Q\s*\d+\b|Problem\s+\d+|Question\s+\d+|Exercise\s+\d+)/i
export async function detectQuestions(pdf) {
  const out = []
  let lastNum = null
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p)
    const vp = page.getViewport({ scale: 1 })
    const tc = await page.getTextContent()
    const segs = await getSegments(page, vp)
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
    let bareOk = false
    const findMarks = () => lines.forEach(l => {
      l.items.sort((a, b) => a.x - b.x)
      l.text = l.items.map(i => i.str).join(' ')
      // markers: items that begin with a number marker (first item may carry "Problem 3" etc.)
      l.marks = l.items.filter((it, i) => {
        const nx = l.items[i + 1], joined = it.str + (nx && nx.x - (it.x + it.w) < it.h * 0.6 ? nx.str : '')
        const ok = MARK.test(it.str) || (/^\s*\d{1,3}\s*$/.test(it.str) && /^\s*\d{1,3}\s*[.)](\s|$|\S)/.test(joined) && !/^\s*\d+\.\d/.test(joined))
        const prevOk = i === 0 || /^[_\s]+$/.test(l.items[i - 1].str) || it.x - (l.items[i - 1].x + l.items[i - 1].w) > it.h * 0.8
        if (ok && prevOk) return true
        // a bare number at the top-left corner of a large ruled cell (e.g. white digits in a black box)
        if (bareOk && /^\s*\d{1,2}\s*$/.test(it.str) && prevOk && segs.length) {
          const c = findCell(segs, it.x + it.w / 2, it.y - it.h / 2)
          if (c && c.R - c.L > 120 && c.B - c.T > 50 && it.x - c.L < 30 && it.top - c.T < 30) { it.bare = true; return true }
        }
        return false
      })
    })
    findMarks()
    if (!lines.some(l => l.marks.length)) { bareOk = true; findMarks() } // e.g. numbers drawn in black boxes
    // numbering sanity check: question numbers go up (…14, 15, 16), so a stray "3)" inside "f(4p + 3)" after 15 is ignored
    {
      const ms = lines.flatMap(l => l.marks.map(m => ({ m, l })))
      const bands = [] // reading order: rows (tolerant to fractions nudging a number down), then left to right
      for (const e of ms.sort((a, b) => a.m.y - b.m.y)) {
        const b = bands.find(b => Math.abs(b.y - e.m.y) < Math.max(b.h, e.m.h) * 1.3)
        b ? b.items.push(e) : bands.push({ y: e.m.y, h: e.m.h, items: [e] })
      }
      const drop = new Set()
      for (const b of bands) for (const { m } of b.items.sort((a, b) => a.m.x - b.m.x)) {
        const n = parseInt((m.str.match(/\d+/) || [])[0], 10)
        if (isNaN(n)) continue
        if (lastNum != null && (n <= lastNum || n > lastNum + 4) && n !== 1) { drop.add(m); continue }
        lastNum = n
      }
      for (const l of lines) l.marks = l.marks.filter(m => !drop.has(m))
    }
    // group markers into rows by position (fractions can push one marker a little lower than its neighbours)
    const rows = []
    lines.forEach((l, li) => l.marks.forEach(m => {
      m.li = li
      const r = rows.find(r => Math.abs(r.y - m.y) < Math.max(r.h, m.h) * 1.3)
      if (r) { r.marks.push(m); r.lis.add(li) } else rows.push({ y: m.y, h: m.h, marks: [m], lis: new Set([li]) })
    }))
    const allMarks = rows.flatMap(r => r.marks)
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
        let rx0 = x0, rx1 = x1, rtop = top, rbot = bottom
        const cell = segs.length && findCell(segs, m.x + 2, m.y - m.h / 2)
        if (cell && cell.R - cell.L > 40 && cell.B - cell.T > 16) {
          const shared = allMarks.some(o => o !== m && o.x > cell.L && o.x < cell.R && o.y > cell.T && o.top < cell.B)
          if (!shared) {
            const big = growCell(cell, segs, lines)
            rx0 = big.L + 1; rx1 = big.R - 1; rtop = big.T + 1; rbot = big.B - 1
          } else { // several questions in one cell: keep the text-based box, but inside the cell
            rx0 = Math.max(rx0, cell.L + 1); rx1 = Math.min(rx1, cell.R - 1); rtop = Math.max(rtop, cell.T + 1); rbot = Math.min(rbot, cell.B - 1)
          }
        }
        const q = { id: `auto-${p}-${m.li}-${Math.round(m.x)}`, auto: true, page: p, label: lines[m.li].items.filter(it => it.x >= m.x && it.x < x1).map(i => i.str).join(' ').slice(0, 60),
          x: Math.max(0, rx0) / vp.width, y: Math.max(0, rtop) / vp.height, w: (Math.min(vp.width, rx1) - Math.max(0, rx0)) / vp.width, h: (rbot - rtop) / vp.height }
        // shared instruction just above this row (skip stray fraction digits)
        for (let i = firstLi - 1; i >= 0; i--) {
          const pl = lines[i]
          if (pl.marks.length || Math.min(m.top, rtop + m.h) - pl.y > m.h * 2.6) break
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
    if (!rows.length && segs.length) out.push(...tableRows(segs, lines, vp, p))
  }
  return out
}
