export type Id = string
export type Role = 'organizer' | 'member'
export interface Member { id: Id; name: string; role: Role }
/** title es null mientras no leas el capítulo: los títulos también cuentan la trama. */
export interface Chapter { ord: number; label: string; title: string | null }
export interface Session { ord: number; from: number; to: number }
export interface Meeting { ord: number; date: string; upTo: number }
/** starts[i] = página donde empieza el capítulo i+1; last = última página del texto. */
export interface Edition { starts: number[]; last: number; own: boolean }
/** days: 1 = lunes … 7 = domingo */
export interface Schedule { days: number[]; at: string; minutes: number; notify: boolean; pausedUntil: string | null }
/** runId: la lectura en curso al marcar. Sin lectura, el capítulo suma páginas pero no tiempo. */
export interface Mark { id: Id; bookId: Id; chapter: number; runId: Id | null; at: string; pages: number; undoneAt: string | null }
export type EventKind = 'start' | 'pause' | 'resume' | 'confirm' | 'end'
export interface RunEvent { id: Id; kind: EventKind; at: string; typed: boolean }
export interface Run { id: Id; closed: boolean; events: RunEvent[] }
export interface Comment { id: Id; accountId: Id; chapter: number; body: string; visibility: 'club' | 'me'; removed: boolean; createdAt: string }
export interface Waiting { chapter: number; n: number }
export interface Wish { id: Id; accountId: Id; title: string; author: string; note: string; support: Id[] }
export interface Poll { id: Id; state: 'open' | 'closed'; options: { ord: number; title: string; author: string; n: number }[]; mine: number | null }
export interface SheetItem { commentId: Id; accountId: Id; chapter: number; body: string }
export interface Sheet { meeting: number; items: SheetItem[]; questions: string[]; madeBy: 'code' | 'ai' }
export interface Book { id: Id; title: string; author: string }
export interface Report { commentId: Id; accountId: Id; chapter: number; body: string; reasons: string[] }
/** Un club, como lo puede ver esta persona. Lo oculto no viene: el servidor no lo manda. */
export interface ClubView {
  id: Id; name: string; description: string; access: 'open' | 'invite'
  code: string | null                                 // solo llega a quien organiza
  role: Role; shareStats: boolean; members: Member[]
  book: Book | null; chapters: Chapter[]; sessions: Session[]; meetings: Meeting[]; edition: Edition | null
  comments: Comment[]; waiting: Waiting[]
  progress: { accountId: Id; chapters: number }[]     // solo llega a quien organiza
  totals: { people: number; pages: number; chapters: number } | null   // null con menos de 3 lectores
  shared: { name: string; pages: number; chapters: number }[]
  wishes: Wish[]; poll: Poll | null; sheets: Sheet[]
  reports: Report[]                                   // solo llega a quien organiza
}
/** Respuesta de public.club_home(): todo lo de una persona, de todos sus clubes. */
export interface Home {
  now: string; me: { id: Id; name: string } | null
  schedule: Schedule | null                           // uno por persona, compartido entre sus libros
  marks: Mark[]; runs: Run[]; booksFinished: number   // solo lo suyo, también lo deshecho
  clubs: ClubView[]
  directory: { id: Id; name: string; description: string; members: number; book: string | null }[]
}
export const DEFAULT_SCHEDULE: Schedule = { days: [1, 3, 5], at: '21:00', minutes: 30, notify: false, pausedUntil: null }
