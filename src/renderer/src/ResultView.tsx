import { useEffect, useState } from 'react'
import type { ConversionResult } from '../../shared/types'

interface Props {
  result: ConversionResult
  chapter: number
  onChapter: (i: number) => void
  onReport: () => void
  onError: (m: string) => void
}

export function ResultView({ result, chapter, onChapter, onReport, onError }: Props) {
  const [title, setTitle] = useState(result.profile.title)
  const [author, setAuthor] = useState(result.profile.author)
  const [html, setHtml] = useState('')
  const [saved, setSaved] = useState('')

  useEffect(() => {
    let live = true
    void window.api.preview(chapter).then((h) => { if (live) setHtml(h) })
    return () => { live = false }
  }, [chapter])

  const save = async (): Promise<void> => {
    onError('')
    const r = await window.api.save({ title, author })
    if (!r.ok) { onError(r.error); return }
    if (chapter === 0) setHtml(await window.api.preview(0))
    if (r.value) setSaved(r.value)
  }

  const { stats, costUSD } = result
  return (
    <main className="result">
      <aside>
        <label>Título<input value={title} onChange={(e) => { setTitle(e.target.value); setSaved('') }} /></label>
        <label>Autor<input value={author} placeholder="Desconhecido" onChange={(e) => { setAuthor(e.target.value); setSaved('') }} /></label>

        <nav aria-label="Capítulos">
          {result.chapters.map((c, i) => (
            <button key={i} className={`chapter l${c.level} ${i === chapter ? 'on' : ''}`} aria-current={i === chapter} onClick={() => onChapter(i)}>
              {i === 0 ? 'Folha de rosto' : c.title}
            </button>
          ))}
        </nav>

        <details>
          <summary>O que foi decidido</summary>
          <ul>
            {result.warnings.map((n) => <li key={n} className="warn">{n}</li>)}
            {result.notes.map((n) => <li key={n}>{n}</li>)}
            <li>
              {stats.words.toLocaleString('pt-PT')} palavras, {stats.images} imagens
              {costUSD !== undefined && `, custo aproximado de ${costUSD.toFixed(2).replace('.', ',')} USD`}
            </li>
          </ul>
        </details>
        {result.removed.length > 0 && (
          <details>
            <summary>Texto retirado ({result.removed.length})</summary>
            <ul>{result.removed.map((r) => <li key={r}>{r}</li>)}</ul>
          </details>
        )}
      </aside>

      <section className="reader">
        {/* A key obriga a um iframe novo: trocar o srcdoc a meio de um carregamento deixava-o em branco. */}
        {html ? <iframe key={html} title="Pré-visualização do capítulo" sandbox="" srcDoc={html} /> : <div className="blank" />}
        <footer>
          <button onClick={onReport}>Reportar problema</button>
          <div className="grow" />
          {saved && <button className="link" title={saved} onClick={() => void window.api.reveal()}>Guardado. Mostrar na pasta</button>}
          <button className="primary" onClick={() => void save()}>Guardar EPUB</button>
        </footer>
      </section>
    </main>
  )
}
