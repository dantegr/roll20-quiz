# PopQuiz technical reference

For a first installation on Windows or Mac, follow the [step-by-step setup guide](../README.md).

PopQuiz is a self-hosted quiz dashboard and an unofficial Roll20 companion. A GM builds and publishes quizzes in the dashboard and runs them as interactive A–D prompts in a shared Roll20 Journal handout. Hybrid and chat modes can also publish A–D cards in chat. Roll20 owns the timer, player identity, accepted answers, reveal, and scoring. Players use the existing Roll20 client.

The manual workflow works with no OpenAI key or browser extension. Imported quizzes continue to run in Roll20 when the dashboard or network bridge is unavailable.

## Start with Docker

You need Docker Engine or Docker Desktop with Docker Compose v2, plus an eligible Roll20 game with Mod Scripts access for in-game play. The game creator's subscription determines Mod Script eligibility. See the [Roll20 Mod introduction](https://help.roll20.net/hc/en-us/articles/360037256714-Introduction-to-Mod-Scripts).

```sh
cp .env.example .env
openssl rand -hex 32
openssl rand -hex 32
```

Set `POSTGRES_PASSWORD` and `SETUP_TOKEN` in `.env` to the two separately generated values. Leave `OPENAI_API_KEY` empty to use PopQuiz without AI. Then start the services.

```sh
docker compose up -d --build --wait
docker compose ps
```

