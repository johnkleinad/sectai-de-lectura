import Link from 'next/link'
import { Card } from '../src/ui'

export default function NotFound() {
  return (
    <>
      <h1>No encontramos esta página</h1>
      <Card><p>El enlace puede estar incompleto o ya no existir. <Link href="/">Ir a Hoy</Link></p></Card>
    </>
  )
}
