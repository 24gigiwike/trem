# TREMP Render backend preparation

## What the repository currently does

`server.ts` runs Express, applies the versioned Neon schema migrations before listening, mounts the API under `/api`, and uses Vite middleware in development. In production it can serve `dist/` as a single-origin SPA. The Render Blueprint sets `SERVE_FRONTEND=false`, so Render runs the API only and the existing frontend host remains unchanged.

The browser currently uses relative `/api/...` requests. `VITE_API_BASE_URL` now allows the separately hosted frontend to call the Render API; when it is blank, the client retains same-origin behavior. `authAdapter` sends credentials and `X-Requested-With: TREMP-Client`. Production CORS allows only exact origins configured in `FRONTEND_URL`; credentials are enabled only for those origins. `FRONTEND_URL` accepts a comma-separated list of origins, with no paths or wildcards. Local Vite/Express origins remain allowed during development.

Production cookies remain `HttpOnly`, `Secure`, `SameSite=None`, and `Partitioned`; the API trusts Render's forwarded HTTPS headers. The browser request includes credentials. If the frontend and API use different top-level sites, verify cookie persistence in supported browsers after deployment; a custom API domain under the frontend's site can improve compatibility. The existing cookie-origin and `X-Requested-With` CSRF checks are retained, and the strict CORS allowlist prevents arbitrary browser origins from sending the custom-header requests.

## Render service

The root [`render.yaml`](../render.yaml) describes one Node web service named `tremp-api`, on the Free plan, with automatic deploys disabled. It creates no database or frontend service and contains no credentials.

- Build: `npm install --include=dev && npm run build:server`
- Start: `npm start` (runs `node dist/server.js`)
- Health check: `/api/neon/health` (returns success only after a Neon query succeeds)
- Listener: `0.0.0.0:$PORT`; Render supplies `PORT`. Local development retains port 3000.
- Runtime: Node `24.16.0`, pinned in [`.node-version`](../.node-version) to match the verified local runtime.

`build:server` bundles the TypeScript entry point with esbuild and copies SQL migration files next to the bundle. This lets the production process use Node directly rather than `tsx` or Vite development middleware. Startup applies pending migrations and fails closed if Neon is unavailable; the PostgreSQL pool logs only sanitized error names/codes, and readiness returns a generic 503 during Neon failures. HTTP error responses do not contain exception messages or stacks.

The frontend domain is not configured in this repository. Before deploying, enter its real origin in Render's `FRONTEND_URL` setting (for example `https://your-existing-frontend.example` is documentation-only, not a configured domain). Do not use the example literally.

## Environment variables

Set these in the Render service's Environment page. The Blueprint uses `sync: false` for credentials/origins so values are supplied privately in the dashboard.

Required backend values:

- `DATABASE_URL`: existing Neon PostgreSQL connection string. Use the existing application connection configuration; do not print or commit it.
- `NEON_REALTIME_URL`: existing Realtime URL.
- `NEON_REALTIME_SECRET`: server-only Realtime signing secret.
- `TREM_SESSION_SECRET`: stable server-side session hashing key, at least 32 characters.
- `TREM_WEBHOOK_SECRET`: stable server-side HMAC key, at least 32 characters.
- `FRONTEND_URL`: exact HTTPS frontend origin(s), comma-separated if there is more than one. Required at production startup.
- `NODE_ENV=production`, `SERVE_FRONTEND=false`, and `ALLOW_DEV_PASSWORD_RESET=false` are set by the Blueprint.
- `PORT` is assigned by Render; do not set a fixed port.

Optional backend values:

- `TREM_ADMIN_PASSCODE`: server-side administrator passcode if that sign-in path is used.
- `NGN_PER_USD_RATE`: optional indicative exchange rate; the application has a fallback.

Set these on the **existing frontend host**, not on Render's API service:

- `VITE_AUTH_ADAPTER=api`.
- `VITE_API_BASE_URL`: the Render API origin after the service has been created (for example `https://<actual-render-service>.onrender.com`). Leave blank only if frontend and API share an origin. This is public configuration, not a secret.
- `VITE_NEON_REALTIME_URL`: the public Realtime URL. The current Vite config also accepts `NEON_REALTIME_URL` as a fallback. Never expose `NEON_REALTIME_SECRET`, `DATABASE_URL`, or either `TREM_*_SECRET` through a `VITE_` variable.
- `VITE_NGN_PER_USD_RATE`: optional public display setting.

This checkout's ignored `.env.local` now contains two cryptographically generated local secrets because none were configured there. They are not committed. In Render, first check whether production session or webhook secrets already exist. Keep existing values: changing the session key invalidates active sessions, and changing the webhook key invalidates signatures made with the old key. If a value is not already configured, copy its locally generated value into the corresponding Render Environment entry. Do not paste either value into source, logs, or chat.

`.env.local` loading is optional and intended for local development; Render supplies environment variables directly and does not rely on that file. `.env.example` contains placeholders only.

## Free-plan and storage constraints

Render Free web services sleep after 15 minutes without inbound traffic and typically take about a minute to wake. They have an ephemeral filesystem: files are lost on restarts, deploys, and sleep. Render describes Free instances as suitable for previews/hobby use and not production applications; cold starts and monthly usage limits apply.

TREMP sessions are stored in Neon, not process memory. Production file uploads and local private-document reads return 503 until durable object storage is implemented. Local development upload behavior remains unchanged. This intentionally prevents property images, KYC documents, or title documents from being treated as durable on Render. Cloudflare R2 remains a separate future phase.

## Dashboard steps (not performed)

1. Check the Render workspace for an existing `tremp-api` service before creating the Blueprint, to avoid a duplicate.
2. Connect the existing repository and select the root `render.yaml`; review the single Free web service, disabled auto-deploy, build/start commands, and health check.
3. Add the required backend values above in Render's Environment settings. Use existing production secrets if present; never rotate them casually.
4. Create/deploy the backend only after confirming the service and environment settings. The frontend remains on its current host.
5. After Render assigns the backend URL, set `VITE_API_BASE_URL` and `VITE_AUTH_ADAPTER=api` on the existing frontend host, rebuild/redeploy that frontend there, and set Render's `FRONTEND_URL` to its actual origin.
6. Verify `https://<actual-render-service>.onrender.com/api/neon/health`, registration/login, and credentialed requests from the actual frontend domain. Verify browser cookies and private upload rejection before treating deployment as production-ready.

No Render service has been created or deployed by this preparation.
