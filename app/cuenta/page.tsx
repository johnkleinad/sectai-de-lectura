import type { Metadata } from 'next'
import { Soon } from '../../src/ui'

export const metadata: Metadata = { title: 'Cuenta' }
export default function Page() {
  return (
    <Soon title="Cuenta" items={['Tu nombre y cómo cerrar sesión', 'Tus días y tu hora de lectura', 'Los avisos al teléfono', 'Tus datos y cómo borrarlos']}>
      Aquí vas a ajustar:
    </Soon>
  )
}
