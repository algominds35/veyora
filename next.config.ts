import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Native and worker-based packages must load from node_modules at runtime.
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas", "sharp", "onnxruntime-web", "tesseract.js"],
  outputFileTracingIncludes: {
    "/api/projects/*/generate": ["./node_modules/pdfjs-dist/{standard_fonts,cmaps,wasm}/**/*", "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs", "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.{mjs,wasm}",
      "./node_modules/{tesseract.js/src,bmp-js,is-url,node-fetch,regenerator-runtime,wasm-feature-detect,whatwg-url,webidl-conversions,tr46,zlibjs}/**/*.{js,json}",
      "./node_modules/tesseract.js-core/{package.json,tesseract-core-*lstm.*}",
    ],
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
