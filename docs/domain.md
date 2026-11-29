# Domain (your web address)

The live address is `goodluck.services`. It is a Cloudflare route to the `goodluck` Worker. `cloudflare.md` (section "Domain and rollback") records the route and the DNS state.

To change the address, update the route in `apps/web/wrangler.jsonc` and deploy.

After the domain works, set `BETTER_AUTH_URL` and `NEXT_PUBLIC_SITE_URL` in the private `worker-secrets.json` to the real address (with `https://`) and redeploy. Until then, logins and links use the old address.
