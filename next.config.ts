import type { NextConfig } from 'next';
// WEB=1 makes plain files for GitHub Pages (tools/publish.ts). Otherwise this is the normal local server.
const web = process.env.WEB === '1';
const config: NextConfig = {
  reactStrictMode: false, // one WebGL renderer and one clock; double-mounting would build the world twice
  devIndicators: false,
  ...(web
    ? { output: 'export', distDir: '.web', basePath: process.env.NEXT_PUBLIC_ROOT || undefined }
    : {
        async headers() {
          return [
            {
              source: '/models/:path*',
              headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }],
            },
          ];
        },
      }),
};
export default config;
