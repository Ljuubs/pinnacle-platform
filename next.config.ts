import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Load the PDF libraries from node_modules instead of bundling them: they
  // read their own data files from disk at start-up, and a bundled copy looks
  // for those files where the host does not ship them (live site error,
  // 30 Nov 2026: fontkit's ".trie" data file missing).
  serverExternalPackages: ["@react-pdf/renderer", "fontkit"],
  // The PDF route reads its fonts and logo from disk; ship them with it.
  outputFileTracingIncludes: {
    "/team/report/[id]/pdf": ["./src/lib/report/assets/**/*", "./public/brand/**/*", "./public/report/**/*"],
  },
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
