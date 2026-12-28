/** @type {import('next').NextConfig} */
const nextConfig = {
  // the map never changes under the same name, so phones only download it once
  async headers() {
    return [{ source: '/assets/karta-1.json', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] }];
  },
};
export default nextConfig;
