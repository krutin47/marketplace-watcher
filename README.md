# Marketplace Watcher

Marketplace Watcher is a local, single-user deal monitor. It tracks listings against editable watchlists, stores prices and revisions, queues notifications, and prepares seller messages for manual review.

## Run locally

Use Docker Compose v2, or Python 3.12+ with the commands below. The dashboard and API share one server and origin.

```sh
docker compose up --build -d
docker compose logs -f watcher
```

Open http://127.0.0.1:8000. Compose binds the published port to loopback and stores SQLite in the `watcher-data` named volume. `docker compose down` preserves that volume. `docker compose down -v` removes it.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python -m uvicorn watcher.api:app --host 127.0.0.1 --port 8000 --no-proxy-headers
```

Native development uses `data/watcher.sqlite3` unless overridden by `WATCHER_DB`. For Compose configuration, copy `.env.example` to `.env` and edit it before bringing the stack up. For native development, export any settings into the shell that starts Uvicorn. The default console notifier and demo work without credentials. Optional Telegram delivery requires both `TELEGRAM_TOKEN` and `TELEGRAM_CHAT_ID`. Start a chat with your bot first, then use **Settings → Send test notification**. Use a separate bot or console settings while testing. Set `WATCHER_DASHBOARD_URL` to your dashboard origin to include a listing detail link in notifications.

If a local TLS inspection proxy supplies a CA that the container image lacks, provide a Compose build secret named `pip_ca` through a build override, targeting a trusted CA bundle. The Dockerfile uses it only for package installation.

## View listings and contact sellers

- **Overview → View all listings** shows all stored listings, including unmatched and dismissed listings. Clear filters to return to the full set.
- **Watchlists → Run now → Open Activity** takes you to poll history. Refresh Activity after the run completes, then choose **View listings** beside its result count. The run view includes every distinct listing returned and shows its latest stored details. Older runs have no per-run listing history, but their stored listings remain in the main feed.
- Scheduled polls use simulated listings. To add real listings, use **Listings → Import listing manually** or the authenticated forwarding API.
- Open a real listing's details, generate or edit the seller draft, and choose **Copy draft**. Use **Open listing** to paste and send it yourself on the marketplace. Optional Telegram alerts go to your configured Telegram chat.

## Ask ChatGPT about a listing

You talk to ChatGPT with your own subscription; the app prepares what to paste and keeps what matters. It never contacts ChatGPT.

1. Open a listing and go to **Chat** (on a wide screen it sits beside the details).
2. Optionally choose a **Project context**, then **Copy for ChatGPT**. The brief includes the stored listing, its description, your seller updates (labelled as claims), the project's requirements and budget, equipment you own (never serial numbers), your approved facts and exact capacity figures. **What gets copied** lets you leave items out.
3. Paste it into ChatGPT, attach photos yourself if you have them, and ask your question.
4. Paste ChatGPT's answer into **ChatGPT's reply** and save it. It is stored as unverified.
5. Use **Save as research note**, **Save as listing note** or **Save as fact** to keep anything useful (select text first to save only part of it). After a new seller reply, **Copy changes only** gives a short update for the same ChatGPT thread.

Comparisons also have **Copy for ChatGPT**.

**Retention.** Conversations and pasted replies are deleted after 30 days without activity (`CHAT_RETENTION_DAYS`) unless you tick **Keep this conversation**. Projects and requirements, watchlists, approved facts, research notes, purchases, inventory and listings with their seller updates are kept until you delete them.

The built-in assistant is off by default. `ASSISTANT_PROVIDER=ollama` connects a free local model through Ollama (not yet verified against a real install); `ASSISTANT_PROVIDER=fixture` is a deterministic offline test responder, not an AI model. See `docs/AUTONOMY.md` for local models and the planned automatic screening workflow.

## Projects, inventory, memory and comparisons

- **Projects** hold a purchasing goal, hard requirements (pass/fail) and weighted preferences, an optional budget and linked listings. Once set, a budget can only change with a recorded reason. Spend counts only purchases you explicitly confirm; amounts in other currencies are listed separately and never converted. Commitments from offers are not tracked yet.
- **Inventory** records equipment you own with typed fields plus free-form specifications. Allocating more to projects than you own requires an override reason. Serial numbers stay private and are never sent to the assistant. Recording a purchase never creates inventory automatically.
- **Memory** holds facts the assistant may use. Facts you enter are approved; anything suggested waits for your approval. Corrections supersede the old value, and you can reject, delete or export facts.
- In a listing's chat, choose a **Project context** to include that project's requirements, budget, allocated equipment and approved facts. Only the selected project is used.
- **Comparisons** put 2–5 stored listings side by side for a project. Drive bundles count only when the text states them (for example `8x4TB`); usable capacity comes from the calculator. Hard requirements are checked only where the app can derive the value (capacity from stated drives, price); everything else is shown as unknown. Snapshots are kept, go stale when listings, notes or the project change, and are recomputed on request. Outcomes are checks, not purchase recommendations.
- The **Calculator** (Comparisons screen and `POST /api/calculations/{storage,energy,budget}`) uses exact decimal arithmetic and lists its assumptions.

## Demo

On a fresh database, open **Overview → Add demo watchlists**. The examples are editable and use simulated fixtures. For an isolated demonstration, create only an **8TB HDD** fixture watchlist with phrase `8TB HDD`, maximum `50 CAD`, and the default location. Wait until Activity shows its first successful run, then use **Run now** twice, waiting for each successful run to finish. The default polling interval is five minutes, and manual runs share the same source limits.

1. The first run shows the baseline Seagate drive at CAD 45 and suppresses delivery.
2. The second run introduces a matching WD drive at CAD 40. The duplicate WD record generates one new-match notification. The broken 8GB drive does not qualify, and the missing-price record is available as uncertain.
3. The third run lowers the WD drive to CAD 25. Listings shows the separate revision and Settings shows the price-drop notification.
4. Open the WD details, generate or edit the SMART health draft, save it, and use **Copy draft**. Seller communication remains manual.

## Source capabilities

| Source | Acquisition | Fields and limitations |
| --- | --- | --- |
| Fixture | Scheduled and manual polling, paginated | Deterministic synthetic records with deliberately missing fields and historical posted dates |
| Manual | Dashboard form or JSON | URL required. Enter any known details. The app never fetches the URL |
| Forwarded alert | Authenticated inbound JSON | User-controlled or authorized forwarding. Pass stable IDs, observation times and details where available |
| Facebook Marketplace | Future authorized connector | Live coverage requires appropriate access and a verified supported integration |

Notifications and matches are keyed by source and external ID, with the normalized URL as fallback. Use a consistent external ID strategy for each listing within a source. Manual and alert identity namespaces are intentionally independent.

## API

OpenAPI is available at `/openapi.json` and the interactive API documentation at `/docs`. The dashboard exposes watchlist CRUD, run enqueueing, source capabilities, listing filters and revisions, notification configuration, and delivery history. `GET /api/listings` returns the total after filtering and accepts an optional `run_id` from `GET /api/runs`. `/health/live` reports the process, `/health/ready` checks the database, and Overview and Activity report the last successful poll and failures.

```sh
curl -fsS http://127.0.0.1:8000/api/watchlists \
  -H 'Content-Type: application/json' \
  -d '{"name":"Manual HDDs","sources":["manual","alert"],"phrase":"8TB HDD","max_price":"50","location":null}'

