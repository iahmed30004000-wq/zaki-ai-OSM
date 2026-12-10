# Findings — Reports, jobs, settings and administration

Part of [01-findings.md](../01-findings.md) (the method, the severity scale and the index of all 136 findings are there). This file: **14 findings** — 1 حرج · 3 عالي · 9 متوسط · 1 منخفض. Each is closed by one step of [02-fix-plan.md](../02-fix-plan.md).

| ID | Sev. | Finding | Proof | Fix |
|---|---|---|---|---|
| [A-109](#a-109) | حرج | The nightly backup never reaches the database: `pg_dump` is given the URL in `PGDATABASE`, which libpq reads as a database NAME | run in the local app + failing test | [F-03](../02-fix-plan.md#f-03) |
| [A-110](#a-110) | عالي | «الحملات»: «أُنفق» is the campaign's spend since it began, set against the orders of the chosen period — and the screen opens on «اليوم» | failing test | [F-34](../02-fix-plan.md#f-34) |
| [A-111](#a-111) | عالي | Spend pulled from the ad platform is in the ad ACCOUNT's currency, but is stored, labelled and subtracted as the STORE's currency | code read (independently re-read: confirmed) | [F-34](../02-fix-plan.md#f-34) |
| [A-112](#a-112) | عالي | Coming back to the tab — or saving a neighbouring card — wipes everything typed and not saved: «الذكاء الاصطناعي والنصوص» and the store's design screens | failing test | [F-09](../02-fix-plan.md#f-09) |
| [A-113](#a-113) | متوسط | «ملخّص اليوم» is the last 90 days of every store, with different currencies added together, and is sent to the model as «لليوم» | failing test | [F-34](../02-fix-plan.md#f-34) |
| [A-114](#a-114) | متوسط | «اليوم», «أمس» and every picked day are cut at the server's midnight (UTC), three hours after the store's: the dashboard, the «تاريخ الطلب» filter with its counters and arrows, and «أكّدتها اليوم» on «شغلي» | failing test + code read | [F-33](../02-fix-plan.md#f-33) |
| [A-115](#a-115) | متوسط | «اليوم» and «غداً» are taken from the UTC date on 15 client lines: between 00:00 and 03:00 store time «بكرة» is today and yesterday can be picked | code read (independently re-read: confirmed) | [F-33](../02-fix-plan.md#f-33) |
| [A-116](#a-116) | متوسط | Every page throws a React hydration error for browsers in Damascus or Amman: the watermark prints the local clock on the server (UTC) and on the client | run in the local app | [F-33](../02-fix-plan.md#f-33) |
| [A-117](#a-117) | متوسط | A job with a clock time that fails, or is killed mid-run by a deploy, is not tried again until the same hour tomorrow | failing test | [F-45](../02-fix-plan.md#f-45) |
| [A-118](#a-118) | متوسط | The morning reminder of postponed orders goes silent once a store holds 200 old postponed orders | failing test | [F-45](../02-fix-plan.md#f-45) |
| [A-119](#a-119) | متوسط | Settings cards, a landing page and the store's look save the whole object with no version: two people — or two windows — silently undo each other | code read (independently re-read: confirmed) | [F-46](../02-fix-plan.md#f-46) |
| [A-120](#a-120) | متوسط | The assistant's doors run the heaviest report on every question, outside the reports lane, and one of them reads every customer of the store | code read (independently re-read: confirmed) | [F-48](../02-fix-plan.md#f-48) |
| [A-121](#a-121) | متوسط | «إيقاف مؤقت» on a store acts on one press, with no question and no word: the shop's public page and the Zaki Pages order door go down | run in the local app | [F-43](../02-fix-plan.md#f-43) |
| [A-122](#a-122) | منخفض | «البلدان والمتاجر»: a refused «المنطقة الزمنية» / «بادئة البلد» stays in its box as if saved, and two quick presses on «أيام العطلة» lose the first | code read (independently re-read: confirmed) | [F-46](../02-fix-plan.md#f-46) |

---

<a id="a-109"></a>
## A-109 — The nightly backup never reaches the database: `pg_dump` is given the URL in `PGDATABASE`, which libpq reads as a database NAME

| | |
|---|---|
| Severity | **حرج** (critical) — the area auditor proposed عالي; see the lead's note |
| Area | Reports, jobs, settings and administration |
| Class | logic |
| Proof | run in the local app + failing test |
| Closed by | [F-03](../02-fix-plan.md#f-03) |
| Found as | `admin-01` |

**Where**

`src/lib/backup.ts:96-98` (`run('pg_dump', ['--format=custom','--no-owner','--file', file], { env: { PGDATABASE: url } })`) · `src/lib/jobs/definitions/daily-backup.ts` (`run` calls `takeBackup` at 03:00) · `scripts/restore-drill.ts:40` (same `PGDATABASE: url` for `psql`) · `src/lib/backup.test.ts:145` (pins only the source text `PGDATABASE: url`) · `docker-compose.yml` (`DATABASE_URL: postgresql://…@salesflow-db:5432/…?schema=public&connection_limit=10&pool_timeout=20`) · `Dockerfile` (`postgresql16-client`) · `DEPLOY.md:59` (`pg_dump "$DATABASE_URL" …`)

**What happens**

libpq expands a connection URI only when it is the `dbname` PARAMETER. In the environment variable `PGDATABASE` the whole URL is taken as a database name; host, port and user fall back to defaults, so `pg_dump` dials the local unix socket inside the app container, where there is no PostgreSQL. `takeBackup` throws «pg_dump فشل…» every night; after 12 consecutive failures the job is parked (GAVE_UP) and is not tried again until «أعد تفعيلها». The only test of this function reads the source text, and its header says the real dump is «the DRILL» — whose script has the same line. Separately, the manual command in `DEPLOY.md:59` fails on the deployment's URL too: `pg_dump: error: invalid URI query parameter: "schema"` (measured with pg_dump 16.15, the image's major version).

**What should happen**

the dump is taken from the server named in `DATABASE_URL`, with the password still off the command line.

**Steps to reproduce**

1. Deployment as in `docker-compose.yml` (database in another container). 2. Wait for 03:00 store time, or an owner with `settings.jobs` opens «المهام المجدولة» and presses «شغّلها الآن» on `daily-backup`. 3. The run is FAILED with `connection to server on socket "/var/run/postgresql/.s.PGSQL.5432" failed`. 4. `/app/backups` stays empty.

**Proof**

test-proof — [`admin/the-nightly-backup-reaches-the-database-its-url-names.test.ts.md`](../proofs/admin/the-nightly-backup-reaches-the-database-its-url-names.test.ts.md) (calls the real `takeBackup` with a URL on 127.0.0.1 port 1, loopback only):
```
× a plain URL: the failure names 127.0.0.1 port 1, not the local socket
× the URL as docker-compose writes it (Prisma’s ?schema=…&connection_limit=…): still the URL’s host
AssertionError: pg_dump لم يقرأ العنوان من DATABASE_URL: expected 'pg_dump فشل: pg_dump: error: connecti…' to contain '127.0.0.1'
+ pg_dump فشل: pg_dump: error: connection to server on socket "/var/run/postgresql/.s.PGSQL.5432" failed: No such file or directory
```
Control (same machine, same binary): the plain URL as `--dbname=` answers `connection to server at "127.0.0.1", port 1 failed: Connection refused` — the URL is honoured there.

**Who is hurt**

owner — there is no backup of orders, money and stock while the system has a job, a health reader (`backupHealth`) and documents that say there is one. The failure is visible only on «المهام المجدولة» and, if `TELEGRAM_ALERT_CHAT_ID` is set, in the watchdog's «لم تعمل» alert.

**Confidence** — high — measured on pg_dump 16.15; one run inside the real image would make it absolute.

**Backlog** — none found (`LAUNCH_LEDGER.md` H1 says backups were «MISSING» before the job; `docs/ops/PRE-DEPLOY-30-10.md:279` knows only the missing volume)

**Lead's note** — The auditor proposed عالي. The lead ran the job's own command against the local database and raised it to حرج: `PGDATABASE=<the database URL> pg_dump --format=custom --no-owner --file a.dump` (pg_dump 16.15) answered `connection to server on socket "/var/run/postgresql/.s.PGSQL.5432" failed` and left a 0-byte file; the same URL passed as `--dbname=` wrote an 879,511-byte dump. If production runs this job as written, no nightly backup exists. This audit may not look at production: the first thing to do is to look at the backups folder on the server (see 03-decisions-for-ahmad.md).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-03](../02-fix-plan.md#f-03))

rule — the backup dials exactly what the app dials, and its test is one that connects. Code — in `takeBackup` (and `restore-drill.ts`) parse `DATABASE_URL` with `new URL()` and pass `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE` (path without `/`), plus `PGSSLMODE` from `sslmode`; drop Prisma-only query parameters (`schema`, `connection_limit`, `pool_timeout`); when `schema` is not `public` pass `--schema`. Correct `DEPLOY.md:59` the same way. Tests — the proof above must pass; keep `backup.test.ts` but replace line 145's source-text pin with the behaviour. Risk — a percent-encoded password must be decoded; `backup.test.ts` (prune/health/name) protects the rest. migration: no · money/stock/customer-data: no (it is the copy of all of them).

---

<a id="a-110"></a>
## A-110 — «الحملات»: «أُنفق» is the campaign's spend since it began, set against the orders of the chosen period — and the screen opens on «اليوم»

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Reports, jobs, settings and administration |
| Class | money |
| Proof | failing test |
| Closed by | [F-34](../02-fix-plan.md#f-34) |
| Found as | `admin-04` |

**Where**

`src/app/api/growth/campaigns/route.ts:43` (`campaignWindow(q)`), `:62` (`campaignPerformance({ companyId, storeId, start, end })`), `:76` (`const spend = Number(c.spend);`), `:128` (`money: campaignResult(spend, row)`), `:132-141` (comment «What the shop actually spent and made in the window» + totals) · `src/lib/ads/sync.ts:72-76` (`windowFor`: campaign start → today), `:168-173` (writes that into `campaign.spend`) · `src/lib/campaigns.ts` `campaignResult` (`net = revenue − spend`, `roas`, `costPerOrder`, `costPerDelivered`) · `src/components/screens/CampaignsScreen.tsx:126` (`useState<string>('today')`), `:129`, row cells `:592-606`

**What happens**

orders, revenue and deliveries are those created in the period; spend is the whole life of the campaign (synced) or the one figure the seller typed. On «اليوم» a campaign that spent 10 a day for 30 days shows «أُنفق 300 · عاد 25 · الفرق −275»; «كلفة الطلب» is 300 ÷ today's orders. Only «كل الوقت» compares like with like.

**What should happen**

the route's own sentence — what was spent and made in the window; where a period's spend is not known (a typed total), say so instead of subtracting the total.

**Steps to reproduce**

1. A linked Meta campaign running 30 days, 10 a day. 2. Open «الحملات» (period «اليوم»). 3. Header and row: «أُنفق» is 300. 4. Press «كل الوقت»: «أُنفق» is still 300 and «عاد» is now thirty days of orders.

**Proof**

test-proof — [`admin/the-campaigns-header-spends-only-what-the-period-spent.test.ts.md`](../proofs/admin/the-campaigns-header-spends-only-what-the-period-spent.test.ts.md) (real GET; the fake database also holds the thirty `ad_spend_days` rows and answers them by date, so a fix that reads them passes):
```
× a campaign that spent 10 a day for thirty days: «أُنفق» for today is not its 300 of a lifetime
AssertionError: «أُنفق» لليوم = 300 (إنفاق الحملة منذ بدايتها) مقابل طلبات يوم واحد — «الفرق» = -275: expected 300 to be less than 300
```

**Who is hurt**

owner and media buyer — a profitable campaign reads as a heavy loss on every period shorter than its life and gets paused; the smart cards are worked out from the same pair (`campaignInsights`).

**Confidence** — high

**Backlog** — none found (RV2510/RV2511 are about the per-day feed, not this screen)

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-34](../02-fix-plan.md#f-34))

rule — spend and revenue are read over the same days. Code — for linked campaigns sum `ad_spend_days` (`campaignId` = `externalId`, `date` in the window; the 00:10/06:00 pulls already fill it) in the GET; for typed campaigns either show the total only under «كل الوقت» and «—» elsewhere, or spread it over the campaign's days (owner's choice). Tests — the proof; one for a typed campaign on «اليوم»; `campaigns.test.ts` keeps `campaignResult`. Risk — `ad_spend_days` holds only what was pulled: a campaign older than the first pull reads low; say «منذ …». migration: no · money: yes (displayed figures change; nothing stored changes).

---

<a id="a-111"></a>
## A-111 — Spend pulled from the ad platform is in the ad ACCOUNT's currency, but is stored, labelled and subtracted as the STORE's currency

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Reports, jobs, settings and administration |
| Class | money |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-34](../02-fix-plan.md#f-34) |
| Found as | `admin-08` |

**Where**

`src/app/api/settings/ad-accounts/route.ts:166` (`currency: account.currency` returned once at connect, never stored) · `src/components/settings/AdAccountsCard.tsx:154` (toast «تم ربط … — العملة ${json.currency}») · `src/lib/ads/meta.ts:222` (`fields: 'campaign_id,campaign_name,spend,impressions,clicks'` — no currency) · `src/lib/ads/sync.ts:168-173` (`spend = Number((exact?.spend ?? row.spend).toFixed(2))` → `campaign.spend`) · `src/app/api/growth/campaigns/route.ts:76,128,163` (`currency: country.currencyCode`) · `src/components/screens/CampaignsScreen.tsx:592-598` (`unit={currency}`) · `src/lib/campaigns.ts` `campaignResult`

**What happens**

an ad account billed in USD connected to a store whose currency is JOD (or SYP) shows «أُنفق · من ميتا 120 JOD» for a spend of 120 USD and subtracts 120 from revenue in JOD. No conversion, no warning, no stored account currency; `grep currency src/lib/ads/sync.ts src/lib/ads/import.ts src/lib/ads/index.ts` is empty. `toFixed(2)` also drops the third decimal of a 3-decimal currency.

**What should happen**

spend carries its currency; «الفرق» and «العائد» are computed in one currency or not at all.

**Steps to reproduce**

1. Store currency JOD. 2. «بكسل الإعلانات» → connect a Meta account billed in USD: the toast says «العملة USD». 3. «الحملات» → «اسحب الإنفاق»: the row reads the USD figure with «JOD» beside it and «الفرق» subtracts it from JOD revenue.

**Proof**

code-proof —
`sync.ts:168` `const spend = Number((exact?.spend ?? row.spend).toFixed(2));`
`sync.ts:171-173` `await db.campaign.update({ where: { id: c.id }, data: { spend, spendSource: 'SYNCED', lastSyncAt: new Date() } });`
`campaigns/route.ts:163` `currency: country.currencyCode,`
`ad-accounts/route.ts:166` `currency: account.currency,` (response only).

**Who is hurt**

owner and media buyer — return on spend wrong by the exchange rate; money.

**Confidence** — medium — the chain is certain; whether today's accounts differ from their store's currency needs the owner (the connect toast shows it).

**Backlog** — none found (RV2511 is about `min(currency)` in the per-day feed)

**Independent check of `admin-08`** — CONFIRMED

- Evidence re-read: src/lib/ads/sync.ts:168 — `const spend = Number((exact?.spend ?? row.spend).toFixed(2));` then `:171-174` `await db.campaign.update({ where: { id: c.id }, data: { spend, spendSource: 'SYNCED', lastSyncAt: new Date() }, });` — no currency is read (`grep -i currency` on sync.ts, import.ts and index.ts: no line).
  src/app/api/growth/campaigns/route.ts:163 — `currency: country.currencyCode,` with `:128` `money: campaignResult(spend, row),` → src/lib/campaigns.ts:233 `net: round(revenue - money),`
  src/app/api/settings/ad-accounts/route.ts:166 — `currency: account.currency,` in the answer only; the upsert at `:122-146` stores no currency and `model AdAccount` has no such column.
- Corrections: none on the chain; all cited lines hold. Worth adding: the per-day feed does carry the currency (src/lib/ads/meta.ts:275 `…,inline_link_clicks,account_currency'`), so only the campaign-level pull (`meta.ts:222`) is blind; and the connect toast shows the currency only when there is no warning (src/components/settings/AdAccountsCard.tsx:154 `text: json.warning || …العملة ${json.currency}`). No connect-time comparison with the store's currency exists.
- Backlog: not in the backlog — grep `ad-accounts|AdAccount|account.currency|عملة الحساب` finds RV168 (BACKLOG_P2.md:321, a permission hook) and RV370 (:523, a categories and campaigns dialog). RV2511 (:2348) is `min(currency)` in the per-day `ad-spend` grouping — as the finding says.
- On the severity: conditional — displayed figures only (spend, difference, return), and only when an ad account is billed in a currency other than the store's; high if the owner has one such account, nothing otherwise.

**Lead's note** — Conditional: it changes displayed figures only (spend, difference, return), and only when an ad account is billed in a currency other than the store's — عالي if the owner has one such account, nothing otherwise. The per-day feed already carries `account_currency`; only the campaign-level pull is blind.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-34](../02-fix-plan.md#f-34))

rule — a figure is never shown under a currency it was not measured in. Code — store `currency` on `AdAccount` at connect (nullable column); at sync either refuse to subtract when it differs from the store's and show «أُنفق 120 USD» with «الفرق —», or convert with the day's stored rate (`exchange-rates.ts`) and say «بسعر …». Tests — connect USD to a JOD store → the GET never returns a `net` mixing them. Risk — existing rows have no currency: treat null as «unknown» and ask once. migration: yes (one nullable column, additive) · money: yes (displayed figures).

---

<a id="a-112"></a>
## A-112 — Coming back to the tab — or saving a neighbouring card — wipes everything typed and not saved: «الذكاء الاصطناعي والنصوص» and the store's design screens

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Reports, jobs, settings and administration |
| Class | draft-loss |
| Proof | failing test |
| Closed by | [F-09](../02-fix-plan.md#f-09) |
| Found as | `admin-06` · `storefront-01` (found by more than one auditor, merged) |

*Title as the auditor wrote it:* «الذكاء الاصطناعي والنصوص» throws away everything typed and not saved whenever the window comes back — or a neighbouring card is saved

**Where**

`src/components/screens/AiSettingsScreen.tsx:197-240` (`load`: `:200 setSettings(json.settings)`, `:214 setDrafts(json.settings?.prompts ?? {})`, `:232-234 setLocalUrl/setCompatUrl/setCompatModel`), `:242` (`useLiveRefresh(load)`), `:285` (`await load()` after the main save), `:746` (`<AiSpendCapCard … onSaved={load} />`) · `src/hooks/useLiveRefresh.ts:171-176` (calls `load` on `visibilitychange`, window `focus`, `online`)

**What happens**

the screen re-reads the server on every return to the tab or window and replaces the prompt drafts, the chosen provider and model, the per-assistant routing and the typed server addresses with what is stored. The same reload runs when «احفظ السقف» is pressed. No message is shown.

**What should happen**

a reload never replaces a field the person has changed and not saved (or the screen does not live-refresh while dirty).

**Steps to reproduce**

1. Owner (`settings.manage`) → «الذكاء الاصطناعي والنصوص» → «النصوص والقوالب» → open «الملخّص اليومي». 2. Type a new wording. 3. Go to another window to copy a paragraph and come back (or go to «المزوّد والمفتاح» and press «احفظ السقف»). 4. The box holds the saved text again.

**Proof**

test-proof — [`admin/the-ai-screen-keeps-what-is-typed-when-the-window-comes-back.test.tsx.md`](../proofs/admin/the-ai-screen-keeps-what-is-typed-when-the-window-comes-back.test.tsx.md) (jsdom, the real screen and the real hook; the repo's neighbouring tests replace the hook with a single first load, which is why they do not see it):
```
× is still in its box after the owner goes to another window and comes back
AssertionError: ما كتبه المالك ولم يحفظه اختفى عند العودة للنافذة: expected 'النص المحفوظ' to be 'نصّ جديد يكتبه المالك ولم يحفظه بعد'
```

**Who is hurt**

owner — prompt writing is copy-and-paste work between windows; the text is lost silently each time.

**Confidence** — high

**Backlog** — none found

**Also found as `storefront-01`** — *Returning to the tab wipes every unsaved edit on the store's design screens*

- Where: - `src/hooks/useLiveRefresh.ts:65` (`MIN_GAP_MS = 3_000`), `:166-176` — `onReturn` runs the screen's `load` on `visibilitychange`, `window focus` and `online`.
  - `src/components/screens/StoreThemeScreen.tsx:202-229` — `load`: `setLoading(true)` … `history.reset(data.theme);` `setSaved(data.theme);` · `:231` `useLiveRefresh(load);` · `:409` `if (loading)` draws the spinner instead of the editor.
  - `src/components/screens/StoreDesignScreen.tsx:82-96` — `load`: `setLoading(true)` … `history.reset(got.draft);` · `:98` `useLiveRefresh(load);` · `:155` `if (loading || !data)` unmounts the builder.
  - Same pattern, by reading only (not tested): `StoreMenusScreen.tsx:46-62` (`setMenus(data.menus)` is the edited state itself), `StoreSearchScreen.tsx:55-75` (`setSynonyms` / `setCategories`), `StoreLanguagesScreen.tsx:35-52` (`setLanguage`), `StoreDomainScreen.tsx:87-100` (`setDraft(got.domain ?? '')`).
  - Checked and not affected: `StorePagesScreen` (the open page is a separate `draft` state), `StoresScreen` (the card keeps its own text), `LandingPageDetailScreen` (`useLiveRefresh(loadDomain)` only), `LandingPageEditorScreen` (no live refresh).
- What that auditor saw: these screens are editors — nothing is written until «احفظ المسوّدة» / «حفظ». Looking at another window or tab for more than 3 seconds and coming back re-reads the server and puts the SERVER copy over the editor: the unsaved change is gone, the undo history is reset, «احفظ المسوّدة» is disabled again, and no message is drawn.
- Proof: test-proof — [`storefront/unsaved-store-edits-survive-returning-to-the-tab.test.tsx.md`](../proofs/storefront/unsaved-store-edits-survive-returning-to-the-tab.test.tsx.md) (real `StoreThemeScreen` and `StoreDesignScreen`; network mocked; `window` `focus` dispatched 60 s later; the control proves the return really re-reads `/api/store/theme`).
  ```
  Tests  2 failed | 1 passed (3)
  × «القالب والألوان» — an unsaved change > is still on the screen after she looks at another window and comes back
    AssertionError: التعديل غير المحفوظ انمسح لما رجعت للتبويب: expected true to be false
  × «الصفحة الرئيسية» — an unsaved block > is still on the canvas after she looks at another window and comes back
    AssertionError: البلوكات غير المحفوظة انمسحت لما رجعت للتبويب: expected '0' to be '2'
  ```
- Backlog: none found (RV1048 is a different act: installing a design over the draft).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-09](../02-fix-plan.md#f-09))

*`admin-06`* — rule — a background read may refresh what is shown, never what is being edited. Code — keep `saved` and `draft` apart in `AiSettingsScreen`: on reload update only keys whose draft equals the previous saved value; pass `{ enabled: !dirty }` to `useLiveRefresh`; make `AiSpendCapCard.onSaved` refresh only `spendCap`/`usage`. Tests — the proof; one for «احفظ السقف» with a dirty prompt; `the-ai-screen-keeps-what-it-shows.test.tsx` and `the-ai-screen-is-on-the-kit.test.tsx` keep the controls. Risk — a key deleted by another admin stays shown until the next clean reload. migration: no · money/stock/customer-data: no.

*`storefront-01`* — rule — a refresh-on-return is for screens that show data; a screen with unsaved edits is paused until saved or discarded. Code — pass `enabled: !dirty` to `useLiveRefresh` in the six screens (precedent: `src/components/screens/ProductBarcodesScreen.tsx:46` `useLiveRefresh(load, { enabled: !open })`), or one new hook option (`pauseWhile: () => boolean`, read inside `run('return')`); stop flipping `loading` to true on a re-read so the editor is not unmounted (`StoreThemeScreen` already computes `dirty`, `:245`). Tests — the two failing cases above must pass; `src/hooks/useLiveRefresh.test.tsx` stays green. Risk — low (a paused editor no longer sees another person's save; see A-119). Migration: no. Money/stock/customer-data: no.

---

<a id="a-113"></a>
## A-113 — «ملخّص اليوم» is the last 90 days of every store, with different currencies added together, and is sent to the model as «لليوم»

| | |
|---|---|
| Severity | **متوسط** (medium) — the area auditor proposed عالي; see the lead's note |
| Area | Reports, jobs, settings and administration |
| Class | logic |
| Proof | failing test |
| Closed by | [F-34](../02-fix-plan.md#f-34) |
| Found as | `admin-05` |

**Where**

`src/app/api/ai/daily-summary/route.ts:78` (`todayStr = new Date().toISOString().split('T')[0]`), `:81` (`getCompanyAnalytics({ companyId, storeId: null }, { period: 'all' })`) · `src/lib/analytics.ts:27` (`MAX_WINDOW_DAYS = 90`), `:171` («الكل» → `windowStart()`), `:219` (`baseWhere = { companyId, ...(storeId ? { storeId } : {}), ...dateFilter }` — no store, no currency, no bench filter) · `src/lib/ai.ts:101` («هذه أرقام أداء المتجر المحقّقة لليوم») · `src/lib/ai-prompts.ts:69` («يُبنى من أرقام اليوم فقط») · `src/components/screens/AssistantScreen.tsx:191` («ملخّص اليوم (date)»), `:222-226` (`<Money>` in the current store's currency)

**What happens**

(a) the figures are 90 days; the model is told they are today's; (b) with stores in two currencies, `totalAmount`, cost, expenses and profit of both are summed as plain numbers and drawn with the currency of the store the reader happens to be in; (c) bench («منصّة تجريب») stores' orders are counted; (d) the row is keyed by the UTC date, so a summary made between 00:00 and 03:00 store time overwrites yesterday's.

**What should happen**

today's figures (store day), one currency per figure or a stated conversion, no bench store.

**Steps to reproduce**

1. Owner (`ai.use` + `finance.view` + all countries) opens «المساعد الذكي». 2. Presses «أعد توليد الملخّص». 3. The three figures under «ملخّص اليوم» are 90-day totals of all stores; compare with `/dashboard` → «اليوم».

**Proof**

test-proof — [`admin/the-summary-of-today-is-built-from-today.test.ts.md`](../proofs/admin/the-summary-of-today-is-built-from-today.test.ts.md) (real POST handler):
```
× reads a window of one day, not the ninety days of «الكل»
AssertionError: «ملخّص اليوم» قُرئ من نافذة طولها 91 يوماً (period=all): expected 2183.999999722222 to be less than or equal to 24.01
```
code-proof for (b)/(c): `analytics.ts:219` above; `grep -n "currency\|exchange\|isTest" src/lib/analytics.ts` returns nothing.

**Who is hurt**

owner — reads and forwards a «today» that is a quarter, in a mixed currency; the provider is sent the same.

**Confidence** — high

**Backlog** — none found

**Lead's note** — The auditor proposed عالي. Graded متوسط by the lead: a wrong figure in a summary and in what the model is told, no order or money written.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-34](../02-fix-plan.md#f-34))

rule — the summary reads the day it names. Code — `{ period: 'today' }` cut in each store's timezone (after A-114), one `aiContext` per store (or per currency) excluding `isTest`, key the row by the local date; show each figure with its own currency. Tests — the proof; one with two stores of different currencies asserting no single sum; one for the bench. Risk — the stored `metricsJson` shape changes (the screen reads `total_orders`, `revenue`, `net_profit`): keep those keys per store. migration: no · money: yes (displayed/sent figures only).

---

<a id="a-114"></a>
## A-114 — «اليوم», «أمس» and every picked day are cut at the server's midnight (UTC), three hours after the store's: the dashboard, the «تاريخ الطلب» filter with its counters and arrows, and «أكّدتها اليوم» on «شغلي»

| | |
|---|---|
| Severity | **متوسط** (medium) — the area auditor proposed عالي; see the lead's note |
| Area | Reports, jobs, settings and administration |
| Class | logic |
| Proof | failing test + code read |
| Closed by | [F-33](../02-fix-plan.md#f-33) |
| Found as | `admin-07` · `orders-13` · `confirmation-09` (found by more than one auditor, merged) |

*Title as the auditor wrote it:* «اليوم», «أمس» and every picked day are cut at the server's midnight (UTC), three hours after the store's; the tiles and the chart of the same dashboard disagree

**Where**

`src/lib/analytics.ts:113-173` (`getDateRange`: `:125-126` `startOfLocalDay` / `endOfLocalDay`; `:133-134` `new Date(now.getFullYear(), now.getMonth(), now.getDate())`) · `src/lib/local-day.ts:17-26` (`new Date(y, m-1, d)`) · `src/lib/daily-series.ts:65,90` (the chart: `profitWindow(from, to, timeZone)`, `localDay(at, timeZone)`) · `src/components/screens/DashboardScreen.tsx` (sends `period=today|yesterday`; for 7/30 days and custom, store-clock keys from `presetRange(option, now, timeZone)`) · `src/lib/campaign-window.ts:22-23` · same function behind `/api/growth/attribution`, `/api/settings/channels/performance`, `/api/analytics/performance`, `/api/orders/confirmation/team`, `/api/finance` · pinned mechanically by `src/lib/analytics-window.test.ts:78-81` (start = `new Date(2026, 8, 21)`)

**What happens**

for a store in Amman/Damascus (UTC+3, no DST since 2022) an order taken between 00:00 and 03:00 store time is in «أمس» on the tiles and in «اليوم» on the chart under them; at 00:30 store time «اليوم» on the tiles is the store's whole yesterday from 03:00. A picked range «11/12 → 11/12» excludes 00:00–03:00 of the 11th and includes 00:00–03:00 of the 12th. Month boundaries shift the same three hours.

**What should happen**

one «day» per store — the store's (`Country.timezone`), on every report.

**Steps to reproduce**

1. Store in Jordan. 2. Create an order at 00:30 Amman time on 11/12. 3. `/dashboard` → custom range 11/12 → 11/12: the chart's bar for 11/12 counts it, the tiles do not. 4. Pick 10/12 → 10/12: now the tiles count it.

**Proof**

test-proof — [`admin/the-tiles-and-the-chart-cut-the-same-day-at-the-stores-midnight.test.ts.md`](../proofs/admin/the-tiles-and-the-chart-cut-the-same-day-at-the-stores-midnight.test.ts.md) (TZ=UTC as in the image; the store's zone is handed to `getDateRange` in both shapes a fix could take):
```
× a picked day: the tiles’ window is the chart’s window for the same day of the store
AssertionError: طلب الساعة 00:30 بتوقيت المتجر يوم 11/12 خارج نافذة البطاقات (2026-12-11T00:00:00.000Z → 2026-12-11T23:59:59.999Z) وداخل نافذة الرسم (2026-12-10T21:00:00.000Z)
× «اليوم» at 00:30 store time starts at the store’s midnight — it is not the whole of the store’s yesterday
Expected: "2026-12-10T21:00:00.000Z"   Received: "2026-12-10T00:00:00.000Z"
```

**Who is hurt**

owner and supervisors — daily figures, agent comparisons and campaign periods are each off by the late-night hours; two numbers on one screen disagree.

**Confidence** — high

**Backlog** — RV2515 · RV2560 · RV1082 (class known and open; the tiles-vs-chart disagreement on one screen and the campaigns door are not listed)

**Also found as `orders-13`** — *the «تاريخ الطلب» filter cuts days at UTC midnight — in the list, the counters and the arrows*

- Where: src/app/api/orders/route.ts:73-74 · src/lib/order-list-query.ts:35-36 · src/app/api/orders/[id]/route.ts:267-268 (`new Date(`${from}T00:00:00.000Z`)` / `T23:59:59.999Z`)
- What that auditor saw: in Jordan and Syria (UTC+3) an order created between 00:00 and 02:59 local time is listed under the day before.
- Proof: code-proof (the three lines above).
- Backlog: RV2560

**Also found as `confirmation-09`** — *Two clocks for «اليوم» on «شغلي»: «أكّدتها اليوم» is the server's day, «أرقامي اليوم» the store's*

- Where: `src/app/api/confirmation/mine/route.ts:293-297,341` (`startOfLocalDay(localDayKey(now))`), `src/lib/local-day.ts` (`new Date(y, m - 1, d)` — the process's zone; this container reports UTC and sets no TZ), `src/lib/shughli/my-day.ts:37-44` (`storeDayOf(now, timezone)`); the same split in `src/app/api/performance/scorecard/route.ts:33-38` (window edges by the server's day, rows by the store's day)
- What that auditor saw: with the stores at UTC+3 the desk's day runs 03:00 → 03:00 store time. Between midnight and 03:00 «أكّدتها اليوم» still lists yesterday while «أرقامي اليوم» has started from zero; an order confirmed at 02:00 is filed under the day before. The scorecard's first day of a window loses its first three hours.
- Proof: test-proof — [`confirmation/todays-confirmed-and-todays-numbers-start-the-day-together.test.ts.md`](../proofs/confirmation/todays-confirmed-and-todays-numbers-start-the-day-together.test.ts.md):
  ```
  × at 01:30 in Amman (a late shift after midnight) both read the same calendar day
  AssertionError: expected '2026-12-10T00:00:00.000Z' to be '2026-12-10T21:00:00.000Z'
  × an order confirmed at 02:00 in Amman belongs to the day it was confirmed on, on both
  ```
- Backlog: RV1082 · RV2515.

**Independent check of `orders-13`** — CONFIRMED

- Evidence re-read: src/app/api/orders/route.ts:73-74 — ``if (from) createdAt.gte = new Date(`${from}T00:00:00.000Z`);`` / ``if (to) createdAt.lte = new Date(`${to}T23:59:59.999Z`);``. The same two lines are at src/lib/order-list-query.ts:35-36 (used by the summary door) and src/app/api/orders/[id]/route.ts:267-268.
- Corrections: none. None of the three files reads a time-zone parameter (grep).
- Backlog: RV2560 — the door `orders/route.ts` reads `from`/`to` as UTC days, six screens do not pass `timeZone`, the summary has no test. It is exactly this for the list and the summary; the arrows' copy is not named in it.
- On the severity: fits.

**Lead's note** — One class found by three auditors on the server side (the dashboard and reports, the orders list, the desk). The auditor of the dashboard proposed عالي; graded متوسط by the lead (wrong report figures for three hours of the day). The backlog knows the class: RV2515, RV2560, RV1082. Its client-side twin is A-115.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-33](../02-fix-plan.md#f-33))

*`admin-07`* — rule — the backlog's own (RV2515): one «اليوم», from the server, in the store's timezone. Code — `getDateRange(filter, timeZone)` built on `dayRange`/`profitWindow` (`profit-to-date.ts`, `real-date.ts`); every caller passes `country.timezone` from `requireContext`; `answerAnalytics` gets the country; `campaignWindow` likewise. Tests — the proof; update `analytics-window.test.ts:78`; add 00:30 and month-edge cases per door. Risk — every report's daily numbers move by the 00:00–03:00 slice once; the `heavyOnce` key must include the zone; `all-means-all.test.ts` and `analytics-window.test.ts` protect the window logic. migration: no · money: yes (displayed figures only).

*`orders-13`* — build the bounds from the store's time zone (the helper the reports already use). Tests: one per door. Risk: low. migration no.

*`confirmation-09`* — logical rule — the day of a store's number is the store's. Code — `mine/route.ts`: `storeDayOf(now, country.timezone)` (for `?day=`, `zonedTimeToInstant`); the scorecard window the same. Tests: the file above. Risk — other readers of `local-day.ts` keep the old edge until moved (RV2515 lists them). Migration no. Money/stock/customer-data no.

---

<a id="a-115"></a>
## A-115 — «اليوم» and «غداً» are taken from the UTC date on 15 client lines: between 00:00 and 03:00 store time «بكرة» is today and yesterday can be picked

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Reports, jobs, settings and administration |
| Class | logic |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-33](../02-fix-plan.md#f-33) |
| Found as | `frontend-07` |

**Where**

(every `toISOString().slice(0, 10)` / `.split('T')[0]` / `.slice(0, 7)` of NOW in system-side components; the repo's own rule: `src/lib/local-day.ts` — «Not `toISOString().slice(0, 10)`: that is the UTC day», repeated at `src/components/ui/DateRange.tsx:81`) - agent's desk: `src/components/screens/confirmation/ActionDialogs.tsx:122` (default date of «تأجيل الطلب» = now+24h, UTC), `:127` (`today` → the picker's minimum), `:317`, `:319`; `src/components/screens/confirmation/shughli/InlineChoices.tsx:33` (`dayFromNow` for «بكرة» / «بعد بكرة» / «بعد 3 أيام»), `:52`
- shipping: `src/components/ops/DelayShipmentDialog.tsx:70`, `:82`, `:96` (`dayAfter(n)` for «غداً» / «بعد يومين» / «بعد 3 أيام» / «بعد أسبوع»)
- money: `src/components/screens/FinanceProfitScreen.tsx:239` (expense date), `src/components/screens/finance/ClosingScreen.tsx:46`, `src/components/screens/CommissionSettingsScreen.tsx:100` (`period()` = the MONTH), `:451`, `:883`
- `src/components/screens/CampaignsScreen.tsx:669`
- display only (a stored instant printed as its UTC date): `settings/PasskeySection.tsx:140,142`, `screens/finance/ClosingScreen.tsx:206`, `screens/WinbackScreen.tsx:104`; a file name: `screens/ShipmentsNewScreen.tsx:346`; `confirmation/rules-editor/simple/analysis/ExperimentCard.tsx:22` works in UTC days on purpose — not counted.
- the date is then sent as a LOCAL clock time: `src/components/screens/ConfirmationMineScreen.tsx:899-900` (`new Date(`${value.date}T10:00:00`)`), `src/components/ops/DelayShipmentDialog.tsx:98` (`new Date(`${day}T09:00:00`)`)

**What happens**

Damascus and Amman are UTC+3. At 01:00 on the 10th (22:00Z of the 9th), now+24h has the UTC date «…-10»: the agent presses «بكرة» (or leaves the default of «تأجيل الطلب») and the order comes due TODAY at 10:00; «غداً» on a shipment holds it until today 09:00; the picker's minimum is the 9th; an expense typed just after midnight on the 1st is dated in the previous month, and the commission screen opens on the previous month.

**What should happen**

the day the screen calls today is the store's day — at least the browser's local day (`localDayKey`, as `DateRange` already does).

**Steps to reproduce**

1. Set the machine clock to 01:30 (UTC+3). «شغلي» → an order → «أجّل» → «بكرة». 2. `POST /api/orders/:id/confirmation` carries `nextFollowUpAt` = today 07:00Z (today 10:00 local). 3. «إنشاء شحنة» → a ready order → the delay dialog → «غداً»: the hold ends today 06:00Z.

**Proof**

code-proof — `ActionDialogs.tsx:122` `date: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10),`; `InlineChoices.tsx:33` `const dayFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);`; `DelayShipmentDialog.tsx:96` `const dayAfter = (n: number) => new Date(openedAt + n * 86_400_000).toISOString().slice(0, 10);` — at 22:00Z of day D−1 (01:00 local of day D) each gives day D for «+1 day».

**Who is hurt**

girls and customers (a call promised for tomorrow comes due the same morning), shipping (a parcel held «until tomorrow» is offered again today), money (an expense or a commission period in the wrong month for three hours a night).

**Confidence** — high (date arithmetic). Whether anybody works between 00:00 and 03:00 is the owner's to say.

**Backlog** — RV1925 names three of these files (the expense form, `CommissionSettingsScreen`, `ClosingScreen`); the desk, the inline choices, the shipment delay and the campaigns editor are not in it.

**Independent check of `frontend-07`** — CONFIRMED

- Evidence re-read: src/components/screens/confirmation/shughli/InlineChoices.tsx:33 — `const dayFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);`. The UTC date is then read as a local day: src/components/screens/ConfirmationMineScreen.tsx:900 — ``const at = new Date(`${value.date}T10:00:00`);``. The rule it breaks: src/lib/local-day.ts:31 — «Not `toISOString().slice(0, 10)`: that is the UTC day».
- Corrections: none. All 15 lines and the two local-clock lines open at the cited numbers and say what is quoted. The arithmetic holds: 01:00 local on day D is 22:00Z of D−1, plus 24 hours gives the UTC date D, so «بكرة» is D at 10:00 local. The server does not stop it: the door's only date check is "in the future" (src/app/api/orders/[id]/confirmation/route.ts:415 — `if (d.getTime() < now.getTime() - 60_000) {`).
- Backlog: as the finding states. RV1925 names the expense form, `CommissionSettingsScreen` and `ClosingScreen`. RV2515 (which «اليوم» the date box means) and RV2655 (preview dates from UTC, display only) are neighbours. The desk's postpone, the inline choices, the shipment delay and the campaigns line are not in the backlog.
- On the severity: fits only if somebody works between 00:00 and 03:00 store time, as the finding says; otherwise منخفض.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-33](../02-fix-plan.md#f-33))

replace the 15 derivations with `localDayKey(new Date(…))` (or a store-zone helper fed by the shell's country); add a guard test «no `toISOString().slice(0, 10)` of now in `src/components`», the display lines listed as exceptions or fixed too. Tests: fixed clock at 22:30Z for «بكرة», the postpone default and the expense default. Risk: low. Migration: no. Money/stock/customer-data: the expense DATE default changes; no arithmetic.

---

<a id="a-116"></a>
## A-116 — Every page throws a React hydration error for browsers in Damascus or Amman: the watermark prints the local clock on the server (UTC) and on the client

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Reports, jobs, settings and administration |
| Class | frontend |
| Proof | run in the local app |
| Closed by | [F-33](../02-fix-plan.md#f-33) |
| Found as | `lead-08` |

**Where**

`src/components/shell/Watermark.tsx:10` (`useState(() => watermarkText(viewer, new Date()))` — runs in the server render and again at hydration), `src/lib/exposure.ts:160-162` (`now.getHours()` / `getMinutes()` — the local zone of whoever runs it).

**What happens**

the server (UTC) renders «… · 2026-12-10 10:31», the browser in Asia/Damascus hydrates with «… 13:31» → React error #418 on every load of every shell page; React throws the server HTML away and renders the page again on the client. With the browser in UTC the error appears only when the minute turns between the two renders.

**What should happen**

the first client render equals the server's (the stamp is written after mount).

**Steps to reproduce**

1. browser timezone Asia/Damascus or Asia/Amman. 2. open «لوحة التحكم», «الطلبات», «المحافظ». 3. the console shows «Minified React error #418».

**Proof**

runtime-proof — [`runtime/tz-hydration.mjs.md`](../proofs/runtime/tz-hydration.mjs.md):
```
UTC            /dashboard  pageErrors: 0      UTC            /orders  pageErrors: 0
Asia/Damascus  /dashboard  pageErrors: 1 Error: Minified React error #418 …   Asia/Damascus  /orders  pageErrors: 1 …   /finance/wallets 1
Asia/Amman     /dashboard  pageErrors: 1 …                                    Asia/Amman     /orders  pageErrors: 1 …   /finance/wallets 1
```

**Who is hurt**

girls and everyone (a full client re-render on every page, slower first paint on phones) · owner (an error on every load hides real ones)

**Confidence** — high

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-33](../02-fix-plan.md#f-33))

logical rule — «nothing that reads the clock is rendered on the server». Code: `Watermark.tsx` starts with an empty stamp and sets the text in `useEffect`. Tests: a render test that the server markup holds no time; the Playwright script above shows 0 errors in the three zones. Risk: none (the watermark appears a frame later). Migration no.

---

<a id="a-117"></a>
## A-117 — A job with a clock time that fails, or is killed mid-run by a deploy, is not tried again until the same hour tomorrow

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Reports, jobs, settings and administration |
| Class | logic |
| Proof | failing test |
| Closed by | [F-45](../02-fix-plan.md#f-45) |
| Found as | `admin-09` |

**Where**

`src/lib/jobs/tick.ts:104-106` (`deps.lastRun` → `isDue(job, startedAt, …)`) · `src/lib/jobs/runner.ts:59-61` (`lastRun`: newest run of ANY status) · `src/lib/jobs/schedule.ts:105-108` (`if (localDay(lastRunAt, timezone) === localDay(now, timezone)) return localMinutes(lastRunAt, timezone) < target;`) · `src/lib/jobs/definitions/daily-backup.ts` (comment: «the runner counts failures, backs off, and alerts after three») · `propose-penalties.ts` (`end.setHours(0,0,0,0)`; window = exactly yesterday) · acknowledged for one job only: `pull-ad-spend.ts:10-13` («a failed run counts as today's run»)

**What happens**

the runner's backoff ends and `isDue` answers «already run today». Affected: `daily-backup` 03:00, `pull-ad-spend` 06:00 (has its own inner retries), `propose-penalties` 07:00, `surface-postponed` 08:00, `stale-returns` 09:00, `closing-reminder` 16:45, `accrue-commission` 23:00, `pull-ad-spend-night` 00:10. «Alerts after three» failures therefore means three days; parking after 12 means twelve days. A failed penalties run is lost for good: the next run reads only its own yesterday. A «Redeploy» during a run leaves a RUNNING row (reaped after 30 min as failed) — same result.

**What should happen**

a failed clock-time run is retried after its backoff the same day (as interval jobs are: `tick.test.ts:181`).

**Steps to reproduce**

1. Stop the database for one minute at 23:00 store time (or redeploy at 23:00). 2. `accrue-commission` is FAILED. 3. «المهام المجدولة»: no second attempt until 23:00 next day.

**Proof**

test-proof — [`admin/a-nightly-job-that-failed-is-tried-again-the-same-night.test.ts.md`](../proofs/admin/a-nightly-job-that-failed-is-tried-again-the-same-night.test.ts.md) (the real `tick`, the repo's own harness shape):
```
× fails once at its hour, waits its backoff, and runs again the same night
AssertionError: المهمة فشلت عند ساعتها ولم تُجرَّب ثانيةً في اليوم نفسه — المحاولة التالية غداً: expected 1 to be greater than or equal to 2
✓ NEGATIVE: one that SUCCEEDED at its hour is not run again that day
```

**Who is hurt**

owner (a day with no backup / commission / reminder after one bad minute), supervisor (yesterday's lateness never proposed).

**Confidence** — medium — «retry the same day» is my reading of the runner's intent (backoff + alert-after-three); the owner may prefer once a day (see «قرار لأحمد»).

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-45](../02-fix-plan.md#f-45))

rule — «ran today» means «succeeded today». Code — `tick` passes the last SUCCEEDED start to `isDue` for clock jobs (the watchdog already reads it that way), keeping `retryAfter` and parking as the brakes; `propose-penalties` reads from its last success, not a fixed yesterday. Tests — the proof; `schedule.test.ts:39` must stay green for a SUCCEEDED run; `two-workers-one-job.test.ts`. Risk — a job failing all day now retries with backoff up to 12 times then parks: check alert noise. migration: no · money: indirectly (commission run).

---

<a id="a-118"></a>
## A-118 — The morning reminder of postponed orders goes silent once a store holds 200 old postponed orders

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Reports, jobs, settings and administration |
| Class | logic |
| Proof | failing test |
| Closed by | [F-45](../02-fix-plan.md#f-45) |
| Found as | `admin-10` |

**Where**

`src/lib/jobs/definitions/surface-postponed.ts:33-41` (`confirmationStatus: 'POSTPONED', postponedUntil: { not: null, lte: horizon }` — no lower bound — `take: 200`, no `orderBy`), `:62` (message with `postponedUntil?.toISOString().slice(0, 10)` — the UTC date), `:76` (`if (already) continue;`)

**What happens**

an order postponed and never decided keeps its old date and is read every morning; with 200 of those the read is full of orders already announced and the order due today is never read. `processed` is 0 and the run says «لا مؤجَّلات مستحقة». The date in the sentence is the UTC day (postponed to 01:00 store time on the 12th reads «حتى 11»).

**What should happen**

every postponed order whose day has come is announced once.

**Steps to reproduce**

1. Store with 200 POSTPONED orders whose date passed weeks ago. 2. Postpone one order to today 12:00. 3. 08:00 run: no «طلب مؤجَّل حان موعده» for it.

**Proof**

test-proof — [`admin/a-postponed-order-due-today-is-announced-behind-200-old-ones.test.ts.md`](../proofs/admin/a-postponed-order-due-today-is-announced-behind-200-old-ones.test.ts.md):
```
× 200 old postponed orders, all announced long ago, then one due today: today’s is announced
AssertionError: طلب مؤجَّل حان موعده اليوم لم يُعلَن: القراءة امتلأت بمئتي طلب قديم مُعلَن عنها: expected '' to contain 'JO-9001'
✓ NEGATIVE: with 199 old ones ahead of it the same order IS announced
```

**Who is hurt**

girls and supervisor — the bell stops reminding. I did not check whether the queue's own deferred-due basket still deals these orders (confirmation auditors' area).

**Confidence** — high on the mechanism; medium on reach (needs the count of stale POSTPONED orders per store).

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-45](../02-fix-plan.md#f-45))

rule — read what is newly due, newest first, all of it. Code — bound below (`postponedUntil >= now − N days`), `orderBy: { postponedUntil: 'desc' }`, page until short; write the date with the store's timezone (`dayIn`). Tests — the proof; `notification-jobs.test.ts` protects the audience. Risk — none on data. migration: no · money/stock/customer-data: no.

---

<a id="a-119"></a>
## A-119 — Settings cards, a landing page and the store's look save the whole object with no version: two people — or two windows — silently undo each other

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Reports, jobs, settings and administration |
| Class | race |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-46](../02-fix-plan.md#f-46) |
| Found as | `admin-11` · `storefront-08` (found by more than one auditor, merged) |

*Title as the auditor wrote it:* Settings cards save the whole object with no version: two people editing the same card silently undo each other

**Where**

`src/components/settings/MessageTemplatesCard.tsx:121-123` (`PUT /api/settings/messages` with `{ templates }` — the whole list; `:230` «احذف القالب» is local until saved) · `src/components/settings/PerformanceSettingsCard.tsx:70-72` (`PUT` with the whole `settings`) · `src/components/screens/AiSettingsScreen.tsx:249-281` (`prompts: drafts`, `assistants`) · routes `src/app/api/settings/{messages,performance,post-order-offer,queue-modes,game-numbers,ai}/route.ts` (no `version` / `updatedAt`: `grep -c` = 0) · `src/lib/company-settings.ts` (`updateCompanySettings` locks the row, so different KEYS never clobber each other — only the same key does) · versions exist only for `confirmation-center` and `confirmation-rule` (`versioned-settings.ts`)

**What happens**

A and B both open «النصوص والقوالب». A adds a template and saves. B edits another and saves: B's list (without A's template) replaces the stored one. No warning to either. Same for the score thresholds and the prompts map.

**What should happen**

a save built on a stale copy is refused (as the confirmation rule editor does), or merges per item.

**Steps to reproduce**

1. Two users with `settings.messages`, both on «الذكاء الاصطناعي والنصوص» → «النصوص والقوالب». 2. A: «قالب في «التأكيد»» → name and body → «احفظ القوالب». 3. B (page opened before step 2): edits any body → «احفظ القوالب». 4. Reload: A's template is gone.

**Proof**

code-proof — `MessageTemplatesCard.tsx:123` `body: JSON.stringify({ templates }),` · `PerformanceSettingsCard.tsx:72` `body: JSON.stringify(settings),` · no version in the routes.

**Who is hurt**

owner and supervisors (lost edits, discovered later).

**Confidence** — high on the mechanism; low on frequency (needs two admins on one card).

**Backlog** — none found

**Also found as `storefront-08`** — *Two windows on one page or one store look: the last save wins and nobody is told*

- Where: landing page — the guard exists on the server and the editor never uses it: `src/app/api/landing-pages/[id]/content/route.ts:81` (`base: z.string().regex(PAGE_BASE_PATTERN).optional()`), `:180-189` (`if (parsed.data.base) { saveContentIfBase(…) → 409 PAGE_CHANGED } else { await saveContent(…) }`); `src/components/screens/LandingPageEditorScreen.tsx:480-481` `JSON.stringify({ html, css, settings, builderMode: mode, theme, sections })` — no `base`. Store look — no guard at all: `src/app/api/store/theme/route.ts:101` `db.store.update({ where: { id: before.id }, data: { themeDraft: JSON.stringify(theme) } })` (the whole blob); `src/app/api/store/design/route.ts:136-138` (`homeDraft` whole); `src/app/api/store/menus/route.ts` (`storeMenu.upsert`, whole menu).
- What that auditor saw: A opens the editor, B opens the same page; A saves; B saves later → A's work is gone with «تم الحفظ» on both screens. On «القالب والألوان» the blob is one object for all eight tabs, so a person on «الدفع» erases what another saved on «عام».
- Proof: code-proof — the lines above; `saveContentIfBase` in `src/lib/landing-draft.ts` is the unused half.
- Backlog: RV413 (the landing editor part) · none found for the store look part.

**Independent check of `admin-11`** — CONFIRMED

- Evidence re-read: src/components/settings/MessageTemplatesCard.tsx:123 — `body: JSON.stringify({ templates }),` — the whole list, loaded once (`:80-82`), no version sent.
  src/lib/message-templates-store.ts:32 — `await updateCompanySettings<MessageTemplate[]>(companyId, 'messageTemplates', () => templates);` → src/lib/company-settings.ts:31-33 `const next = change(all[key] as T | undefined);` … `else all[key] = next;` — the key is replaced whole under the row lock, with no comparison.
  src/components/settings/PerformanceSettingsCard.tsx:72 — `body: JSON.stringify(settings),`; `grep -c "version\|updatedAt"` on the six settings routes (messages, performance, post-order-offer, queue-modes, game-numbers, ai) is 0 for each.
- Corrections: none (the delete press is MessageTemplatesCard.tsx:230, its label `:229`).
- Backlog: not in the backlog for these cards (grep `MessageTemplatesCard|messageTemplates|PerformanceSettingsCard|settings/messages|settings/performance`: no line). RV171 (BACKLOG_P2.md:324) is the same class on the roles and exceptions editors, solved there with a 409 `STALE_VERSION`.
- On the severity: slightly overstated — it needs two people saving the same card from stale copies; no money, stock or customer data: low to medium.

**Independent check of `storefront-08`** — CONFIRMED

- Evidence re-read: src/components/screens/LandingPageEditorScreen.tsx:480-481 — `const contentPayload = () => JSON.stringify({ html, css, settings, builderMode: mode, theme, sections });` (no `base`, no 409 / `PAGE_CHANGED` handling in the file) against src/app/api/landing-pages/[id]/content/route.ts:180-189 `if (parsed.data.base) { … saveContentIfBase(…) … 409 … } else { await saveContent(…) }`.
  src/app/api/store/theme/route.ts:101 — `await db.store.update({ where: { id: before.id }, data: { themeDraft: JSON.stringify(theme) } });` with the screen sending the whole object (src/components/screens/StoreThemeScreen.tsx:350-352 `method: 'PATCH', body: JSON.stringify(theme)`).
  src/app/api/store/design/route.ts:136-139 (`homeDraft` whole) and src/app/api/store/menus/route.ts:76 (`storeMenu.upsert`) — no version or base read.
- Corrections: none (the eight tab keys are at StoreThemeScreen.tsx:85-94).
- Backlog: RV413 part ب (BACKLOG_P2.md:566, open) — the new UI must «ترسل `base` مع الحفظ والنشر وتعالج 409 `PAGE_CHANGED`؛ لحد ما تنبني بيبقى سلوك المحرّر الحالي القديم» — covers the landing-editor half; reference right. The store-look half is not in the backlog.
- On the severity: fits.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-46](../02-fix-plan.md#f-46))

*`admin-11`* — rule — every settings document carries a version the save must match. Code — move these keys onto `versioned-settings.ts`: GET returns `version`, PUT sends it, 409 on mismatch; cards show the refusal and offer reload keeping the draft. Tests — per card: stale version → 409 and nothing written. Risk — first save after deploy has no version: accept absent once. migration: no · money/stock/customer-data: no.

*`storefront-08`* — landing — send the GET's `base` in `contentPayload()` and handle 409 (RV413 ب). Store — the same fingerprint on `PATCH /api/store/theme` and `PUT /api/store/design`. Tests — one screen test per editor (two saves, the second refused). Risk: medium (a new refusal the screens must explain). Migration: no. Money/stock/customer-data: no.

---

<a id="a-120"></a>
## A-120 — The assistant's doors run the heaviest report on every question, outside the reports lane, and one of them reads every customer of the store

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Reports, jobs, settings and administration |
| Class | performance |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-48](../02-fix-plan.md#f-48) |
| Found as | `admin-12` |

**Where**

`src/app/api/ai/chat/route.ts:20,27` (`period = 'all'` → `getCompanyAnalytics({ companyId, storeId }, { period })` — 90 days, no `heavyOnce`) · `src/app/api/growth/intelligence/ask/route.ts:135` (`getCompanyAnalytics(…, { period: '30d' })`), `:172` (`db.customer.findMany({ where: { companyId, storeId }, select: {…} })` — no `take`) · `src/app/api/ai/daily-summary/route.ts:81` (all stores) · compare `src/lib/analytics-answer.ts:284` (`heavyOnce(key, ttl, …)` for the dashboard) and `src/lib/heavy-lane.ts`

**What happens**

the dashboard's same computation is cached 60 s (300 s for «الكل»: `src/lib/analytics-answer.ts:282`) and runs on the reports client; these three doors recompute it per press on the main pool (limit 10 a minute per person per door, 3 for the summary), and the CUSTOMERS source loads every customer row of the store to count cities.

**What should happen**

the same lane and cache as the dashboard; aggregates by `groupBy`, not a full read.

**Steps to reproduce**

1. An `ai.use` user asks five questions in a row on «المساعد الذكي». 2. Each is a full 90-day analytics pass on the pool the confirmation screens use.

**Proof**

code-proof — lines above; `grep -n heavyOnce` on the three route files is empty.

**Who is hurt**

girls (the pull and order screens share the pool while a report runs), owner.

**Confidence** — medium — not measured under load.

**Backlog** — RV180 (the dashboard on «الكل»); these doors are not listed

**Independent check of `admin-12`** — CONFIRMED

- Evidence re-read: src/app/api/ai/chat/route.ts:27 — `const analytics = await getCompanyAnalytics({ companyId, storeId }, { period });` with `:20` `period = 'all'` (both screens send `period: 'all'`: src/components/screens/AssistantScreen.tsx:109, src/components/ai/AiDock.tsx:156); grep `heavyOnce|runInHeavyLane` on the three route files: no line.
  src/app/api/growth/intelligence/ask/route.ts:172-173 — `const rows = await db.customer.findMany({ where: { companyId, ...(storeId ? { storeId } : {}) },` — no `take`.
  src/lib/analytics-answer.ts:284 — `await heavyOnce(key, ttl, () => computeBundle({ companyId, storeId }, filter));` is the dashboard's road; src/lib/db.ts:11 `const inLane = (): boolean => laneSlot[LANE_KEY]?.getStore()?.heavy === true;` shows the reports client is used only inside the lane.
- Corrections: the customers `where` is `{ companyId, ...(storeId ? { storeId } : {}) }`, and that read runs only when the CUSTOMERS source is asked (`:162`), which is in the default set (`:127`). The ask door's analytics is 30 days (`:135`); the chat and the summary are «الكل» = 90 days (src/lib/analytics.ts:27 `MAX_WINDOW_DAYS = 90`, `:171`). The daily summary reads all stores (src/app/api/ai/daily-summary/route.ts:81 `storeId: null`).
- Backlog: RV180 (BACKLOG_P2.md:333) — the dashboard opening on «الكل» recomputes the store's whole history; these three doors are not listed, as the finding says. (RV342, :495, names `intelligence/ask` for a permission point; RV2203 and RV2336 are `heavyOnce` having no timeout.)
- On the severity: fits — rate-limited per person (10 a minute, 3 for the summary) and never measured under load.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-48](../02-fix-plan.md#f-48))

rule — a report is computed once per minute per key, in the reports lane. Code — wrap the three calls in `heavyOnce` with the dashboard's key shape; replace the customers read with `groupBy(['city'])` + `aggregate`. Tests — «two questions, one computation». Risk — answers up to 60 s old (already true of the dashboard). migration: no · money/stock/customer-data: no (no customer name, phone or address is in `aiContext` — checked `analytics.ts:642-662`).

---

<a id="a-121"></a>
## A-121 — «إيقاف مؤقت» on a store acts on one press, with no question and no word: the shop's public page and the Zaki Pages order door go down

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Reports, jobs, settings and administration |
| Class | frontend |
| Proof | run in the local app |
| Closed by | [F-43](../02-fix-plan.md#f-43) |
| Found as | `lead-14` |

**Where**

`src/components/screens/GeoSettingsScreen.tsx:415-422` (`onClick={() => patchStore(s.id, { status: s.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE' })}` — no `confirm`, `patchStore` at `:184-195` shows a toast only on failure) · what a paused store stops: `src/lib/storefront.ts:185` (the storefront reads as absent — 404 for shoppers) · `src/lib/v1/landing-door.ts:381` (`p.store.status !== 'ACTIVE'` → the Zaki Pages order door refuses the product) · `src/lib/telegram/inbound.ts:422` · `src/app/api/orders/import/route.ts:183` · the same row's «حذف» asks for the store's name typed (`src/app/api/geo/stores/[id]/route.ts:169-175`)

**What happens**

one press on «إيقاف مؤقت» (a small button in a row of three, at 390 px too) sends `PATCH /api/geo/stores/:id {status:'PAUSED'}` → 200. Nothing asks, nothing says what stops; the button turns into a red «تفعيل» and the header gains «· موقوف». From that moment shoppers get 404 on the storefront and orders sent by Zaki Pages for this store's products are refused, while the ads keep running. (The landing pages of THIS system keep taking orders for a paused store — A-097.)

**What should happen**

the press asks, in the owner's words, what will stop («المتجر العام وطلبات صفحات زاكي بتوقف لحد ما تفعّله») and confirms after it is done.

**Steps to reproduce**

1. «الإدارة ← البلدان والمتاجر». 2. press «إيقاف مؤقت» on an active store. 3. no dialog; the row shows «تفعيل». 4. open `/s/<slug>` signed out → 404.

**Proof**

runtime-proof — the press-every-button pass on a COPY of the local data ([`runtime/press-desk.md`](../proofs/runtime/press-desk.md): `/settings/geo «إيقاف مؤقت» → PATCH /api/geo/stores/:id 200`, no dialog recorded) + the lines above. The same pass found three more one-press actions that are parts of other findings: «إغلاق الشحنة — سُلّمت للشركة» on the desk (A-048), «إلى الطابور» on a postponed order (A-023), «إلغاء النشر» (A-101); and «شغّلها الآن» / «شغّلها كلَّها بالترتيب» on «المهام المجدولة» (`src/components/screens/JobsScreen.tsx:265-270`), which run a job at once.

**Who is hurt**

owner (orders lost while the shop is down) · customer (a dead link)

**Confidence** — high

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-43](../02-fix-plan.md#f-43))

logical rule — «an action that stops something for customers asks first and says what it stops». Code: `GeoSettingsScreen` wraps the pause in the shell's `confirm()` with the sentence above (activation needs no question); a success toast for both directions. Tests (fail before, pass after): component test «pausing a store asks before it writes» and «declining writes nothing». What could break: nothing server-side; protected by the existing `GeoSettingsScreen` tests. Migration no · money no · stock no · customer data no.

---

<a id="a-122"></a>
## A-122 — «البلدان والمتاجر»: a refused «المنطقة الزمنية» / «بادئة البلد» stays in its box as if saved, and two quick presses on «أيام العطلة» lose the first

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Reports, jobs, settings and administration |
| Class | frontend |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-46](../02-fix-plan.md#f-46) |
| Found as | `admin-13` |

**Where**

`src/components/screens/GeoSettingsScreen.tsx:860-873` (`TextField`: `useState(value)` once; `onBlur={() => v !== value && onSave(v)}` — the result is ignored) vs `:875-890` (`TimeField` puts the stored value back on refusal) · `:151-164` (`patchCountry` → toast only) · `:305-320` (`weekendDays: on ? c.weekendDays.filter(…) : [...c.weekendDays, i]` computed from the list as last loaded)

**What happens**

typing `Asia/Aman` shows «تعذر الحفظ» for a moment and the box keeps `Asia/Aman` while the server keeps `Asia/Amman`. Pressing two weekend days before the reload returns sends two PATCHes built from the same old list; the second replaces the first.

**What should happen**

after a refusal the box shows what is stored; each toggle builds on the latest answer.

**Steps to reproduce**

1. `geo.manage` → «البلدان والمتاجر» → «الإعدادات». 2. «المنطقة الزمنية»: type `Asia/Aman`, leave the box. 3. Toast, then the wrong text remains. 4. Press two weekend days within a second: only the second is stored after reload.

**Proof**

code-proof — `:872` `return <Input label={label} value={v} … onBlur={() => v !== value && onSave(v)} />;` · `:317` above.

**Who is hurt**

owner (believes a timezone or weekend was saved; both feed the shift calendar and penalties).

**Confidence** — high by reading; not run in a browser.

**Backlog** — none found

---

**Independent check of `admin-13`** — CONFIRMED

- Evidence re-read: src/components/screens/GeoSettingsScreen.tsx:871-872 — `const [v, setV] = useState(value);` `return <Input label={label} value={v} dir={dir} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onSave(v)} />;` — the result of `onSave` is ignored (`onSave: (v: string) => void`, `:869`), while `TimeField` puts the stored value back (`:885` `if (!(await onSave(input.value))) input.value = value;`).
  same file :317 — `weekendDays: on ? c.weekendDays.filter((x) => x !== i) : [...c.weekendDays, i],` — built from the list as last loaded; the kit Button locks only its own instance (src/components/ui/Button.tsx:128 `if (!onClick || busy) return;`, `busy` is per-instance state at `:108`), so two different day buttons send two PATCHes from the same old list.
- Corrections: the toast for a wrong timezone is the server's sentence «منطقة زمنية غير صالحة» (src/lib/geo-schemas.ts:16-23, answered by src/app/api/geo/countries/[id]/route.ts:17-18), not «تعذر الحفظ», which is only the fallback at GeoSettingsScreen.tsx:161. The weekend buttons are `:306-322`. Two presses on the same day are locked; the loss needs two different days. The two boxes are `:329` (prefix) and `:330` (timezone).
- Backlog: not in the backlog — RV2442 (BACKLOG_P2.md:2215, work hours saved on leaving the field, the refusal a toast) and RV2455 (:2228, a night shift refused half by half) are next to it, but neither is a refused timezone or prefix staying in its box, nor the weekend race.
- On the severity: fits (low).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-46](../02-fix-plan.md#f-46))

rule — a field shows the server's value unless it is being typed. Code — `TextField` like `TimeField` (await the result, reset on false); weekend buttons disabled while a PATCH is in flight. Tests — two component tests. Risk — none. migration: no · money/stock/customer-data: no.

