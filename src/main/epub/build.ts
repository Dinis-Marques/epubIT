import { randomUUID } from 'node:crypto'
import JSZip from 'jszip'
import type { Block, BookProfile, ChapterInfo, ExtractedDoc } from '../../shared/types'
import { LABEL_RE } from '../extract/heuristics'
import { escapeXml, stripTags } from '../extract/html'
import { stylesheet } from './css'
import { t } from '../../shared/i18n'

export interface Section {
  file: string
  title: string
  /** 1 = parte ou capítulo de topo, 2 = capítulo dentro de uma parte, 0 = não aparece no índice */
  level: number
  type: string
  body: string
  /** Subtítulos com âncora, para o índice. */
  anchors: Array<{ id: string; title: string }>
}

export interface Book {
  sections: Section[]
  chapters: ChapterInfo[]
  removed: string[]
}

const MAX_SECTION = 250_000
const plainTitle = (html: string): string => stripTags(html).replace(/\s+/g, ' ').trim()
const spaced = (html: string): string => html.replace(/\s*\n\s*/g, ' ')
const lines = (html: string): string => html.split('\n').map((l) => l.trim()).join('<br/>\n')
const noBold = (html: string): string => html.replace(/<\/?strong[^>]*>/g, '')

/** Junta blocos cortados e devolve só os que entram no livro. */
function prepare(blocks: Block[]): { kept: Block[]; removed: string[] } {
  const kept: Block[] = []
  const removed = new Set<string>()
  let lastText: Block | undefined
  for (const b of blocks) {
    if (b.role === 'drop') { if (b.text) removed.add(b.text.replace(/\s+/g, ' ').slice(0, 200)); continue }
    if (b.join && lastText && b.kind === 'text') {
      lastText.html += '\n' + b.html
      lastText.text += '\n' + b.text
      continue
    }
    const copy = { ...b }
    kept.push(copy)
    // Uma nota ou imagem pelo meio não interrompe o parágrafo que continua depois dela.
    if (copy.kind === 'text' && copy.role !== 'footnote' && copy.role !== 'caption') lastText = copy
  }
  return { kept, removed: [...removed] }
}

