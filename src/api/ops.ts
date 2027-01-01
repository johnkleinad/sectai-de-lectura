import { bool, day, fields, int, list, moment, nullable, oneOf, optional, text, time, uuid, type Out } from './check'
import { ApiError } from './error'

const byId = fields({ id: uuid }), byClub = fields({ clubId: uuid })
const access = oneOf('open', 'invite')
const plan = { sessions: list(fields({ from: int, to: int })), meetings: list(fields({ date: day, upTo: int })) }
// Una página sin llenar viaja como null, para que la base diga en qué capítulo falta.
const pages = { starts: list(nullable(int)), last: nullable(int) }
const resolve = fields({ id: uuid, action: oneOf('remove', 'later', 'keep'), chapter: optional(int) })

/** Los argumentos de cada función `public.do_*`. Lo que no está aquí no se puede llamar. */
export const OPS = {
  register: fields({ name: text }),
  event: fields({ id: uuid, runId: uuid, kind: oneOf('start', 'pause', 'resume', 'confirm', 'end'), at: moment, typed: optional(bool) }),
  mark: fields({ id: uuid, bookId: uuid, chapter: int, runId: nullable(uuid), at: moment }),
  unmark: fields({ bookId: uuid, chapter: int, at: moment }),
  add_comment: fields({ bookId: uuid, chapter: int, body: text, visibility: oneOf('club', 'me') }),
  delete_comment: byId,
  report: fields({ id: uuid, reason: oneOf('spoiler', 'abuse', 'spam', 'other') }),
  /** `later` lo pasa a otro capítulo, así que necesita `chapter`. */
  resolve_report: (v: unknown, at: string) => {
    const a = resolve(v, at)
    if (a.action === 'later') int(a.chapter, 'chapter')
    return a
  },
  save_schedule: fields({ days: list(int), at: time, minutes: nullable(int), notify: bool, pausedUntil: nullable(day) }),
  save_edition: fields({ bookId: uuid, ...pages }),
  share_stats: fields({ clubId: uuid, on: bool }),
  add_wish: fields({ title: text, author: optional(text), note: optional(text) }),
  remove_wish: byId,
  support_wish: fields({ id: uuid, on: bool }),
  open_poll: fields({ clubId: uuid, wishIds: list(uuid) }),
  vote: fields({ clubId: uuid, ord: int }),
  close_poll: byClub,
  create_book: fields({ clubId: uuid, title: text, author: optional(text), labels: list(text), titles: list(text), ...pages, ...plan }),
  set_plan: fields({ clubId: uuid, ...plan }),
  finish_book: byClub,
  make_sheet: fields({ clubId: uuid, meeting: int }),
  save_questions: fields({ clubId: uuid, meeting: int, questions: list(text) }),
  create_club: fields({ name: text, description: optional(text), access }),
  edit_club: fields({ clubId: uuid, name: text, description: optional(text), access }),
  join_open: byClub,
  join_code: fields({ code: text }),
  new_code: byClub,
  leave: byClub,
  remove_member: fields({ clubId: uuid, accountId: text }),
  set_role: fields({ clubId: uuid, accountId: text, role: oneOf('organizer', 'member') }),
  spend_ai: fields({ clubId: uuid, kind: oneOf('index', 'sheet') }),
  save_push: fields({ endpoint: text, p256dh: text, auth: text }),
}
export type Op = keyof typeof OPS
export type Args<O extends Op> = Out<(typeof OPS)[O]>

export const isOp = (op: unknown): op is Op => typeof op === 'string' && Object.hasOwn(OPS, op)
/** Revisa operación y argumentos sin confiar en los tipos: también llegan desde la red. */
export function checkCall(op: unknown, args: unknown): { op: Op; args: object } {
  if (!isOp(op)) throw new ApiError('Operación desconocida', 400)
  return { op, args: OPS[op](args, '') }
}
