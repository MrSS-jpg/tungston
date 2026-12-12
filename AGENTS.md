# TUNGSTON — Engineering Context & Architecture Guide for Coding Agents

> **Always spelled `Tungston`** (never "Tungsten" in user-facing UI or copy).
> Production URL: `https://tungston.pages.dev`
> GitHub Repo: `https://github.com/MrSS-jpg/tungston` (branch `main` auto-deploys via Cloudflare Pages).

---

## 1. High-Level Overview

Tungston (**Element 74 // Heavy-Duty AI Foundry**) is a zero-dependency vanilla HTML/CSS/JS frontend paired with an edge Cloudflare Pages Worker (`_worker.js`) + Cloudflare D1 (`tungston-db`) + Cloudflare Workers AI (`AI` binding).

It unifies **4 primary views** inside a Brutalist responsive SPA ([index.html](index.html), [style.css](style.css), [script.js](script.js), [forgery.js](forgery.js)):
1. **Home (`#view-dashboard`)**: Instant Ask-AI prompt bar, voice input, quick actions, **3-station Launchpad** (`AI CHAT`, `HTML APP PLAYGROUND`, `FORGERY HTML GUI`), and Community App Showcase (`Built on Tungston`).
2. **Tungston AI (`#view-ai` / `/ai`, `/chat`)**: Multi-provider streaming chat with **JEV Auto-Router (`jev-auto`)**, Tavily Web Search (`auto`/`on`/`off`), URL context extractor, local `.pdf`/`.md`/`.txt`/image attachments, image generation (`/image` via Gemini), Groq Whisper speech-to-text, Web Speech voice output, BYOK overrides, `/share/:id` chat snapshots, and **bounded client-side ChatGPT/Claude/JSON/Text importer & exporter**.
3. **HTML App Playground (`#view-playground` / `/playground`, `/builder`)**: AI single-file HTML5 + Tailwind CDN builder (`BUILD` / `REFINE` / `AUTO-FIX` error recovery / 2-model **Arena Compare**), sandboxed live preview with `window.Tungston.save()` / `.load()` backed by D1 (`app_records`), **.HTML/.ZIP export**, **3-hour ephemeral drops (`/live/slot-01`..`slot-20`)**, and **permanent hosting (`/app/:id`)**.
4. **FORGERY GUI Editor (`#view-forgery` / `/forgery`)**: 100% client-side drag-and-drop visual HTML builder & theme studio ([forgery.js](forgery.js)). Supports dropping existing `.html` files, 4 starter templates (`saas`, `portfolio`, `holiday`, `blank`), **16 draggable/clickable HTML blocks**, inline `dblclick` editing, selection Quick Strip, two-tier Inspector (1-tap presets + full px/border/grid/CSS Pro drawer), Undo/Redo, **10 instant CSS themes** (`Original`, `Brutalism`, `Glassmorphism`, `Neumorphism`, `Minimal Swiss`, `Cyberpunk`, `Claymorphism`, `Editorial Serif`, `Bento Dark`, `Festive Xmas`), strict Design vs Live Preview sandbox isolation, and export/drop/publish.

Plus persistent **Mality** (`#mality-root`), a floating GPT-OSS 120B navigation assistant ([api/mality.mjs](api/mality.mjs)) capable of emitting `[[NAV:dashboard|ai|playground|forgery]]` and `[[OPEN:...]]` tokens, and a default-ON, 1-click toggleable **Christmas Festive Theme** (`data-christmas="on"`).

---

## 2. File Map

| Path | Role |
|---|---|
| [index.html](index.html) | Main SPA markup, pre-paint theme/tone/xmas cookie bootstrap (`tg_prefs`), Tailwind/KaTeX/Marked/Turnstile CDN scripts, 4 views, all modals |
| [style.css](style.css) | Complete Brutalist design system, responsive mobile rules (`390px` safe), emoji webfont variables (`Noto Color Emoji`), Forgery styles, and removable `CHRISTMAS FESTIVE THEME` block |
| [script.js](script.js) | Core SPA controller: auth/cookie sessions (`tg_session`, `tg_prefs`), AI chat streaming & markdown/KaTeX/sanitizer, Playground & `TUNGSTON_PREVIEW_SHIM`, Arena, Drop pool, Publish/Showcase, Sync, Share, bounded Chat Import/Export, Mality, Ctrl+K Palette, Admin Telemetry |
| [forgery.js](forgery.js) | Isolated visual HTML DOM designer, XSS-safe `DESIGN` vs `PREVIEW` isolation, 16 blocks, 10 themes, 4 templates, undo/redo, `.html`/`.zip` export |
| `ai.html`, `chat.html`, `playground.html`, `builder.html`, `forgery.html` | Lightweight `<meta http-equiv="refresh">` redirect shims to `/#ai`, `/#playground`, `/#forgery` |
| [worker.entry.mjs](worker.entry.mjs) | Cloudflare Pages Worker entry: injects runtime `env` + `request`, applies strict CSP & security headers (`withSecurityHeaders`), dispatches `/api/*`, `/app/*`, `/share/*`, `/live/*`, and static `env.ASSETS` |
| [scripts/build-cf-worker.mjs](scripts/build-cf-worker.mjs) | Zero-dependency bundler: compiles `api/_lib/pool.mjs` + all `api/**/*.mjs` + `worker.entry.mjs` -> `_worker.js` & `dist/_worker.js`, copies `publicAssets` to `dist/`, writes `dist/_routes.json` & `dist/_headers`, and bundles `_reaper.js` |
| [scripts/reaper-worker.mjs](scripts/reaper-worker.mjs) | Standalone cron reaper entrypoint bundled into `_reaper.js` for cleaning expired 3h Drop slots |
| [scripts/local-dev.mjs](scripts/local-dev.mjs) | Local Node/SQLite development runner |
| [wrangler.jsonc](wrangler.jsonc) | Cloudflare Pages config (`pages_build_output_dir: "dist"`, `DB` D1 binding `tungston-db`, `AI` binding, `VERCEL_DROP_PROJECTS` vars, `TURNSTILE_SITE_KEY`) |
| [api/_lib/pool.mjs](api/_lib/pool.mjs) | Core Edge library: multi-key provider pools & cooldown rotation, JEV Auto-Router, SSE stream normalization, HMAC JWT signing/verification, `user_sessions` D1 + `tg_session` `HttpOnly` cookie session engine, rate limiter, origin/CORS guards, Turnstile verifier |

### API Endpoints (`api/`)

| File | Route(s) | Purpose |
|---|---|---|
| [api/config.mjs](api/config.mjs) | `GET /api/config` | Public capability flags (`d1AuthReady`, `googleAuthReady`, `supabaseReady`, active providers, models, `turnstileSiteKey`) |
| [api/auth.mjs](api/auth.mjs) | `/api/auth/*` | Email/password `signup`/`signin`, Google OAuth 2.0 + PKCE (`google`, `google/callback`, `google/exchange`), `me`, `sessions`, `sessions/revoke`, `signout`, `signout-all` |
| [api/account/delete.mjs](api/account/delete.mjs) | `POST /api/account/delete` | Purges user account, D1 sessions, synced threads/work state, and clears `tg_session` cookie |
| [api/chat.mjs](api/chat.mjs) | `POST /api/chat` | Streaming chat completion (`jev-auto` or explicit model), optional Tavily search augmentation, human-voiced prompt |
| [api/mality.mjs](api/mality.mjs) | `POST /api/mality` | Streaming navigation helper (`openai/gpt-oss-120b`) |
| [api/playground/generate.mjs](api/playground/generate.mjs) | `POST /api/playground/generate` | Single-file HTML5+Tailwind generator / refiner / error auto-fixer |
| [api/image.mjs](api/image.mjs) | `POST /api/image` | Image generation via Gemini (`gemini-2.5-flash-image`) |
| [api/search.mjs](api/search.mjs) | `POST /api/search` | Direct Tavily web search |
| [api/extract.mjs](api/extract.mjs) | `POST /api/extract` | Public HTTPS URL text extraction via Tavily |
| [api/transcribe.mjs](api/transcribe.mjs) | `POST /api/transcribe` | Audio transcription via Groq Whisper (up to 8 MB) |
| [api/upload.mjs](api/upload.mjs) | `POST /api/upload` | File attachment validation/parsing |
| [api/sync.mjs](api/sync.mjs) | `GET/POST /api/sync` | Per-account cloud sync (`user_threads` max 35, `user_work_state` projects + playground) |
| [api/share.mjs](api/share.mjs) | `POST /api/share`, `GET /share/:id` | Read-only shared AI chat snapshots (72 KB cap) |
| [api/publish.mjs](api/publish.mjs) | `POST /api/publish`, `POST /api/showcase`, `GET /app/:id`, `/app/:id/admin`, `/api/app/:id/*` | Permanent app publishing (512 KB cap), Home showcase gallery toggle, per-app D1 `Tungston.save/load` DB API |
| [api/drop.mjs](api/drop.mjs) | `/api/drop/*`, `GET /live/:slot` | 20 ephemeral 3-hour live websites (`slot-01`..`slot-20`) served on Cloudflare Edge (`/live/slot-XX`) with auto-expiry cleanup |
| [api/admin.mjs](api/admin.mjs) | `GET /api/admin` | Owner telemetry (`x-admin-key` verified timing-safely against `ADMIN_DASHBOARD_KEY`) |
| [api/feedback.mjs](api/feedback.mjs) | `GET/POST /api/feedback` | Public 1–5 star feedback + review wall: D1 `site_feedback`, per-IP rate limits (5/day), optional Turnstile, 1200-char cap, emails stored privately and never returned |

---

## 3. Build, Syntax Validation, & Deploy Workflow

**IMPORTANT BUILD RULE:** Cloudflare Pages deploys from `dist/` and runs `_worker.js`. **NEVER edit `_worker.js`, `dist/`, or `_reaper.js` manually**—always regenerate them before committing!

1. Bundle Worker + `dist/` + Reaper:
   ```bash
   node scripts/build-cf-worker.mjs
   ```
2. Validate syntax across **every** file in a per-file loop *(Note: `node --check a.js b.js` only checks the first file!)*:
   ```bash
   for f in _worker.js dist/_worker.js _reaper.js worker.entry.mjs script.js forgery.js api/*.mjs api/_lib/pool.mjs api/playground/*.mjs api/account/*.mjs scripts/*.mjs; do node --check "$f" || exit 1; done
   ```
3. Commit and push to `main` (remember to explicitly stage any newly created files alongside `-u`):
   ```bash
   git add -u && git commit -m "..." && git push origin main
   ```
4. Cloudflare Pages auto-builds & deploys `dist/` + `_worker.js` to `https://tungston.pages.dev` in ~15–25 seconds.

---

## 4. Database Schema (Cloudflare D1 `tungston-db`)

Tables are lazily created via `CREATE TABLE IF NOT EXISTS` in their respective handlers:
- `users`: `id`, `email` (UNIQUE), `password_hash` (`!GOOGLE_OAUTH!` for Google-only users), `salt`, `created_at`, `auth_provider`, `google_sub`, `display_name`
- `user_sessions`: `session_id`, `user_id`, `auth_provider`, `user_agent` (summarized OS/browser), `ip_hint`, `created_at`, `last_seen_at` (5-min throttled writes), `expires_at` (14d), `revoked_at` (capped 10 active/user)
- `revoked_tokens`: `jti` (PRIMARY KEY), `exp` — also used atomically (`INSERT` PK) for single-use Google OAuth handoff IDs (`hnd_*`)
- `auth_lockouts`: `key`, `fails`, `window_start`, `locked_until`
- `user_threads`: `(user_id, thread_id)` PK, `title`, `updated_at`, `payload_json` (max 35 threads/user, 96 KB/thread)
- `user_work_state`: `user_id` PK, `projects_json`, `playground_json`, `updated_at`
- `chat_shares`: `id` PK, `title`, `messages_json`, `creator_id`, `created_at`
- `published_apps`: `id` PK, `title`, `html_code`, `created_at`, `is_showcase`, `prompt_hint`
- `published_app_meta`: `app_id` PK, `admin_key`, `creator_id`
- `app_records`: `id` PK, `app_id`, `collection`, `data_json`, `created_at`
- `drop_slots`: `slot_id` PK (`slot-01`..`slot-20`), live ephemeral HTML + expiry metadata
- `site_feedback`: `id` PK, `rating` (1–5), `message`, `name`, `email` (private, never returned by GET), `page`, `user_id`, `ip_hash`, `status` (`published`/`hidden`), `created_at` — powers the Home “RATE TUNGSTON” form + public review wall
- `service_oauth`: drop helper storage

---

## 5. Authentication, Cookies, & Security Invariants

1. **Cloud D1 Cookie Sessions (`tg_session`)**:
   - Auth endpoints (`signin`, `signup`, `google/exchange`) mint a row in D1 `user_sessions` and set `tg_session` as **`HttpOnly; Secure; SameSite=Lax; Path=/`** (14-day lifetime).
   - No raw JWT is exposed in login JSON or stored in `localStorage` (`D1_SESSION_KEY` is scrubbed).
   - `verifySupabaseUser(authHeader, req)` in [api/_lib/pool.mjs](api/_lib/pool.mjs) accepts `tg_session` cookies (plus legacy `Authorization: Bearer`) and enforces active non-revoked D1 `user_sessions` state.
   - `tg_prefs` (non-HttpOnly, 1-year `SameSite=Lax`) stores only non-sensitive UI preferences (`theme`, `tone`, `christmas`).
2. **Google OAuth 2.0 + PKCE (`S256`)**:
   - Implemented directly on Cloudflare Workers (`GET /api/auth/google`, `GET /api/auth/google/callback`, `POST /api/auth/google/exchange`).
   - Top-level `GET` OAuth routes run before `isOriginAllowed(req)` because cross-site browser redirects from `accounts.google.com` send `Sec-Fetch-Site: cross-site`; CSRF safety is enforced via HMAC-signed `tg_oauth_state` cookie + `S256` PKCE + `timingSafeEqual`.
   - Google OAuth callback sets a 90s `tg_oauth_handoff` cookie (`Path=/api/auth; HttpOnly`), consumed atomically once by `POST /api/auth/google/exchange`.
   - Keep `isSupabaseCallbackHash` hashes untouched inside `applyViewChange` until `initSupabaseAuth()` completes its async `/api/config` fetch!
3. **Iframe Isolation & Preview Navigation Guard**:
   - `#preview-iframe`, `#arena-frame-a`, `#arena-frame-b`: sandbox omits `allow-same-origin` (`allow-scripts allow-downloads allow-forms allow-popups allow-popups-to-escape-sandbox`). Always wrap untrusted HTML through `injectPreviewTungstonShim(html)` so `<a href="/">`, relative links, `<base>`, `<meta http-equiv="refresh">`, and forms never load Tungston's own UI inside the preview frame.
   - **FORGERY**: `DESIGN` mode uses `sandbox="allow-same-origin"` (blocks script execution while parent DOM inspector edits); `PREVIEW` mode switches to `sandbox="allow-scripts allow-forms allow-downloads allow-popups allow-popups-to-escape-sandbox"` and injects `FORGERY_PREVIEW_NAV_GUARD` cleanly ONLY in live preview (never inside exports). Whenever `mountDesignIframe` mounts `srcdoc`, `#forgery-canvas` DOM node is replaced—re-query `document.getElementById('forgery-canvas')` rather than holding stale refs.
4. **CSP Headers**:
   - Maintained identically in **both** [worker.entry.mjs](worker.entry.mjs) (`SECURITY_HEADERS`) and [scripts/build-cf-worker.mjs](scripts/build-cf-worker.mjs) (`_headers`). Any CDN URL or font/connect addition must be mirrored in both.
   - Google Fonts (`index.html`, `style.css`, `forgery.js`) intentionally includes `Noto Color Emoji` so Linux/minimal systems render emojis instead of tofu boxes `□`.

---

## 6. Environment Variables & Secrets (Cloudflare Pages `tungston`)

Never commit secrets to git (`.gitignore` excludes `.env*`). Only secret **names** are listed here:
- **Bindings**: `DB` (`tungston-db` D1), `AI` (Workers AI)
- **Public Vars (`wrangler.jsonc`)**: `TURNSTILE_SITE_KEY`, `VERCEL_TEAM_ID`, `VERCEL_DROP_PROJECTS`
- **Encrypted Secrets (Cloudflare Dashboard)**:
  - Auth & Admin: `AUTH_JWT_SECRET`, `ADMIN_DASHBOARD_KEY`, `TURNSTILE_SECRET_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
  - AI & Search Pools: `GROQ_API_KEYS`, `GEMINI_API_KEYS`, `KILO_API_KEYS`, `OPENROUTER_API_KEYS`, `TAVILY_API_KEYS`
  - Legacy / Drop Vars: `VERCEL_DROP_PROJECTS`, `VERCEL_REFRESH_TOKEN`, `VERCEL_TEAM_ID`, `VERCEL_TOKEN`
  *(Removed/inactive: `OPENCODE_API_KEYS` was intentionally deleted everywhere; Supabase auth vars are unset while running directly on Cloudflare D1.)*

---

## 7. Active AI Models

Configured in [api/_lib/pool.mjs](api/_lib/pool.mjs) & exposed by [api/config.mjs](api/config.mjs):
- **Auto-Router**: `jev-auto` (`VISION`, `LONG-CTX`, `CODE`, `DEEP`, `SEARCH`, `WRITE`, `FAST`, `BUILD`, `FIX`, `STUDIO`)
- **Groq**: `openai/gpt-oss-20b`, `qwen/qwen3.8-27b`, `openai/gpt-oss-120b`
- **Google Gemini**: `gemini-3-flash-preview`, `gemini-flash-lite-latest`, `gemini-flash-latest` (+ `gemini-2.5-flash-image` for `/api/image`)
- **Kilo Code**: `nvidia/nemotron-3.5-lightning:free`, `nvidia/nemotron-3.5-super-vl:free`, `kilo-auto/free`
- **OpenRouter**: `openrouter/free`
- **Cloudflare Workers AI**: `@cf/zai-org/glm-4.7-flash`, `@cf/meta/llama-3.2-3b-instruct`

---

## 8. Removable Festive Theme Module

Christmas UI (`data-christmas="on"`, default active unless `tg_prefs`/`localStorage` sets `off`) is deliberately isolated under `CHRISTMAS FESTIVE THEME (REMOVABLE MODULE)` comments in:
- [index.html](index.html): `#xmas-snow-layer`, `#xmas-toggle-btn`, `#xmas-top-pill`, `<head>` pre-paint check
- [style.css](style.css): bottom CSS section (`html[data-christmas="on"]` & `.xmas-flake*`)
- [script.js](script.js): `updateChristmasUI()`, `toggleChristmasTheme()`
