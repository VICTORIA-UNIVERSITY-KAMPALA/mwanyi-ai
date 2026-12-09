import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // cacheComponents and partialPrefetching are off: on Cloudflare Workers, Cache Components hang every
  // request (Next.js cannot run them on the Workers setTimeout). The app uses none of their APIs.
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
