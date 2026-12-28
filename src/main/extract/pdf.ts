import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { getDocument, ImageKind, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { Block, BookImage, ExtractedDoc, Role } from '../../shared/types'
import { UserError } from '../errors'
import { draftHeadings, SCENE_RE, TOC_LINE_RE } from './heuristics'
import { escapeXml, stripTags } from './html'
import { encodePng } from './png'

const pdfRoot = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'))

export type ImageEncoder = (rgba: Uint8Array, w: number, h: number) => Promise<{ data: Uint8Array; mime: string }>
const defaultEncoder: ImageEncoder = async (px, w, h) => ({ data: await encodePng(px, w, h, 4), mime: 'image/png' })

interface Run { text: string; bold: boolean; italic: boolean; sup: boolean }
interface Line {
  page: number
  x0: number; x1: number; y: number; size: number
  runs: Run[]
  text: string
  bold: boolean; italic: boolean; mono: boolean
  imageId?: string
  drop?: boolean
}
interface Matrix { 0: number; 1: number; 2: number; 3: number; 4: number; 5: number }
interface Placed { name: string; page: number; x: number; y: number; w: number; h: number }

const mul = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]
]

function mode(values: Array<[number, number]>, fallback: number): number {
  const m = new Map<number, number>()
  for (const [v, w] of values) m.set(v, (m.get(v) ?? 0) + w)
  let best = fallback, top = 0
  for (const [v, w] of m) if (w > top) { top = w; best = v }
  return best
}
const median = (a: number[], fallback: number): number =>
  a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : fallback
const near = (a: number, b: number): boolean => Math.abs(a - b) <= 0.06 * Math.max(a, b)

