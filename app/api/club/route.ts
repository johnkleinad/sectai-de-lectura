import { handleClub } from '../../../src/api/handler'
import { apiFor } from '../../../src/api/server'

export const GET = (req: Request) => handleClub(req, apiFor)
export const POST = (req: Request) => handleClub(req, apiFor)
