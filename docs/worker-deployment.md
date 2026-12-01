# Worker deployment without the dashboard editor

Wrangler is pinned as a development dependency. The app runtime and chemistry
calculations do not depend on it. Use Node 24 and npm ci.

Sign in once with the specific Worker-script permission:

```sh
npx wrangler login --scopes account:read user:read workers_scripts:write --use-keyring
```

Credentials are stored using Wrangler's encrypted/keychain option, not in this
repository. Do not copy tokens, PEM keys or secret values into config files.

For future updates, run:

```sh
npm run worker:check
npm run worker:deploy
```

The deploy command resolves the last successfully published app baseline,
runs the full QA suite (including both mobile browsers), and stops on failure.
Official Playwright browser runtimes must already be installed. A custom
PLAYWRIGHT_BROWSERS_PATH can select an existing installation.

Before upload it reads the active production version, checks runtime/date/flags
and binding types, and records its rollback ID in ignored
artifacts/worker-rollback.json. Split-traffic rollouts or unreviewed runtime or
resource-binding changes stop deployment. Existing dashboard text variables and
secrets are retained with keep_vars; routes and resource bindings are not
declared or recreated by this narrow configuration. Version preview URLs are
explicitly disabled so Wrangler cannot enable additional preview endpoints by
default; the normal production workers.dev address remains enabled. Strict mode rejects
conflicting remote configuration. Review new bindings before extending it.

The tested generated Worker is uploaded without bundling. Afterward the tool
checks /health and unauthenticated private-route protections. It does not log
in as a guest, add records, change invitations, rotate secrets or change spa-data.
GitHub Pages continues to use its separate gated workflow.

Rollback, if required, uses the recorded previous version through Cloudflare's
Deployments view or `wrangler versions deploy <VERSION_ID>@100 --config
worker/wrangler.jsonc`. Review the exact version first; never delete versions or
reset credentials as part of a code rollback.

References: [Wrangler commands](https://developers.cloudflare.com/workers/wrangler/commands/workers/),
[Wrangler sign-in](https://developers.cloudflare.com/workers/wrangler/commands/general/).
