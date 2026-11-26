# Goodluck on Cloudflare Workers

The repository targets Worker `goodluck` in the personal Goodluck Cloudflare account
(`7877c8475bde5e0ffbcbac50140677d3`). The app is deployed at
`https://goodluck.grgbimal17.workers.dev`, version
`900b5d25-6099-41b4-94ec-ef16215ce0ec` as the sole version at 100%.
Deployment `3097710a-18fa-4862-9d2e-acbf0464b0f2` uses the exact
`goodluck.services/*` route. Ordinary unforced apex homepage, admin login and
database health requests returned 200. Both page responses carried the live build
marker, and captured trace events identified this version.

Normal browser checks, without version overrides, passed on the homepage and
consultation page. Both attached React without hydration errors, and all 67 observed
media responses returned 200. The consultation widget issued a token, its public
key matched the active configuration, and no Turnstile error occurred. Forms,
site verification, email, authenticated login and uploads were not submitted.

This same immutable version had previously timed out on deployed pages. Recovery,
read-only comparisons and a disposable local queue transition test preceded the
reviewed retry. The original cause remains unproven, and the actual per-object
Durable Object version was not observed. The trace captured five successful live
version events but also reported a socket error; its owned tail was deleted.
Previous version `075a3e64-f4b2-4acf-b88f-701f05917490` and its original widget pair
remain available for recovery. Full migration remains incomplete because six adaptive
videos are unavailable after Stream rejects uploads.

