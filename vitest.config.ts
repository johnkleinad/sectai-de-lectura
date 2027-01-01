import { defineConfig } from 'vitest/config'

// Un archivo a la vez: varios levantan la misma base local, y crearla dos veces al mismo tiempo falla.
export default defineConfig({ test: { fileParallelism: false } })
