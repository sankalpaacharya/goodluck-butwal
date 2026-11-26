import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const app = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const account = "7877c8475bde5e0ffbcbac50140677d3";
let registry;
try {
  const config = JSON.parse(await readFile(join(app, "wrangler.jsonc"), "utf8"));
  if (config.account_id !== account || config.name !== "goodluck") throw new Error("Unexpected deployment target");
  for (const name of ["CLOUDFLARE_ACCOUNT_ID", "CF_ACCOUNT_ID"]) {
    if (process.env[name] && process.env[name] !== account) throw new Error("Conflicting deployment account");
  }
  const args = process.argv.slice(2);
  if (args.length !== 2 || args[0] !== "--secrets-file") throw new Error("Only --secrets-file is accepted; the deployment target is fixed");
  const secretIndex = args.indexOf("--secrets-file");
  if (secretIndex < 0 || !args[secretIndex + 1]) throw new Error("A filtered private --secrets-file JSON path is required");
  const secrets = JSON.parse(await readFile(args[secretIndex + 1], "utf8"));
  const required = ["BETTER_AUTH_SECRET", "BETTER_AUTH_URL", "NEXT_PUBLIC_SITE_URL", "RESEND_API_KEY", "RESEND_FROM_EMAIL", "TURNSTILE_SECRET_KEY", "NEXT_PUBLIC_TURNSTILE_SITE_KEY", "IP_HASH_SALT"];
  if (required.some((name) => typeof secrets[name] !== "string" || !secrets[name])
    || Object.keys(secrets).some((name) => ![...required, "NEXT_PUBLIC_GTM_ID"].includes(name))) throw new Error("Runtime secrets are incomplete or contain source-service credentials");
  registry = await mkdtemp(join(tmpdir(), "goodluck-deploy-"));
  const cli = resolve(dirname(require.resolve("@opennextjs/cloudflare")), "../cli/index.js");
  const child = spawn(process.execPath, [cli, "deploy", ...args], {
    cwd: app, stdio: "inherit",
    env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: account, CF_ACCOUNT_ID: account,
      WRANGLER_REGISTRY_PATH: registry, CLOUDFLARE_DEV_REGISTRY_PATH: registry },
  });
  process.exitCode = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code) => resolve(code ?? 1));
  });
} catch (error) {
  console.error(JSON.stringify({ cloudflareDeploymentFailed: true, errorType: error.name, errorCode: error.code ?? null }));
  process.exitCode = 1;
} finally {
  if (registry) await rm(registry, { recursive: true, force: true });
}
