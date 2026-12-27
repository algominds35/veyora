import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Native and worker-based packages must load from node_modules at runtime.
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas", "sharp"],
  outputFileTracingIncludes: {
    "/api/projects/*/generate": ["./node_modules/pdfjs-dist/{standard_fonts,cmaps,wasm}/**/*", "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"],
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