export function buildBook(doc: ExtractedDoc, profile: BookProfile): Book {
  const { kept, removed } = prepare(doc.blocks)
  const sections: Section[] = []
  const front: string[] = []
  const hasParts = kept.some((b) => b.role === 'part')
  let insidePart = false
  let cur: Section | null = null
  let notes: Block[] = []
  let counter = 0

  const closeNotes = (): void => {
    if (cur && notes.length) cur.body = linkNotes(cur.body, notes, cur.file)
    notes = []
  }
  const open = (title: string, level: number, type: string, body = ''): Section => {
    closeNotes()
    cur = { file: `s${String(sections.length + 1).padStart(3, '0')}.xhtml`, title, level, type, body, anchors: [] }
    sections.push(cur)
    return cur
  }

  for (let i = 0; i < kept.length; i++) {
    const b = kept[i]
    if (b.role === 'book-title' || b.role === 'book-author') continue
    if (b.role === 'book-subtitle') { front.push(`<p class="subtitle">${spaced(noBold(b.html))}</p>`); continue }

    if (b.role === 'part' || b.role === 'chapter') {
      const heads = [b]
      while (kept[i + 1]?.role === b.role && heads.length < 3 && !LABEL_RE.test(kept[i + 1].text)) heads.push(kept[++i])
      const title = heads.map((h) => plainTitle(h.html)).join(' — ')
      const isPart = b.role === 'part'
      const html = heads.map((h, k) => k === 0 && heads.length > 1
        ? `<span class="label">${spaced(noBold(h.html))}</span><br/>`
        : spaced(noBold(h.html))).join('\n')
      open(title, isPart || !insidePart ? 1 : 2, isPart ? 'part' : 'chapter',
        `<h1${isPart ? ' class="part"' : ''}>${html}</h1>\n`)
      if (isPart) insidePart = hasParts
      continue
    }

    if (!cur) open('', 0, 'frontmatter')
    if (cur!.body.length > MAX_SECTION && b.role === 'paragraph') open('', 0, 'bodymatter')
    const s: Section = cur!

    if (b.kind === 'image') {
      const next = kept[i + 1]
      const cap = next?.role === 'caption' ? kept[++i] : undefined
      s.body += `<figure><img src="../images/${b.imageId}" alt="${escapeXml(b.text || (cap ? plainTitle(cap.html) : ''))}"/>${cap ? `<figcaption>${spaced(cap.html)}</figcaption>` : ''}</figure>\n`
      continue
    }
    if (b.kind === 'raw') { s.body += (b.style === 'table' ? `<div class="table">${b.html}</div>` : b.html) + '\n'; continue }

    switch (b.role) {
      case 'section':
      case 'subsection': {
        const id = `h${++counter}`
        const tag = b.role === 'section' ? 'h2' : 'h3'
        s.body += `<${tag} id="${id}">${spaced(noBold(b.html))}</${tag}>\n`
        if (b.role === 'section') s.anchors.push({ id, title: plainTitle(b.html) })
        break
      }
      case 'list-item':
      case 'ordered-item': {
        const ordered = b.role === 'ordered-item'
        const items: string[] = []
        let j = i
        for (; kept[j]?.role === b.role && kept[j].kind === 'text'; j++) {
          const h = spaced(kept[j].html)
          const num = ordered ? /^(\d{1,4})[.)]\s*/.exec(h) : null
          if (num) items.push(`<li value="${Number(num[1])}">${h.slice(num[0].length)}</li>`)
          else items.push(`<li>${ordered ? h : h.replace(/^[•●▪◦‣·*–—-]\s*/, '')}</li>`)
        }
        i = j - 1
        s.body += ordered ? `<ol>${items.join('\n')}</ol>\n` : `<ul>${items.join('\n')}</ul>\n`
        break
      }
      case 'quote':
      case 'epigraph':
        s.body += `<blockquote${b.role === 'epigraph' ? ' class="epigraph"' : ''}><p>${b.role === 'epigraph' ? lines(b.html) : spaced(b.html)}</p></blockquote>\n`
        break
      case 'code':
        s.body += `<pre><code>${b.html}</code></pre>\n`
        break
      case 'scene-break':
        s.body += profile.style.sceneBreak === 'asterisks' ? '<p class="scene">* * *</p>\n' : `<hr class="${profile.style.sceneBreak}"/>\n`
        break
      case 'footnote':
        notes.push(b)
        break
      case 'verse':
      case 'dedication':
      case 'centered':
      case 'signature':
      case 'caption':
        s.body += `<p class="${b.role}">${lines(b.html)}</p>\n`
        break
      default:
        s.body += `<p>${spaced(b.html)}</p>\n`
    }
  }
  closeNotes()

  sections.unshift({
    file: 'title.xhtml', title: profile.title, level: 0, type: 'titlepage', anchors: [],
    body: `<div class="titlepage"><h1>${escapeXml(profile.title)}</h1>\n${front.join('\n')}\n${profile.author ? `<p class="author">${escapeXml(profile.author)}</p>` : ''}</div>`
  })
  const content = sections.filter((s) => s.body.trim())
  resolveLinks(content)
  return {
    sections: content,
    chapters: content.map((s) => ({
      title: s.title,
      kind: s.type === 'titlepage' ? 'title' : s.title ? 'chapter' : s.type === 'frontmatter' ? 'front' : 'continued',
      level: s.type === 'titlepage' ? 1 : s.level
    })),
    removed
  }
}

