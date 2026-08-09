import type { MetadataRoute } from "next";

import { env } from "@/lib/env";

/**
 * Crawl rules.
 *
 * Only the marketing homepage is public. Every learning route is disallowed here
 * AND sets `robots: noindex` in its own metadata — belt and braces, because a
 * learner's progress, attempts, and reflections must never reach a search index.
 *
 * `/launch` is disallowed because its URLs carry a one-time token in the query
 * string; there is nothing there for a crawler and every reason to keep it out.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/labs", "/progress", "/finance-brain", "/launch", "/api/"],
    },
    sitemap: `${env.appUrl}/sitemap.xml`,
  };
}
