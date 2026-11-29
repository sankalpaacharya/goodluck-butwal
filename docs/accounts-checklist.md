# Accounts checklist

One row per service. If every row is filled, the site works.

| Service | You need | Where it goes |
|---|---|---|
| Cloudflare (hosting, database, files) | Account with the `goodluck` Worker, D1, R2, Images and Stream | Wrangler bindings, see `cloudflare.md` |
| Resend (email) | API key, verified sender address | `RESEND_API_KEY`, `RESEND_FROM_EMAIL` |
| Cloudflare (forms) | Turnstile site key + secret key | `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` |
| Google | Search Console ownership | `google_site_verification` row in Settings |
| Google | Tag Manager ID (optional) | `gtm_id` row in Settings, or `NEXT_PUBLIC_GTM_ID` |
| Domain | DNS records | `domain.md` |

Live values go in a private `worker-secrets.json` file, never in the repo. See `cloudflare.md`.

Site addresses (same value twice, your real address live):

- `BETTER_AUTH_URL` and `NEXT_PUBLIC_SITE_URL` — `http://localhost:3000` on your computer, `https://…` live.

Three values you make up yourself (random text, keep secret):

- `BETTER_AUTH_SECRET` — run `openssl rand -base64 32`
- `IP_HASH_SALT` — run `openssl rand -base64 32`
- Admin email + password — created in the admin under Users
