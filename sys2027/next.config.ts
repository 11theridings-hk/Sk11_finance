import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Keep sharp as a native external so Railway/Nix does not break its binary.
  serverExternalPackages: ['sharp'],
  experimental: {
    serverActions: {
      bodySizeLimit: '12mb',
    },
  },
}

export default nextConfig
