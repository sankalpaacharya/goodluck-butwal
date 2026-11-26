import { afterAll, beforeAll, vi } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDatabase, type DatabaseBinding } from "@goodluck/db";
import { courses, destinations, institutions, mediaAssets, pages, partners, posts, services, teamMembers } from "@goodluck/db/schema";

const scope = vi.hoisted(() => {
  let binding: DatabaseBinding | undefined;
  return {
    set(next: DatabaseBinding) { binding = next; },
    get() {
      if (!binding) throw new Error("The disposable D1 fixture has not started");
      return binding;
    },
  };
});

vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: (options?: { async?: boolean }) => {
    const context = { env: { DB: scope.get() } };
    return options?.async ? Promise.resolve(context) : context;
  },
}));

vi.stubEnv("BETTER_AUTH_SECRET", "disposable-local-d1-fixture-secret");
vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
vi.stubEnv("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME", "fixture");

async function seed(binding: DatabaseBinding) {
  const database = createDatabase(binding);
  const publishedAt = new Date("2026-01-02T03:04:05.678Z");
  const [image] = await database.insert(mediaAssets).values({
    kind: "static", type: "image", staticPath: "/images/hero/meadow.webp", altText: "Fixture landscape",
  }).returning();
  const [destination] = await database.insert(destinations).values({
    slug: "australia", name: "Australia", status: "published", publishedAt,
  }).returning();
  const [institution] = await database.insert(institutions).values({
    slug: "alpha-institute", name: "Alpha Institute", country: "Australia", city: "Fixture City",
    destinationId: destination.id, logoId: image.id, status: "published", publishedAt,
  }).returning();
  await database.insert(courses).values({
    slug: "australia-nursing", name: "Australia nursing", institutionId: institution.id,
    destinationId: destination.id, country: "Australia", intakes: ["march"],
    tuitionFeeMin: "1000.00", tuitionFeeMax: "2000.00", tuitionCurrency: "AUD",
    status: "published", publishedAt,
  });
  await database.insert(services).values({
    slug: "education-counselling", name: "Education counselling", category: "education",
    status: "published", publishedAt,
  });
  await database.insert(posts).values({
    slug: "australia-application-guide", title: "Australia application guide", bannerImageId: image.id,
    status: "published", publishedAt,
  });
  await database.insert(teamMembers).values({
    slug: "fixture-adviser", fullName: "Fixture Adviser", photoId: image.id,
    qualifications: ["Fixture qualification"], expertise: ["Fixture subject"], status: "published", publishedAt,
  });
  await database.insert(partners).values({ name: "Fixture Partner", logoId: image.id, status: "published", publishedAt });
  const content = [
    { slug: "about", blocks: { established: "Fixture", mission: "Fixture", vision: "Fixture", values: [], ethics: [], quote: { text: "Fixture", author: "Fixture" } } },
    { slug: "message-from-co-founders", blocks: { message_html: "<p>Fixture</p>", summary: "Fixture" } },
    { slug: "corporate-social-responsibility", blocks: { partners: [{ name: "Youth For Good Nepal", line: "Fixture" }] } },
    { slug: "careers", blocks: { values: [], voices: [] } },
  ];
  for (const page of content) {
    await database.insert(pages).values({ ...page, title: "Fixture", status: "published", publishedAt });
  }
}

export function setupD1Fixture() {
  let directory: string | undefined;
  let dispose: (() => Promise<void>) | undefined;

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), "goodluck-d1-test-"));
    vi.stubEnv("WRANGLER_LOG_PATH", join(directory, "wrangler.log"));
    vi.stubEnv("WRANGLER_REGISTRY_PATH", join(directory, "registry"));
    vi.stubEnv("CLOUDFLARE_DEV_REGISTRY_PATH", join(directory, "registry"));
    const { getPlatformProxy } = await import("wrangler");
    const configPath = join(directory, "wrangler.jsonc");
    await writeFile(configPath, JSON.stringify({
      name: "goodluck-disposable-tests", compatibility_date: "2026-11-15",
      d1_databases: [{ binding: "DB", database_name: "fixture", database_id: "00000000-0000-0000-0000-000000000001" }],
    }));
    const platform = await getPlatformProxy<{ DB: DatabaseBinding }>({
      configPath, envFiles: [], persist: false, remoteBindings: false,
    });
    dispose = platform.dispose;
    scope.set(platform.env.DB);
    const migration = await readFile(new URL("../../../../packages/db/migrations-d1/0000_initial.sql", import.meta.url), "utf8");
    const statements = migration.split("--> statement-breakpoint").map((statement) => statement.trim()).filter(Boolean);
    await platform.env.DB.batch(statements.map((statement) => platform.env.DB.prepare(statement)));
    await seed(platform.env.DB);
  }, 30_000);

  afterAll(async () => {
    await dispose?.();
    if (directory) await rm(directory, { recursive: true, force: true });
    vi.unstubAllEnvs();
  });
}