Open [the local dashboard](http://localhost:8080). Enter the setup token, your email, and a password of at least 14 characters. The setup endpoint closes after the first administrator exists. Remove the setup token from the API container's environment after setup if you maintain your own deployment override. The example Compose file expects the variable to remain defined. The administrator can create campaigns, grant or remove GM access in Settings, and issue integration tokens from each campaign.

To add example quizzes and scores, seed explicitly. The **The Arcane Archives (demo)** campaign is separate from real campaigns and is only visible to admins until membership is granted.

```sh
docker compose exec api npm run seed
```

## Configuration

| Variable | Purpose |
| --- | --- |
| `POSTGRES_PASSWORD` | Required for Compose. Use a URL-safe value such as the output from `openssl rand -hex 32`. |
| `SETUP_TOKEN` | Required by the example Compose file and used for first-run administrator creation. Use at least 24 characters. |
| `WEB_BIND`, `WEB_PORT` | Dashboard listener. Defaults to `127.0.0.1:8080`. |
| `APP_ORIGIN` | Exact browser-facing scheme, host, and port without a trailing slash. Used to check dashboard requests and Socket.IO handshakes. |
| `COOKIE_SECURE` | Set to `true` for HTTPS. The example uses `false` for loopback HTTP. |
| `OPENAI_API_KEY` | Optional server-only key used to call the OpenAI API when a GM requests quiz generation. |
| `OPENAI_MODEL` | Optional Structured Outputs-compatible model. Defaults to `gpt-4.1-mini`. |
| `DATABASE_URL` | PostgreSQL connection string for direct API and Prisma use. Compose derives it from the database password. |
| `PORT`, `BIND_HOST`, `TRUST_PROXY` | API listener and Express proxy trust. Compose configures them for its private network and Nginx proxy. |

For a shared deployment, terminate HTTPS at your reverse proxy, set `APP_ORIGIN` to the public HTTPS origin and `COOKIE_SECURE=true`, and forward WebSocket upgrades for `/socket.io/`. Expose the web service only through that proxy. The database and API have no host port in the default deployment. Keep the application at the URL root.

## Create and publish a quiz

1. Select the campaign and open **Quizzes → New quiz**.
2. Enter metadata, then add four distinct choices and select the correct letter for each question. Optionally add an explanation, reference, or HTTPS image URL. The Roll20 preview renders the question card in the editor.
3. Save a draft or choose **Save and publish**. Publishing creates an immutable version. Subsequent draft edits leave previous versions and their results intact.
4. Use **Roll20 import** on a published quiz to display its import commands. JSON import and export use the dashboard quiz format. In the editor, CSV import accepts UTF-8 data with the following headers.

```csv
question,A,B,C,D,correct,explanation,seconds,points
Which die normally resolves an ability check?,d20,d4,d6,d8,A,Roll a d20 and apply the relevant modifier.,30,1000
```

**AI Quiz Generator** creates an editable draft after validating OpenAI's structured response. You can regenerate one question at a time during that review. The optional key is used only by the backend, and API usage is billed separately by OpenAI. Reference material can be pasted or uploaded as UTF-8 text or Markdown. The dashboard reads these files locally and submits the extracted text. Images, PDFs, and Word documents can be used after extracting their text. The configured prompt and any submitted reference text are sent to OpenAI. See the [OpenAI Structured Outputs documentation](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses).

## Install the Mod and run a quiz

Open the game's **Mod Scripts** editor from the Roll20 game details page and save a new script containing [PopQuiz.js](../roll20/PopQuiz.js). The dashboard also provides the script under **Roll20 Integration**. Enter the game as GM, open Text Chat, and send `!quiz menu`. See the [Mod installation guide](../roll20/README.md) for all commands and troubleshooting.

### Manual import and export

1. In the dashboard open **Quizzes → Roll20 import** and select **Copy commands**.
2. Paste the commands into Roll20 Text Chat as a GM. Send each line individually if the client doesn't process a multiline paste. The final `!quiz import commit …` verifies the transfer and posts a GM-only receipt.
3. Enter `!quiz list` and click the quiz title. Players open **PopQuiz — Live Quiz** from the Journal and click their answer. The GM can use **Show to Players** in the handout window. GMs can use `!quiz menu` for reveal, next, pause, resume, scores, and stop.
4. After the session, send `!quiz export` and copy all `POPQUIZ1 RESULT` lines including the encoded content. Paste them into **Session History → Import Roll20 results**. The download buttons in Session History export JSON or spreadsheet-safe CSV. Retrying an import is idempotent.

### Optional browser bridge

1. Run `npm ci` and `npm run build` on Node 22.18 or newer.
2. In Chrome, open `chrome://extensions`, enable Developer mode, select **Load unpacked**, and choose `apps/browser-extension/dist`.
3. Issue a revocable token in **Roll20 Integration** using the numeric Roll20 game ID from the VTT URL. Enter the PopQuiz server URL and the token in the extension popup, enable synchronization, and grant access to that origin.
4. Open the linked game as GM with chat visible and an empty composer. The bridge checks for a Mod response before reporting online. Start a published quiz from **Live Sessions** and look for the command acknowledgment.
5. For Firefox testing, load `apps/browser-extension/dist/firefox/manifest.json` as a temporary extension from `about:debugging`. The Firefox bundle is provided for compatibility testing.

Roll20 documents the Mod chat API and command buttons. The browser bridge uses the visible chat composer and chat log through a DOM adapter. Its chat and Journal selectors, event dispatch, whisper detection, and VTT URL parsing were exercised with a browser fixture. On a dashboard start, the bridge requests the Mod-owned handout ID and attempts Roll20’s native Show to Players control. If Roll20 opens a confirmation dialog, the GM confirms it. Live handout link sanitization, open-window note refresh, and Show to Players still require verification in an eligible Roll20 game. If an open handout shows old content, have players close and reopen it from the Journal. If the popup reports that the composer, chat log, or Mod reply is unavailable, use manual transfer. See the [Roll20 Mod chat API](https://help.roll20.net/hc/en-us/articles/360037256754-Mod-Scripts-Chat) and [protocol notes](protocol.md).

### Presentation and timers

Select handout, hybrid, or chat from **Live Sessions** when the bridge is online or use `!quiz mode handout`, `!quiz mode hybrid`, or `!quiz mode chat` in Roll20. Players use the existing Roll20 client in each mode. The handout displays the time limit while Roll20's Mod script enforces the deadline. Scoring and rewards settings let you require a manual reveal after timeout, reveal when all connected eligible participants answer, or send a near-deadline chat reminder. Automatic progression runs after the reveal.

### Scoring

- **Classic** awards the configured question points for a correct answer.
- **Speed** multiplies base points by a linear interpolation from the configured maximum percentage at zero elapsed time to the minimum percentage at the deadline, rounded to the nearest point. Time spent paused is excluded.
- **Streak** adds the configured bonus times the current streak minus one. A missed or incorrect answer breaks a streak. Skipped rounds do not count.
- **Team** uses fixed question points and sums assigned players' scores. Assign players by their Roll20 player IDs, which appear under Players after a recorded completion.
- Optional participation points are awarded when a player answers a non-skipped question. Optional XP, gold, and reward text appear in the final Roll20 chat message for the GM to award.

Accuracy uses correct answers divided by submitted answers. Statistics include misses separately and calculate average response time across submitted answers. Roll20 discovery adds online non-GM players to the session roster. Players who arrive mid-game count as unanswered for earlier closed rounds. The campaign leaderboard combines results from the 100 latest sessions exposed to the dashboard.

## Architecture and security

- `apps/web` contains the React/Vite dashboard, Tailwind theme, and shadcn-style Radix button.
- `apps/api` contains Express, API authorization, structured AI generation, version publishing, and session synchronization. Socket.IO signals updates to authenticated campaign dashboards.
- `apps/browser-extension` contains the MV3 popup, content script, background service worker, and Roll20 DOM adapter.
- `packages/schemas` and `packages/protocol` define Zod validation, TypeScript types, and transport framing. `roll20/PopQuiz.js` is standalone.
- `prisma` includes the PostgreSQL schema, migrations, and opt-in seed data. `tests` includes a VM sandbox mock and Playwright coverage.

Passwords use salted scrypt. Dashboard sessions and integration tokens are stored as hashes. The API checks campaign scope and write origins, validates requests, rate-limits sign-in and AI endpoints, and records key campaign activity. The bridge sends its token only from its background context to the configured origin. Treat the token like a password and revoke it if exposed. Grant campaign access only to trusted GMs because published quizzes include answer keys. Manual transfers include integrity checks to detect copying errors. Campaign admins and GMs can import completed results, so those imports should be treated as GM-provided records.

Files uploaded as AI references stay in the dashboard until you request generation. Use HTTPS images from hosts you trust. Roll20 chat limits can vary by client; send large imports in smaller batches or as individual lines. The Mod keeps up to 100 imported quizzes, 100 participants per session, and the 10 latest completed exports in persistent Roll20 state. Save history in the dashboard before those records roll off. Roll20 routes confirmation whispers by display name. Players with ambiguous or chat-unsafe names can still submit answers, but may need to change their name to receive a private confirmation.

## Backup and restore

Run from the repository with the deployment's Compose environment. The backup contains account hashes, access metadata, quizzes, and session records. Store the file with appropriate access restrictions.

```sh
umask 077
docker compose exec -T db pg_dump -U popquiz --format=custom popquiz > popquiz.pgdump
```

Restore into a separate empty database before changing the deployment to use the restored data. Choose a new database name for each restore.

```sh
docker compose exec -T db createdb -U popquiz popquiz_restore
docker compose exec -T db pg_restore -U popquiz --exit-on-error -d popquiz_restore < popquiz.pgdump
```

Verify the restored schema and data. For a cutover, point `DATABASE_URL` to the restored database in your deployment configuration and restart the API with writers paused. Compose applies checked-in migrations on API startup. Back up before upgrading.

## Development and testing

With Node.js 22.18+ and npm installed, configure database secrets as above. Start an exposed development PostgreSQL service on loopback and use an explicit local API origin.

```sh
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d db
npm ci
# In the terminal where you run migrations and the API:
export DATABASE_URL='postgresql://popquiz:YOUR_URL_SAFE_PASSWORD@127.0.0.1:5432/popquiz'
export APP_ORIGIN='http://localhost:5173'
npx prisma migrate deploy
npm run build
npm run api
# Separate terminal:
npm run dev
```

Swagger UI is available under `/api/docs`, with OpenAPI JSON at `/api/openapi.json`. To regenerate the schema after API changes, run `node --import tsx docs/openapi.ts`.

```sh
npm test
npx playwright install chromium
# Run against a disposable deployment. E2E_SETUP_TOKEN is the deployment's setup token.
E2E_BASE_URL=http://localhost:8080 E2E_SETUP_TOKEN='YOUR_TEST_SETUP_TOKEN' npm run e2e
```

For Playwright against an already initialized test deployment, pass `E2E_ADMIN_EMAIL` and `E2E_ADMIN_PASSWORD`. Set `E2E_BROWSER_CHANNEL=chrome` to use an installed Google Chrome. The bridge fixture needs the extension build. The dashboard and API tests create synthetic users, campaigns, quizzes, and results.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Dashboard sign-in returns an origin error | Set `APP_ORIGIN` to the exact URL you opened, including scheme and port. |
| Sign-in succeeds and returns to the sign-in form | A secure cookie won't work over ordinary HTTP. Use HTTPS outside loopback and check `COOKIE_SECURE`. |
| The Mod ignores commands | Ensure the script sandbox is running, the game has Mod Scripts access, your user is a GM, and `/talktomyself` is off. |
| Import fails checksum or reports missing chunks | Use a fresh dashboard transfer, send every line intact, then send the commit. |
| Extension never reports online | Verify game ID, token, server origin permission, visible text chat, empty composer, and Mod response. Use manual import/export while diagnosing the adapter. |
| AI is disabled | Set `OPENAI_API_KEY` for the API container and recreate it. The manual workflows stay available with an empty key. |
| Live dashboard stops updating | Check the GM's bridge popup and web proxy WebSocket handling. The Mod continues locally and results can still be exported. |