Next.js 16.4.5 and matching eslint-config-next satisfy OpenNext 1.20.17's
[supported versions](https://opennext.js.org/cloudflare). Wrangler is pinned to 4.162.0.
Use Node 24 for the repository checks and the pinned pnpm version. The adapter itself
requires Node 22.12 or later.

## Resources and data

Wrangler pins the account and these dedicated resources:

- D1 `goodluck`, ID `5e6e6c2f-6b56-416a-9ba9-38da882a5036`, binding `DB`.
- Private R2 `goodluck-media`, binding `MEDIA`, for original files and delivery manifests.
- Private R2 `goodluck-cache`, binding `NEXT_INC_CACHE_R2_BUCKET`, for incremental cache.
- Stream binding `STREAM`, for adaptive video delivery and future video uploads.
- Images binding `IMAGES`, for responsive image transformations.
- Two cache Durable Object classes for revalidation and tag/path invalidation.

The fresh SQLite baseline is `packages/db/migrations-d1/0000_initial.sql`.
Historical PostgreSQL migrations remain as source history and must not be replayed on
D1. See the [migration plan](cloudflare-migration-plan.md) for preservation and rollback.
The source Vercel deployment, Neon database and Cloudinary assets remain intact.

The deployed D1 copy matches all 732 source rows across 33 tables and 469 columns,
with zero foreign-key violations. All 192 R2 originals passed byte and SHA256 checks.
The 186 image delivery manifests are verified. Two identities sharing identical image
bytes have separate original keys, so deleting one cannot remove the other's original.
The shared archive remains intact.

The production build generated 103 pages. Typecheck, lint, 16 schema tests and 475 app
tests passed. The newer version's final OpenNext artifact (2740 files) and Wrangler upload bundle
(3 files) contained zero matches for the ten distinct original and active private
values checked, including the replacement Turnstile secret.

The restored version `075a3e64-f4b2-4acf-b88f-701f05917490` previously passed 42 of 54 checks,
including pages, search, redirects, admin login, anonymous auth, database health, static
assets, image checksums, conditional requests, ranges and image transformations.
Those historical checks also passed on the apex when its hostname and TLS verification were preserved
and DNS resolution is directed to its authoritative Cloudflare address. Existing image
sizes, including 160, 240 and 840 pixels, pass after a bounded delivery-width correction.
The 12 failures are the original and adaptive routes for all six videos, each returning 404.
Production forms, email, authenticated login and uploads have not been submitted.
The previous workers.dev browser check passed all 39 homepage and 29 consultation
image responses observed during initial loads. Both pages attached React without
detected hydration errors. Its later ordinary-apex browser check passed 50 homepage
and 29 consultation image responses, but the original widget reported 110200.
Those are historical browser results. The current normal apex check loaded 38
homepage and 29 consultation media responses and verified replacement-widget token
presence, as described above. The original widget and pair remain intact for recovery.
Unrequested lazy images were not part of those browser checks.

Migration tools in `apps/web/scripts/cloudflare/` take private file paths, emit aggregate
results, and keep snapshots/manifests outside the repository. `export-source.mjs` uses
one read-only repeatable-read transaction. `verify-source-schema.mjs` checks production
drift. `rehearse-d1.mjs` checks a disposable local D1; `remote-d1.mjs` imports only an
empty dedicated destination or verifies identical existing rows. Imports preserve IDs,
auth hashes/tokens, exact money, JSON, UTC timestamps and foreign keys. Conflicting
existing data is refused. Never print private exports or raw provider error payloads.

## Environment

Keep the single original migration dotenv outside the repository in a private mode-0700
directory, with the file itself mode 0600. Preserve `BETTER_AUTH_SECRET` and `IP_HASH_SALT`; changing them invalidates existing
authentication or rate-limit state. Set `BETTER_AUTH_URL` and `NEXT_PUBLIC_SITE_URL` to
the deployment origin. Canonical URLs continue to use `https://goodluck.services`.

Prepare a separate private runtime JSON file before deployment:

```sh
node apps/web/scripts/cloudflare/prepare-worker-env.mjs \
  /private/path/source.env /private/path/worker-secrets.json \
  /private/path/owned-goodluck-widget.json
```

This copies only required auth, Resend and Turnstile settings, plus optional GTM.
The third file is the private API response for the newly owned Goodluck widget. It
replaces only the active Turnstile pair, preserving the original pair in `source.env`.
It excludes Neon, Cloudinary and unused cron credentials. Never pass the original
migration dotenv directly to a deployment command. No credential belongs in Wrangler
configuration, command arguments, source files or client bundles.

The original Turnstile widget rejected the actual apex with error `110200`. The authorized
replacement widget is named `Goodluck Cloudflare migration` in the same verified account,
with only `goodluck.services` allowed, managed mode and no pre-clearance. The original
widget and pair remain intact. Its replacement pair is active in version `900b`.
The preserved `075a` version uses its original pair.
Do not mix a version's baked public key with the other pair's private secret.
Public forms on workers.dev are outside the replacement widget's allowance.

## Build, preview and deploy

Check available/reclaimable memory first, with at least 2 GB available and healthy memory
pressure. Run one build, test or preview process at a time. Stop previews when finished.

```sh
pnpm install
pnpm typecheck
pnpm lint
pnpm test
GOODLUCK_BUILD_ENV_FILE=/private/path/worker-secrets.json pnpm build:cloudflare
pnpm preview:cloudflare
```

Local D1 is isolated from remote data. Apply `pnpm db:migrate:dev` for a fresh development
schema; use private migration tooling only when a copied production snapshot is required.
Tests use disposable synthetic fixtures and do not need production credentials. The Workers
build wrapper creates an isolated Wrangler development registry and passes required values
through the child process environment. It rejects private Next dotenv files because OpenNext
compiles their contents into its server artifact. Run `scan-build-secrets.mjs` against the exact
final `.open-next` artifact and original private dotenv before preview or deployment. Pass
the active runtime JSON as its fourth argument so replacement private values are checked too:

```sh
node apps/web/scripts/cloudflare/scan-build-secrets.mjs \
  /private/path/source.env apps/web/.open-next /private/path/scan.json \
  /private/path/worker-secrets.json
```

Repeat the scan for the final Wrangler upload directory, including source maps. Every
private-value match must be zero. Runtime values for preview belong in a private `.dev.vars`
file beside its Wrangler configuration, not in the built artifact.

After a complete build, original-secret bundle scan, local Workers verification and
source drift recheck, deploy from the repository root with the filtered private file. The
wrapper pins both account environment variables used by OpenNext cache provisioning,
refuses conflicting account settings, accepts only `--secrets-file`, and isolates its
Wrangler development registry:

```sh
pnpm deploy:cloudflare -- --secrets-file /private/path/worker-secrets.json
```

Use anonymous GET/HEAD checks for public pages, static assets, redirects, `/admin/login`,
`/api/auth/get-session`, `/api/health`, images, byte ranges and Stream HLS playback.
Health must report a working database. Do not submit production forms, send email,
create users or run production write smoke tests. A build alone does not verify login,
Turnstile, uploads, video encoding or remote bindings.

## Media, cache and operational limits

Public `/media/` delivery reads manifests from the private bucket. Images use the Images
binding; videos retain R2 originals and use Stream HLS/posters. Uploads require the existing
admin session and office permissions. No destination runtime Cloudinary dependency remains.

The approved Stream allowance is only its minimum 1,000 stored-minute block ($5/month),
plus $1 per 1,000 delivered minutes. Do not activate a larger block or another paid plan.
Images Free includes 5,000 unique transformations per month. The actual production binding currently rejects uploads with `ForbiddenError`; a read-only
production check reports `Stream not enabled`. No video has been accepted. This identifies
a provider access blocker and does not establish its billing cause. Adaptive playback and
future video uploads remain unavailable until that access works and all six copies pass. See [Stream pricing](https://developers.cloudflare.com/stream/pricing/)
and [Images pricing](https://developers.cloudflare.com/images/pricing/).

OpenNext's dedicated R2 cache and Durable Objects support revalidation without the optional
regional cache. See [OpenNext caching](https://opennext.js.org/cloudflare/caching).
No cron or backup export schedule is configured. D1 Time Travel retention depends on the
account plan; see [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/).
Abandoned multipart uploads and incomplete Stream ingestion need an operational cleanup
policy; no destructive cleanup is enabled by this migration.

## Domain and rollback

The user authorized connection of the exact `goodluck.services` apex. The exact-zone
route `goodluck.services/*` points to Worker `goodluck`, after a conflict check found
zero existing routes. The current verified route ID is `24c6bd755a924f948a7d0226ca227949` in zone
`5721f7c991788b4f19c3d82a7d80a3c7`. No DNS records were changed. The route intercepts
the proxied origin and preserves its original DNS record. It does not attach `www`
or change mail records. Auth and public-site origins are `https://goodluck.services`.

Direct queries to assigned nameservers `david.ns.cloudflare.com` and
`jen.ns.cloudflare.com` return `104.21.60.130` and `172.67.196.215`. After one authorized
public resolver cache purge each for A and NS, Cloudflare and Google HTTPS DNS queries
return those addresses and the assigned nameservers. The migration Mac's automatic
upstream resolver retained the old delegation and Vercel address. The user then explicitly
authorized setting only its Wi-Fi service to `1.1.1.1` and `1.0.0.1`. The original automatic
state is recorded privately, and the approved DNS settings remain in place. Ordinary
unforced DNS and HTTPS checks now reach Cloudflare and pass for the homepage, database
health, admin login, anonymous auth and images. No system cache flush or other interface
change occurred. This local fix does not establish universal visitor DNS convergence.

Before enabling destination writes, repeat the read-only source snapshot and reconcile
any drift. After destination writes begin, returning to the old services requires exporting
and reconciling those new writes. A blind rollback would lose destination-only changes.
