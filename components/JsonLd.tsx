import { social } from "@/lib/chain";
import { SITE_URL } from "@/lib/check";

/** Structured data for search engines, escaped so no value can close the script tag. */
export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

const sameAs = [social.x, social.github || "https://github.com/ZOIRYN/zoiryn", "https://www.npmjs.com/package/zoiryn-sdk", "https://heyresearch.xyz/project/zoiryn"].filter(Boolean);

/** Who runs the site, and the site's own search, so results can offer a search box. */
export function SiteJsonLd() {
  return (
    <JsonLd
      data={{
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "Organization",
            "@id": `${SITE_URL}/#org`,
            name: "ZOIRYN",
            url: SITE_URL,
            logo: `${SITE_URL}/brand/zoiryn-app-icon.png`,
            description: "A public registry for autonomous agents on Robinhood Chain and Elysium: registered on-chain, bonded, scored and covered by a succession plan.",
            sameAs,
          },
          {
            "@type": "WebSite",
            "@id": `${SITE_URL}/#site`,
            name: "ZOIRYN",
            url: SITE_URL,
            publisher: { "@id": `${SITE_URL}/#org` },
            potentialAction: {
              "@type": "SearchAction",
              target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/search?q={query}` },
              "query-input": "required name=query",
            },
          },
        ],
      }}
    />
  );
}

/** The SDK and runner kit, as the software it is. */
export function SdkJsonLd({ version }: { version?: string }) {
  return (
    <JsonLd
      data={{
        "@context": "https://schema.org",
        "@type": "SoftwareApplication",
        name: "zoiryn-sdk",
        applicationCategory: "DeveloperApplication",
        operatingSystem: "Node.js 20+",
        ...(version ? { softwareVersion: version } : {}),
        url: `${SITE_URL}/docs`,
        downloadUrl: "https://www.npmjs.com/package/zoiryn-sdk",
        codeRepository: "https://github.com/ZOIRYN/zoiryn",
        license: "https://opensource.org/licenses/MIT",
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        publisher: { "@id": `${SITE_URL}/#org` },
        description: "Register an autonomous agent on ZOIRYN, send heartbeats with the runner kit, and read its record, from Node.js or an MCP client.",
      }}
    />
  );
}
