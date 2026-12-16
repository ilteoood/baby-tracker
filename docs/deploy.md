# Deploy Aurora on Cloudflare

One Worker serves the PWA and Rust API; D1 stores the data. Brevo sends login emails, and Web Push uses a VAPID key pair. No paid plan is required to start, but usage must stay within each service's quotas. A custom domain itself is not free.

Run commands from the repository root unless stated otherwise. Examples use `aurora.example.com`; substitute a hostname in a domain you own. Never paste secrets into Git or this guide.

## 1. Prepare accounts and tools

1. Create a Cloudflare account on the Workers Free plan. Add your domain as a Cloudflare zone and complete its nameserver setup. Use a dedicated hostname with no conflicting DNS record.
2. Create a [Brevo account](https://www.brevo.com/). Under transactional email settings, verify a sender address, authenticate its domain using the supplied DNS records, and create an API key with permission to send transactional emails. Complete any account activation Brevo requests. Set `MAIL_FROM` to this verified sender, not an arbitrary address.
3. Install Node.js 24 LTS/npm and Rust stable/rustup, plus your OS's native build tools. Then install repository tools:

```sh
rustup target add wasm32-unknown-unknown
rustup component add rustfmt clippy
cargo install worker-build --version 0.9.0 --locked
npm ci
npm --prefix web ci
npx wrangler login
npx wrangler whoami
```

The login command opens a browser. `whoami` should show the account where the Worker and D1 database will live. With multiple accounts, set the intended top-level `account_id` in `wrangler.toml`.

Root tools are installed with `npm ci` from the root lockfile; the frontend has `web/package-lock.json` and also uses `npm ci`. `worker-build` must be on `PATH` (usually `$HOME/.cargo/bin`).

## 2. Create and migrate D1

```sh
npx wrangler d1 create baby-tracker
```

Copy the returned database UUID into `wrangler.toml`, replacing `REPLACE_WITH_D1_DATABASE_ID`. Keep the existing binding, database name, and migrations directory:

```toml
[[d1_databases]]
binding = "DB"
database_name = "baby-tracker"
database_id = "YOUR_DATABASE_UUID"
migrations_dir = "migrations"
```

Apply all migration files to the local emulator and the remote database:

```sh
npx wrangler d1 migrations apply baby-tracker --local
npx wrangler d1 migrations apply baby-tracker --remote
npx wrangler d1 migrations list baby-tracker --remote
```

Confirm the remote operation when asked. Expected: migrations are applied successfully and the final command reports no pending migrations. Local data lives under `.wrangler/state`; it is separate from production and is not uploaded by a deployment. `0001_init.sql` creates the app tables; `0002_hardening.sql` adds the single-family constraint and email throttling; `0003_event_revision.sql` adds edit revisions and timer-closing triggers. Apply all three before running this Worker.

## 3. Generate keys and configure production vars

Generate a VAPID pair once:

```sh
npx --yes web-push generate-vapid-keys
```

The command prints `Public Key` and `Private Key` as URL-safe base64 strings; the backend accepts this format directly. Save the private key in a password manager. Do not generate a new pair on every deploy.

Replace the existing `[vars]` values in `wrangler.toml`:

```toml
[vars]
VAPID_PUBLIC_KEY = "PASTE_PUBLIC_KEY"
VAPID_SUBJECT = "mailto:owner@example.com"
MAIL_FROM = "Aurora <aurora@example.com>"
DEV_MODE = "0"
```

Use your real contact address and Brevo-verified sender. `DEV_MODE="0"` means false; only the exact string `"1"` enables development mode. Never deploy with `1`: it returns sign-in links to callers without verifying email ownership.

Add a Custom Domain as its own TOML table, outside `[vars]` (for example, at the end of the file):

```toml
[[routes]]
pattern = "aurora.example.com"
custom_domain = true
```

Do not include a scheme or `/*` in a Custom Domain pattern. Cloudflare creates the DNS record and certificate on deployment; the zone must be active in the same account. Alternatively, after deploying use **Workers & Pages → baby-tracker → Settings → Domains & Routes → Add → Custom Domain**; record the same domain in Wrangler to keep configuration reproducible. Aurora needs a Worker Custom Domain, not a Cloudflare Pages project.

HTTPS is required for service workers, installation, push, and secure session cookies outside localhost. Serve UI and `/api/*` on the same origin; no separate CORS or public API URL is configured. Pick the final hostname before enrolling devices: cookies and push subscriptions do not transfer between origins. The checked-in `workers_dev = true` also exposes a `workers.dev` URL; do not use that as a second family entry point. You may set it to `false` once the custom domain is configured.

## 4. Set secrets, build, and deploy

Store credentials remotely, not in `[vars]`:

```sh
npx wrangler secret put VAPID_PRIVATE_KEY
npx wrangler secret put BREVO_API_KEY
```

Paste the saved VAPID private key and Brevo API key at the respective hidden prompts. If Wrangler asks to create the not-yet-deployed Worker named `baby-tracker`, confirm. Expected: each secret uploads successfully. `npx wrangler secret list` lists names, never secret values. `.dev.vars` is for local development and is not uploaded by `wrangler deploy`.

Build and check before publishing:

```sh
npm --prefix web ci && npm --prefix web run build
cargo fmt --check
cargo clippy --locked --target wasm32-unknown-unknown -- -D warnings
cargo test --locked
npm --prefix web run lint
npm --prefix web test
npx wrangler deploy --dry-run
```

Expected: all checks pass; the frontend creates `web/dist` with the manifest and service worker. Wrangler's existing `[build] command = "worker-build --release"` builds the Rust Worker into `build/worker/shim.mjs` and its Wasm artifact. The dry run builds/bundles without publishing; it is not a test of remote credentials, D1 access, email, push, or free-plan CPU usage.

Publish:

```sh
npx wrangler deploy
```

Expected: Wrangler uploads the Worker plus `web/dist` and prints the deployment URL/domain. It rebuilds the Worker through the same hook. The existing assets configuration serves the PWA directly and runs the Worker first for `/api/*`; leave `ASSETS`, `run_worker_first`, and SPA handling intact. There is no separate `wrangler build` command required.

For subsequent deployments, `npm run deploy` is the shortcut for frontend build plus `wrangler deploy`. It does not install dependencies, run checks, or apply migrations; run the checks above before every deployment.

## 5. Verify and claim the family immediately

An empty database has no preconfigured owner: the first successfully verified email creates the only family. Do your own first login immediately, before sharing either deployment URL. For a strict bootstrap boundary, set top-level `workers_dev = false` before the first deployment and temporarily protect the custom hostname with Cloudflare Access while claiming the account; do not leave Access in front of the public app unless you also plan for the second parent/device login flow.

```sh
curl --fail-with-body https://aurora.example.com/api/health
curl --fail-with-body https://aurora.example.com/api/config
```

Expected: health returns `{"ok":true}`; config has `"devMode":false` and the public VAPID key you set. Health alone does **not** query app tables or validate email/push secrets.

1. Open `https://aurora.example.com` and request a magic link for your email. The email should arrive from the verified Brevo sender; inspect Brevo's transactional logs and spam folder if not.
2. Open the link in the browser you want signed in. Links expire after 15 minutes and work once; repeated email requests are subject to a 60-second cooldown. Do not forward them or paste them in logs. The session cookie stays in that browser/profile, not every browser on the device.
3. Complete the baby profile, then open Settings and invite the second parent's email. They follow their own email link and see the same family. After the family exists, unrelated, uninvited emails cannot sign in. There are no separate admin roles; invite only trusted caregivers.
4. Log a feed or diaper and confirm it persists after reload and appears on the other device. The visible timeline refreshes roughly every 30 seconds; returning to the app also refreshes it.
5. On Android Chrome, use **Install app** / **Add to Home screen**, open Aurora from its icon, sign in there if needed, and enable notifications under Aurora **Settings**. Grant the browser/OS permission when prompted. Repeat on each device that should receive push.
6. Log/change an event from the other device and confirm a notification arrives. Aurora excludes the originating device, so testing with only one browser is insufficient.

On iOS/iPadOS 16.4+, add Aurora to the home screen from Safari, launch that installed web app, then enable notifications from Settings. An ordinary browser tab on iOS is not enough. Push support and delivery depend on the browser, OS, permissions, focus/battery settings, and network. Private browsing may disable the required features. Notifications contain care details, so review lock-screen privacy settings. The app shell is cached, but data and writes still require connectivity.

## Updates and migrations

Review changes before deployment, then run:

```sh
npm ci
npm --prefix web ci
npm run lint
npm test
npm run build
npx wrangler deploy --dry-run
```

Before a schema change, export a backup (choose a unique filename each time and store it securely; it contains private family data):

```sh
npx wrangler d1 export baby-tracker --remote --output "$HOME/aurora-before-migration.sql"
npx wrangler d1 migrations apply baby-tracker --local
npx wrangler d1 migrations list baby-tracker --remote
npx wrangler d1 migrations apply baby-tracker --remote
npm run deploy
```

If there are no new migrations, `npm run deploy` is enough after checks. Existing versions keep serving while migrations run: schema changes should remain compatible with the previous Worker until deployment completes. Reload/reopen the installed app to pick up the new shell. Never delete/recreate the D1 database for a routine update.

## Logs, rollback, and rotation

```sh
npx wrangler tail
npx wrangler deployments list
npx wrangler rollback
```

`tail` streams live Worker logs; reproduce an error while it runs. The backend logs email/push delivery failures. Do not share logs containing personal data or sign-in URLs. If logs are unavailable, check the Cloudflare dashboard and account permissions.

`rollback` prompts before restoring the previous deployed Worker version. Use the deployment history to confirm which version you are restoring, then repeat health/login/event checks. A Worker rollback is **not** a D1 rollback and cannot undo a migration, deleted records, changed DNS, or external credentials. If the old code no longer supports the current schema, prefer a forward fix; database recovery requires a deliberate D1 restore/import plan and can lose newer writes. Keep exports off Git and restrict access to them.

To rotate the Brevo API key, create a replacement in Brevo, run `npx wrangler secret put BREVO_API_KEY`, verify email delivery, then revoke the old key. Updating a secret can create a new Worker deployment.

To rotate VAPID, generate a new pair, replace `VAPID_PUBLIC_KEY` in Wrangler, upload `VAPID_PRIVATE_KEY`, and redeploy. **Every enrolled device must disable and re-enable notifications** so its subscription uses the new key; existing subscriptions are tied to the old public key. Keep the pair stable otherwise. Changing the app hostname also requires fresh sign-in and push enrollment.

## Free-tier budget and troubleshooting

Cloudflare's published free allowances include 100,000 Worker requests/day and 10 ms CPU per invocation; D1 includes 5 million rows read/day, 100,000 rows written/day, and 5 GB total account storage. Static-asset delivery does not consume Worker requests when the Worker is not invoked. Limits and pricing can change: check [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), and [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) before going live. Brevo has a separate free daily sending quota; confirm it in your account.

This is sized for one family, not a public service. Monitor Workers invocation/CPU errors and D1 row usage in the dashboard. Push encryption uses Worker CPU and has not been benchmarked against the free allowance; a successful build is not proof every push fits. There is no automatic paid-plan upgrade or guaranteed delivery.

| Symptom | Check |
| --- | --- |
| Worker will not deploy | Replace D1/public-key placeholders; verify the account, domain zone, `worker-build` on PATH, frontend build, and Wrangler's reported bundle/startup limits. |
| `no such table` | Apply migrations to the correct database with `--remote` (or `--local` for local development). |
| Email fails / API returns 502 | `BREVO_API_KEY`, verified `MAIL_FROM`, Brevo activation/quota, transactional logs, and `wrangler tail`. |
| No email immediately after resending | Wait at least 60 seconds; also respect account/IP rate limits. |
| Development sign-in button in production | Stop sharing the app, set `DEV_MODE="0"`, redeploy, and review access. |
| Push disabled or failing | Real matching VAPID pair, `mailto:` subject, HTTPS, installed app/service worker, browser/OS permission, and testing from another device. Re-enable permission in browser settings if denied. |
| Health works but app fails | Health does not validate schema or credentials; test login, create an event, reload, and check logs. |

CLI/configuration references: [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/), [Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/), [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/). The commands here match this repository's `wrangler.toml` (`baby-tracker`, `DB`, `web/dist`, `worker-build --release`) and root/frontend npm scripts; real account/domain/email/push delivery still needs the checks above.
