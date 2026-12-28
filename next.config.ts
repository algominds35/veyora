import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Native and worker-based packages must load from node_modules at runtime.
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas", "sharp", "onnxruntime-web"],
  outputFileTracingIncludes: {
    "/api/projects/*/generate": ["./node_modules/pdfjs-dist/{standard_fonts,cmaps,wasm}/**/*", "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs", "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.{mjs,wasm}"],
  },
  async headers() {
    // Published showrooms may be embedded on customer sites; everything else may not.
    return ["/projects/:path*", "/projects"].map((source) => ({
      source,
      headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self'" }],
    }));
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
