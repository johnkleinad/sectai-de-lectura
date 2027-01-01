import type { ReactNode } from 'react'
import css from './Notice.module.css'

const LABEL = { info: 'Información', warning: 'Atención', error: 'Error', success: 'Listo' }
const MARK = { info: 'i', warning: '!', error: '×', success: '✓' }
/** El tipo se dice con palabras y con un signo, no solo con color. */
export function Notice({ tone = 'info', children }: { tone?: keyof typeof LABEL; children: ReactNode }) {
  return (
    <div className={`${css.notice} ${css[tone]}`} role={tone === 'error' ? 'alert' : 'status'}>
      <span className={css.mark} role="img" aria-label={LABEL[tone]}>{MARK[tone]}</span>
      <div>{children}</div>
    </div>
  )
}