curl -fsS http://127.0.0.1:8000/api/ingestion/manual \
  -H 'Content-Type: application/json' \
  -d '{"url":"https://example.com/listing/drive","title":"8TB HDD","price":"39","currency":"CAD"}'
```

Set `INGESTION_SECRET` server-side before using inbound alerts. Pass it in the Authorization header from a trusted client.

```sh
curl -fsS http://127.0.0.1:8000/api/ingestion/alerts \
  -H "Authorization: Bearer $INGESTION_SECRET" \
  -H 'Content-Type: application/json' \
  -d '{"event_id":"forwarder-123","listing":{"external_id":"drive-42","url":"https://example.com/listing/drive","title":"8TB HDD","price":"35","currency":"CAD","observed_at":"2026-01-10T13:10:00Z"}}'
```

Repeated alert IDs with the same listing content return `duplicate: true`. Reuse with different content returns HTTP 409. If omitted, observation time is receipt time. Supply an offset for timestamps, a three-letter uppercase currency when known, and a distance origin alongside distance if you want radius matching. Use zero for free items and omit or use null for unknown prices. Both ingestion endpoints accept a complete observation, so send known details again when reporting a revision.

## Backup and restore

Use SQLite's online backup API for a consistent snapshot while writes continue. Keep the snapshot outside the data directory and protect it as you would the database.

```sh
python -m watcher.backup data/watcher.sqlite3 ./watcher-backup.sqlite3
```

For Compose, run the backup inside the container, then copy the snapshot out. Use unique filenames.

```sh
docker compose exec -T watcher python -m watcher.backup /data/watcher.sqlite3 /tmp/watcher-backup.sqlite3
docker compose cp watcher:/tmp/watcher-backup.sqlite3 ./watcher-backup.sqlite3
```

Stop the application before restoring. Keep the previous database and its WAL/SHM files together in a separate recovery directory, then install the verified snapshot at the original database path. Start the app after confirming file ownership and that no old WAL/SHM files remain at the live path. For Compose, stop the service and use a one-off container against the same named volume.

```sh
docker compose stop watcher
docker compose run --rm -T --no-deps --entrypoint sh watcher -ec '
  umask 077
  mkdir /data/pre-restore
  cat > /data/pre-restore/incoming.sqlite3
  python -c "import sqlite3; c=sqlite3.connect(\"/data/pre-restore/incoming.sqlite3\"); assert c.execute(\"PRAGMA quick_check\").fetchone()[0] == \"ok\"; c.execute(\"SELECT version FROM schema_version\").fetchall()"
  for file in /data/watcher.sqlite3 /data/watcher.sqlite3-wal /data/watcher.sqlite3-shm; do
    if [ -e "$file" ]; then mv "$file" /data/pre-restore/; fi
  done
  mv /data/pre-restore/incoming.sqlite3 /data/watcher.sqlite3
