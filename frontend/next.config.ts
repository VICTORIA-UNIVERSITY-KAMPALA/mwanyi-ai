import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// The API (inlined at build, like the app's own api.ts) and the R2 bucket that takes photo uploads
// through signed URLs. Nothing else is fetched from the phone.
const API_ORIGIN = new URL(process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").origin;

/*
 * Content Security Policy without nonces (node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md).
 * 'unsafe-inline' scripts stay: Next writes its page data and the sign-in gate as inline scripts, and nonces
 * would make every page dynamic. Everything else is held to this site, the API and photo uploads.
 */
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  `connect-src 'self' ${API_ORIGIN} https://*.r2.cloudflarestorage.com`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CSP },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // the camera takes sample and plant photos, and the GPS walks plot boundaries; nothing else is asked for
  { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=(), payment=(), usb=()" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/(.*)", headers: SECURITY_HEADERS }];
  },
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
