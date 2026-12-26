import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n.ts');

// React Refresh evalúa código en desarrollo; producción no lo necesita.
const scriptEval = process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : '';

// github.com redirige cada imagen al host que la sirve, y la CSP exige permitir ambos:
// /raw/ va a *.githubusercontent.com y /user-attachments/ al bucket de S3.
const githubImages = [
  'https://github.com',
  'https://*.githubusercontent.com',
  'https://github-production-user-asset-6210df.s3.amazonaws.com',
].join(' ');

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.supabase.co',
        pathname: '/storage/**',
      },
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: '*.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: 'img.youtube.com',
      },
      {
        protocol: 'https',
        hostname: 'i.ytimg.com',
      },
      {
        protocol: 'https',
        hostname: 'github.com',
      },
      {
        protocol: 'https',
        hostname: '*.githubusercontent.com',
      },
    ],
  },
  async redirects() {
    return [
      {
        source: '/card-game',
        destination: 'https://netrun.kodingvibes.com',
        permanent: true,
      },
      {
        source: '/card-game/:path*',
        destination: 'https://netrun.kodingvibes.com/:path*',
        permanent: true,
      },
      {
        source: '/:locale(es|en|de|fr|it|pt|ru|zh|ja)/card-game',
        destination: 'https://netrun.kodingvibes.com',
        permanent: true,
      },
      {
        source: '/:locale(es|en|de|fr|it|pt|ru|zh|ja)/card-game/:path*',
        destination: 'https://netrun.kodingvibes.com/:path*',
        permanent: true,
      },
    ]
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'on',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-XSS-Protection',
            value: '1; mode=block',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
          },
          {
            key: 'Content-Security-Policy',
            value: `default-src 'self'; script-src 'self'${scriptEval} 'unsafe-inline' https://vercel.live blob:; style-src 'self' 'unsafe-inline'; img-src 'self' https://*.supabase.co https://*.googleusercontent.com https://img.youtube.com https://i.ytimg.com ${githubImages} data: blob:; font-src 'self'; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://vercel.live; frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://late.kodingvibes.com; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://www.google.com; worker-src 'self' blob:; upgrade-insecure-requests;`,
          },
        ],
      },
    ]
  },
}

export default withNextIntl(nextConfig)
