import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, expect, test } from "vitest";

const config = JSON.parse(await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
let directory;
let worker;

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "goodluck-www-"));
  await mkdir(join(directory, ".open-next"));
  await writeFile(join(directory, ".open-next/worker.js"), `
    export class DOQueueHandler {}
    export class DOShardedTagCache {}
    export default { fetch: (request) => new Response(request.url) };
  `);
  const entry = join(directory, "worker.mjs");
  await copyFile(new URL(`../${config.main}`, import.meta.url), entry);
  worker = (await import(pathToFileURL(entry).href)).default;
});

afterAll(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
});

test("Cloudflare sends www requests to the Worker before serving assets", () => {
  const apex = config.routes.find((route) => route.pattern === "goodluck.services/*");
  expect(config.routes).toContainEqual({ pattern: "www.goodluck.services/*", zone_id: apex.zone_id });
  expect(config.assets.run_worker_first).toBe(true);
});

test.each(["/", "/about?x=1", "/brand/logo.png", "/media/a%2Fb?x=%2B&x=two+words", "//example.org/"])(
  "www redirects %s to the same path and query on the HTTPS apex",
  async (path) => {
    const res = await worker.fetch(new Request(`http://www.goodluck.services${path}`));
    expect(res.status).toBe(301);
    expect(res.headers.get("Location")).toBe(`https://goodluck.services${path}`);
  },
);

test("the apex reaches OpenNext", async () => {
  const request = new Request("https://goodluck.services/api/health");
  const res = await worker.fetch(request);
  expect(await res.text()).toBe(request.url);
});
