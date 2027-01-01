import type { NextConfig } from 'next';
const config: NextConfig = {
  reactStrictMode: false, // one WebGL renderer and one clock; double-mounting would build the world twice
  devIndicators: false,
  async headers() {
    return [
      {
        source: '/models/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }],
      },
    ];
  },
};
export default config;
