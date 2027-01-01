import { useId, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import css from './Field.module.css'

interface Common { label: string; hint?: string; error?: string }
type Props = Common & (
  | ({ multiline?: false } & InputHTMLAttributes<HTMLInputElement>)
  | ({ multiline: true } & TextareaHTMLAttributes<HTMLTextAreaElement>))

/** Campo con etiqueta siempre visible. El error se lee al aparecer y cada vez que se entra al campo. */
export function Field({ label, hint, error, ...props }: Props) {
  const auto = useId(), id = props.id ?? auto, hintId = `${id}-ayuda`, errorId = `${id}-error`
  const shared = {
    id, className: css.input, 'aria-invalid': error ? true : undefined,
    'aria-describedby': [error && errorId, hint && hintId].filter(Boolean).join(' ') || undefined,
  }
  let control
  if (props.multiline) { const { multiline: _, ...rest } = props; control = <textarea rows={4} {...rest} {...shared} /> }
  else { const { multiline: _, ...rest } = props; control = <input {...rest} {...shared} /> }
  return (
    <div className={css.field}>
      <label htmlFor={id}>{label}</label>
      {hint && <p id={hintId} className={css.hint}>{hint}</p>}
      {control}
      <p id={errorId} className={css.error} role="alert">{error}</p>
    </div>
  )
}
