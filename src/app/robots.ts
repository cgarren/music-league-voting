import type { MetadataRoute } from "next";

// Deliberately allow crawling so search engines can fetch pages and observe
// the `noindex` meta tag and `X-Robots-Tag` header required for permanent removal.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
    },
  };
}
