/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",          // static site for Vercel — no server, no live ML
  images: { unoptimized: true },
  reactStrictMode: true,
};
export default nextConfig;
