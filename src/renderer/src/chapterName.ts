import { t } from '../../shared/i18n'
import type { ChapterInfo } from '../../shared/types'

export const chapterName = (c: ChapterInfo): string =>
  c.kind === 'title' ? t.titlePage : c.kind === 'front' ? t.frontPages : c.title || t.continued
