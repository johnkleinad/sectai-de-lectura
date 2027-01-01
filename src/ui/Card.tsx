import { useId, type ReactNode } from 'react'
import css from './Card.module.css'

/** Con título, la tarjeta es una región con nombre para los lectores de pantalla. */
export function Card({ title, children }: { title?: string; children: ReactNode }) {
  const id = useId()
  return title
    ? <section className={css.card} aria-labelledby={id}><h2 id={id}>{title}</h2>{children}</section>
    : <div className={css.card}>{children}</div>
}