/** Liga <sup>1</sup> à nota "1 …". Se a numeração recomeçar em cada página, emparelha por ordem. */
function linkNotes(body: string, notes: Block[], file: string): string {
  const prefix = file.replace('.xhtml', '')
  const byKey = new Map<string, string[]>()
  const asides = notes.map((n, i) => {
    const html = spaced(n.html)
    const m = /^(?:<sup>)?\s*(\d{1,3}|[*†‡])\s*(?:<\/sup>)?[.)]?\s*/.exec(html)
    const id = `${prefix}-n${i + 1}`
    if (m) byKey.set(m[1], [...(byKey.get(m[1]) ?? []), id])
    return { id, key: m?.[1], html: m ? html.slice(m[0].length) : html }
  })
  const linked = new Set<string>()
  const out = body.replace(/<sup>\s*(\d{1,3}|[*†‡])\s*<\/sup>/g, (all, key: string) => {
    const id = byKey.get(key)?.shift()
    if (!id) return all
    linked.add(id)
    return `<sup><a epub:type="noteref" id="${id}-ref" href="#${id}">${key}</a></sup>`
  })
  return `${out}<section class="notes" epub:type="footnotes">\n${asides.map((a) =>
    `<aside epub:type="footnote" id="${a.id}"><p>${a.key ? (linked.has(a.id) ? `<a href="#${a.id}-ref">${a.key}</a>. ` : `${a.key}. `) : ''}${a.html}</p></aside>`).join('\n')}\n</section>\n`
}

/** As âncoras do original podem ter ficado noutro ficheiro, repetidas, ou não existir. */
function resolveLinks(sections: Section[]): void {
  const where = new Map<string, string>()
  for (const s of sections) {
    s.body = s.body.replace(/ id="([^"]+)"/g, (all, id: string) => {
      if (where.has(id)) return ''
      where.set(id, s.file)
      return all
    })
  }
  for (const s of sections) {
    s.body = s.body.replace(/<a([^>]*) href="#([^"]+)">/g, (_all, rest: string, id: string) => {
      const file = where.get(id)
      if (!file) return `<a${rest}>`
      return `<a${rest} href="${file === s.file ? '' : file}#${id}">`
    })
  }
}

const EXT: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/webp': 'webp'
}

