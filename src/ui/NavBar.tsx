'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { APP } from '../core/app'
import css from './NavBar.module.css'

export const PLACES = [
  { href: '/', label: 'Hoy', icon: 'M4 5.5C6.5 4 9.5 4 12 6c2.5-2 5.5-2 8-.5V19c-2.5-1.5-5.5-1.5-8 .5-2.5-2-5.5-2-8-.5zM12 6v13.5' },
  { href: '/clubes', label: 'Mis clubes', icon: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.5-4 3-6 6.5-6s6 2 6.5 6M16 4.5a3.5 3.5 0 0 1 0 6M18 14.5c2 .8 3.2 2.7 3.5 5.5' },
  { href: '/estadisticas', label: 'Estadísticas', icon: 'M5 20v-7M12 20V4M19 20v-10' },
  { href: '/cuenta', label: 'Cuenta', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20.5c.8-4 3.8-6 8-6s7.2 2 8 6' },
]
/** Abajo en el teléfono, a la izquierda en pantallas anchas. */
export function NavBar() {
  const path = usePathname()
  return (
    <nav className={css.nav} aria-label="Principal">
      <span className={css.name}>{APP.name}</span>
      {PLACES.map(({ href, label, icon }) => {
        const here = href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`)
        return (
          <Link key={href} href={href} className={css.place} aria-current={here ? 'page' : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>
            {label}
          </Link>
        )
      })}
    </nav>
  )
}
