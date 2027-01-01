'use client'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import css from './Dialog.module.css'

interface Props { open: boolean; title: string; onClose: () => void; children: ReactNode; actions?: ReactNode }
/** Diálogo del navegador: atrapa el foco y se cierra con Escape. Al cerrarse, el foco vuelve a donde estaba. */
export function Dialog({ open, title, onClose, children, actions }: Props) {
  const ref = useRef<HTMLDialogElement>(null), id = useId()
  useEffect(() => {
    const d = ref.current
    if (!open || !d) return
    const before = document.activeElement as HTMLElement | null
    d.showModal()
    return () => { if (d.open) d.close(); if (before?.isConnected) before.focus() }
  }, [open])
  return (
    <dialog ref={ref} className={css.dialog} aria-labelledby={id}
      onCancel={e => { e.preventDefault(); onClose() }}
      onClick={e => { if (e.target === ref.current) onClose() }}>
      {open && <div className={css.body}>
        <h2 id={id}>{title}</h2>
        {children}
        {actions && <div className={css.actions}>{actions}</div>}
      </div>}
    </dialog>
  )
}
