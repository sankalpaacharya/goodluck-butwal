import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { parseEnv } from "node:util";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const app = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
let registry;
try {
  const names = [".env", ".env.local", ...["production", "development", "test"].flatMap((mode) => [`.env.${mode}`, `.env.${mode}.local`])];
  for (const directory of [app, resolve(app, "../..")]) {
    for (const name of names) {
      let contents;
      try { contents = await readFile(join(directory, name), "utf8"); }
      catch (error) { if (error.code === "ENOENT") continue; throw error; }
      if (Object.keys(parseEnv(contents)).some((key) => !key.startsWith("NEXT_PUBLIC_") && key !== "BETTER_AUTH_URL")) {
        throw new Error("Move private dotenv files outside the app and set GOODLUCK_BUILD_ENV_FILE; OpenNext embeds dotenv files in its artifact");
      }
    }
  }
  const env = { ...process.env };
  if (env.GOODLUCK_BUILD_ENV_FILE) {
    const contents = await readFile(env.GOODLUCK_BUILD_ENV_FILE, "utf8");
    const input = env.GOODLUCK_BUILD_ENV_FILE.endsWith(".json") ? JSON.parse(contents) : parseEnv(contents);
    for (const name of ["BETTER_AUTH_SECRET", "BETTER_AUTH_URL", "NEXT_PUBLIC_SITE_URL", "RESEND_API_KEY", "RESEND_FROM_EMAIL", "TURNSTILE_SECRET_KEY", "NEXT_PUBLIC_TURNSTILE_SITE_KEY", "IP_HASH_SALT", "NEXT_PUBLIC_GTM_ID"]) {
      if (input[name]) env[name] = input[name];
    }
  }
  registry = await mkdtemp(join(tmpdir(), "goodluck-build-"));
  env.WRANGLER_REGISTRY_PATH = registry;
  env.CLOUDFLARE_DEV_REGISTRY_PATH = registry;
  const cli = resolve(dirname(require.resolve("@opennextjs/cloudflare")), "../cli/index.js");
  const child = spawn(process.execPath, [cli, "build"], { cwd: app, env, stdio: "inherit" });
  process.exitCode = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code) => resolve(code ?? 1));
  });
} catch (error) {
  console.error(JSON.stringify({ cloudflareBuildFailed: true, errorType: error.name, errorCode: error.code ?? null,
    ...(error.message.startsWith("Move private dotenv") ? { action: error.message } : {}) }));
  process.exitCode = 1;
} finally {
  if (registry) await rm(registry, { recursive: true, force: true });
}
