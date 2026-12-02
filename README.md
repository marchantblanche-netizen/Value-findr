# ValueFindr

ValueFindr is an independent South African resale intelligence app. It keeps second-hand asking prices, evidence-backed selling prices, and calculated estimates in separate records. The Cash Converters Springs Mall benchmark, Section 1422, keeps branch purchases, sale prices and margins private to that branch. Google sign-up can create a separate personal workspace with its own private products, listings and branch data.

## Open the Windows demo

Open this folder in Codex and run the following in its terminal, or run the command in PowerShell with Node.js 24 or newer installed.

    powershell -ExecutionPolicy Bypass -File .\Start-Demo.ps1

Open [ValueFindr on this computer](http://127.0.0.1:4173) and select **Open demo workspace**. The demo uses its own local SQLite file, requires no package download, and seeds example South African products, listings, price changes and simulated sales. Stop the server with Ctrl+C. To use the live workspace with your own login, run the configuration below.

## Run locally with your own data

1. Install Node.js 24 or newer.
2. Copy .env.example to .env. Set ADMIN_EMAIL and a strong ADMIN_PASSWORD of at least 12 characters. Keep DEMO_DATA at 0. For a SQLite installation, leave DATABASE_URL blank. Set APP_ORIGIN to the exact address used in the browser, or leave it blank for local HTTP.
3. Run **node --env-file-if-exists=.env server/main.mjs**. Open the address shown in the console. In the default configuration this is [http://127.0.0.1:4173](http://127.0.0.1:4173).
4. Use Settings to create editor or viewer accounts within the branch. The first admin is created on an empty database. Changing ADMIN_PASSWORD in the environment later does not alter the existing account.

## Deploy using Docker and PostgreSQL

1. In .env set POSTGRES_PASSWORD and DATABASE_URL. For example, generate a random hexadecimal password and use it in **postgres://valuefindr:YOUR_PASSWORD@db:5432/valuefindr**. Set ADMIN_EMAIL and ADMIN_PASSWORD separately.
2. Start PostgreSQL, the app and the hourly collection worker with **docker compose up --build -d**. The app applies numbered migrations when it starts. The default binding is local. Log in at the configured APP_ORIGIN, such as **http://localhost:4173**.
3. For an HTTPS deployment, run a TLS reverse proxy against the app, set APP_ORIGIN to the external HTTPS origin and set SECURE_COOKIES=1. Restrict access to the PostgreSQL network and protect the environment file. The app uses in-process rate limits. Your proxy should also enforce per-client limits if it serves multiple users.
4. Configure an authorised feed only when one is available. See [Marketplace collection](CONNECTORS.md).

Back up PostgreSQL with **docker compose exec db pg_dump -U valuefindr -d valuefindr -Fc -f /tmp/valuefindr.dump** and **docker compose cp db:/tmp/valuefindr.dump ./valuefindr.dump**. Store the dump securely. Validate it by restoring into a separate empty database with pg_restore. For the local SQLite edition, stop the app and worker before copying the data directory. Keep demo and live backups clearly named.

## Workflows

- **Products** stores variants, model numbers, EAN, colour, storage, specifications and image links. The matching tool requires enough evidence to resolve a unique variant.
- **Marketplace listings** captures a listing with its source and appends price observations on price changes. A removed or missing listing stays separate from verified sales.
- **Verified sales** requires a verification method and evidence reference. Choose market evidence or a private branch sale. Confirm the evidence before saving and use identifiers that omit personal information.
- **Valuation** shows asking-price statistics, verified-sale statistics and a labelled resale estimate. It considers recent observations, location, selected condition and the target margin. Save a calculation to preserve its inputs, breakdown and formula version.
- **Springs Mall benchmark** records purchases and closed sales. Filter by date and category to see monthly results, revenue-weighted margins, price realisation, and stock age and cost at the end date. Download the selected performance report or the complete inventory ledger. Private records stay outside shared market valuations and dashboard metrics.
- **Deal finder** compares asking prices to recent provincial sales and lets branches track opportunities from saved through sold. A stage change records workflow progress. Verified sale prices go in the transaction register.
- **Data uploads** imports CSV or Excel (.xlsx) with up to 1,000 records at a time. Select the dataset, download its template, upload the file and check the preview. For Excel, choose the worksheet and use plain values. Use catalogue IDs for listings and sales, and run separate imports for each dataset. The app validates all rows before committing them. Amounts are in ZAR with up to two decimal places. The OpenAPI contract includes optional columns.
- **Reports** exports CSV files for listings, valuations, opportunities, history, sales and branch results.

## Turn on Google sign-up

1. In Google Cloud, configure the OAuth consent screen and create an OAuth client for a web application.
2. Set APP_ORIGIN to the exact site origin. Add that origin followed by **/api/auth/google/callback** as an authorized redirect URI for the client. A local example is **http://localhost:4173/api/auth/google/callback**. Use HTTPS and SECURE_COOKIES=1 on a shared deployment.
3. Put the client ID and secret in GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env and restart the app. Keep these credentials server-side. Users then see **Continue with Google** on the sign-in page.

First use creates a personal workspace. Returning users match by Google’s stable account identifier. If an email already belongs to a password account, sign in with that account’s password. Update the workspace location in Settings before recording stock sales. [Google OpenID Connect setup](https://developers.google.com/identity/openid-connect/openid-connect)

## Valuation policy

The V1 formula considers active second-hand asking prices observed within 90 days and evidence-backed sales within 180 days. With at least two sales, the estimate uses a recency-weighted mean. With one sale and at least three asks, it uses 70% sale evidence and 30% of the median asking price after a 12% allowance. With at least three asks and zero sales it uses the discounted median asking price and marks confidence low. The estimate is rounded to the nearest R10. A buying ceiling below zero is unavailable as a purchase opportunity and is displayed as zero. New retail is shown separately.

The four Real Value Score components use evidence quality, recent sales activity, spread at the lowest comparable ask, and selected condition. Formula defaults are versioned in server/domain.mjs. Category gross margin targets are configurable by branch. Historic snapshots retain their original formula version. V1 demand measures sales activity in the recorded sample. Native seller analysis, image analysis and advanced scarcity modelling belong to later phases. JSE Signal is disabled.

## API and tests

Open **/api/openapi.json** on the running app for the OpenAPI contract, including all listed app endpoints, method permissions and request fields. **/api/health** checks the server and database. Session authentication uses an HTTP-only cookie. Money responses use integer cents.

Run **node --test** for the SQLite calculation, matching, classification, isolation, API and connector fixture tests. To repeat the API suite on PostgreSQL, install dependencies with **npm install**, point TEST_DATABASE_URL at a fresh disposable database and run the same command. The GitHub checks workflow exercises both databases.

Run **node bench/run.mjs small 7** for a repeatable performance check, or use **medium** or **large**. An optional final argument is a JSON output path. The harness uses fresh synthetic records and a temporary SQLite database. For PostgreSQL timings, set BENCH_DATABASE_URL only to a fresh, disposable database.

The source is organised into app screens in web/, the domain and server modules in server/, numbered SQL migrations and automated tests. The web interface uses browser-native modules and Canvas. The Node server serves the frontend and the API from the same origin.