export async function extractPdf(
  data: Uint8Array,
  onProgress: (v: number) => void,
  signal?: AbortSignal,
  encode: ImageEncoder = defaultEncoder
): Promise<ExtractedDoc> {
  const task = getDocument({
    data,
    cMapUrl: join(pdfRoot, 'cmaps') + '/',
    standardFontDataUrl: join(pdfRoot, 'standard_fonts') + '/',
    // Sem isto o pdf.js não expõe o nome das fontes, e perde-se o negrito e o itálico.
    fontExtraProperties: true,
    isOffscreenCanvasSupported: false,
    isImageDecoderSupported: false,
    verbosity: 0
  })
  try {
    const pdf = await task.promise.catch((e: Error) => {
      if (e?.name === 'PasswordException') throw new UserError('Este PDF está protegido por palavra-passe. Remove a proteção e tenta de novo.')
      throw new UserError('Não foi possível abrir o PDF. O ficheiro pode estar danificado.')
    })
    const info = (await pdf.getMetadata().catch(() => null))?.info as Record<string, string> | undefined

    const lines: Line[] = []
    const images: BookImage[] = []
    const encoded = new Map<string, string>()
    let coverImageId: string | undefined
    const pageSizes: number[] = []

    for (let p = 1; p <= pdf.numPages; p++) {
      signal?.throwIfAborted()
      const page = await pdf.getPage(p)
      // A lista de operações tem de vir primeiro: é ela que carrega os nomes reais das fontes.
      const ops = await page.getOperatorList()
      const content = await page.getTextContent()
      const [vx0, vy0, vx1, vy1] = page.view
      pageSizes[p] = vy1 - vy0

      const fonts = new Map<string, { bold: boolean; italic: boolean; mono: boolean }>()
      const fontOf = (name: string) => {
        let f = fonts.get(name)
        if (!f) {
          let o: { name?: string; bold?: boolean; italic?: boolean } = {}
          try { o = page.commonObjs.get(name) ?? {} } catch { /* fonte não carregada */ }
          const n = o.name ?? ''
          f = {
            bold: !!o.bold || /bold|black|heavy|demi|medi$|cmbx|sfbx/i.test(n),
            italic: !!o.italic || /(?<!dig)ital|obli|kursiv|cmti|sfti/i.test(n),
            mono: /mono|courier|consol|menlo/i.test(n) || content.styles[name]?.fontFamily === 'monospace'
          }
          fonts.set(name, f)
        }
        return f
      }

      const pageLines: Line[] = []
      let cur: (Line & { monoChars: number }) | null = null
      const close = (): void => {
        if (cur && cur.runs.some((r) => r.text.trim())) {
          const chars = cur.runs.reduce((n, r) => n + r.text.trim().length, 0)
          const count = (k: 'bold' | 'italic'): number => cur!.runs.reduce((n, r) => n + (r[k] ? r.text.trim().length : 0), 0)
          cur.text = cur.runs.map((r) => r.text).join('').trim()
          cur.bold = count('bold') > chars * 0.9
          cur.italic = count('italic') > chars * 0.9
          cur.mono = cur.monoChars > chars * 0.9
          pageLines.push(cur)
        }
        cur = null
      }

      for (const it of content.items) {
        if (!('str' in it)) continue
        const [a, b, c, d, x, y] = it.transform as number[]
        const size = Math.hypot(c, d)
        if (!it.str || size < 1) { if (it.hasEOL) close(); continue }
        if (Math.abs(b) > Math.abs(a) * 0.2) continue // texto rodado: marcas de água, etiquetas
        const f = fontOf(it.fontName)
        const x1 = x + it.width
        const blank = !it.str.trim()

        if (cur) {
          const dropCap = cur.text === '' && cur.runs.map((r) => r.text).join('').trim().length <= 2 &&
            cur.size > size * 1.8 && x >= cur.x1 - 2 && y >= cur.y - 1 && y <= cur.y + cur.size * 1.1
          const sameLine = Math.abs(y - cur.y) < 0.6 * Math.max(size, cur.size) && x >= cur.x1 - Math.max(size, cur.size)
          if (dropCap && !blank) { cur.size = size; cur.y = y }
          else if (!sameLine && !blank) close()
        }
        if (!cur) {
          if (blank) continue
          cur = { page: p, x0: x, x1: x, y, size, runs: [], text: '', bold: false, italic: false, mono: false, monoChars: 0 }
        }
        const line: Line & { monoChars: number } = cur
        const sup = !blank && size < line.size * 0.8 && y > line.y + line.size * 0.12
        if (!blank && !sup && size > line.size * 1.25 && line.text === '' && line.runs.every((r) => r.text.trim().length <= 3)) {
          line.size = size; line.y = y // a linha começava com um expoente
        }
        const last = line.runs[line.runs.length - 1]
        const gap = x - line.x1
        let text = it.str
        if (last && gap > size * 0.2 && !/\s$/.test(last.text) && !/^\s/.test(text)) text = ' ' + text
        const style = blank && last ? last : { bold: f.bold, italic: f.italic, sup }
        if (last && last.bold === style.bold && last.italic === style.italic && last.sup === style.sup) last.text += text
        else line.runs.push({ text, bold: style.bold, italic: style.italic, sup: style.sup })
        if (!blank) { line.x1 = Math.max(line.x1, x1); if (f.mono) line.monoChars += it.str.trim().length }
        if (it.hasEOL) close()
      }
      close()

      // ---- imagens ----
      const placed: Placed[] = []
      let ctm: Matrix = [1, 0, 0, 1, 0, 0]
      const stack: Matrix[] = []
      ops.fnArray.forEach((fn: number, i: number) => {
        const args = ops.argsArray[i]
        if (fn === OPS.save) stack.push(ctm)
        else if (fn === OPS.restore) ctm = stack.pop() ?? ctm
        else if (fn === OPS.transform) ctm = mul(ctm, args)
        else if (fn === OPS.paintFormXObjectBegin) { stack.push(ctm); if (args?.[0]) ctm = mul(ctm, args[0]) }
        else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? ctm
        else if (fn === OPS.paintImageXObject) {
          const w = Math.hypot(ctm[0], ctm[1]), h = Math.hypot(ctm[2], ctm[3])
          placed.push({ name: args[0], page: p, x: Math.min(ctm[4], ctm[4] + ctm[0]), y: Math.min(ctm[5], ctm[5] + ctm[3]), w, h })
        }
      })
      const textLen = pageLines.reduce((n, l) => n + l.text.length, 0)
      for (const im of placed) {
        const area = (im.w * im.h) / ((vx1 - vx0) * (vy1 - vy0))
        if (im.w < 24 || im.h < 24) continue
        if (area > 0.8 && textLen > 200) continue // digitalização por trás de uma camada de texto
        let id = encoded.get(im.name)
        if (!id) {
          const obj = await new Promise<{ width: number; height: number; kind?: number; data?: Uint8Array } | null>((res) => {
            const store = im.name.startsWith('g_') ? page.commonObjs : page.objs
            const timer = setTimeout(() => res(null), 5000)
            store.get(im.name, (o: never) => { clearTimeout(timer); res(o) })
          })
          const rgba = obj?.data && toRgba(obj.data, obj.width, obj.height, obj.kind)
          if (!obj || !rgba || obj.width < 32 || obj.height < 32) continue
          const img = await encode(rgba, obj.width, obj.height)
          id = `img${images.length + 1}`
          images.push({ id, ...img })
          encoded.set(im.name, id)
        }
        if (p === 1 && area > 0.6 && !coverImageId) { coverImageId = id; continue }
        const line: Line = {
          page: p, x0: im.x, x1: im.x + im.w, y: im.y, size: 0, runs: [], text: '', bold: false, italic: false, mono: false, imageId: id
        }
        const at = pageLines.findIndex((l) => l.y < im.y + im.h * 0.5)
        pageLines.splice(at < 0 ? pageLines.length : at, 0, line)
      }
      lines.push(...pageLines)
      page.cleanup()
      onProgress(p / pdf.numPages)
    }

    const chars = lines.reduce((n, l) => n + l.text.length, 0)
    if (chars < Math.max(30, pdf.numPages * 15)) {
      throw new UserError('Este PDF parece ser uma digitalização (só imagens, sem texto). Passa-o primeiro por um programa de OCR e tenta de novo.')
    }

    const blocks = linesToBlocks(lines, pageSizes)
    // Imagens repetidas em muitas páginas são decoração.
    const uses = new Map<string, number>()
    for (const b of blocks) if (b.imageId) uses.set(b.imageId, (uses.get(b.imageId) ?? 0) + 1)
    const kept = blocks.filter((b) => !b.imageId || uses.get(b.imageId)! < 4)
    kept.forEach((b, i) => { b.id = i })
    draftHeadings(kept)

    const usedImages = new Set(kept.map((b) => b.imageId))
    return {
      title: cleanMeta(info?.Title),
      author: cleanMeta(info?.Author),
      language: info?.Language ?? '',
      blocks: kept,
      images: images.filter((i) => usedImages.has(i.id) || i.id === coverImageId),
      coverImageId
    }
  } finally {
    await task.destroy()
  }
}

