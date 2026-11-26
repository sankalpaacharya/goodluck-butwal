import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseEnv } from "node:util";

try {
  const [inputFile, outputFile, ownedWidgetFile] = process.argv.slice(2);
  if (!inputFile || !outputFile) throw new Error("Private input dotenv and output JSON paths are required");
  const original = parseEnv(await readFile(inputFile, "utf8"));
  const required = [
    "BETTER_AUTH_SECRET", "BETTER_AUTH_URL", "NEXT_PUBLIC_SITE_URL",
    "RESEND_API_KEY", "RESEND_FROM_EMAIL", "TURNSTILE_SECRET_KEY",
    "NEXT_PUBLIC_TURNSTILE_SITE_KEY", "IP_HASH_SALT",
  ];
  const missing = required.filter((name) => !original[name]);
  if (missing.length) {
    console.error(JSON.stringify({ missing }));
    throw new Error("Required original environment is incomplete");
  }
  const origins = ["https://goodluck.services", "https://goodluck.grgbimal17.workers.dev"];
  if (!origins.includes(original.BETTER_AUTH_URL) || original.NEXT_PUBLIC_SITE_URL !== original.BETTER_AUTH_URL) {
    throw new Error("Deployment origins do not match an authorized Goodluck hostname");
  }
  const names = [...required, ...(original.NEXT_PUBLIC_GTM_ID ? ["NEXT_PUBLIC_GTM_ID"] : [])];
  const runtime = Object.fromEntries(names.map((name) => [name, original[name]]));
  if (ownedWidgetFile) {
    const widget = JSON.parse(await readFile(ownedWidgetFile, "utf8"));
    if (!widget.success || widget.result?.name !== "Goodluck Cloudflare migration"
      || JSON.stringify(widget.result.domains) !== JSON.stringify(["goodluck.services"])
      || widget.result.mode !== "managed" || typeof widget.result.sitekey !== "string" || !widget.result.sitekey
      || typeof widget.result.secret !== "string" || !widget.result.secret) throw new Error("Unexpected owned Goodluck widget");
    runtime.NEXT_PUBLIC_TURNSTILE_SITE_KEY = widget.result.sitekey;
    runtime.TURNSTILE_SECRET_KEY = widget.result.secret;
  }
  const target = resolve(outputFile);
  await mkdir(dirname(target), { recursive: true, mode: 0o700 });
  await writeFile(target, JSON.stringify(runtime), { mode: 0o600 });
  await chmod(target, 0o600);
  console.log(JSON.stringify({ runtimeNames: names, sourceServiceCredentialsExcluded: true, privateFileWritten: true }));
} catch (error) {
  console.error(JSON.stringify({ prepareEnvironmentFailed: true, errorType: error.name, errorCode: error.code ?? null }));
  process.exitCode = 1;
}
