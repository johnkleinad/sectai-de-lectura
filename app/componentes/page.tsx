import { notFound } from 'next/navigation'
import { Gallery } from './Gallery'

/** Solo existe en desarrollo. */
export default function Page() {
  if (process.env.NODE_ENV === 'production') notFound()
  return <Gallery />
}
