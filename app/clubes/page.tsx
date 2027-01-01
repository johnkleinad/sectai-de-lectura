import type { Metadata } from 'next'
import { Soon } from '../../src/ui'

export const metadata: Metadata = { title: 'Mis clubes' }
export default function Page() {
  return (
    <Soon title="Mis clubes" items={['Crear tu club e invitar con un enlace', 'El libro y el plan de cada club', 'Los comentarios de los capítulos que ya leíste', 'La hoja para la reunión']}>
      Aquí vas a encontrar:
    </Soon>
  )
}