/** Metadados de PDF trazem muitas vezes o nome do ficheiro do Word em vez do título. */
const cleanMeta = (s?: string): string => {
  const t = (s ?? '').trim()
  return /\.(docx?|pdf|indd|qxd|rtf|odt)$|^microsoft word|^untitled|^unknown$/i.test(t) ? '' : t
}

function toRgba(src: Uint8Array, w: number, h: number, kind?: number): Uint8Array | null {
  const out = new Uint8Array(w * h * 4)
  if (kind === ImageKind.RGBA_32BPP) return new Uint8Array(src.subarray(0, w * h * 4))
  if (kind === ImageKind.RGB_24BPP) {
    for (let i = 0, j = 0; j < out.length; i += 3, j += 4) {
      out[j] = src[i]; out[j + 1] = src[i + 1]; out[j + 2] = src[i + 2]; out[j + 3] = 255
    }
    return out
  }
  if (kind === ImageKind.GRAYSCALE_1BPP) {
    const stride = (w + 7) >> 3
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = (src[y * stride + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0
      const j = (y * w + x) * 4
      out[j] = out[j + 1] = out[j + 2] = v; out[j + 3] = 255
    }
    return out
  }
  return null
}

const TERMINAL = /[.!?:…»”"'’)\]]\s*$/

function linesToBlocks(all: Line[], pageHeights: number[]): Block[] {
  const text = all.filter((l) => !l.imageId)
  const body = mode(text.map((l) => [Math.round(l.size * 2) / 2, l.text.length]), 11)
  const isBody = (l: Line): boolean => near(l.size, body)

  // Margens por paridade: em livros impressos, as páginas pares e ímpares diferem.
  const bounds = [0, 1].map((parity) => {
    const own = text.filter((l) => isBody(l) && l.page % 2 === parity)
    const ls = own.length > 10 ? own : text.filter(isBody)
    const left = mode(ls.map((l) => [Math.round(l.x0), l.text.length]), 72)
    const right = ls.map((l) => l.x1).sort((a, b) => a - b)[Math.floor(ls.length * 0.9)] ?? 500
    return { left, right, width: Math.max(1, right - left) }
  })
  const B = (l: Line) => bounds[l.page % 2]

  const gaps: number[] = []
  for (let i = 1; i < text.length; i++) {
    const a = text[i - 1], b = text[i]
    if (a.page === b.page && isBody(a) && isBody(b) && a.y - b.y > body * 0.8 && a.y - b.y < body * 3) gaps.push(a.y - b.y)
  }
  const leading = median(gaps, body * 1.3)

  markRunningHeads(text, body, pageHeights)
  joinHyphens(text)

  const alignOf = (l: Line): '' | 'center' | 'right' => {
    const { left, right, width } = B(l)
    const lg = l.x0 - left, rg = right - l.x1
    if (lg > body * 2.5 && Math.abs(lg - rg) < width * 0.06) return 'center'
    if (lg > width * 0.3 && rg < width * 0.03) return 'right'
    return ''
  }
  const isNote = (l: Line): boolean =>
    l.size < body * 0.92 && l.y < pageHeights[l.page] * 0.4 && /^(\d{1,3}|[*∗†‡])[\s.)]*\S/.test(l.text)

  const blocks: Block[] = []
  let group: Line[] = []
  let note = false

  const flush = (): void => {
    if (!group.length) return
    const g = group
    group = []
    const f = g[0]
    if (f.imageId) {
      blocks.push({ id: blocks.length, kind: 'image', html: '', text: '', page: f.page, style: 'image', role: 'paragraph', imageId: f.imageId })
      return
    }
    const ratio = Math.round((f.size / body) * 10) / 10
    const flushLeft = g.length > 1 && g.every((l) => Math.abs(l.x0 - f.x0) < f.size * 0.3)
    const align = alignOf(f) === 'center' && (flushLeft || !g.every((l) => alignOf(l) === 'center')) ? '' : alignOf(f)
    const { left, right, width } = B(f)
    const mono = g.every((l) => l.mono)
    const inset = !align && g.length > 1 && g.every((l) => l.x0 - B(l).left > body * 1.2 && Math.abs(l.x0 - f.x0) < body * 0.4)
    const short = g.slice(0, -1).filter((l) => l.x1 < B(l).right - width * 0.22).length
    const verse = !mono && g.length >= 3 && short >= (g.length - 1) * 0.8
    const base = Math.min(...g.map((l) => l.x0))
    const html = g.map((l) => (mono ? '\u00a0'.repeat(Math.max(0, Math.round((l.x0 - base) / (l.size * 0.6)))) : '') + runsToHtml(l.runs))
      .reduce((acc, h) => (acc.endsWith('\u00ad') ? acc.slice(0, -1) + h.trimStart() : acc ? acc + '\n' + h : h), '')
    const txt = stripTags(html).trim()
    let role: Role = 'paragraph'
    if (f.drop || TOC_LINE_RE.test(txt)) role = 'drop'
    else if (SCENE_RE.test(txt)) role = 'scene-break'
    else if (note) role = 'footnote'
    else if (mono) role = 'code'
    else if (/^[•●▪◦‣·]\s*\S/.test(txt)) role = 'list-item'
    else if (/^\d{1,2}[.)]\s+\S/.test(txt) && f.x0 - left > body * 0.8 && right - f.x1 < width) role = 'ordered-item'
    else if (verse) role = 'verse'
    else if (inset) role = 'quote'
    else if (align === 'center') role = 'centered'
    const style = [`${ratio.toFixed(1)}x`, f.bold && g.every((l) => l.bold) && 'bold', g.every((l) => l.italic) && 'italic',
      align, inset && 'inset', mono && 'mono'].filter(Boolean).join(' ')
    blocks.push({ id: blocks.length, kind: 'text', html, text: txt, page: f.page, style, role })
  }

  // Linhas retiradas (cabeçalhos) e notas saem do fluxo, para não partirem o parágrafo que continua na página seguinte.
  const aside: Line[] = []
  const flow: Line[] = []
  let inNotes = false, page = 0
  for (const l of all) {
    if (l.page !== page) { page = l.page; inNotes = false }
    if (l.imageId) { flow.push(l); continue }
    if (isNote(l)) inNotes = true
    else if (l.size >= body * 0.92) inNotes = false
    if (l.drop || inNotes) aside.push(l)
    else flow.push(l)
  }

  const run = (ls: Line[], notes: boolean): void => {
    for (const l of ls) {
      const p = group[group.length - 1]
      if (p && breaks(p, l)) flush()
      note = notes && !l.drop
      group.push(l)
    }
    flush()
    note = false
  }

  const breaks = (p: Line, l: Line): boolean => {
    if (p.imageId || l.imageId || p.drop || l.drop) return true
    if (!near(p.size, l.size) || p.bold !== l.bold) return true
    if (p.mono !== l.mono) {
      // Código no meio de uma frase continua o parágrafo; um bloco de código vem depois de uma linha terminada.
      const inline = l.mono && !group[0].mono && !TERMINAL.test(p.text) && p.x1 > B(p).right - B(p).width * 0.12 && Math.abs(l.x0 - B(l).left) < 2
      return !inline
    }
    if (note) return /^(\d{1,3}|[*∗†‡])[\s.)]*\S/.test(l.text) || l.page !== p.page
    const { right, width } = B(p)
    const em = l.size
    const indent = l.x0 - B(l).left, prevIndent = p.x0 - B(p).left
    const samePage = p.page === l.page && l.y < p.y
    const ca = alignOf(p), cb = alignOf(l)
    if (!samePage) {
      if (ca || cb || p.mono || !isBody(l)) return true
      const full = p.x1 > right - width * 0.12
      return indent > em * 0.7 && prevIndent < em * 0.5 ? true : !(full || !TERMINAL.test(p.text)) || (indent > em * 0.7 && TERMINAL.test(p.text))
    }
    if (p.y - l.y > leading * 1.45 * Math.max(1, l.size / body) * (p.mono ? 1.8 : 1)) return true
    if (p.mono) return false
    if (/^[•●▪◦‣]\s*\S/.test(l.text) || SCENE_RE.test(l.text) || SCENE_RE.test(p.text)) return true
    if (TOC_LINE_RE.test(p.text) || TOC_LINE_RE.test(l.text)) return true
    if (l.size > body * 1.15) return false // título em várias linhas
    if (ca === 'center' && Math.abs(l.x0 - p.x0) < em * 0.3) return false // bloco recuado, não centrado
    if ((ca === 'center') !== (cb === 'center')) return ca === 'center' ? group.length === 1 || group.every((g) => alignOf(g) === 'center') : TERMINAL.test(p.text)
    if (ca === 'center') return false
    if (l.x0 > p.x0 + em * 0.7) return true // avanço de primeira linha
    if (group.length >= 2 && l.x0 < p.x0 - em * 0.7) return true // fim de um bloco recuado
    return p.x1 < right - width * 0.12 && TERMINAL.test(p.text) && /^["«“'‘—–\-(]?\s*[\p{Lu}\d]/u.test(l.text)
  }

  // As notas entram logo após o bloco que termina na sua página.
  run(flow, false)
  const main = blocks.splice(0)
  run(aside, true)
  const extra = blocks.splice(0)
  const out: Block[] = []
  let k = 0
  for (const b of main) {
    while (k < extra.length && extra[k].page! < b.page!) out.push(extra[k++])
    out.push(b)
  }
  out.push(...extra.slice(k))
  out.forEach((b, i) => { b.id = i })
  // "9 Listas 83", sem pontilhado, no meio de um índice.
  const toc = (b?: Block): boolean => !!b && TOC_LINE_RE.test(b.text)
  for (const b of out) {
    if (b.role === 'paragraph' && b.text.length < 100 && /\s(\d{1,4}|[ivxlc]+)$/.test(b.text) &&
      (toc(out[b.id + 1]) || toc(out[b.id + 2])) && (toc(out[b.id - 1]) || toc(out[b.id - 2]) || toc(out[b.id + 2]))) b.role = 'drop'
  }
  return out
}

