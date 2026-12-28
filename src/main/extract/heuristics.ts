import type { Block, Role } from '../../shared/types'

export const CHAPTER_RE =
  /^(cap[íi]tulo|chapter|chapitre|cap[íi]tol|kapitel|capitolo|pr[óo]logo|prologue|ep[íi]logo|epilogue|introdu[çc][ãa]o|introduction|pref[áa]cio|preface|posf[áa]cio|agradecimentos|acknowledg|ap[êe]ndice|appendix|anexo|conclus[ãa]o|conclusion|bibliografia|bibliography)(\s|$|[:.\-–—])/i
export const PART_RE = /^(parte|part|livro|book|tomo|volume)\s+([ivxlc]+|\d+|\p{L}+)\s*([:.\-–—].*)?$/iu
export const SCENE_RE = /^\s*([*•⁂~#_\-–—❦§]\s*){1,7}\s*$/
export const TOC_LINE_RE = /(\.\s?){4,}\s*(\d+|[ivxlc]+)\s*$/i

/** Primeiro palpite para um texto sem informação visual. */
export function guessTextRole(text: string): Role {
  const t = text.trim()
  if (SCENE_RE.test(t)) return 'scene-break'
  if (t.length < 90 && !/[.,;]$/.test(t)) {
    if (PART_RE.test(t)) return 'part'
    if (CHAPTER_RE.test(t)) return 'chapter'
  }
  if (TOC_LINE_RE.test(t)) return 'drop'
  return 'paragraph'
}

/** Razão de tamanho guardada numa assinatura como "1.6x bold center". */
export const ratioOf = (style: string): number => Number(/^([\d.]+)x/.exec(style)?.[1] ?? 1)

/** "Capítulo 4" sozinho ou seguido do nome. */
export const LABEL_RE = /^(cap[íi]tulo|chapter|chapitre|kapitel|capitolo)\s+(\d+|[ivxlc]+)\b/i
/** "3.5 Título" → 2; 0 se não for numerado. */
export const numberDepth = (t: string): number => /^(\d+(?:\.\d+)*)\.?\s+\p{L}/u.exec(t)?.[1].split('.').length ?? 0

/** Atribui níveis de título a partir das assinaturas visuais do documento. */
export function draftHeadings(blocks: Block[]): void {
  const isCandidate = (b: Block): boolean =>
    b.kind === 'text' && b.role !== 'drop' && b.role !== 'scene-break' && b.role !== 'code' && b.role !== 'footnote' &&
    b.text.length < 160 && (ratioOf(b.style) >= 1.15 || (/bold/.test(b.style) && b.text.length < 100 && !/[.,;]$/.test(b.text)))

  // O índice impresso sai: o EPUB gera o seu.
  for (const [i, b] of blocks.entries()) {
    if (/^([íi]ndice|sum[áa]rio|conte[úu]do|contents|table of contents)$/i.test(b.text) && blocks[i + 1]?.role === 'drop' && TOC_LINE_RE.test(blocks[i + 1].text)) b.role = 'drop'
  }

  const bySize = new Map<number, Block[]>()
  for (const b of blocks) {
    if (!isCandidate(b)) continue
    const r = ratioOf(b.style)
    bySize.set(r, [...(bySize.get(r) ?? []), b])
  }
  if (!bySize.size) return
  const sizes = [...bySize.keys()].sort((a, b) => b - a)

  // "1 Introdução", "2 Método"…: a numeração é mais fiável do que o tamanho.
  const numbered = sizes.find((s) => bySize.get(s)!.filter((b) => numberDepth(b.text) === 1).length >= 3)
  const named = sizes.find((s) => bySize.get(s)!.some((b) => CHAPTER_RE.test(b.text)))
  const repeated = sizes.find((s) => bySize.get(s)!.length >= 2)
  const chapterSize = numbered ?? named ?? repeated ?? sizes[sizes.length > 1 ? 1 : 0]

  // Texto grande antes do primeiro capítulo é, em regra, a folha de rosto.
  const firstChapter = blocks.findIndex((b) => isCandidate(b) && ratioOf(b.style) === chapterSize)
  let titleSeen = false
  for (const s of sizes) {
    for (const b of bySize.get(s)!) {
      if (s > chapterSize) {
        if (b.id < firstChapter && !PART_RE.test(b.text)) {
          b.role = titleSeen ? 'book-subtitle' : 'book-title'
          titleSeen = true
        } else if (LABEL_RE.test(b.text)) b.role = 'chapter'
        else if (numbered && !PART_RE.test(b.text)) continue
        else b.role = PART_RE.test(b.text) || bySize.get(s)!.length > 1 ? 'part' : 'chapter'
      } else if (LABEL_RE.test(b.text)) b.role = 'chapter'
      else if (numberDepth(b.text) > 1) b.role = numberDepth(b.text) === 2 ? 'section' : 'subsection'
      else if (s === chapterSize) b.role = PART_RE.test(b.text) ? 'part' : 'chapter'
      else if (b.role === 'paragraph') b.role = s === sizes[sizes.indexOf(chapterSize) + 1] ? 'section' : 'subsection'
    }
  }
}