const page = (lang: string, title: string, type: string, body: string, css = '../style.css'): string => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${lang}" xml:lang="${lang}">
<head><meta charset="UTF-8"/><title>${escapeXml(title)}</title><link rel="stylesheet" type="text/css" href="${css}"/></head>
<body${type ? ` epub:type="${type}"` : ''}>
${body}
</body>
</html>`

export const safeLang = (l: string): string => (/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(l) ? l : 'pt')

export async function packEpub(doc: ExtractedDoc, profile: BookProfile, book: Book): Promise<Uint8Array> {
  const zip = new JSZip()
  const lang = safeLang(profile.language)
  const uid = `urn:uuid:${randomUUID()}`
  const title = profile.title.trim() || t.untitled
  // O mimetype tem de ser a primeira entrada e não pode ir comprimido.
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' })
  zip.file('META-INF/container.xml', `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`)
  const css = stylesheet(profile)
  zip.file('OEBPS/style.css', css)

  const names = new Map(doc.images.map((i) => [i.id, `${i.id}.${EXT[i.mime] ?? 'png'}`]))
  const used = new Set<string>()
  const manifest: string[] = []
  const spine: string[] = []

  const cover = doc.coverImageId && names.get(doc.coverImageId)
  if (cover) {
    used.add(doc.coverImageId!)
    zip.file('OEBPS/text/cover.xhtml', page(lang, title, 'cover', `<div class="cover"><img src="../images/${cover}" alt="${escapeXml(title)}"/></div>`))
    manifest.push('<item id="cover" href="text/cover.xhtml" media-type="application/xhtml+xml"/>')
    spine.push('<itemref idref="cover"/>')
  }
  for (const s of book.sections) {
    const id = s.file.replace('.xhtml', '')
    const body = s.body.replace(/src="\.\.\/images\/([^"]+)"/g, (_a, img: string) => { used.add(img); return `src="../images/${names.get(img)}"` })
    zip.file(`OEBPS/text/${s.file}`, page(lang, s.title || title, s.type, body))
    manifest.push(`<item id="${id}" href="text/${s.file}" media-type="application/xhtml+xml"/>`)
    spine.push(`<itemref idref="${id}"/>`)
  }
  for (const i of doc.images) {
    if (!used.has(i.id)) continue
    zip.file(`OEBPS/images/${names.get(i.id)}`, i.data)
    manifest.push(`<item id="${i.id}" href="images/${names.get(i.id)}" media-type="${i.mime}"${i.id === doc.coverImageId ? ' properties="cover-image"' : ''}/>`)
  }

  // ---- índice ----
  interface Nav { title: string; href: string; children: Nav[] }
  const tree: Nav[] = []
  for (const s of book.sections) {
    if (!s.level || !s.title) continue
    const node: Nav = { title: s.title, href: `text/${s.file}`, children: s.anchors.map((a) => ({ title: a.title, href: `text/${s.file}#${a.id}`, children: [] })) }
    const parent = tree[tree.length - 1]
    if (s.level === 2 && parent) parent.children.push(node)
    else tree.push(node)
  }
  if (!tree.length) tree.push({ title, href: `text/${book.sections[0].file}`, children: [] })
  const ol = (ns: Nav[]): string => `<ol>${ns.map((n) => `<li><a href="${n.href}">${escapeXml(n.title)}</a>${n.children.length ? ol(n.children) : ''}</li>`).join('')}</ol>`
  const tocTitle = lang.startsWith('pt') ? 'Índice' : 'Contents'
  zip.file('OEBPS/nav.xhtml', page(lang, tocTitle, '', `<nav epub:type="toc" id="toc"><h1>${tocTitle}</h1>${ol(tree)}</nav>`, 'style.css'))
  let order = 0
  const points = (ns: Nav[]): string => ns.map((n) => {
    const o = ++order
    return `<navPoint id="np${o}" playOrder="${o}"><navLabel><text>${escapeXml(n.title)}</text></navLabel><content src="${n.href}"/>${points(n.children)}</navPoint>`
  }).join('')
  const depth = (ns: Nav[]): number => (ns.length ? 1 + Math.max(...ns.map((n) => depth(n.children))) : 0)
  zip.file('OEBPS/toc.ncx', `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="${lang}"><head><meta name="dtb:uid" content="${uid}"/><meta name="dtb:depth" content="${depth(tree)}"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head><docTitle><text>${escapeXml(title)}</text></docTitle><navMap>${points(tree)}</navMap></ncx>`)

  zip.file('OEBPS/content.opf', `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="${lang}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="uid">${uid}</dc:identifier>
<dc:title>${escapeXml(title)}</dc:title>
<dc:language>${lang}</dc:language>
${profile.author.trim() ? `<dc:creator>${escapeXml(profile.author)}</dc:creator>` : ''}
<meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
${cover ? `<meta name="cover" content="${doc.coverImageId}"/>` : ''}
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
<item id="css" href="style.css" media-type="text/css"/>
${manifest.join('\n')}
</manifest>
<spine toc="ncx">
${spine.join('\n')}
</spine>
</package>`)

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', mimeType: 'application/epub+zip' })
}

/** Uma secção como HTML autónomo, para a pré-visualização. */
export function previewHtml(doc: ExtractedDoc, profile: BookProfile, section: Section): string {
  const body = section.body.replace(/src="\.\.\/images\/([^"]+)"/g, (_a, id: string) => {
    const img = doc.images.find((i) => i.id === id)
    return img ? `src="data:${img.mime};base64,${Buffer.from(img.data).toString('base64')}"` : 'src=""'
  })
  return `<!DOCTYPE html><html lang="${safeLang(profile.language)}"><head><meta charset="UTF-8"><style>${stylesheet(profile)}
body{max-width:34em;margin:0 auto;padding:3em 2em;color:#1c1b19;background:#fffefb;font-size:16px}a{pointer-events:none}</style></head><body>${body}</body></html>`
}
