/** @type {import('next').NextConfig} */
const nextConfig = {
  // short commit id for the client error beacon (Netlify sets COMMIT_REF at build time; "dev" locally)
  env: { NEXT_PUBLIC_BUILD_ID: (process.env.COMMIT_REF || "dev").slice(0, 8) },
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  // /contractors was an invented directory (removed); send old links to the contact page
  async redirects() {
    return [{ source: '/contractors', destination: '/contact', permanent: true }]
  },
}

export default nextConfig
