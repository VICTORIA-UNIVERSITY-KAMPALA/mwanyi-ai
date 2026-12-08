import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Cache Components (and the partial prefetching built on them) are off: the Cloudflare adapter does not
  // support them yet, and with them on every page answered 500 on Workers. Nothing in the app uses "use cache".
  // Progress: https://github.com/opennextjs/opennextjs-cloudflare/pull/1318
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
