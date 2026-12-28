import * as cheerio from 'cheerio'
import type { AnyNode, Element } from 'domhandler'
import type { Block, BookImage, ExtractedDoc, Role } from '../../shared/types'
import { guessTextRole } from './heuristics'

export const escapeXml = (s: string): string =>
  s
    // Caracteres de controlo são proibidos em XML 1.0
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const INLINE: Record<string, string> = {
  strong: 'strong', b: 'strong', em: 'em', i: 'em', sup: 'sup', sub: 'sub',
  code: 'code', u: 'u', s: 's', del: 's', small: 'small'
}
const RAW = new Set(['table', 'thead', 'tbody', 'tr', 'td', 'th', 'ul', 'ol', 'li', 'p'])
const SKIP = new Set(['script', 'style', 'head', 'template', 'noscript', 'iframe', 'object', 'svg', 'form', 'nav'])
const BLOCKS = new Set([
  'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'table', 'blockquote', 'pre', 'hr', 'div',
  'section', 'article', 'main', 'header', 'footer', 'figure', 'figcaption', 'aside', 'dl', 'dt', 'dd', 'body', 'html', 'address'
])

const cleanId = (id: string): string => 'x-' + id.replace(/[^\w-]/g, '_')

/** Converte nós para XHTML, deixando passar apenas uma lista fechada de etiquetas. */
function serialize(nodes: AnyNode[], raw = false, keepNewlines = false): string {
  let out = ''
  for (const n of nodes) {
    if (n.type === 'text') {
      out += escapeXml(keepNewlines ? n.data : n.data.replace(/\s+/g, ' '))
      continue
    }
    if (n.type !== 'tag') continue
    const el = n as Element
    const name = el.name.toLowerCase()
    if (SKIP.has(name)) continue
    if (name === 'br') { out += raw ? '<br/>' : '\n'; continue }
    const inner = serialize(el.children, raw, keepNewlines)
    const id = el.attribs.id ? ` id="${cleanId(el.attribs.id)}"` : ''
    if (name === 'a') {
      const href = el.attribs.href ?? ''
      if (href.startsWith('#') && href.length > 1) out += `<a${id} href="#${cleanId(href.slice(1))}">${inner}</a>`
      else if (/^(https?:|mailto:)/i.test(href)) out += `<a${id} href="${escapeXml(encodeURI(decodeSafe(href)))}">${inner}</a>`
      else out += id ? `<span${id}>${inner}</span>` : inner
    } else if (INLINE[name]) {
      if (inner) out += `<${INLINE[name]}${id}>${inner}</${INLINE[name]}>`
    } else if (raw && RAW.has(name)) {
      let attrs = id
      if (name === 'td' || name === 'th') {
        for (const a of ['colspan', 'rowspan']) if (/^\d+$/.test(el.attribs[a] ?? '')) attrs += ` ${a}="${el.attribs[a]}"`
      }
      out += `<${name}${attrs}>${inner}</${name}>`
    } else {
      out += inner
    }
  }
  return out
}

function decodeSafe(href: string): string {
  try { return decodeURI(href) } catch { return href }
}

export const stripTags = (html: string): string =>
  html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')

const HEADINGS: Record<string, Role> = {
  h1: 'chapter', h2: 'section', h3: 'subsection', h4: 'subsection', h5: 'subsection', h6: 'subsection'
}

/** Divide um documento HTML em blocos. Serve DOCX (via mammoth), Markdown e HTML. */
export function htmlToDoc(html: string): ExtractedDoc {
  const $ = cheerio.load(html)
  const blocks: Block[] = []
  const images: BookImage[] = []

  const push = (b: Omit<Block, 'id' | 'text'> & { text?: string }): void => {
    const text = (b.text ?? stripTags(b.html)).trim()
    if (b.kind !== 'image' && !text) return
    blocks.push({ ...b, id: blocks.length, text })
  }

  const pushText = (nodes: AnyNode[], style: string, role?: Role, keepNewlines = false): void => {
    const inline = serialize(nodes, false, keepNewlines)
    const h = keepNewlines ? inline.replace(/^\n+|\n+$/g, '') : inline.replace(/ *\n */g, '\n').trim()
    push({ kind: 'text', html: h, style, role: role ?? guessTextRole(stripTags(h)) })
  }

  const pushImages = (el: Element): void => {
    $(el).find('img').addBack('img').each((_, node) => {
      const img = node as Element
      const m = /^data:(image\/(?:png|jpeg|gif|svg\+xml|webp));base64,(.+)$/s.exec(img.attribs.src ?? '')
      if (!m) return
      const id = `img${images.length + 1}`
      images.push({ id, mime: m[1], data: new Uint8Array(Buffer.from(m[2], 'base64')) })
      push({ kind: 'image', html: '', text: img.attribs.alt ?? '', style: 'image', role: 'paragraph', imageId: id })
    })
  }

  const walk = (nodes: AnyNode[], inherited?: Role): void => {
    let loose: AnyNode[] = []
    const flush = (): void => {
      if (loose.length) pushText(loose, 'plain', inherited)
      loose = []
    }
    for (const n of nodes) {
      if (n.type !== 'tag') { if (n.type === 'text') loose.push(n); continue }
      const el = n as Element
      const name = el.name.toLowerCase()
      if (SKIP.has(name)) continue
      if (name === 'img') { flush(); pushImages(el); continue }
      if (!BLOCKS.has(name)) { loose.push(n); if ($(el).find('img').length) { flush(); pushImages(el) } continue }
      flush()
      const cls = el.attribs.class ?? ''
      if (HEADINGS[name]) {
        pushText(el.children, cls || name, cls === 'title' ? 'book-title' : HEADINGS[name])
      } else if (name === 'p' || name === 'dt' || name === 'dd' || name === 'address' || name === 'figcaption') {
        const role: Role | undefined =
          name === 'figcaption' || cls === 'caption' ? 'caption'
          : cls === 'subtitle' ? 'book-subtitle'
          : cls === 'quote' ? 'quote'
          : inherited
        pushText(el.children, cls ? cls.replace(/_/g, ' ') : name === 'p' ? 'plain' : name, role)
        pushImages(el)
      } else if (name === 'ul' || name === 'ol' || name === 'table') {
        push({ kind: 'raw', html: serialize([el], true), style: name, role: 'paragraph' })
        pushImages(el)
      } else if (name === 'pre') {
        pushText(el.children, 'code', 'code', true)
      } else if (name === 'hr') {
        push({ kind: 'text', html: '* * *', style: 'rule', role: 'scene-break' })
      } else {
        walk(el.children, name === 'blockquote' ? 'quote' : inherited)
      }
    }
    flush()
  }

  walk($('body').contents().toArray())
  return {
    title: $('title').first().text().trim(),
    author: $('meta[name="author"]').attr('content')?.trim() ?? '',
    language: $('html').attr('lang')?.trim() ?? '',
    blocks,
    images
  }
}
