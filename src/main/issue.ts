import type { Block, NewReport } from '../shared/types'

interface IssueInfo {
  report: NewReport
  version: string
  platform: string
  format: string
  blocks: Block[]
  excerpt: string
}

/** O GitHub recusa endereços muito longos. */
const MAX_URL = 7500

/** O que as regras viram e decidiram, sem texto do livro: é o que permite repetir o problema. */
function summary(blocks: Block[]): string {
  const counts = new Map<string, number>()
  for (const b of blocks) {
    const k = `${b.style} → ${b.kind === 'text' ? b.role : b.kind}`
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, n]) => `${n}× ${k}`).join('\n')
}

export function issueUrl(repo: string, i: IssueInfo): string {
  const title = `[Regras simples] ${i.report.category}`
  const make = (description: string, structure: string, excerpt: string): string => {
    const body = [
      `**Problema:** ${i.report.category}`,
      `**Onde:** ${i.report.chapterIndex === null ? 'livro inteiro' : 'um capítulo'}`,
      `\n${description}\n`,
      `epubIT ${i.version}, ${i.platform}, ficheiro ${i.format}`,
      structure && `\nEstrutura detetada:\n\`\`\`\n${structure}\n\`\`\``,
      excerpt && `\nExcerto do resultado:\n\`\`\`html\n${excerpt.replace(/```/g, "'''")}\n\`\`\``
    ].filter(Boolean).join('\n')
    return `https://github.com/${repo}/issues/new?${new URLSearchParams({ title, body })}`
  }
  const description = String(i.report.description).slice(0, 4000)
  const structure = summary(i.blocks)
  let excerpt = i.excerpt.slice(0, 2500)
  let url = make(description, structure, excerpt)
  while (url.length > MAX_URL && excerpt.length > 100) {
    excerpt = excerpt.slice(0, Math.floor(excerpt.length * 0.7))
    url = make(description, structure, excerpt)
  }
  if (url.length > MAX_URL) url = make(description, structure, '')
  if (url.length > MAX_URL) url = make(description, '', '')
  for (let d = description; url.length > MAX_URL;) { d = d.slice(0, Math.floor(d.length * 0.8)); url = make(d + ' […]', '', '') }
  return url
}
