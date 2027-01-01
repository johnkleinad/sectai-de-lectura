import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync('app/globals.css', 'utf8'), [light, dark] = css.split('prefers-color-scheme: dark')
const vars = (s: string) => Object.fromEntries([...s.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g)].map(m => [m[1], m[2]]))
const themes = { claro: vars(light), oscuro: vars(dark) }
const lum = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0)
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

// Texto normal: 4.5. Bordes de campos, foco y signos: 3. Son los mínimos de las pautas de accesibilidad web, nivel AA.
const text = [['texto', 'fondo'], ['texto', 'superficie'], ['texto-suave', 'fondo'], ['texto-suave', 'superficie'], ['acento', 'fondo'], ['acento', 'superficie'], ['acento', 'fondo-info'],
  ['sobre-banda', 'banda'], ['sobre-marca', 'marca'], ['sobre-marca', 'marca-presionada'], ['sobre-error', 'error'], ['error', 'superficie'], ['error', 'fondo'],
  ['texto', 'fondo-info'], ['texto', 'fondo-aviso'], ['texto', 'fondo-error'], ['texto', 'fondo-bien']]
const shape = [['borde-campo', 'superficie'], ['borde-campo', 'fondo'], ['error', 'fondo-error'], ['bien', 'fondo-bien']]

describe.each(Object.entries(themes))('tema %s', (_, t) => {
  it.each(text)('%s se lee sobre %s', (a, b) => { expect(contrast(t[a], t[b])).toBeGreaterThanOrEqual(4.5) })
  it.each(shape)('%s se distingue sobre %s', (a, b) => { expect(contrast(t[a], t[b])).toBeGreaterThanOrEqual(3) })
})
describe('estilos', () => {
  it('los dos temas definen los mismos colores', () => { expect(Object.keys(themes.oscuro).sort()).toEqual(Object.keys(themes.claro).sort()) })
  it('ningún componente trae colores propios ni usa variables que no existen', () => {
    const known = new Set([...css.matchAll(/--([\w-]+):/g)].map(m => m[1]))
    for (const f of readdirSync('src/ui', { recursive: true }).map(String).filter(f => f.endsWith('.css'))) {
      const s = readFileSync(`src/ui/${f}`, 'utf8')
      expect(s.match(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/gi), f).toBeNull()
      for (const m of s.matchAll(/var\(--([\w-]+)/g)) expect(known.has(m[1]), `${f}: --${m[1]}`).toBe(true)
    }
  })
  it('toque de 44 píxeles y campos de 16', () => {
    expect(css).toMatch(/--toque: 2\.75rem/)
    expect(readFileSync('src/ui/Field.module.css', 'utf8')).toMatch(/max\(1rem, 16px\)/)
    for (const f of ['Button', 'Field']) expect(readFileSync(`src/ui/${f}.module.css`, 'utf8')).toMatch(/min-height: var\(--toque\)/)
  })
  it('el color de la barra del teléfono es el de la franja del título', () => {
    const l = readFileSync('app/layout.tsx', 'utf8')
    for (const t of Object.values(themes)) expect(l).toContain(t.banda)
  })
})
