# Cloudflare version: plan and decisions

Working notes for moving the app off GitHub-as-a-database onto Cloudflare.
Written so that work can pick up from here in a later session.

## Why

- I want to give a non-technical friend the same app. GitHub personal access
  tokens are a non-starter for them.
- Using a GitHub repo as a database was always a bit of a hack.

## Decisions so far

- **Separate calendars.** Each signed-in person sees only their own data.
- **Run side by side.** The current GitHub Pages app (`/index.html`, GitHub sync)
  stays untouched and working. The new app lives in `cf-app/` and deploys to
  Cloudflare Pages from the same repo (Pages "root directory" = `cf-app`).
- **Moving data:** export from the old app (cog button), then import into the new one.
  No migration script.
- **No build step, no dependencies** — same rules as the original app.

## Architecture

- **Hosting:** Cloudflare Pages, project root `cf-app/`.
  - `cf-app/index.html`: a copy of the main app with GitHub sync swapped out for the API below.
  - `cf-app/functions/api/...`: Pages Functions (Workers) on the same origin, so no CORS.
- **Login:** Cloudflare Access (Zero Trust) in front of the whole Pages site.
  - The allow-list of emails is managed in the Cloudflare dashboard. Login uses a one-time code sent by email.
  - Long session (e.g. 30 days) so friends rarely see the login screen.
  - Identity comes from the Access JWT (`Cf-Access-Jwt-Assertion`). Functions must
    **verify the JWT** against the team's certs, not just trust the email header.
- **Storage:** R2 bucket bound to the Pages project.
  - `users/<email>/data.json`: the same JSON shape the app already stores.
  - `users/<email>/history/<timestamp>.json`: a copy on every write. Keep the last N
    (around 50) as the undo replacement for git history.
  - Writes use R2 conditional puts (etag match) so two devices can't overwrite each other
    silently. This plays the role of the GitHub SHA check.
  - Not KV: it's eventually consistent (up to ~60s), which is bad for multi-device sync.
- **Calendar proxy:** move it to `functions/api/cal-proxy` on the same origin. The
  existing `cal-proxy` Worker keeps serving the GitHub Pages app.

## API (draft)

- `GET  /api/data` returns `{ data, etag }`. Returns an empty document for a new user.
- `PUT  /api/data` with `If-Match: <etag>` → 200 `{ etag }` | 412 conflict
- `GET  /api/history` lists the saved snapshots.
- `POST /api/history/<ts>/restore` restores a snapshot.
- `GET  /api/cal-proxy?url=...`
- `GET  /api/me` returns `{ email }`, so the UI can show who's signed in.

## Order of work

1. **Login spike first.** Deploy a near-empty `cf-app/` behind Access and check
   on an iPhone home-screen icon (standalone PWA) that login completes and the session
   carries back into the app. If that fails, fall back to an in-app password login:
   PBKDF2 hashing in the Worker, rate limiting, signed session cookie.
2. Storage API and R2.
3. Copy the app into `cf-app/index.html` and swap the sync layer for the API.
4. Same-origin calendar proxy.
5. Setup guide in the README: Pages project, R2 bucket + binding, Access app + policy.
6. Additional feature: TBD (see below).

## Cloudflare dashboard steps (I do these; Claude can't reach my account)

- Pages: connect the repo, set the root directory to `cf-app`, no build command.
- R2: create a bucket and bind it to the Pages project as `DATA`.
- Zero Trust → Access → Applications: self-hosted app on the Pages domain. Policy:
  allow these emails. Session duration: 30 days.
- Put the Access team domain and app AUD tag in the Pages env vars, for JWT verification.

## Open items

- Additional feature: to be described.
- Does `.pages.dev` + Access login work inside an iOS standalone PWA? (Step 1 answers this.)
- `cf-app/` will also be served by GitHub Pages as static files, where it won't work.
  That's harmless, but maybe add a note or a redirect.
