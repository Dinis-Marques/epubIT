import { Document, FootnoteReferenceRun, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow, TextRun } from 'docx'
import PDFDocument from 'pdfkit'
import { encodePng } from '../src/main/extract/png'

const LOREM = 'A casa ficava no fim da rua e ninguém sabia ao certo quem lá vivera antes da guerra. Diziam que uma mulher regava as plantas à noite, com a luz apagada, e que os gatos a seguiam pelo jardim como se ouvissem uma música que mais ninguém ouvia. '
export const sentence = (n: number): string => `Parágrafo número ${n}. ${LOREM}${LOREM}Fim do parágrafo ${n}.`

export async function picture(): Promise<Uint8Array> {
  const w = 120, h = 80, px = new Uint8Array(w * h * 3)
  for (let i = 0; i < w * h; i++) { px[i * 3] = i % 255; px[i * 3 + 1] = 90; px[i * 3 + 2] = 160 }
  return encodePng(px, w, h, 3)
}

/** Um romance pequeno, com cabeçalhos, números de página, nota, imagem e parágrafos entre páginas. */
export async function novelPdf(): Promise<Uint8Array> {
  const doc = new PDFDocument({ size: 'A5', margins: { top: 60, bottom: 70, left: 50, right: 50 }, bufferPages: true, info: { Title: 'Microsoft Word - romance.docx' } })
  const parts: Buffer[] = []
  doc.on('data', (d: Buffer) => parts.push(d))
  const end = new Promise<void>((r) => doc.on('end', () => r()))
  const body = (t: string): void => { doc.font('Times-Roman').fontSize(11).text(t, { align: 'justify', indent: 16 }) }

  doc.font('Times-Bold').fontSize(28).text('A Casa do Fim', 50, 200, { align: 'center' })
  doc.font('Times-Roman').fontSize(14).text('Maria Exemplo', { align: 'center' })
  let n = 1
  for (let c = 1; c <= 3; c++) {
    doc.addPage()
    doc.font('Times-Bold').fontSize(18).text(`Capítulo ${c}`, { align: 'center' })
    doc.moveDown(2)
    for (let k = 0; k < 7; k++) body(sentence(n++))
    if (c === 1) {
      doc.moveDown().font('Times-Roman').fontSize(11).text('* * *', { align: 'center' }).moveDown()
      body('Depois da pausa, tudo recomeçou com a mesma lentidão de sempre e ninguém estranhou. ' + LOREM)
      doc.moveDown().image(Buffer.from(await picture()), { width: 120 }).moveDown()
      body('Depois da imagem vem este parágrafo. ' + LOREM)
    }
    if (c === 3) {
      doc.font('Times-Italic').fontSize(11).text('Uma carta em itálico.', { indent: 16 })
    }
    if (c === 2) {
      doc.font('Times-Roman').fontSize(11).text('Uma frase com nota', { continued: true, indent: 16 })
      const y = doc.y
      doc.fontSize(7).text('1', doc.x, y - 3, { continued: true }).fontSize(11).text(' e o resto da frase.', doc.x, y + 3)
      const keep = doc.page.margins.bottom
      doc.page.margins.bottom = 0
      doc.fontSize(8).text('1 Esta é a nota de rodapé.', 50, doc.page.height - 85)
      doc.page.margins.bottom = keep
    }
  }
  const { count } = doc.bufferedPageRange()
  for (let i = 1; i < count; i++) {
    doc.switchToPage(i)
    doc.page.margins.bottom = 0
    doc.font('Times-Roman').fontSize(9)
      .text('A Casa do Fim', 50, 30, { align: 'center', lineBreak: false })
      .text(String(i + 1), 50, doc.page.height - 35, { align: 'center', lineBreak: false })
  }
  doc.end()
  await end
  return new Uint8Array(Buffer.concat(parts))
}

export async function emptyPdf(): Promise<Uint8Array> {
  const doc = new PDFDocument()
  const parts: Buffer[] = []
  doc.on('data', (d: Buffer) => parts.push(d))
  const end = new Promise<void>((r) => doc.on('end', () => r()))
  doc.image(Buffer.from(await picture()), 0, 0, { width: 600 })
  doc.end()
  await end
  return new Uint8Array(Buffer.concat(parts))
}

export async function reportDocx(styled: boolean): Promise<Uint8Array> {
  const head = (t: string, level: 1 | 2): Paragraph => styled
    ? new Paragraph({ text: t, heading: level === 1 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2 })
    : new Paragraph({ children: [new TextRun({ text: t, bold: true, size: level === 1 ? 36 : 28 })] })
  const text = (t: string): Paragraph => new Paragraph({ children: [new TextRun({ text: t, size: 22 })] })
  const doc = new Document({
    title: 'Relatório & Contas', creator: 'João "Teste"',
    footnotes: { 1: { children: [new Paragraph('Nota do Word.')] } },
    sections: [{
      children: [
        head('Introdução', 1), text(sentence(1)),
        new Paragraph({ children: [new TextRun('Texto com '), new TextRun({ text: 'negrito', bold: true }), new TextRun(' & <sinais>'), new FootnoteReferenceRun(1)] }),
        head('Método', 1), head('Recolha', 2), text(sentence(2)),
        new Paragraph({ text: 'Um item', bullet: { level: 0 } }), new Paragraph({ text: 'Outro item', bullet: { level: 0 } }),
        new Table({ rows: [new TableRow({ children: [new TableCell({ children: [new Paragraph('A1')] }), new TableCell({ children: [new Paragraph('B1')] })] })] }),
        head('Análise', 2), text(sentence(3))
      ]
    }]
  })
  return new Uint8Array(await Packer.toBuffer(doc))
}

export const MARKDOWN = `# Guia rápido

Introdução ao *guia* com uma [ligação](https://exemplo.pt/a?b=1&c=2) e uma [âncora morta](#nada).

## Instalar

1. Primeiro passo
2. Segundo passo

\`\`\`
if (a < b) {
  corre()
}
\`\`\`

> Citação importante.

# Segundo capítulo

Texto<br>com quebra. <script>alert(1)</script>
`
