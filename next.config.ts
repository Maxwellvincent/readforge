import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["jsdom", "@mozilla/readability", "canvas", "pdf-parse", "pdfjs-dist", "@napi-rs/canvas"],
};

export default nextConfig;
