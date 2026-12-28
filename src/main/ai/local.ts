import type { BookProfile, ExtractedDoc } from '../../shared/types'

/** Perfil por regras simples, para converter sem IA. */
export function localProfile(doc: ExtractedDoc): { profile: BookProfile; notes: string[] } {
  const share = (role: string): number => doc.blocks.filter((b) => b.role === role).length / Math.max(1, doc.blocks.length)
  const technical = share('code') > 0.03 || share('section') + share('subsection') > 0.1
  const poetry = share('verse') > 0.3
  return {
    profile: {
      title: doc.title,
      author: doc.author,
      language: doc.language,
      genre: poetry ? 'poetry' : technical ? 'technical' : 'other',
      style: {
        font: technical ? 'sans' : 'serif',
        paragraphs: technical ? 'spaced' : 'indented',
        justify: !technical && !poetry,
        dropCaps: false,
        headingAlign: technical ? 'left' : 'center',
        sceneBreak: 'asterisks'
      }
    },
    notes: ['Convertido com regras simples: a estrutura foi deduzida do tamanho, do peso e da posição do texto.']
  }
}
