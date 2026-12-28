import type { BookProfile } from '../../shared/types'

/** Folha de estilos do EPUB. Sem cores nem tamanhos absolutos: o leitor manda. */
export function stylesheet({ style: s, genre }: BookProfile): string {
  const indented = s.paragraphs === 'indented'
  return `body { font-family: ${s.font === 'serif' ? 'Georgia, serif' : 'Helvetica, Arial, sans-serif'}; line-height: 1.5; margin: 0 5%; }
p { margin: 0 0 ${indented ? '0' : '0.8em'} 0; text-indent: ${indented ? '1.4em' : '0'}; text-align: ${s.justify ? 'justify' : 'left'}; widows: 2; orphans: 2;${s.justify ? ' -webkit-hyphens: auto; hyphens: auto;' : ''} }
h1, h2, h3 { font-weight: ${genre === 'technical' || genre === 'academic' ? 'bold' : 'normal'}; line-height: 1.25; text-align: ${s.headingAlign}; page-break-after: avoid; break-after: avoid; -webkit-hyphens: none; hyphens: none; }
h1 { font-size: 1.7em; margin: 2.5em 0 1.8em; }
h1.part { font-size: 2em; margin-top: 35%; text-align: center; }
h1 .label { font-size: 0.6em; letter-spacing: 0.08em; }
h2 { font-size: 1.3em; margin: 1.8em 0 0.8em; }
h3 { font-size: 1.1em; margin: 1.5em 0 0.6em; font-style: italic; }
h1 + p, h2 + p, h3 + p, .scene + p, hr + p, blockquote + p, figure + p { text-indent: 0; }
${s.dropCaps ? 'h1 + p::first-letter { font-size: 3em; float: left; line-height: 0.85; padding: 0.05em 0.08em 0 0; }\n' : ''}blockquote { margin: 1.2em 1.8em; }
blockquote p { text-indent: 0; }
blockquote.epigraph { margin: 2em 0 2.5em 35%; font-style: italic; }
.epigraph p, p.verse, p.dedication, p.centered, p.signature, p.caption { text-indent: 0; -webkit-hyphens: none; hyphens: none; }
.epigraph p, p.verse { text-align: left; }
p.verse { margin: 1em 0 1em 1.8em; }
p.dedication { margin: 30% 10% 2em; text-align: center; font-style: italic; }
p.centered { margin: 0.8em 0; text-align: center; }
p.signature { margin: 1em 0; text-align: right; }
p.scene { margin: 1.5em 0; text-align: center; text-indent: 0; }
hr.line { width: 25%; margin: 1.8em auto; border: 0; border-top: 1px solid; }
hr.space { margin: 1.2em 0; border: 0; }
ul, ol { margin: 0.8em 0; padding-left: 1.8em; }
li p { text-indent: 0; }
figure { margin: 1.5em 0; text-align: center; page-break-inside: avoid; break-inside: avoid; }
img { max-width: 100%; height: auto; }
figcaption, p.caption { margin: 0.6em 0; font-size: 0.85em; text-align: center; }
pre { margin: 1em 0; font-size: 0.82em; line-height: 1.4; white-space: pre-wrap; text-align: left; }
code { font-family: "Courier New", monospace; }
.table { margin: 1.2em 0; overflow-x: auto; }
table { border-collapse: collapse; width: 100%; font-size: 0.9em; }
td, th { border: 1px solid; padding: 0.35em 0.5em; text-align: left; vertical-align: top; }
td p, th p { text-indent: 0; margin: 0; }
sup { font-size: 0.7em; line-height: 0; }
.notes { margin-top: 2.5em; padding-top: 0.8em; border-top: 1px solid; font-size: 0.85em; }
.notes p { text-indent: 0; margin-bottom: 0.4em; }
.titlepage { margin-top: 30%; text-align: center; }
.titlepage h1 { margin: 0 0 0.6em; font-size: 2em; text-align: center; }
.titlepage p { text-align: center; text-indent: 0; }
.titlepage .author { margin-top: 2.5em; }
.cover { text-align: center; }
nav ol { list-style: none; padding-left: 1em; }
`
}
