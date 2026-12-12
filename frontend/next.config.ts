import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// The API (inlined at build, like the app's own api.ts) and the R2 bucket that takes photo uploads
// through signed URLs. Nothing else is fetched from the phone.
const API_ORIGIN = new URL(process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").origin;

// Google's sign-in: the pages of its check for robots, and the services it talks to. They are allowed
// only in a build that has Google send the codes, which is a build with a Firebase project set.
const GOOGLE_SIGN_IN = Boolean(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID);
const GOOGLE_PAGES = "https://www.gstatic.com https://www.google.com https://recaptcha.google.com";
// Firebase also loads a helper frame from the project's own sign-in address.
const FIREBASE_AUTH_DOMAIN = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ? `https://${process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN}` : "";
const GOOGLE_SERVICES =
  "https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firebaseinstallations.googleapis.com " +
  GOOGLE_PAGES;

/*
 * Content Security Policy without nonces (node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md).
 * 'unsafe-inline' scripts stay: Next writes its page data and the sign-in gate as inline scripts, and nonces
 * would make every page dynamic. Everything else is held to this site, the API and photo uploads, plus
 * Google's sign-in in a build that uses it.
 */
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}${GOOGLE_SIGN_IN ? ` ${GOOGLE_PAGES}` : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' blob: data:${GOOGLE_SIGN_IN ? " https://www.gstatic.com https://www.google.com" : ""}`,
  "font-src 'self'",
  `connect-src 'self' ${API_ORIGIN} https://*.r2.cloudflarestorage.com${GOOGLE_SIGN_IN ? ` ${GOOGLE_SERVICES}` : ""}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(GOOGLE_SIGN_IN ? [`frame-src 'self' ${GOOGLE_PAGES}${FIREBASE_AUTH_DOMAIN ? ` ${FIREBASE_AUTH_DOMAIN}` : ""}`] : []),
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
