import type { MetadataRoute } from "next";

import { env } from "@/lib/env";

/**
 * The sitemap contains exactly one entry.
 *
 * That is not an oversight: the homepage is the only public page. Learning routes
 * require a Ludwitt session and are deliberately excluded.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: `${env.appUrl}/`,
      changeFrequency: "monthly",
      priority: 1,
    },
  ];
}
