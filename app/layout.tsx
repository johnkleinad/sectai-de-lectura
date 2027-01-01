import type { Metadata, Viewport } from 'next'
import { Figtree, Young_Serif } from 'next/font/google'
import type { ReactNode } from 'react'
import { APP } from '../src/core/app'
import { NavBar } from '../src/ui/NavBar'
import './globals.css'

const text = Figtree({ subsets: ['latin'], variable: '--fuente-texto', display: 'swap' })
const title = Young_Serif({ subsets: ['latin'], weight: '400', variable: '--fuente-titulo', display: 'swap' })

export const metadata: Metadata = {
  title: { default: APP.name, template: `%s · ${APP.short}` },
  description: 'Lee con tu club, sin spoilers y a tu ritmo.',
}
export const viewport: Viewport = {
  width: 'device-width', initialScale: 1, viewportFit: 'cover',
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#f5a300' }, { media: '(prefers-color-scheme: dark)', color: '#43173a' }],
}

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-MX" className={`${text.variable} ${title.variable}`}>
      <body>
        <a className="saltar" href="#contenido">Saltar al contenido</a>
        <main id="contenido" tabIndex={-1}>{children}</main>
        <NavBar />
      </body>
    </html>
  )
}
