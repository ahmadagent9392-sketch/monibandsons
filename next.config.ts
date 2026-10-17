import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // The A4 invoice route reads the client's logo from disk (public/brand/logo.png);
  // files in public/ are not traced into the function bundle on their own.
  outputFileTracingIncludes: {
    "/admin/pos/invoices/\\[id\\]/pdf": ["./public/brand/**/*"],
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
