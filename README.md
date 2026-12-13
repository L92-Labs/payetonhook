# Payetonhook

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![CI](https://github.com/L92-Labs/payetonhook/actions/workflows/ci.yml/badge.svg)](https://github.com/L92-Labs/payetonhook/actions/workflows/ci.yml)

Self-hostable webhook relay and testing platform with durable ingestion, fan-out delivery, retry semantics, replay, and a local development tunnel.

**Live:** dashboard at <https://payetonhook.l92-labs.com>, API at <https://api.payetonhook.l92-labs.com>.

![Payetonhook dashboard and webhook delivery controls](docs/images/payetonhook-home.png)

## Check the hosted Worker

```sh
curl -fsS https://api.payetonhook.l92-labs.com/
```

The response identifies `payetonhook-worker` and reports `ok: true`.

## Workspace

- `apps/worker`: Cloudflare Worker (receiver, queue consumer, workflow logic, API).
- `apps/dashboard`: React dashboard for event and dead-letter visibility.
- `apps/cli`: local tunnel CLI (`relay login`, `relay tunnel`).
- `packages/shared`: shared contracts and utility types.

## Quick start

Use Node.js 24 to match CI and deployment builds.

```bash
npm ci
npm run typecheck
npm test
npm run build
```

To work on the dashboard, start Vite from the repository root and open
the local URL it prints. This starts the frontend only.

```bash
npm run dev --workspace apps/dashboard
```

### Local sample inbox (`/demo`)

Open `/demo` in the dashboard (for example `http://localhost:5173/demo` when running Vite locally) to explore a self-contained sample webhook inbox without signing in.

- Runs entirely in browser memory with synthetic fixtures (`*.example.invalid` targets)
- Inspect sample POST payloads, GET URL params, headers, and delivery attempt histories
- Simulate replay locally (`200 OK` or `503` failure) and reset demo state at any time
- Open `/demo#/events/evt_sample_02` to inspect a specific sample. Browser Back and Forward follow event links, even when a filter previously hid the event.
- Makes zero network requests and touches no credentials or production data

## Deploy and test

### Worker

```bash
cd apps/worker
npx wrangler d1 migrations apply payetonhook --remote
npx wrangler deploy
```

### Dashboard

Set `VITE_API_BASE` to your Worker URL when building:

```bash
cd apps/dashboard
VITE_API_BASE="https://api.payetonhook.l92-labs.com" npm run build
npm run deploy
```

### Local tunnel

Run a local receiver and authenticate the CLI once:

```bash
relay login --worker-url https://api.payetonhook.l92-labs.com
```

Then start tunneling:

```bash
relay tunnel --to http://localhost:3000/webhook
```

`relay tunnel` now logs each forwarded request by default.

#### CLI auth and config resolution

- `relay login` uses device-style browser auth and stores config/token in `~/.payetonhook/config.json`.
- Resolution order for `worker-url`: CLI flag -> `PAYETONHOOK_WORKER_URL` -> saved config -> built-in default.
- Resolution order for `project`: CLI flag -> `PAYETONHOOK_PROJECT` -> saved config.
- If project is not provided and multiple projects are available, CLI prompts you to select one interactively.
- Alternative non-login auth for tunnel command:
  - `--api-key` or `PAYETONHOOK_API_KEY`
  - `--tunnel-token` or `PAYETONHOOK_TUNNEL_TOKEN`

## Database migration readiness

The project includes storage abstraction and cutover guidance:

- `apps/worker/src/lib/db.ts`
- `apps/worker/src/lib/migration.ts`
- `docs/cutover-runbook.md`

## CI/CD

- CI workflow: `.github/workflows/ci.yml` (typecheck, tests, build)
- Auto worker deploy on `main` changes: `.github/workflows/deploy-worker.yml`
- Auto dashboard deploy on `main` changes: `.github/workflows/deploy-dashboard.yml`

## Releases

After CI passes on main, maintainers can push a stable version tag such as `v1.2.3` to publish [release notes and source archives](https://github.com/L92-Labs/payetonhook/releases).
