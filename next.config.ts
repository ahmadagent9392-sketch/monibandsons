import type { NextConfig } from "next";

// Product images live in the public `product-images` bucket of the Supabase
// project, home page banners in `site-images`.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseHost = supabaseUrl ? new URL(supabaseUrl) : null;

const nextConfig: NextConfig = {
  /* config options here */
  images: {
    remotePatterns: supabaseHost
      ? [
          {
            protocol: supabaseHost.protocol === "http:" ? "http" : "https",
            hostname: supabaseHost.hostname,
            port: supabaseHost.port,
            pathname: "/storage/v1/object/public/product-images/**",
            search: "",
          },
          // Home page banners (008).
          {
            protocol: supabaseHost.protocol === "http:" ? "http" : "https",
            hostname: supabaseHost.hostname,
            port: supabaseHost.port,
            pathname: "/storage/v1/object/public/site-images/**",
            search: "",
          },
        ]
      : [],
  },
  // The payment-slip upload (011 D4) takes a file up to 5 MB; the default
  // server-action body limit is 1 MB. The extra covers the multipart overhead.
  experimental: {
    serverActions: { bodySizeLimit: "6mb" },
    // Dev-only checks for instant navigation (014 P6). Staff pages are signed-in and
    // rendered per request, so by default they flood the dev log with warnings that
    // cannot apply to them. Only pages that opt in with `export const instant` are checked.
    instantInsights: { validationLevel: "manual-warning" },
  },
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
