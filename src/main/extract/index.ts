import { readFile, stat } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import mammoth from 'mammoth'
import { marked } from 'marked'
import type { ExtractedDoc } from '../../shared/types'
import { UserError } from '../errors'
import { draftHeadings, guessTextRole } from './heuristics'
import { escapeXml, htmlToDoc } from './html'
import { extractPdf, type ImageEncoder } from './pdf'

export const EXTENSIONS = ['pdf', 'docx', 'md', 'markdown', 'html', 'htm', 'txt']

export async function extract(
  path: string, onProgress: (v: number) => void, signal?: AbortSignal, encode?: ImageEncoder
): Promise<ExtractedDoc> {
  const ext = extname(path).slice(1).toLowerCase()
  if (ext === 'doc') throw new UserError('O formato .doc antigo não é suportado. Abre-o no Word ou LibreOffice e guarda como .docx.')
  if (!EXTENSIONS.includes(ext)) throw new UserError(`Formato ".${ext}" não suportado. Usa PDF, DOCX, Markdown, HTML ou TXT.`)
  const info = await stat(path).catch(() => { throw new UserError('Não foi possível encontrar o ficheiro.') })
  if (!info.isFile()) throw new UserError('Escolhe um ficheiro, não uma pasta.')
  if (info.size > 500 * 1024 * 1024) throw new UserError('O ficheiro tem mais de 500 MB.')

  const buf = await readFile(path)
  let doc: ExtractedDoc
  if (ext === 'pdf') doc = await extractPdf(new Uint8Array(buf), onProgress, signal, encode)
  else if (ext === 'docx') doc = await extractDocx(buf)
  else if (ext === 'txt') doc = extractTxt(decode(buf))
  else if (ext.startsWith('m')) doc = htmlToDoc(await marked.parse(decode(buf)))
  else doc = htmlToDoc(decode(buf))
  onProgress(1)

  if (!doc.blocks.some((b) => b.text)) throw new UserError('O documento não tem texto.')
  doc.title ||= doc.blocks.find((b) => b.role === 'book-title')?.text.replace(/\s+/g, ' ') || basename(path, extname(path)).replace(/[_]+/g, ' ')
  doc.language ||= guessLanguage(doc)
  return doc
}

function decode(buf: Uint8Array): string {
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf)
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf) }
  catch { return new TextDecoder('windows-1252').decode(buf) }
}

function extractTxt(raw: string): ExtractedDoc {
  const text = raw.replace(/\r\n?/g, '\n')
  // Com linhas em branco entre parágrafos, uma quebra simples é só mudança de linha.
  const parts = /\n\s*\n/.test(text) ? text.split(/\n\s*\n/) : text.split('\n')
  const blocks = parts.map((p) => p.trim()).filter(Boolean).map((p, id) => ({
    id, kind: 'text' as const, text: p, style: 'plain', role: guessTextRole(p),
    html: escapeXml(p).split('\n').map((s) => s.trim()).join('\n')
  }))
  return { title: '', author: '', language: '', blocks, images: [] }
}

interface MammothRun { type: string; value?: string; isBold?: boolean; isItalic?: boolean; fontSize?: number | null; children?: MammothRun[] }
interface MammothParagraph extends MammothRun { styleId?: string | null; styleName?: string | null; alignment?: string | null; numbering?: unknown }

// Os tipos publicados pelo mammoth não incluem "transforms".
const { transforms } = mammoth as unknown as {
  transforms: { paragraph(fn: (p: MammothParagraph) => MammothParagraph): unknown }
}

