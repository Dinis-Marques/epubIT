import { useState } from 'react'
import { t } from '../../shared/i18n'
import { type CategoryId, type ConversionResult, type EngineId, ENGINES, type NewReport, type Settings } from '../../shared/types'
import { chapterName } from './chapterName'
import { Dialog } from './Dialog'

interface Props {
  result: ConversionResult
  chapter: number
  settings: Settings
  onClose: () => void
  onFix: (report: NewReport, engine: EngineId) => void
  onSetup: () => void
}

export function ReportDialog({ result, chapter, settings, onClose, onFix, onSetup }: Props) {
  const ais = ENGINES.filter((e) => e !== 'rules' && settings.ready[e])
  const [category, setCategory] = useState<CategoryId>('headings')
  const [where, setWhere] = useState(chapter)
  const [description, setDescription] = useState('')
  const [ai, setAi] = useState<EngineId | undefined>(ais.find((e) => e === result.engine) ?? ais[0])
  const [excerpt, setExcerpt] = useState(false)
  const [error, setError] = useState('')

  const fromRules = result.engine === 'rules'
  const { rules } = t.categories[category]
  const empty = !description.trim()
  const report: NewReport = {
    category,
    chapter: where < 0 ? t.wholeBook : chapterName(result.chapters[where]),
    chapterIndex: where < 0 ? null : where,
    description: description.trim()
  }

  const send = async (): Promise<void> => {
    const r = await window.api.openIssue(report, excerpt && where >= 0)
    if (r.ok) onClose()
    else setError(r.error)
  }

  return (
    <Dialog title={t.solveProblem} onClose={onClose}>
      <label>{t.whatWentWrong}
        <select value={category} onChange={(e) => setCategory(e.target.value as CategoryId)}>
          {Object.entries(t.categories).map(([id, c]) => <option key={id} value={id}>{c.label}</option>)}
        </select>
      </label>
      <label>{t.where}
        <select value={where} onChange={(e) => setWhere(Number(e.target.value))}>
          <option value={-1}>{t.wholeBook}</option>
          {result.chapters.map((c, i) => <option key={i} value={i}>{chapterName(c)}</option>)}
        </select>
      </label>
      <label>{t.description}
        <textarea rows={4} autoFocus value={description} onChange={(e) => setDescription(e.target.value)}
          placeholder={t.descriptionExample} />
      </label>
      {ais.length > 1 && (
        <label>{t.fixWith}
          <select value={ai} onChange={(e) => setAi(e.target.value as EngineId)}>
            {ais.map((e) => <option key={e} value={e}>{t.engines[e].label}{e === 'claude' ? t.sendsText : ''}</option>)}
          </select>
        </label>
      )}

      {error && <p className="warn" role="alert">{error}</p>}
      <div className="actions">
        <button className="ghost" onClick={onClose}>{t.cancel}</button>
        {ai
          ? <button className="primary" disabled={empty} onClick={() => onFix(report, ai)}>{t.fixWithAi}</button>
          : <button className="primary" onClick={onSetup}>{t.setUpAi}</button>}
      </div>

      {fromRules && (
        <div className="github">
          {rules ? (
            <>
              <p>{t.rulesShould(rules)}</p>
              <label className="switch">
                <input type="checkbox" checked={excerpt} disabled={where < 0} onChange={(e) => setExcerpt(e.target.checked)} />
                <span>{t.addExcerpt}</span>
              </label>
              <button disabled={empty || !settings.repo} onClick={() => void send()}>{t.reportOnGithub}</button>
              {!settings.repo && <p className="hint">{t.noRepo}</p>}
            </>
          ) : <p>{t.rulesCannot}</p>}
        </div>
      )}
    </Dialog>
  )
}
