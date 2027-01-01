import type { ButtonHTMLAttributes } from 'react'
import css from './Button.module.css'

type Kind = 'primary' | 'secondary' | 'quiet' | 'danger'
/** Para que un enlace se vea como botón: <Link className={buttonClass('primary')}>. */
export const buttonClass = (kind: Kind = 'primary', wide = false) => [css.button, css[kind], wide && css.wide].filter(Boolean).join(' ')

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> { kind?: Kind; wide?: boolean; busy?: boolean }
/** `busy` evita el doble toque sin quitarle el foco, cosa que `disabled` sí haría. */
export function Button({ kind = 'primary', wide, busy = false, type = 'button', className, onClick, children, ...rest }: Props) {
  return (
    <button {...rest} type={type} className={`${buttonClass(kind, wide)} ${className ?? ''}`.trim()}
      aria-busy={busy || undefined} aria-disabled={busy || rest['aria-disabled']}
      onClick={e => { if (busy) e.preventDefault(); else onClick?.(e) }}>
      {children}{busy && <span className={css.dots} aria-hidden="true">…</span>}
    </button>
  )
}
