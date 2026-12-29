# kloPIT: Design Philosophy & Key Decisions

This document explains the _why_ behind kloPIT's design — the thinking that goes into how features are organized and built.

---

## Core Philosophy: Privacy by Design

### The One Rule

**All processing and storage happens on your computer. No backend. No accounts. No tracking.**

### Why This Matters

1. **Privacy**: Your broker statements, amounts and results never leave your browser. Two requests go out: NBP gets a currency and dates, and GLEIF gets one ISIN when you click "Check issuer"
2. **Simplicity**: No server to maintain, no authentication system, no payment processing
3. **Reliability**: No backend to go down. Needs the network only to fetch NBP rates that are not cached yet and for an issuer lookup you ask for (there is no service worker, so the site itself is not installable offline)
4. **Speed**: No network latency. Calculations run instantly

### What This Means for Design

- **Data Model**: Everything fits in IndexedDB (browser local database)
- **Calculations**: Pure TypeScript functions that run in your browser's JavaScript engine
- **Exchange Rates**: Cached locally after first fetch, never synced anywhere
- **Tax Results**: Generated locally, you own the output

---

## Architecture: Three Tiers

```
┌─────────────────────────────────┐
│   UI Layer (Svelte Components)  │  ← Your experience
│   - Pages, forms, charts        │
├─────────────────────────────────┤
│ Services Layer (TypeScript)     │  ← Business logic
│   - Data import, tax calc       │
│   - Browser database operations │
├─────────────────────────────────┤
│ Core Library (Pure TypeScript)  │  ← Tax domain logic
│   - FIFO algorithm              │
│   - Tax formulas                │
│   - CSV and PDF parsers         │
└─────────────────────────────────┘
```

### Why Three Tiers?

**Separation of concerns:**

