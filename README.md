# Aurora

A private baby tracker for Matteo and family. Log care once and keep both parents up to date from an Android home-screen app or a browser.

## Features

- Sleep and breastfeeding timers; bottle and solid feeds; wet, dirty, and mixed diapers.
- Pumping, medicine, temperature, growth, baths, milestones, and notes.
- Shared timeline, editing/deletion, baby profile, and email invitations for the second parent.
- Passwordless email sign-in and Web Push notifications on other subscribed devices when care events change.
- Seven-day charts for sleep, feeds, diapers, and bottle volume.
- Italian/English, light/dark/system appearance, and an installable PWA.

## Architecture

```text
Browser / installed PWA (React + TypeScript + Vite)
  ├─ static files → Cloudflare Workers Static Assets (web/dist)
  └─ /api/*      → Cloudflare Worker (Rust → WebAssembly)
                      ├─ D1: family, users, sessions, events, subscriptions
                      ├─ Brevo: magic-link emails
                      └─ Web Push services: encrypted payloads + VAPID
```

UI and API share one origin; sessions use an HttpOnly cookie. No separate frontend host, application server, or cron is required. The timeline refreshes every 30 seconds while visible and on return to the app; it is not a live socket connection.

```text
src/                  Rust Worker API, validation, email, push, unit tests
migrations/           Ordered D1 SQL migrations
web/src/              UI, translations, service worker, frontend tests
web/public/           PWA icons
wrangler.toml         Worker build, assets, D1 binding, production vars
.dev.vars.example     Local settings template; copy to .dev.vars
.github/workflows/    Backend and frontend CI checks
```

## Local development

Prerequisites: Node.js 24 LTS with npm, Rust stable with Cargo/rustup, and a C/C++ toolchain for Cargo dependencies. Wrangler runs through npm; a Cloudflare login is needed for remote resources, not the local D1 emulator.

From the repository root:

```sh
rustup target add wasm32-unknown-unknown
rustup component add rustfmt clippy
cargo install worker-build --version 0.9.0 --locked
npm ci
npm --prefix web ci
cp .dev.vars.example .dev.vars
npm run build
npx wrangler d1 migrations apply baby-tracker --local
npm run dev
```

`npm ci` installs the root Wrangler/concurrently tools from the root lockfile; the frontend has its own lockfile and also uses `npm ci`. The initial frontend build creates `web/dist`, which Wrangler expects even when Vite is used for development.

- Open the Vite URL printed in the terminal (normally `http://localhost:5173`). `/api` is proxied to `http://localhost:8787`.
- Enter an email and use the development sign-in link shown in the UI. `DEV_MODE=1` returns the link instead of sending email. If the link opens Wrangler on port 8787, return to the Vite URL for hot reload (use `localhost` for both so the cookie is shared).
- The first successful login creates the family; invite another local email from Settings to test sharing.
- `npm run dev:api` runs Wrangler with explicit local overrides, including `DEV_MODE=1` and an empty VAPID public key. `npm run dev:web` runs Vite alone. Alternatively, `npx wrangler dev` serves the built PWA and reads `.dev.vars`.
- Use the built PWA via Wrangler or the HTTPS deployment to test service-worker/push behavior; the Vite development server does not register the production service worker by default.

Never expose a development server publicly with `DEV_MODE=1`: it bypasses email ownership verification.

### Checks and builds

```sh
npm run lint
npm test
npm run build
worker-build --release
```

`lint` runs `cargo fmt --check`, wasm-target Clippy with warnings denied, and frontend Biome checks. `test` runs Rust unit tests and frontend Vitest tests. `build` builds only the frontend. Wrangler's `[build]` hook runs `worker-build --release` for Worker development/deployment. CI checks both builds separately.

## Configuration

Local values go in the ignored `.dev.vars` file. Production non-secret values go in `[vars]` in `wrangler.toml`; credentials go in Wrangler secrets. Do not copy `.dev.vars` to production or commit real credentials.

| Name | Where | Purpose |
| --- | --- | --- |
| `DB` | D1 binding in `wrangler.toml` | Database named `baby-tracker`; replace its placeholder `database_id` before deploying. Not a string environment variable. |
| `DEV_MODE` | Var | Exactly `1` enables unsafe email-free development login. Use `"0"` in production (the checked-in default); `"false"` also disables it. |
| `MAIL_FROM` | Var | Brevo-verified sender, e.g. `Aurora <aurora@example.com>`. |
| `BREVO_API_KEY` | Secret | Brevo transactional-email API key; required outside development mode. |
| `VAPID_PUBLIC_KEY` | Var | URL-safe base64 public key exposed by `/api/config` to subscribe devices. Leave empty locally to disable push setup. |
| `VAPID_PRIVATE_KEY` | Secret | Matching URL-safe base64 private key used to sign Web Push requests. |
| `VAPID_SUBJECT` | Var | Contact URI, e.g. `mailto:owner@example.com`. |
| `ASSETS` | Static-assets binding | Configured by Wrangler to serve `web/dist`; no manual secret or variable needed. |

## Deployment

See **[docs/deploy.md](docs/deploy.md)** for first deployment, D1 migrations, Brevo, VAPID, a custom HTTPS domain, verification, and recovery. Once configured, `npm run deploy` builds the frontend and deploys assets plus the Worker; it **does not apply D1 migrations**. CI verifies changes but does not deploy them.

## Limits and expectations

- One baby and one family per deployment, enforced by the database. Designed for two parents; invitations are not capped at two members. Members share edit and invitation permissions; there are no admin roles or member-removal UI.
- The first verified email claims an empty deployment. Complete your own first login immediately, before sharing the URL.
- Data is online-only: the service worker caches the app shell, not API responses or an offline write queue. Failed writes are not saved for later.
- Starting a new timer closes the previous one for the family. If simultaneous edits fail, reload before retrying; the API can reject a concurrent update with HTTP 409.
- Android: open in Chrome, install/add to the home screen, then enable notifications in Aurora Settings. No Play Store installation is needed.
- iPhone/iPad: Web Push requires iOS/iPadOS 16.4+ and a home-screen web app; open from its icon before granting permission. Browser/OS support, notification permissions, focus modes, and battery policies affect delivery. HTTPS is required outside localhost.
- Push is best-effort, not an alarm or medical reminder. The device that made the change is excluded; other subscribed devices can receive event details on their lock screens. Disabling push does not stop timeline refreshes.
- Dates/charts use the viewing device's local time zone. Cloudflare and Brevo free-tier quotas apply; monitor usage and keep database backups before schema changes.
