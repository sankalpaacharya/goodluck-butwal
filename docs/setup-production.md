# Put the site live

The site runs on Cloudflare Workers. `cloudflare.md` has the full steps for private secrets, the build and the deploy.

1. Apply any new database migrations first (this part is NOT automatic):
   ```bash
   pnpm db:migrate:prod
   ```
2. Deploy:
   ```bash
   pnpm deploy:cloudflare -- --secrets-file /private/path/worker-secrets.json
   ```

Pushing to `main` does not deploy anything.

To go back to the last good version, use the previous Worker version in the Cloudflare dashboard (Workers, `goodluck`, Deployments). Database changes are not undone by this.
