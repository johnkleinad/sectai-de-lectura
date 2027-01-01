'use client'
import { useState } from 'react'
import { Button, Card, Dialog, Field, Notice } from '../../src/ui'

/** Muestra de los componentes básicos, para verlos en el teléfono antes de usarlos. */
export function Gallery() {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [name, setName] = useState('')
  const [tried, setTried] = useState(false)
  return (
    <>
      <h1>Componentes</h1>
      <Card title="Botones">
        <Button wide>Empezar a leer</Button>
        <Button kind="secondary" wide>Ver el plan</Button>
        <Button kind="quiet">Ahora no</Button>
        <Button kind="danger">Salir del club</Button>
        <Button busy={busy} onClick={() => { setBusy(true); setTimeout(() => setBusy(false), 2000) }}>{busy ? 'Guardando' : 'Guardar'}</Button>
      </Card>
      <Card title="Campos">
        <form noValidate onSubmit={e => { e.preventDefault(); setTried(true) }} style={{ display: 'grid', gap: 'var(--e4)' }}>
          <Field label="Nombre del club" hint="Así lo va a ver tu gente" value={name} onChange={e => setName(e.target.value)} error={tried && !name.trim() ? 'Falta el nombre' : undefined} />
          <Field label="Descripción" multiline />
          <Button type="submit">Crear club</Button>
        </form>
      </Card>
      <Card title="Avisos">
        <Notice>Tu próxima reunión es el 13 de febrero.</Notice>
        <Notice tone="warning">Estos capítulos van más allá de la próxima reunión. Cuidado con los spoilers.</Notice>
        <Notice tone="error">No se pudo guardar. Revisa tu conexión.</Notice>
        <Notice tone="success">Capítulo marcado.</Notice>
      </Card>
      <Card title="Diálogo">
        <Button kind="secondary" onClick={() => setOpen(true)}>Borrar comentario</Button>
      </Card>
      <Dialog open={open} title="¿Borrar este comentario?" onClose={() => setOpen(false)} actions={<>
        <Button kind="quiet" onClick={() => setOpen(false)}>Cancelar</Button>
        <Button kind="danger" onClick={() => setOpen(false)}>Borrar</Button>
      </>}>
        <p>Nadie más lo va a ver y no se puede recuperar.</p>
      </Dialog>
    </>
  )
}
