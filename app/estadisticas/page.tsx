import type { Metadata } from 'next'
import { Soon } from '../../src/ui'

export const metadata: Metadata = { title: 'Estadísticas' }
export default function Page() {
  return (
    <Soon title="Estadísticas" items={['Páginas y capítulos por día, semana y mes', 'Los días que leíste', 'El tiempo aproximado de lectura', 'Los libros que terminaste']}>
      Aquí vas a ver lo que has leído:
    </Soon>
  )
}