' < ./watcher-backup.sqlite3
docker compose up -d
```

## Design and operating limits

- The empty workspace was scaffolded with FastAPI, numbered SQL migrations, SQLite WAL, and a dependency-free browser dashboard. These replace the suggested .NET, EF Core and Next.js defaults. `watcher/core.py` owns validation, contracts and matching. `watcher/providers.py` owns source metadata and delivery. `watcher/store.py` owns database transactions. `watcher/api.py` and `watcher/worker.py` own the HTTP and background entry points.
- Use one process and one local SQLite database. The poller runs one fixture check at a time, spaces checks, and persists due times, source pauses and backoff. The fixture stage advances monotonically across watchlists. The browser shows latest poll status on refresh. Provider support beyond fixture polling needs provider-specific scheduling configuration and verification.
- A transaction records listing, revision, match and outbox changes together. Late observations can extend history without rolling back the current listing. Initial fixture baseline behavior is configured per watchlist; a listing that already has a deduplication key stays deduplicated across watchlists and restarts. Scheduled poll times are best effort.
- Positive phrases use normalized, contiguous token sequences. Include terms are ANDed and any exclusion rejects. Radius uses supplied distances from the watchlist's named origin. The app performs no geocoding or currency conversion. Match age and freshness are calculated at observation or watchlist edit time. A score is a rule-based heuristic.
- Outbox delivery is at-least-once if a delivery attempt succeeds remotely but its acknowledgement is lost. Terminal delivery records and ingress keys retain deduplication identity after history pruning. Listing identities, current values and user state remain until database management. One worker is expected.
- The local dashboard and administrative APIs use loopback access. Before remote use, put the service behind a trusted reverse proxy with mandatory single-user authentication over HTTPS for the dashboard and administrative APIs. Keep the app port private, preserve the expected Host, set `WATCHER_ALLOWED_HOSTS` to the public hostname and `WATCHER_ORIGIN` to the HTTPS origin. Route alert forwarding only through its bearer-authenticated endpoint and enforce gateway request limits. Deployment and authentication wiring on the target host are future work.
- Live Telegram delivery needs credentials and an operator smoke test. Live marketplace coverage depends on authorized provider access. No host deployment, resource benchmark, or full accessibility audit was performed.

## Tests

```sh
python -m compileall -q watcher
python -m unittest discover -s tests -v
node --check web/app.js
docker compose config --quiet
```

The frontend consists of static HTML, CSS and JavaScript, so it has no bundling step. An optional Chromium smoke test exercises the dashboard against an empty, disposable running instance. Install Playwright outside the project or in a temporary Node environment and make it resolvable through `NODE_PATH`.

```sh
WATCHER_TEST_ORIGIN=http://127.0.0.1:8000 node tests/browser-smoke.cjs
```

`tests/browser-chat.cjs`, `tests/browser-projects.cjs` and `tests/browser-comparisons.cjs` exercise the chat, project and comparison workflows. Run each against its own empty instance. Set `AXE_PATH` to an `axe.min.js` from `axe-core` to add an automated accessibility scan.

Set `CHROMIUM_PATH` to use a system Chromium instead of Playwright's bundled browser. See `VERIFICATION.md` and `docs/IMPLEMENTATION_STATUS.md` for observed checks and results, and `docs/DECISIONS.md` for architecture decisions.
