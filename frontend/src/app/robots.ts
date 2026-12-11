import type { MetadataRoute } from "next";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

/** The public page and the price board may be indexed. Signed-in screens and pack links may not. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/market-board"],
      disallow: ["/share/", "/dashboard", "/field", "/intake", "/lots", "/farmers", "/planting", "/admin", "/settings", "/login"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