function runsToHtml(runs: Run[]): string {
  return runs.map((r) => {
    let h = escapeXml(r.text)
    if (!r.text.trim()) return h
    const [, a, mid, z] = /^(\s*)([\s\S]*?)(\s*)$/.exec(h)!
    h = mid
    if (r.sup) h = `<sup>${h}</sup>`
    if (r.italic) h = `<em>${h}</em>`
    if (r.bold) h = `<strong>${h}</strong>`
    return a + h + z
  }).join('').trim()
}

/** Marca números de página e títulos corridos: repetem-se na mesma altura em várias páginas. */
function markRunningHeads(lines: Line[], body: number, heights: number[]): void {
  const pages = new Map<number, Line[]>()
  for (const l of lines) pages.set(l.page, [...(pages.get(l.page) ?? []), l])
  const seen = new Map<string, Line[]>()
  const numbered: Array<{ l: Line; offset: number }> = []
  for (const ls of pages.values()) {
    const sorted = [...ls].sort((a, b) => b.y - a.y)
    const edge = new Set([...sorted.slice(0, 2), ...sorted.slice(-2)])
    for (const l of edge) {
      const h = heights[l.page]
      if (l.y > h * 0.14 && l.y < h * 0.86) continue
      if (l.size > body * 1.15) continue
      if (/^[-–—\s]*(\d{1,4}|[ivxlc]{1,7})[-–—\s]*$/i.test(l.text)) { l.drop = true; continue }
      const num = /^(\d{1,4})\s+\S|\S\s+(\d{1,4})$/.exec(l.text)
      if (num && l.text.length < 100) numbered.push({ l, offset: Number(num[1] ?? num[2]) - l.page })
      const key = `${Math.round(l.y / 4)}|${l.text.replace(/\d+|^[ivxlc]+(?=\s)|(?<=\s)[ivxlc]+$/g, '#').toLowerCase()}`
      seen.set(key, [...(seen.get(key) ?? []), l])
    }
  }
  for (const ls of seen.values()) if (ls.length >= 3) for (const l of ls) l.drop = true
  // "8 Capítulo 1" ou "Funções 35": o número acompanha a página ao longo do livro.
  const offsets = new Map<number, number>()
  for (const { offset } of numbered) offsets.set(offset, (offsets.get(offset) ?? 0) + 1)
  for (const { l, offset } of numbered) if (offsets.get(offset)! >= 4) l.drop = true
}