/** Muitos documentos Word não usam estilos: o aspeto direto (tamanho, negrito, centrado) vira assinatura. */
async function extractDocx(buf: Buffer): Promise<ExtractedDoc> {
  const signatures = new Set<string>()
  const sizes = new Map<number, number>()
  let bodySize = 0

  const describe = (p: MammothParagraph): { size: number; bold: boolean; italic: boolean; chars: number } => {
    let chars = 0, bold = 0, italic = 0, size = 0
    const visit = (n: MammothRun, r?: MammothRun): void => {
      if (n.type === 'text') {
        const len = (n.value ?? '').trim().length
        chars += len
        if (r?.isBold) bold += len
        if (r?.isItalic) italic += len
        if (len) size = Math.max(size, r?.fontSize ?? 0)
      }
      for (const c of n.children ?? []) visit(c, n.type === 'run' ? n : r)
    }
    visit(p)
    return { size, chars, bold: bold > chars * 0.9 && chars > 0, italic: italic > chars * 0.9 && chars > 0 }
  }
  const plain = (p: MammothParagraph): boolean =>
    !p.numbering && (!p.styleName || /^(normal|body text|no spacing|default|standard)/i.test(p.styleName))

  const measure = transforms.paragraph((p: MammothParagraph) => {
    const d = describe(p)
    sizes.set(d.size, (sizes.get(d.size) ?? 0) + d.chars)
    return p
  })
  const tag = transforms.paragraph((p: MammothParagraph) => {
    if (!plain(p)) return p
    const d = describe(p)
    if (!d.chars) return p
    const ratio = d.size ? Math.round((d.size / bodySize) * 10) / 10 : 1
    const align = p.alignment === 'center' || p.alignment === 'right' ? p.alignment : ''
    const sig = [`${ratio.toFixed(1)}x`, d.bold && 'bold', d.italic && 'italic', align].filter(Boolean).join('_')
    if (sig === '1.0x') return p
    signatures.add(sig)
    return { ...p, styleId: null, styleName: `epubit ${sig}` }
  })
  // "epubit 1.6x_bold" → <p class="…">. O mammoth quer o mapa antes de converter, daí as passagens.
  const cssClass = (sig: string): string => 'z' + sig.replace('.', 'd')

  const run = (transformDocument: unknown, extra: string[] = []) => mammoth.convertToHtml({ buffer: buf }, {
    transformDocument: transformDocument as never,
    styleMap: [
      "p[style-name='Title'] => h1.title:fresh",
      "p[style-name='Subtitle'] => p.subtitle:fresh",
      "p[style-name='Quote'] => p.quote:fresh",
      "p[style-name='Intense Quote'] => p.quote:fresh",
      "p[style-name='caption'] => p.caption:fresh",
      ...extra
    ]
  }).catch(() => { throw new UserError('Não foi possível abrir o DOCX. O ficheiro pode estar danificado.') })

  await run(measure)
  const explicit = [...sizes].filter(([s]) => s > 0).sort((a, b) => b[1] - a[1])
  bodySize = (sizes.get(0) ?? 0) > (explicit[0]?.[1] ?? 0) ? 11 : explicit[0]?.[0] ?? 11
  await run(tag)
  const { value } = await run(tag, [...signatures].map((s) => `p[style-name='epubit ${s}'] => p.${cssClass(s)}:fresh`))

  const doc = htmlToDoc(value)
  for (const b of doc.blocks) {
    const m = /^z(\d+)d(\d+)x(.*)$/.exec(b.style)
    if (!m) continue
    b.style = `${m[1]}.${m[2]}x${m[3]}`
    if (b.role === 'paragraph' && /center/.test(b.style)) b.role = 'centered'
  }
  // Só adivinha títulos pelo aspeto se o autor não tiver usado estilos de título.
  if (!doc.blocks.some((b) => /^h\d$/.test(b.style))) draftHeadings(doc.blocks)

  const { default: JSZip } = await import('jszip')
  const core = await (await JSZip.loadAsync(buf)).file('docProps/core.xml')?.async('string') ?? ''
  const { load } = await import('cheerio')
  const $ = load(core, { xml: true })
  doc.title = $('dc\\:title').text().trim()
  doc.author = $('dc\\:creator').text().trim()
  doc.language = $('dc\\:language').text().trim()
  return doc
}

const STOPWORDS: Record<string, string[]> = {
  pt: ['que', 'não', 'uma', 'com', 'para', 'os', 'como', 'mas', 'ele', 'ao', 'do', 'da', 'em'],
  en: ['the', 'and', 'of', 'to', 'was', 'that', 'he', 'it', 'with', 'for', 'is'],
  es: ['que', 'el', 'los', 'una', 'con', 'para', 'por', 'pero', 'del', 'las', 'en', 'y'],
  fr: ['le', 'les', 'des', 'est', 'une', 'dans', 'que', 'il', 'pas', 'et', 'du'],
  de: ['der', 'die', 'und', 'das', 'nicht', 'ist', 'ein', 'mit', 'zu', 'den'],
  it: ['il', 'che', 'di', 'non', 'una', 'per', 'con', 'della', 'gli', 'è', 'sono']
}

function guessLanguage(doc: ExtractedDoc): string {
  const counts = new Map<string, number>()
  const words = doc.blocks.slice(0, 600).map((b) => b.text).join(' ').toLowerCase().match(/\p{L}+/gu) ?? []
  for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1)
  let best = 'pt', top = 0
  for (const [lang, list] of Object.entries(STOPWORDS)) {
    const score = list.reduce((n, w) => n + (counts.get(w) ?? 0), 0)
    if (score > top) { top = score; best = lang }
  }
  return best
}
