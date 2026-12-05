import { expect, test } from "vitest";
import config from "../../next.config";

test("public pages allow the versioned Cloudflare analytics script", async () => {
  const rules = await config.headers!();
  const pages = rules.find((rule) => rule.source === "/:path*");
  const policy = pages?.headers.find((header) => header.key === "Content-Security-Policy")?.value;
  const directives = policy?.split("; ").map((directive) => directive.split(" "));
  const scripts = directives?.find(([name]) => name === "script-src");

  expect(scripts?.filter((source) => source.includes("cloudflareinsights.com"))).toEqual([
    "https://static.cloudflareinsights.com/beacon.min.js/",
  ]);
});
