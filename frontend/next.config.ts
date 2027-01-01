import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

const extraApiOrigins = (() => {
  const raw = process.env.NEXT_PUBLIC_API_URL;
  if (!raw) return isProd ? "" : " http://localhost:5000 http://127.0.0.1:5000";
  try {
    return ` ${new URL(raw).origin}`;
  } catch {
    return "";
  }
})();

const cspDirectives = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'" + (isProd ? "" : " 'unsafe-eval'"),
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  `img-src 'self' data: blob:${extraApiOrigins}`,
  `connect-src 'self'${extraApiOrigins}`,
  "media-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const devAllowedOrigins = (() => {
  if (isProd) return undefined;
  const hosts = new Set<string>();
  const addHost = (raw?: string) => {
    if (!raw) return;
    const trimmed = raw.trim();
    if (!trimmed) return;
    try {
      hosts.add(new URL(trimmed).hostname);
    } catch {
      if (!trimmed.includes('/') && !trimmed.includes(' ')) {
        hosts.add(trimmed);
      }
    }
  };
  addHost(process.env.NEXT_PUBLIC_APP_URL);
  for (const item of (process.env.ALLOWED_DEV_ORIGINS || '').split(',')) {
    addHost(item);
  }
  return hosts.size > 0 ? Array.from(hosts) : undefined;
})();

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: process.cwd(),
  reactCompiler: true,
  poweredByHeader: false,
  ...(devAllowedOrigins ? { allowedDevOrigins: devAllowedOrigins } : {}),
  images: {
    formats: ['image/webp'],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    minimumCacheTTL: 60 * 60 * 24 * 30,
    dangerouslyAllowSVG: false,
    contentDispositionType: 'attachment',
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
    remotePatterns: isProd
      ? [
          {
            protocol: 'https',
            hostname: '**.sidanastudios.com',
            pathname: '/**',
          },
        ]
      : [
          {
            protocol: 'http',
            hostname: 'localhost',
            pathname: '/**',
          },
          {
            protocol: 'http',
            hostname: '127.0.0.1',
            pathname: '/**',
          },
          {
            protocol: 'https',
            hostname: '**.sidanastudios.com',
            pathname: '/**',
          },
        ],
  },
  async rewrites() {
    // Opt-in same-origin API proxy for local Cloudflare Quick Tunnel testing (zero production impact).
    if (process.env.ENABLE_LOCAL_API_PROXY !== 'true') {
      return [];
    }
    const backendTarget = (process.env.BACKEND_PROXY_TARGET || 'http://127.0.0.1:5000').replace(/\/+$/, '');
    return [
      {
        source: '/api/:path*',
        destination: `${backendTarget}/api/:path*`,
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'Content-Security-Policy', value: cspDirectives },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
        ],
      },
      {
        source: '/(invite|dashboard|admin|access-photos)(.*)',
        headers: [
          { key: 'Cache-Control', value: 'private, no-store, no-cache, must-revalidate' },
          { key: 'Pragma', value: 'no-cache' },
        ],
      },
    ];
  },
};

export default nextConfig;
