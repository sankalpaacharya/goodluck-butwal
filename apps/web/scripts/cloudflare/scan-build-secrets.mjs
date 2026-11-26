import { readFile, readdir, realpath, stat, writeFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { parseEnv } from "node:util";

try {
  const [envFile, artifactDirectory, privateReport, activeRuntimeFile] = process.argv.slice(2);
  if (!envFile || !artifactDirectory || !privateReport) throw new Error("Private dotenv, built artifact and private report paths are required");
  const original = parseEnv(await readFile(envFile, "utf8"));
  const active = activeRuntimeFile ? JSON.parse(await readFile(activeRuntimeFile, "utf8")) : {};
  if (typeof active !== "object" || !active || Array.isArray(active) || Object.values(active).some((value) => typeof value !== "string")) throw new Error("Active runtime settings must be a string-valued JSON object");
  const seen = new Set();
  const secrets = [...Object.entries(original), ...Object.entries(active)].filter(([name, value]) => {
    if (name.startsWith("NEXT_PUBLIC_") || name === "BETTER_AUTH_URL" || value.length < 8 || seen.has(value)) return false;
    seen.add(value);
    return true;
  });
  const matches = [];
  const artifactRoot = await realpath(artifactDirectory);
  const visited = new Set();
  let filesScanned = 0;
  async function scan(directory) {
    if (visited.has(directory)) return;
    visited.add(directory);
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = await realpath(resolve(directory, entry.name));
      if (path !== artifactRoot && !path.startsWith(`${artifactRoot}${sep}`)) throw new Error("Artifact link points outside the deployment");
      const metadata = entry.isSymbolicLink() ? await stat(path) : entry;
      if (metadata.isDirectory()) await scan(path);
      else if (metadata.isFile() && !visited.has(path)) {
        visited.add(path);
        const bytes = await readFile(path);
        filesScanned++;
        for (const [name, value] of secrets) {
          if (bytes.includes(Buffer.from(value)) || bytes.includes(Buffer.from(JSON.stringify(value).slice(1, -1)))) {
            matches.push({ name, path });
          }
        }
      }
    }
  }
  await scan(artifactRoot);
  await writeFile(privateReport, JSON.stringify({ filesScanned, checkedNames: secrets.map(([name]) => name), matches }, null, 2), { mode: 0o600 });
  console.log(JSON.stringify({ filesScanned, secretNamesChecked: secrets.length, secretMatches: matches.length }));
  if (matches.length) process.exitCode = 1;
} catch (error) {
  console.error(JSON.stringify({ secretScanFailed: true, errorType: error.name, errorCode: error.code ?? null }));
  process.exitCode = 1;
}
