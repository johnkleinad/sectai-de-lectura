import type { NextConfig } from 'next'

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // AGENTS.md se escribe a mano: sin esto, `next dev` le agrega texto por su cuenta.
  agentRules: false,
  experimental: { agentUpgrade: false },
}
export default config
