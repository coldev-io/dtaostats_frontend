/**
 * A normal Next.js app: `npm run dev` or `npm run build && npm start`.
 * `npm run export` instead writes a plain static site into dist/ (figures as of build time).
 */
const staticExport = process.env.STATIC_EXPORT === "1";

const nextConfig = {
  ...(staticExport ? { output: "export", distDir: "dist" } : {}),
  images: { unoptimized: true },
  reactStrictMode: true,
};

export default nextConfig;