- **UI** changes fast (design, new charts, translations)
- **Services** coordinate operations (fetch rates, save results, trigger calculations)
- **Core** is stable (tax laws don't change frequently, math is permanent)

**Benefits:**

- Core can be tested without UI
- Core logic can be reused (CLI tool, backend, other apps)
- Services can be replaced (e.g., switch IndexedDB to OPFS)
- UI can be refactored without breaking calculations

---

## Design Decision: Browser-First Storage

### Why IndexedDB, Not API Backend?

| Aspect        | IndexedDB              | Backend API                        |
| ------------- | ---------------------- | ---------------------------------- |
| Setup         | Zero (browser native)  | Servers, databases, infrastructure |
| Privacy       | ✅ Your computer only  | ⚠️ Depends on server trust         |
| Latency       | ✅ Instant             | ⚠️ Network delay                   |
| Offline       | ✅ Works               | ⚠️ Requires sync logic             |
| Cost          | ✅ Free                | ❌ Server costs, maintenance       |
| Scalability   | ⚠️ 50GB limit per user | ✅ Unlimited                       |
| Collaboration | ⚠️ Single device       | ✅ Multi-device/user               |

**Decision:** IndexedDB is the right fit because:

1. Data volume is small (50-200 trades/year = < 1MB)
2. No multi-user collaboration needed
3. Privacy is paramount
4. Users expect everything to "just work" without accounts

---

## Design Decision: No Broker Auto-Detection

### The Problem

CSV files from different brokers look different:

- Interactive Brokers (CSV): 200+ rows of mixed data
- IBI (PDF): confirmations, ESPP and RSU statements
- Charles Schwab (CSV): equity awards and transactions
- A future broker such as Fidelity: different columns, different structure

Auto-detecting the broker from the file is tempting but leads to:

1. False positives (wrong broker guessed)
2. Silent failures (3rd party broker silently fails)
3. Confusion (user can't debug why parsing failed)

### The Solution

**Explicit broker selection**: User picks a broker from the dropdown (IBKR / IBI / Schwab) before importing.

That explicit choice is paired with **fail-loud section classification** inside the parser. Once the user says "this is an IBKR statement", the app treats every IBKR section intentionally: supported sections are parsed, clearly tax-irrelevant sections are ignored, and unsupported or unknown sections are surfaced back to the user as warnings instead of being dropped silently.

**Why this is better:**

- User confirms intent ("yes, I'm uploading IB data")
- Error messages are clear ("Interactive Brokers parser failed on line 42")
- Unsupported data is visible ("Options section skipped") instead of disappearing silently
- Easy to add new brokers (one parser definition, added to `ALL_PARSERS`)
- User can upload multiple file types to one session

---

## Design Decision: FIFO Over Average Cost

### The Two Methods

**Average Cost Method:**

- All shares treated as identical
- Cost = total spent / total shares
- Simple, but doesn't track history

**FIFO (First In, First Out):**

- First purchase is first sale
- Tracks exact acquisition costs
- More complex, but required by some tax authorities

### Why FIFO?

Polish tax law **requires FIFO** when specific lot identification is not possible ([art. 24 ust. 10 ustawy o PIT](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-24/)). It is not mandatory when the lots can be identified: in [KIS 0112-KDIL2-1.4011.592.2026.1.JK](https://eureka.mf.gov.pl/informacje/podglad/698271) the tax authority agreed that FIFO is not applied when the taxpayer picks specific lots at a foreign broker and can document the choice.

kloPIT always uses FIFO for Interactive Brokers and Schwab, because it does not read chosen lots from their statements. A user who chose other lots gets a result that does not match the choice. Only IBI lots are matched by lot id, since one document holds both the purchase and the sale.

**Added benefit:** FIFO naturally tracks which shares you still own (the queue tail), useful for future features like specific lot selection.

---

## Design Decision: Carry-In Cost Basis

### The Problem

Broker statements often report shares held at the start of the year (carry-ins) without their purchase price. Earlier versions seeded them at cost 0 on the assumption that the cost was "already claimed" in prior years. That is wrong: under art. 23 ust. 1 pkt 38 with art. 30b ust. 2 pkt 1 ustawy o PIT the acquisition cost is deducted in the year of **sale**, so a zero cost silently overstates the gain and the tax.

### The Decision

- The user can enter an acquisition date and cost basis (original currency or PLN) per carry-in. Foreign-currency costs are converted at the NBP rate from the business day before acquisition (art. 11a ust. 2).
- Carry-ins are placed on the FIFO timeline at their acquisition date (art. 24 ust. 10), not in front of everything.
- Carry-ins are per-instrument snapshots of the year-end holding: only the part the imported history (and earlier snapshots) does not explain is seeded, so overlapping years and imported buys are not double counted. A snapshot below the imported holding is skipped with a warning.
- When the cost is unknown, the default status is **missing**, not zero. The calculation still runs with 0 PLN, but every affected sale is flagged on the dashboard, the Data page asks for the cost, and the tax form is marked incomplete with copying disabled.
- Zero cost is allowed only as an explicit choice for shares from a qualifying incentive program not taxed when received (art. 24 ust. 11). RSU or ESPP shares taxed at vesting or purchase have that taxed value as their cost.

### Why Not Silently Use 0?

Following the fail-loud principle (see [Fail-Loud Import Warnings](#design-decision-fail-loud-import-warnings)), a value that can make the user overpay must be visible. Blocking the calculation would be worse: users still need a draft result while they look up old purchase prices.

---

## Design Decision: Employee Incentive Shares Have No Default Regime

### The Decision

- RSU / ESPP buy lots carry a per-lot regime: `qualifying` or `taxed-at-acquisition`. Until the user picks one the lot is flagged cost-missing, so affected sales are flagged and the tax form stays a draft (copying disabled).
- Cost on sale: `qualifying` = price paid + commission; `taxed-at-acquisition` = price paid + commission + income already taxed (entered in PLN, or derived from FMV at the buy-date NBP rate).

### Why No Default?

The regime depends on facts the broker statement does not contain: whether the programme is of the company or its parent under a shareholders' resolution (art. 24 ust. 11–12b updof), and whether the vest or purchase was taxed as income (art. 23 ust. 1 pkt 38, shown on the PIT-11). Defaulting to either would silently overstate tax (zero cost when income was already taxed) or understate it (a taxed cost for a qualifying programme). This follows the fail-loud principle used for carry-in costs. The UI help text stays neutral and sends the user to their PIT-11 and employer programme.

## Design Decision: ADR/GDR Fees Do Not Reduce Dividends

### The Problem

Interactive Brokers can report ADR/GDR/CDI depositary fees in `Change in Dividend Accruals`. Some rows correspond to a dividend payment, while other rows are a standalone account debit for a receipt that did not pay a dividend.

### The Decision

The fees are imported as transaction fees, so the user sees them, but they **do not** reduce the art. 30a dividend base. A setting, off by default and shown in every session, lets a user deduct a fee matched to a dividend. It can be switched in both directions and carries this warning: no ruling or statute supports it, and the tax authority may add 19% of the fee plus interest.

### Why

- [Art. 30a ust. 6](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30a) taxes the gross dividend without costs. In [KIS 486463](https://eureka.mf.gov.pl/informacje/podglad/486463) the applicant treated ADR/GDR dividends that way, and that part was accepted.
- [IBKR describes the fees](https://www.interactivebrokers.com/en/pricing/other-fees.php) as separate pass-through charges, not as a smaller dividend.
- **Why keep the setting at all:** removing it would change results of sessions that use it without telling anyone. A one-way switch would punish a misclick.
- **Why not count the fees as a cost of sales automatically:** the brochure accepts account and custody fees in poz. 23, but whether that covers ADR fees is untested.

---

## Design Decision: Gross Proceeds, Sell Commission as Cost

### The Problem

A sell commission can reduce the taxable gain in two equivalent ways: net it off proceeds (PIT-38 poz. 22) or count it as a cost (poz. 23). Dochód and tax are identical; only the 22/23 split differs.

### The Decision

Poz. 22 reports **gross** sale proceeds and the sell commission is added to poz. 23.

### Grounding

- The MF PIT-38 brochure for 2025 (wiersz 2, poz. 23) lists as costs "prowizje zapłacone przy kupnie i sprzedaży papierów wartościowych". Its worked example shows przychód 20 000 and koszty 10 000 + 100 commissions.
- PIT-8C (poz. 35/36) and CRS reports are gross, so a gross poz. 22 reconciles with them; a net one is what fails reconciliation.
- Trade-off: the literal art. 19 ust. 1 ("pomniejszona o koszty odpłatnego zbycia") supports netting. We follow MF practice as the least audit-contestable option.

---

## Design Decision: Rate Caching

### The Problem

Converting 50 trades from USD to PLN requires 50 NBP API calls. Every recalculation would repeat them.

### The Solution

Cache rates in IndexedDB by (date, currency) pair.

**How it works:**

1. First calculation: the rates for the session's whole date range are prefetched per currency in chunks of at most 93 days (`fetchRatesForSession`), then stored in the `nbpRates` table
2. Later calculations: look up the rate → use cache → no API call
3. User imports another trade dated Jan 15: look up the rate → use cache

**Why this matters:**

- Reduces API calls by 95%+ (typical: 50 trades → 1-5 unique dates)
- NBP rates are permanent (never change )
- Calculations whose rates are already cached run without the network

**Cache invalidation:** Published rates are never refetched or cleared by the app: there is no UI to clear the cache (`clearRateCache()` exists in `services/rates.ts` but is unused). Only entries that may be wrong are dropped: a day without a table is cached as `rate: null` only when it is clearly a past holiday, and DB v15 deleted all earlier cached nulls (see [Exchange Rate Lookup](#design-decision-exchange-rate-lookup-and-unavailable-rates)). The cache is a derived table: it is not part of backups and an upgrade may clear it.

---

## Design Decision: Sessions = Tax Years

### Why Not Just "Import Files"?

Alternatives considered:

1. **One global view** — All trades ever, across years (too chaotic for tax filing)
2. **File-based** — One file = one record (confusing when importing multiple files)
3. **Auto-grouped by date** — Let app guess years (error-prone)

### Why Sessions?

A **session** is a discrete workspace for one tax year.

**Benefits:**

- Maps to your tax obligation (you file one PIT-38 per year)
- Lets you compare years (2024 vs 2025)
- Isolates calculation state
- Makes deletion safe (delete 2024 ≠ affects 2025)

**Structure per session:**

- Trades (raw, editable)
- Dividends (raw, editable)
- Results (calculated, read-only)
- Tax summary (calculated, read-only)

**Stale results and recalculation:**

- Source tables (trades, dividends, withholding, fees, credit interest, carry-ins, corporate actions incl. transfers, country overrides, prior losses, other costs) have Dexie hooks (`installStaleHooks`). Any create, update or delete bumps the owning session's `dataUpdatedAt`. Derived tables are not hooked, so writing results never marks a session stale.
- `calculatedAt` is set when results are stored. A session is **stale** when `dataUpdatedAt > calculatedAt` (`isSessionStale`). The Data, Dashboard and Tax form pages then show a stale banner with a recalculate button, and copying PIT-38 values is disabled until a recalculation succeeds.
- A result also depends on the sessions for the year before (date basis, whether they are calculated, year-end sales). `previousYearFingerprint` turns these facts into a text that is stored with the summary; `isStoredResultStale` compares it with the current one. Marking the next year's session from every write was rejected: each writer would have to remember it, and a deleted session leaves nothing to hook into.
- Recalculation (`calculateSessionTaxes`) re-reads the source tables and replaces the session's result rows and summary in one transaction, after checking that the inputs did not change meanwhile (see [Commit Check](#design-decision-commit-check-before-storing-a-result)). Results are never patched in place.
- The tax form calculates automatically only when a session has data but no results yet; after that, staleness is shown, not silently recomputed.
- Upgrades and backup imports that change results keep `calculatedAt` and bump `dataUpdatedAt` instead of clearing `calculatedAt`: with `calculatedAt` missing `isSessionStale` is false and old numbers would show as current. Older upgrades (v12-v14) cleared the derived tables and reset sessions to `draft`; this stays allowed for derived tables only, never for input tables (see CONTRIBUTING, "Database Schema Upgrades").

---

## Design Decision: Pre-Rendered Static HTML

### The Problem

Web apps typically:

- Run on a server
- Generate HTML on every request
- Require deployment infrastructure
- Need continuous uptime

### The Solution

Pre-render the app to **static HTML files** once, serve them forever.

**How it works:**

1. Build process runs the SvelteKit app
2. Generates HTML for every route (`/`, `/pl/`, `/data`, `/pl/data`, etc.)
3. Outputs plain HTML files (no server code needed)
4. Deploy to GitHub Pages (free static hosting)

**Why this is good:**

- **Fast**: Instant load (no server processing)
- **Cheap**: GitHub Pages is free
- **Reliable**: Can't crash (it's just HTML)
- **Runs locally**: Once loaded, all calculations and storage stay in the browser

**How data stays local:**

- IndexedDB still works in pre-rendered HTML
- JavaScript still runs in your browser
- All calculations still happen locally

---

## Design Decision: Three Languages (EN, PL, UK)

### Why Three?

1. **English** — International audience, existing documentation
2. **Polish** — Primary use case (PIT-38 is Polish tax form)
3. **Ukrainian** — Community contribution (future expansion)

### Translation Approach: Compile-Time i18n

Instead of translating strings at runtime, translations are **compiled into the HTML** by Paraglide JS.

**Example:**

- English route `/dashboard` → HTML with English text
- Polish route `/pl/dashboard` → Separate HTML with Polish text
- The locale is resolved from the URL prefix at prerender time; the Paraglide runtime only reads the URL or a cookie (strategy: url → cookie → base locale)

**Benefits:**

- Zero translation overhead (no runtime string lookups)
- URL shows language (`/pl/` clearly means Polish)
- Easy to add new languages (just add translation file)
- Each language version can be deployed separately

---

## Design Decision: Multi-Page (Not A Single Page)

### Alternative: Single Page App (SPA)

Load one page, JavaScript controls all views. Pro: feels fast.

### Reality: Multi-Page SSG

Pre-rendered routes, every one in every locale. The core workflow is `/data`, `/dashboard` and `/tax-form`; the others are `/prior-losses`, `/rates`, `/settings`, `/support`, `/about` and `/docs/*`.

**Why not SPA?**

1. **Data permanence**: Each navigation doesn't lose session state (URL is your state)
2. **Browser back button**: Works intuitively between pages
3. **Shareable links**: every view has its own URL (the tax year comes from the selected session, not from a query parameter)
4. **Search friendly**: Google can index all routes

**How multi-page feels fast:**

- IndexedDB syncs between pages (shared database)
- Svelte 5 reactivity makes updates instant
- Pre-rendering means no load time

---

## Design Decision: Dexie (Not Raw IndexedDB)

### The Problem

IndexedDB API is verbose and callback-heavy.

```javascript
// Raw IndexedDB (tedious)
const tx = db.transaction(['trades'], 'readwrite');
const store = tx.objectStore('trades');
const query = store.index('sessionId').getAll(sessionId);
query.onsuccess = () => {
  /* handle result */
};
```

### The Solution

Dexie.js wraps IndexedDB with a cleaner API and reactive `liveQuery`.

```typescript
// With Dexie (clean)
const trades = await db.trades.where('sessionId').equals(sessionId).toArray();
const liveQuery = db.trades.where('sessionId').equals(sessionId).toArray();
```

**Why Dexie?**

1. **Short learning curve**: SQL-like syntax
2. **Live queries**: Automatically re-run when data changes (powers reactivity)
3. **Batch operations**: Bulk insert 50 trades at once
4. **Version migrations**: Schema changes are declarative
5. **Small library**: 30 KB, no heavy dependencies

**Trade-off**: Dexie is external library, but it's mature and actively maintained.

---

## Design Decision: Svelte 5 Reactivity (Not Stores)

### Two Approaches

**Stores (old way):**

```javascript
export const trades = writable([]);
const allTrades = get(trades); // Subscribe pattern
```

**Runes (new way):**

```javascript
let trades = $state([]);         // Reactive by default
let filtered = $derived(trades.filter(...)); // Automatic recomputation
$effect(() => { /* runs when deps change */ });
```

### Why Svelte 5 Runes?

1. **Simpler syntax**: `$state` is clearer than stores
2. **Fine-grained reactivity**: Only re-render affected components
3. **Fewer concepts**: No need to learn store patterns
4. **Better TypeScript**: Runes have full type inference

---

## Design Decision: Parsed Statements Over Raw CSVs

### Pipeline

```
Raw file (CSV or PDF) → Parser → ParsedStatement + SkippedRow[] → IndexedDB Records + Session ImportWarnings
```

### Why Not Store Raw Files?

1. **Duplicates**: Same trade could be in CSV twice (hard to detect)
2. **Parsing delay**: Parsing on every calc would be slow
3. **Inconsistency**: Modified trades (via edit UI) become out-of-sync with CSV
4. **Validation**: CSV parsing happens once, errors caught immediately

### Why Parse Immediately?

1. **Feedback**: User sees import warnings immediately, including unsupported or unknown IBKR sections
2. **Data quality**: Invalid rows and unsupported sections don't silently get ignored
3. **Efficiency**: Subsequent calculations don't re-parse
4. **Auditability**: The session keeps a persistent warning summary even after reload

---

## Design Decision: Fail-Loud Import Warnings

### The Problem

Broker statements mix useful rows with metadata, summaries, and sections kloPIT does not support yet. A parser that simply ignores what it does not understand is dangerous here: the user may think their entire statement was imported even when options, futures, or malformed rows were skipped.

### The Solution

The import pipeline uses a two-layer warning model:

1. The parser emits detailed `SkippedRow` entries for unsupported, unknown, or malformed rows
2. The import service groups those rows into `ImportWarning` summaries by `(section, kind)`
3. The session stores those summaries in IndexedDB so the warning banner survives reload. They are stored as codes with parameters and translated on display; an English text is kept for codes a later version does not know
4. The UI keeps full skipped-row detail only in memory for the current import session

This preserves two important properties at once:

- **Persistence where it matters**: users can still see that data was skipped after a reload
- **Low storage overhead**: IndexedDB does not keep raw CSV lines for every skipped row forever

### Example

```
Interactive Brokers import warnings:
- Options: 42 rows skipped (known unsupported section)
- Unknown section 'Foobar': 3 rows skipped
- Trades: 1 row failed to parse

Detailed row inspection is available immediately after import in the Skipped tab.
```

**Benefits:**

1. User doesn't need to re-import for each issue; valid rows still import
2. Unsupported tax-relevant sections fail loud instead of disappearing silently
3. The warning banner is durable because summaries live on the session record
4. Detailed inspection stays available without bloating long-term storage

### Intentional Non-Warnings

Not every skipped IBKR row is a warning. Some rows are intentionally filtered because they are redundant or outside scope:

- `Header`, `SubTotal`, and `Total` row types
- Per-section summary rows like `Total in EUR`
- Statement metadata sections such as account information and legal notes

Non-stock trades (options, futures) are counted and reported since DB v18: silence about them looked like a complete import. An unreadable number is never read as zero; the row is skipped and reported.

Warnings are reserved for rows the user may reasonably expect to matter for tax reporting.

---

## Design Decision: Exchange Rate Lookup and Unavailable Rates

### The Problem

Art. 11a updof requires the NBP average rate from the **last business day before** the event date. NBP publishes table A only on business days, around midday Warsaw time (table B, with the other currencies, once a week), and its API rejects (HTTP 400) any range ending after today. So the rate for "today" is not known until midday, and rates for future days (e.g. the settlement date of a trade made today) do not exist yet.

### The Solution

1. **Normal walk back**: starting from the day before the reference date, skip weekends and NBP holidays (days with no table) until a published rate is found, at most 14 days back. This is the regular art. 11a lookup, not a fallback.
2. **Today and future are never assumed**: requests are clamped to today (Europe/Warsaw). If the required business day is today (before publication) or in the future, the lookup fails with "not yet published" instead of walking back to an older, legally wrong rate.
3. **Failure is flagged, not filled**: when no rate can be resolved, the row gets `rateUnavailable` and is computed with rate 0. The summary counts such rows (`missingRateCount`); when it is above 0 the dashboard shows a warning, the tax form shows a red banner and a "Draft — incomplete" state, and copying PIT-38 values is disabled until a recalculation succeeds. A missing rate on a buy is carried on its FIFO lot to every sell that consumes it (`costRateUnavailable`). There is no "last known rate" fallback.
4. **Cache semantics**: a day without a rate is cached as `rate: null` only when it is strictly before the day it was fetched (`fetchedAt > date`), i.e. a real weekend or holiday. Today and future days are never cached as missing, and `null` records without a later `fetchedAt` (legacy) are refetched. DB v15 dropped all previously cached `null` entries.
5. **Table B for currencies outside table A**: when those 14 days of table A hold no rate, the same walk runs on table B, so the last weekly table before the event is used. Its cache ids are separate (`TWD/B:2025-03-19`): with a shared id, the walk would stop at an old table B rate and never ask for a newer one. An error on table A is reported as a missing rate and never leads to table B.

### Why?

1. **Legally correct**: a missing table for today means "not yet known", not a holiday. Using the previous day's rate would silently misstate PLN amounts.
2. **Safe direction**: a sell with rate 0 has 0 PLN proceeds, which understates tax. Blocking export makes sure such results are not filed.
3. **Self-healing**: recalculating after publication picks up the correct rate without clearing the cache.
4. **Table B is an info notice, not an option**: art. 11a names no table, and the last announced table is the only reading we found that gives a rate. It is our reading, without a ruling behind it, so `nbp-table-b` says so. An option needs a second supported value and a draft notice needs a missing fact; here there is neither.
5. **RUB is refused, not dropped**: the maintainer decided that kloPIT does not convert Russian roubles. The rows stay visible without a rate and `currency-unsupported` keeps the form a draft, because leaving them out silently would understate the tax. `UNSUPPORTED_CURRENCIES` in `src/core/nbp.ts` is the only list; it is checked before the cache.

---

## Design Decision: 19% Flat Tax (Not Progressive)

### The Polish Rules

- Capital gains in Poland: 19% **flat rate** (not progressive)
- Dividends: 19% **flat rate**
- Crypto: 19% flat rate (as of 2024); crypto is not calculated by kloPIT, its PIT-38 section is a placeholder

### Why This Matters

Can't use progressive tax brackets (which would require income info outside scope of app).

**Simplification:** You tell us your gains, we calculate 19% automatically.

---

## Design Decision: ADR: dividend country ≠ gains country; PIL country = withholding country

**Problem:** An ADR such as TSM (`US8740391003`) resolved to US from its ISIN, giving the wrong treaty cap and a false W-8BEN lapse warning on its dividends. Payments in lieu of dividends (lent shares) were mixed into ordinary dividend events.

**Decision:**

- Art. 30a ust. 9 updof credits dividend tax by the treaty with the source state, which for an ADR is the issuer's residence. Capital gains (art. 30b) and PIT/ZG keep the ISIN-prefix country. The calculation therefore builds two maps, `gains` and `dividends`; `dividends` adds the ADR issuer country.
- The IBKR parser marks ADRs from the `Type` column and learns the issuer country from the `- XX Tax` suffix of ordinary-dividend withholding rows, stored as non-indexed `isAdr` / `adrCountry` fields on dividend rows. Conflicting suffixes keep the ISIN country and warn rather than guess.
- Country overrides carry a non-indexed `scope` (`dividends` | `gains` | `both`; missing = `both`), so existing overrides keep their meaning and a dividend override doesn't move gains.
- Payments in lieu get `kind: 'payment-in-lieu'` and are separate events. Their country is the withholding country (`taxCountry`), falling back to the ISIN country; a user override always wins, except for payments in lieu, whose country is the state that withheld the tax (a US-withheld PIL is capped by the US treaty, not by an override to another state); they never feed ADR learning, get no W-8BEN warning, and always carry an informational "substitute payment" warning. The classification of PIL as a dividend for PIT-38 is flagged for the user to verify, not decided by kloPIT.

**Trade-offs:** The ADR country lives on dividend rows only, so rows imported before this change need a re-import (legacy rows without `kind` count as ordinary dividends, so legacy payments in lieu are only separated after a re-import). The PIT/ZG "required only with foreign tax" labelling is covered in the next decision.

---

## Design Decision: Issuer Lookup at GLEIF, Only on a Click

**Problem:** a US ISIN does not show that a share is an ADR of a foreign company. Without a country from the statement the US cap of 15% applies, so the credit for a TSM dividend is too high.

**Decision:** Country Mapping can ask GLEIF who issued one ISIN and suggest that country for dividends.

- **The registered seat is evidence, not the answer.** Treaties follow tax residence (OECD Model art. 4 and 10), which can be the place of management. A suggestion needs the same country for seat, head office and governing law.
- **No suggestion without a treaty rate.** Companies registered in KY or HK often operate, and may be tax resident, elsewhere. Accepting such a country would also raise the cap from 15% to 19%.
- **The broker's evidence comes first.** The button is hidden when the statement names an ADR country, and when the withholding rows of the symbol name several countries, within one statement or across statements. An override would silence that conflict.
- **Dividends only.** Gains and PIT/ZG keep the ISIN country, as above.
- **Only on a click, one ISIN at a time.** The request tells GLEIF which security the user holds, their IP address and, through `Origin`, that they use a tax calculator. That must be their choice, so nothing is looked up on load, on import or during a calculation. There is no "check all" button.
- **Nothing is cached in the database.** Only an accepted country is stored, as an ordinary override that the user can edit or clear.

**Rejected:** a bundled ISIN list from GLEIF's files (it ages silently and needs a multi-gigabyte build step) and lookups by ticker or company name (they do not prove identity).

---

## Design Decision: PIT/ZG required only when foreign tax is credited

**Problem:** `buildPitZg` produced a PIT/ZG for every country with sell trades, implying one attachment per country.

**Decision:**

- PIT/ZG is required only for foreign income to which the foreign-tax-credit method applies (art. 30b ust. 5a/5b updof; MF "Broszura do PIT-38 za 2025 r.", Część L; PIT/ZG(8) header). Share gains are normally taxable only in Poland under the treaties (OECD MC art. 13 ust. 5), but kloPIT only knows the foreign tax entered on a sale, so the UI says "no foreign tax on capital gains recorded", not "taxed only in Poland".
- `PitZgFields.required` is true when the credit, rounded to the grosz, is above 0. The credit is the foreign tax paid, limited per country by the Polish tax on the income that carried it and overall by art. 30b ust. 5a.
- Poz. 29 and 30 of a required attachment come only from the sales that carried foreign tax, the same set that supports the credit. This is our reading of "do których ma zastosowanie metoda odliczenia" (MF brochure, Część L). Netting untaxed losses of the same country against the taxed gain was rejected: art. 30b ust. 5a has one limit, on all foreign income, and an extra one would remove a credit the statute grants.
- Not-required countries stay in the result, shown muted, and `requiredPitZg()` returns the filing list.
- Dividend rows (optional compatibility setting) are never required and carry their own notice: PIT/ZG C.3 covers art. 30b only; dividends are credited in PIT-38 section G (art. 30a). The setting is labelled "informational".

**Trade-offs:** The per-country split of the Polish tax is proportional to country income, an approximation of the ust. 5a limit. The wording could also support an attachment for every country with gains; most treaties tax such gains only in the state of residence, which favours our reading. No ruling settles it.

---

## Design Decision: Rounding Strategy

Rounding follows both legal tax rounding rules and the precision printed on the official PIT forms:

| Amount                                    | Rule                                   | Legal basis                                                                         |
| ----------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------- |
| Tax base, capital gains tax due           | Mathematical rounding to **whole PLN** | Art. 63 § 1 OP — ends below 50 gr → discard, 50 gr and above → round up             |
| Dividend tax due (poz. 49, dividend part) | Mathematical rounding to **whole PLN** | Art. 63 § 1 OP — dividends are art. 30a ust. 1 pkt 4, outside § 1a                  |
| Interest tax (poz. 47/49, interest part)  | Round **up** to full groszy            | Art. 63 § 1a OP — covers only art. 30a ust. 1 pkt 1–3 (interest is pkt 3); base too |
| PIT-38 fields marked `zł, gr`             | Round to nearest grosz                 | Official form field precision                                                       |

PIT-38 Section G is computed **per component** and poz. 49 is the sum of the
two parts. The MF PIT-38 (2025) guide, part G, says amounts in poz. 46 and 49
are given in full złoty, with the exception in art. 63 § 1a OP for art. 30a
ust. 1 pkt 1–3 income, which is rounded up to full groszy. Art. 63 § 1a does
**not** cover pkt 4 (dividends), so the dividend difference is rounded half-up
to whole złoty. Each foreign-tax credit is capped at its own part (art. 30a
ust. 9). The calculation lives in `sectionGForeignFlatTax()`; the tax-form UI
shows core values as given and does not re-round.

The dividend part is deliberately rounded twice: poz. 47 and 48 are `zł, gr`
amounts, so tax and credit are rounded to the grosz first, and poz. 49 is the
difference "po zaokrągleniu do pełnych złotych" (e.g. 2.6053 zł of dividends →
poz. 47 = 0.50 → poz. 49 = 1). Inputs to `sectionGForeignFlatTax()` are clamped
at 0.

**Implementation:**

- `roundToFullPln()` for tax base and full-PLN tax fields such as PIT-38 poz. 31, 35 and the dividend part of poz. 49
- `roundToGrosz()` for PIT-38 fields that the official form marks as `zł, gr`, including Section C totals/gain/loss and the dividend tax/credit parts
- `paymentSummaryAmount()` (`tax/aggregates.ts`) for poz. 51/52 (amount to the grosz, clamped at 0)
- `floorToGrosz()` for caps that must never be exceeded (the loss carry-forward limit)
- `roundToGroszUp()` for the interest part (art. 30a ust. 1 pkt 3) of poz. 47 and 49

---

## Design Decision: Prior Year Loss Limits

### The Rules

[Art. 9 ust. 3](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-9) gives the taxpayer two ways to deduct a loss in the 5 years after it:

- **50% method (pkt 1):** at most half of the original loss per year.
- **One-off method (pkt 2):** up to PLN 5,000,000 once, the rest by the 50% method. The limit is per loss year ([MF loss page](https://podatki.gov.pl/ulgi-i-odliczenia/odliczenie-straty-pit)). It covers losses from 2019 on (Dz.U. 2018 poz. 2244, art. 38 ust. 1).

### The Decision

Both are correct, so the user picks a method **per loss**, not per session. The default is 50%: an election that can be used only once should not be made for the user.

```
50% method, loss of 10 000 zł from 2022 (usable in 2023-2027, max 5 000 zł per year)
2023 gain 4 000 zł  → deduct 4 000 zł (1 000 zł of this year's 5 000 zł cap unused)
2024 gain 20 000 zł → deduct 5 000 zł
2025-2027           → 1 000 zł left, deductible if there is a gain

One-off method, same loss
2023 gain 20 000 zł → deduct 10 000 zł
```

**Implementation:**

- `PriorYearLoss { year, totalLossPln, alreadyDeductedPln, method?, oneOffUsed? }`, entered by the user
- The form does not offer the one-off method for losses before 2019 or when it was already used; the core falls back to 50% in those cases, so bad data cannot increase a deduction
- The election counts as used only when the deduction exceeds 50% of the loss, because pkt 1 already allows less
- The limit is rounded **down** to the grosz, so poz. 30 never exceeds it
- The remaining amount is derived (`totalLossPln - alreadyDeductedPln`), not stored

---

## Design Decision: Options per Session, Not Global

Where rulings or judgments point both ways, kloPIT lets the user choose and explains the risk. Four rules shape every option:

1. **Per session.** A global setting would change years that are already filed.
2. **Existing sessions keep their earlier result.** The v18 upgrade stores the values that reproduce it. New sessions get the best supported value.
3. **An option without any support is never a default for new sessions.** `settlement-rate-only` is shown only while it is the stored value; the ADR fee switch is off and carries a warning.
4. **The result remembers its options.** `TaxSummary.options` stores what was used, so the form never describes newer settings.

One function, `resolveCalculationOptions` in `src/lib/services/session.ts`, supplies the fallbacks. No other code reads the raw fields to calculate. A generic options framework was rejected: four typed fields are easier to check.

---

## Design Decision: Settlement Date Decides Rate and Year

### The Problem

The trade day used to decide both the NBP rate and the tax year. A switch moved only the rate to an estimated T+2 date. That mix matches no legal position.

### The Decision

New sessions use the settlement date for both. `trade` stays available in every session. `settlement-rate-only` is only the migrated value of the old switch.

### Why

- Revenue arises when ownership passes to the buyer ([art. 17 ust. 1ab pkt 1](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-17)), and art. 11a ties the rate to the same day. KIS accepted the settlement date for foreign shares in 2026 ([716620](https://eureka.mf.gov.pl/informacje/podglad/716620)). In 2024 it put a sale of 29 December 2023 settled on 3 January 2024 in 2024 ([588488](https://eureka.mf.gov.pl/informacje/podglad/588488)).
- The 2024 ruling concerned the Warsaw exchange. For a foreign custodian, the day ownership passes is a question of fact. That is why `trade` is not hidden, but its text says that we found no ruling that accepts it as a rule.
- Existing sessions stay on `trade`. Switching them silently could drop or double-count year-end sales in filed returns.

### Consequences

- **Dates are estimated** from the trade currency when the statement has none (`src/core/tax/settlement.ts`): cycles by date and holidays as pure functions. A market database was rejected: the issuer's country does not identify the venue, and the data would go stale. Estimates are marked, and one near a year end raises a notice.
- **FIFO keeps the execution order.** Only rate and year use the tax date.
- **Year-end sales need care.** Last year's sales that settled this year are counted without a question only when last year's session shows that they were left out there. Otherwise the app asks, because counting twice overpays and dropping hides income. An answer does not win over a calculated session: a contradiction is a draft notice that offers both years and changes both sessions together (`src/core/tax/year-end.ts`, `assignBoundarySales`).

---

## Design Decision: Two Caps for the Foreign Dividend Tax Credit

**Problem:** [Art. 30a ust. 9](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30a) limits the credit to 19%. The tax authority also applies the treaty rate ([KIS 709525](https://eureka.mf.gov.pl/informacje/podglad/709525), September 2026). The Supreme Administrative Court did not ([II FSK 1171/22](https://www.inforlex.pl/dok/tresc,NSA.2023.001.100009430,Wyrok-NSA-z-dnia-28-lutego-2023-r-sygn-II-FSK-1171-22.html), read at Inforlex), and [KIS 666421](https://eureka.mf.gov.pl/informacje/podglad/666421) was reissued in that sense after II FSK 1302/22.

**Decision:** the option `dividendCreditCap` offers both. `treaty` is the default for all sessions because it is the least contestable. `domestic19` states the dispute risk and the add-back after a refund abroad (art. 45 ust. 3a). Payments in lieu keep the treaty cap: neither judgment concerns them. The warning about tax above the treaty rate stays in both modes, because that tax can be reclaimed abroad.

---

## Design Decision: Borrow Fees of Short Sales

**Problem:** [art. 24 ust. 14](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-24) deducts the expenses of making the sold shares available. Ust. 13 limits this regime to short sales on a regulated market, and outside it [KIS 496960](https://eureka.mf.gov.pl/informacje/podglad/496960) treats the list of costs as closed. Whether a US exchange qualifies is not settled.

**Decision:** the option `shortBorrowFees`. New sessions deduct: the app already dates shorts by ust. 13, and ust. 14 defines the income of the same regime. Existing sessions do not, because this is an interpretation and not an error fix.

A fee is matched by the borrowing period, from the settlement of the opening sale to the settlement of the cover, and not by a number of days after the cover. A fee that matches nothing is left out and reported.

---

## Design Decision: Mergers Are Classified by the User

**Problem:** the app used to treat every merger as neutral and its cash as a partial sale, citing art. 24 ust. 8. That provision applies only when ust. 8da is met, and each of its cases needs at least one Polish company. For US/US mergers the basis was wrong.

**Decision:** each merger row carries `neutral` or `taxable`, with no default. Until the user chooses, the form is a draft if this year's result depends on the merger. When neither ISIN is Polish the form suggests `taxable`, but the user confirms it.

- `taxable` follows [art. 24 ust. 5 pkt 6 and 7a and art. 22 ust. 1ga](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-24): the excess over cost is income from participation in profits, taxed in section G. It is not a sale, so it creates no loss and losses cannot reduce it.
- This is our reading of the statute. We found no ruling on a merger of two US companies. There is deliberately no "neutral by economic continuity" option, because we found no authority for it.
- Each old lot becomes its own new lot. Merging them into one lost the separate costs that FIFO needs.
- A neutral merger of shares from an earlier merger only warns (ust. 8db pkt 1). The app cannot tell such a merger from a 1:1 replacement within one issuer, which is neutral again.
- Merger types without a sample statement are not parsed. They are reported, and the user enters them.

---

## Design Decision: Notices Instead of One Counter per Problem

**Problem:** every reason for a draft form used to be its own count, passed by hand through five files.

**Decision:** the core reports findings as `CalculationNotice { code, severity, count, symbols, details }`, stored with the result. `draft` blocks copying, `info` does not.

- A draft notice is raised only when it can change **this year's** result, and its text names the action that clears it. A block without a way out would teach users to ignore it.
- Codes are stored, texts are translated on display.
- The earlier counts (missing rates and costs, carry-ins, accounts, shorts) stay as they are; rewriting them had no benefit for users.

---

## Design Decision: Commit Check Before Storing a Result

**Problem:** a calculation waits for NBP rates. A trade edited meanwhile was missing from the result, which was still stored as current.

**Decision:** inputs are read in one transaction and turned into a fingerprint (rows and calculation options as text). The transaction that writes the result reads them again and compares. On a difference the calculation runs once more. On a second one, or when the session was deleted, nothing is written and `InputsChangedError` is shown as a translated message.

- Inside both transactions only database calls are awaited. IndexedDB ends a transaction that waits for anything else, so the comparison is synchronous: no hashing, no network.
- Timestamps, status, import warnings and notice flags are not part of the fingerprint.
- A revision counter was rejected because every writer would have to maintain it. Relying on the stale hooks was rejected because they run late and asynchronously.

---

## Design Decision: Refuse Identical Files, Do Not Compare Single Rows

**Problem:** importing the same file twice doubled the income.

**Decision:** the SHA-256 of each imported file is stored with the session, and an identical file is refused. Rows are not compared: two equal fills on one day are normal, so removing "duplicates" could delete real trades. Overlapping statements therefore still duplicate rows, which the docs state. The exception is a session with a file from before the hash was stored: a file of the same broker is refused when **every** income row (or, in a file without income, every other row) is already there, counting equal rows. It is all or nothing, so no single row is ever dropped. Hash, rows, file record and warnings are written in one transaction; the hash is computed before it starts.

---

## Design Decision: Component Organization## Design Decision: Component Organization (Data, Dashboard, Form)

### Core Workflow Routes

1. **`/data`** — CRUD, raw tables, imports
2. **`/dashboard`** — Metrics, charts, summaries
3. **`/tax-form`** — Form fields, calculated results, export

**Why not combine?**

1. **Cognitive load**: Too much in one page
2. **Workflow**: Import → Review → Calculate → File (sequential)
3. **Mobile friendly**: Each page is simpler to layout
4. **Modular**: Each page is independently testable

---

## Design Decision: Per-Account FIFO; Transfers Never Auto-Inferred

### Decision

FIFO queues are kept per securities account (`account|ISIN-or-symbol`), as art. 24 ust. 10 updof requires ("odrębnie dla każdego rachunku papierów wartościowych"). Specific identification inside an account (IBI lot id) is kept (KIS 0112-KDWL.4011.2.2025.1.TW).

### Why not infer transfers

When a sell exceeds an account's holding while another account held the instrument, a transfer is likely, but the app only _suggests_ it (`transfer-suggested`). A transfer changes which lots (and costs) a later sell consumes, so guessing it silently could understate or overstate tax. The missing shares cost 0, the result is a draft, and the user decides (a shortfall with no donor account suggests adding a carry-in).

### Transfers are entered, not inferred

A manual transfer row (`type: 'transfer'` in `corporateActions`, so it is stored and preserved like other manual corporate actions; no schema change) moves shares between two accounts. It is not a disposal: art. 17 and art. 30b updof tax a sale for consideration, and moving shares between one's own accounts is neither. The oldest lots move first (FIFO of the source account) and keep their cost, flags and incentive cost; they are inserted into the destination by their original acquisition date, so the destination's FIFO order stays by purchase date, not by the transfer date. The IBI `lotId` is dropped (it only identifies a lot inside the IBI account). If the source holds too few shares, only those move: no cost is invented, a `transfer-shortfall` warning is shown and the destination's later sells are drafts. Both endpoints hold the instrument for the legacy-row joins and the transfer row belongs to the dry runs of its component, so the join decision sees what the transfer needs. A transfer is applied after splits and mergers dated at the same moment. IBKR "Transfers" sections are not auto-imported: the counterpart of an incoming ACATS/FOP transfer is an external broker the app has no account for, and an internal transfer would appear in both accounts' statements (double entry), so the import keeps the warning and points to "Add transfer".

### Legacy rows

Rows without an account join the only account of the session (identical results). With several accounts they are computed in their own `__unassigned__` queue (shown as "Unassigned"). Any attribution to an account is a guess (art. 24 ust. 10 updof), so the engine joins them only when dry runs (over the instrument's connected component: itself plus whatever mergers, symbol/ISIN changes tie to it, so a join that only shows up after a merger is seen, and each dry run stays cheap) show the join lowers the component's total shortfall (candidates are accounts holding anything in the component; several joins in one component are re-checked together and all dropped to unassigned if they overdraw an account) without adding any to the target account, and reports it as "account assumed". If no shortfall exists they stay apart and final only when joining every holder would leave the in-period sells unchanged; otherwise (several resolvers, none, or a result that depends on the choice) they stay unassigned and the form is a draft. Joining by name match alone was rejected: a legacy lot or manual carry-in could be absorbed by an account that did not own it, or a stamped import next to old unstamped rows could be priced final although the truth differs (master never stamps accounts, so every old session is unstamped). A shortfall taints its queue: later sells are drafts too. A suggested transfer likewise drafts the donor's later sells of that instrument, from the shortfall date on (the transfer date itself is unknown).

---

## Design Decision: Dated Carry-In Snapshots Are Placed by Their Date

### Decision

The shares a carry-in snapshot adds (those the imported trades do not explain) are placed at the earliest `acquisitionDate` of the snapshot when all its rows are dated. Only snapshots with an undated row are placed before every imported trade since the previous snapshot.

### Why

[Art. 24 ust. 10 updof](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-24/) orders FIFO by actual acquisition date, and the user's dated row is the evidence of that date. Placing the shares older than every import let an imported sell consume shares that, by the user's own date, did not exist yet, giving a wrong cost in both directions. When honouring the date leaves an imported sell short, the existing `carry-in-inconsistent` warning is shown and the form is a draft.

---

## Design Decision: Live Dashboard (Not Screenshots)

### Alternative: Static Report

Generate a PDF report once, user downloads it.

### Reality: Live Dashboard

Dashboard re-renders as you edit trades (real-time reaction).

**Why?**

1. **Confidence**: See immediately how a trade change affects your taxes
2. **Experimentation**: "What if I delete this trade?" → instant visual feedback
3. **Debugging**: Hover over a chart label and see the exact trade
4. **Modern UX**: Matches user expectations (live spreadsheets, modern apps)

---

## Future Flexibility Built In

### Designed for Addition

1. **Parser definitions**: a new broker is one `ParserDefinition` in `src/core/parsers/<broker>/`, added to `ALL_PARSERS` (`parsers/index.ts`) and `BrokerId` (`core/types.ts`); the import UI picks it up
2. **Currency support**: Easy to add EUR, GBP, etc. (infrastructure in place)
3. **Asset types**: Crypto is not supported; only placeholder form fields exist
4. **Export formats**: only the JSON backup exists today; XML and PDF exports are on the roadmap
5. **Multi-language**: Adding languages is just adding a JSON file

### Designed for Replacement

1. **Storage**: Could replace IndexedDB with SQLite WASM
2. **UI framework**: the core logic in `src/core` is framework-agnostic (calcs work standalone)
3. **Parser library**: Could be used in CLI tool or Node.js app

---

## Summary: Design Principles

| Principle                | Example                                                   |
| ------------------------ | --------------------------------------------------------- |
| **Privacy by default**   | No backend, all stored locally                            |
| **User control**         | Explicit broker selection, no auto-magic                  |
| **Transparency**         | Show parse warnings, rate lookup status, rounding applied |
| **Resilience**           | Cache rates, collect all errors before failing            |
| **Simplicity**           | One session per year, one tax rate (19%)                  |
| **Open about doubt**     | Options with sources, drafts for open questions           |
| **Flexibility**          | Parser definitions, pure core logic                       |
| **Standards compliance** | FIFO method, PIT-38 fields, NBP rates, Polish tax rules   |

## Design Decision: Backup Export and Import

**Decision:** Settings → Backup exports every input table to one JSON file and imports it back (`src/lib/services/backup.ts`). This is the only export; there is no XML or PDF output yet.

- Derived tables (results, summaries) and the NBP rate cache are not exported. They are recomputed, so a backup stays small and cannot carry results that disagree with the inputs.
- Import replaces **all** local data (input and derived tables) in one transaction, after the user confirms. Calculated sessions keep `calculatedAt` and get `dataUpdatedAt` bumped, so they show as stale and the user recalculates.
- The file carries `formatVersion` and the Dexie `schemaVersion`. A newer schema, an older one without a migration, an unknown format or an oversized file (100 MB) is rejected with a localized error; backups start at schema v16. Every database version bump must add a `BACKUP_MIGRATIONS` step so older backups stay importable.
- Format 2 stores dates as local wall-clock time, `{"$local": "2026-12-31T23:30:00.000"}`, because the app keeps a broker's calendar date as local midnight. Format 1 stored instants (`{"$date": ISO}`), so a restore in another time zone could move a sale to another day or tax year. Such files are still read, with a warning (`legacyTimeZone`).
- Every row is validated before import (invalid dates, numbers or unknown option values are rejected), because the file is untrusted input.
- Rows whose session no longer exists are skipped on export, and dropped and counted on import, so leftovers cannot make a backup unusable.

**Why:** with no backend, clearing browser data would otherwise lose everything; a file the user owns keeps the privacy model intact.

---

## Design Decision: Content-Security-Policy and Static Hosting

GitHub Pages cannot send response headers, so SvelteKit's `kit.csp` (hash mode, `vite.config.ts`) writes the policy as a `<meta>` tag into every prerendered page. The policy allows only the site itself plus `https://api.nbp.pl` and `https://api.gleif.org` for `connect-src`, so the only outside requests are NBP rates and the issuer lookup a user clicks. `'unsafe-inline'` is allowed for styles only (Unovis injects `<style>` elements). The directive list and its verification are in HOW-IT-WORKS ("Content-Security-Policy").

The app runs on SvelteKit 3 with the static adapter. Internal imports use the `#lib/*` alias from `package.json` `imports` (not `$lib`) for everything under `src/lib`; core code in `src/core` does not import from `src/lib`.

---

## DB v16: one bump for plan-10 changes

All plan-10 data and calculation changes ship in a single Dexie version (v16). No index changes and no rows are rewritten (`account`, `incentive` and override `scope` are optional and unindexed). The upgrade marks calculated sessions stale the v15 way: `calculatedAt` is kept and `dataUpdatedAt` is bumped, so the stale banner and the PIT-38 header recalculate button appear (clearing `calculatedAt` would make `isSessionStale` false and silently show old numbers). Because FIFO now runs per account (art. 24 ust. 10 updof), results of sessions that mix several brokers or accounts can change. The upgrade flags those sessions with `perAccountFifoNoticePending` (decided once during the upgrade, so sessions created later never see it); the Data page shows a dismissible notice and dismissing clears the flag.

## DB v17: stale bump for plan-13 calculation changes

Cross-date dividend matching, unmatched withholding, the art. 45 ust. 3a add-back and foreign tax on gains (PIT-38 poz. 34, art. 30b ust. 5a cap) change results without changing any table. `Trade.foreignTax` and `Trade.foreignTaxDate` are optional and unindexed, so v17 has no schema change and rewrites no row. The upgrade marks calculated sessions stale the v15 way (`calculatedAt` kept, `dataUpdatedAt` bumped). Backups carry both new trade fields; import validates `foreignTax >= 0`, sells only.

## DB v18: calculation options, other costs, backup format 2

Rules on which the law or the tax authority leaves room are stored as options on the session: `tradeDateBasis`, `dividendCreditCap` and `shortBorrowFees`, next to the existing ADR fee switch. They are per session, not global, because a global change would alter years already filed. The upgrade gives every existing session the values that reproduce its earlier results (trade date, or `settlement-rate-only` where the old switch was on; treaty cap; borrow fees not deducted), while new sessions start with the settlement date and deducted borrow fees. Bug fixes and treaty corrections released with v18 can still change results, so calculated sessions are marked stale the v15 way and `rulesNoticePending` announces the change once. `otherCosts` is a new input table for costs not tied to one trade; no other row is rewritten. Backups move to format 2, which writes dates as local wall-clock time (`{"$local": "2026-12-31T23:30:00.000"}`): the app keeps a broker's calendar date as local midnight, so an instant restored in another time zone could move income to another tax year. Format 1 files are still read as instants and flagged with `legacyTimeZone`. Rows whose session no longer exists are left out of exports, and dropped and counted on import, instead of making the whole file unusable.
