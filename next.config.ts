import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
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
