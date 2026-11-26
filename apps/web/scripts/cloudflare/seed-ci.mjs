import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (process.env.CI !== "true") throw new Error("This synthetic seed is only for CI");
if (["DATABASE_URL", "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_API_KEY", "GOODLUCK_BUILD_ENV_FILE"].some((name) => process.env[name])) {
  throw new Error("CI seeding does not accept deployment or source database credentials");
}

const pages = [
  { slug: "about", blocks: { established: "Fixture", mission: "Fixture", vision: "Fixture", values: [], ethics: [], quote: { text: "Fixture", author: "Fixture" } } },
  { slug: "message-from-co-founders", blocks: { message_html: "<p>Fixture</p>", summary: "Fixture" } },
  { slug: "corporate-social-responsibility", blocks: { partners: [] } },
  { slug: "careers", blocks: { values: [], voices: [] } },
];
const quote = (value) => `'${value.replaceAll("'", "''")}'`;
const statements = pages.map(({ slug, blocks }) =>
  `INSERT INTO pages (id, slug, title, blocks, status, published_at) VALUES (${quote(`ci-page-${slug}`)}, ${quote(slug)}, 'Fixture', ${quote(JSON.stringify(blocks))}, 'published', '2026-01-02T03:04:05.678000Z') ON CONFLICT(slug) DO NOTHING;`,
);
for (const [slug, name] of [["australia", "Australia"], ["united-kingdom", "United Kingdom"]]) {
  statements.push(`INSERT INTO destinations (id, slug, name, overview_html, status, published_at) VALUES (${quote(`ci-destination-${slug}`)}, ${quote(slug)}, ${quote(name)}, 'Fixture', 'published', '2026-01-02T03:04:05.678000Z') ON CONFLICT(slug) DO NOTHING;`);
}
const services = [
  ["education-counselling", "education"],
  ["visa-guidance", "study_abroad"],
  ["migration-guidance", "migration"],
  ["ielts-coaching", "test_prep"],
];
for (const [sortOrder, [slug, category]] of services.entries()) {
  statements.push(`INSERT INTO services (id, slug, name, category, summary, sort_order, status, published_at) VALUES (${quote(`ci-service-${slug}`)}, ${quote(slug)}, ${quote(`Fixture ${slug}`)}, ${quote(category)}, 'Fixture', ${sortOrder}, 'published', '2026-01-02T03:04:05.678000Z') ON CONFLICT(slug) DO NOTHING;`);
}
const app = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const directory = await mkdtemp(join(tmpdir(), "goodluck-ci-seed-"));
try {
  const filename = join(directory, "pages.sql");
  await writeFile(filename, statements.join("\n"), { mode: 0o600 });
  execFileSync(process.execPath, [join(app, "node_modules/wrangler/bin/wrangler.js"), "d1", "execute", "DB", "--local", "--file", filename, "--yes"], {
    cwd: app, stdio: "inherit",
  });
} finally {
  await rm(directory, { recursive: true, force: true });
}
