// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axe from 'axe-core'
import { useState } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { Gallery } from '../app/componentes/Gallery'
import { Button, Card, Dialog, Field, Notice, Soon } from '../src/ui'
import { NavBar, PLACES } from '../src/ui/NavBar'

let path = '/'
vi.mock('next/navigation', () => ({ usePathname: () => path }))

beforeAll(() => {
  // jsdom no abre diálogos. Esto imita lo mínimo: abrir, cerrar y mover el foco adentro.
  const p = HTMLDialogElement.prototype
  p.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', ''); this.querySelector('button')?.focus() }
  p.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
})
afterEach(cleanup)

/** El contraste no se puede medir en jsdom: lo revisa theme.test.ts. */
async function clean(el: Element) {
  const r = await axe.run(el, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } })
  expect(r.violations.map(v => `${v.id}: ${v.nodes.map(n => n.html).join(' ')}`)).toEqual([])
}

describe('accesibilidad de cada componente', () => {
  const cases = {
    botón: <><Button>Guardar</Button><Button busy>Guardando</Button><Button kind="danger" disabled>Borrar</Button></>,
    'campo sin error': <Field label="Nombre" hint="Como te dicen" />,
    'campo con error': <Field label="Nombre" error="Falta el nombre" />,
    'campo largo': <Field label="Comentario" multiline />,
    tarjeta: <><Card title="Hoy"><p>Dos capítulos</p></Card><Card><p>Sin título</p></Card></>,
    aviso: <>{(['info', 'warning', 'error', 'success'] as const).map(t => <Notice key={t} tone={t}>Mensaje</Notice>)}</>,
    diálogo: <Dialog open title="¿Borrar?" onClose={() => {}} actions={<Button>Borrar</Button>}><p>No se puede recuperar.</p></Dialog>,
    navegación: <NavBar />,
    'lugar pendiente': <Soon title="Hoy" items={['Algo']}>Aquí va:</Soon>,
  }
  for (const [name, el] of Object.entries(cases)) it(name, async () => { await clean(render(el).container) })
  it('todos juntos en la misma página', async () => { await clean(render(<Gallery />).container) })
})

describe('botón', () => {
  it('ocupado no repite la acción y conserva el foco', async () => {
    const go = vi.fn(), user = userEvent.setup()
    const { rerender } = render(<Button onClick={go}>Guardar</Button>)
    await user.click(screen.getByRole('button')); rerender(<Button busy onClick={go}>Guardar</Button>)
    await user.click(screen.getByRole('button'))
    expect(go).toHaveBeenCalledTimes(1); expect(document.activeElement).toBe(screen.getByRole('button'))
  })
  it('ocupado tampoco reenvía un formulario', async () => {
    const send = vi.fn(e => e.preventDefault()), user = userEvent.setup()
    render(<form onSubmit={send}><Button type="submit" busy>Crear</Button></form>)
    await user.click(screen.getByRole('button')); expect(send).not.toHaveBeenCalled()
  })
})

describe('campo', () => {
  it('anuncia el error al aparecer y lo liga al campo', () => {
    const { rerender } = render(<Field label="Nombre" hint="Como te dicen" />)
    const input = screen.getByLabelText('Nombre'), live = screen.getByRole('alert')
    expect(input.getAttribute('aria-invalid')).toBeNull(); expect(live.textContent).toBe('')
    rerender(<Field label="Nombre" hint="Como te dicen" error="Falta el nombre" />)
    expect(screen.getByRole('alert')).toBe(live) // el mismo elemento cambia, y por eso el lector lo lee
    expect(live.textContent).toBe('Falta el nombre'); expect(input.getAttribute('aria-invalid')).toBe('true')
    const said = input.getAttribute('aria-describedby')!.split(' ').map(id => document.getElementById(id)!.textContent)
    expect(said).toEqual(['Falta el nombre', 'Como te dicen'])
  })
})

describe('diálogo', () => {
  function Page({ remove = false }) {
    const [open, setOpen] = useState(false), [gone, setGone] = useState(false)
    return <>{!gone && <button onClick={() => setOpen(true)}>Abrir</button>}
      <Dialog open={open} title="¿Seguro?" onClose={() => setOpen(false)} actions={<Button onClick={() => { setOpen(false); if (remove) setGone(true) }}>Cerrar</Button>}><p>Texto</p></Dialog></>
  }
  it('regresa el foco a donde estaba al cerrarse', async () => {
    const user = userEvent.setup(); render(<Page />)
    await user.click(screen.getByText('Abrir'))
    const d = screen.getByRole('dialog', { name: '¿Seguro?' }); expect(d.contains(document.activeElement)).toBe(true)
    await user.click(screen.getByText('Cerrar'))
    expect(screen.queryByRole('dialog')).toBeNull(); expect(document.activeElement).toBe(screen.getByText('Abrir'))
  })
  it('se cierra con Escape y también regresa el foco', async () => {
    const user = userEvent.setup(); render(<Page />)
    await user.click(screen.getByText('Abrir'))
    const { fireEvent } = await import('@testing-library/react')
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('dialog')).toBeNull(); expect(document.activeElement).toBe(screen.getByText('Abrir'))
  })
  it('no falla si lo que abrió el diálogo ya no existe', async () => {
    const user = userEvent.setup(); render(<Page remove />)
    await user.click(screen.getByText('Abrir')); await user.click(screen.getByText('Cerrar'))
    expect(screen.queryByText('Abrir')).toBeNull()
  })
})

describe('navegación', () => {
  it('tiene los cuatro lugares y marca dónde estás, también en páginas internas', () => {
    for (const [at, here] of [['/', 'Hoy'], ['/clubes', 'Mis clubes'], ['/clubes/uno/libro', 'Mis clubes'], ['/cuenta', 'Cuenta'], ['/leer', undefined]] as const) {
      path = at; const { unmount } = render(<NavBar />)
      expect(screen.getAllByRole('link').map(a => a.textContent)).toEqual(['Hoy', 'Mis clubes', 'Estadísticas', 'Cuenta'])
      expect(screen.queryByRole('link', { current: 'page' })?.textContent).toBe(here); unmount()
    }
    path = '/'
  })
  it('cada lugar tiene su página', async () => {
    const { existsSync } = await import('node:fs')
    for (const p of PLACES) expect(existsSync(`app${p.href === '/' ? '' : p.href}/page.tsx`), p.href).toBe(true)
  })
})