const CLITIC = /^(me|te|se|lhe|lhes|nos|vos|lo|la|los|las|no|na|nas|o|a|os|as|mo|ma|to|ta|lho|lha)\b/i

/**
 * Hífen no fim da linha: translineação (juntar) ou hífen verdadeiro (manter)?
 * Decide pelo vocabulário do próprio livro e, em caso de dúvida, pelos pronomes enclíticos.
 */
function joinHyphens(lines: Line[]): void {
  const vocab = new Set<string>()
  for (const l of lines) for (const w of l.text.toLowerCase().match(/[\p{L}]+(?:-[\p{L}]+)*/gu) ?? []) vocab.add(w)
  for (let i = 0; i < lines.length - 1; i++) {
    const l = lines[i]
    const last = l.runs[l.runs.length - 1]
    const m = /([\p{L}]+(?:-[\p{L}]+)*)[-\u00ad\u2010]\s*$/u.exec(last?.text ?? '')
    if (!m || l.drop) continue
    let j = i + 1
    while (j < lines.length && (lines[j].drop || !near(lines[j].size, l.size)) && j < i + 8) j++
    const next = /^\s*([\p{Ll}]+)/u.exec(lines[j]?.text ?? '')
    if (!next) continue
    const joined = (m[1] + next[1]).toLowerCase(), hyphened = `${m[1]}-${next[1]}`.toLowerCase()
    const soft = /\u00ad\s*$/.test(last.text)
    const keep = !soft && (vocab.has(hyphened) || (!vocab.has(joined) && CLITIC.test(next[1]) && next[1].length <= 4 && CLITIC.exec(next[1])![0] === next[1]))
    // U+00AD no fim da linha sinaliza "colar à seguinte sem espaço".
    last.text = last.text.replace(/[-\u00ad\u2010]\s*$/, keep ? '-\u00ad' : '\u00ad')
  }
}
