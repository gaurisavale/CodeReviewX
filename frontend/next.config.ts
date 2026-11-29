import type { NextConfig } from "next";

// STATIC_EXPORT=1 builds the static live demo (GitHub Pages): plain HTML/JS in out/,
// with analysis running in the browser. NEXT_PUBLIC_BASE_PATH is the sub-path it is served from.
const isExport = process.env.STATIC_EXPORT === "1";
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const nextConfig: NextConfig = isExport
  ? { output: "export", trailingSlash: true, basePath, images: { unoptimized: true } }
  : {};

export default nextConfig;
