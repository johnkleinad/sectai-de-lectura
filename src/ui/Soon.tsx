import { Card } from './Card'

/** Un lugar de la app que todavía no existe: dice qué va a haber ahí. */
export function Soon({ title, children, items }: { title: string; children: string; items: string[] }) {
  return (
    <>
      <h1>{title}</h1>
      <Card title="Todavía no está listo">
        <p>{children}</p>
        <ul>{items.map(i => <li key={i}>{i}</li>)}</ul>
      </Card>
    </>
  )
}
