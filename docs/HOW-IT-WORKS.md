# kloPIT: How It Works

A comprehensive guide to understanding kloPIT's logic and features, explained in human terms.

---

## What is kloPIT?

kloPIT is a **Polish tax calculator for brokerage income** — specifically for reporting investment gains and dividends on the **PIT-38 tax form**. It's entirely web-based and works **completely in your browser** with no server involved.

### Key principle

**All your data stays on your computer.** The app:

- Reads your broker statements (IBKR CSV, IBI PDF, Schwab CSV)
- Calculates your taxes locally
- Stores everything in your browser's database
- Never sends anything to a server

---

## Main Workflow

```
Step 1: Import             Step 2: Organize          Step 3: Calculate         Step 4: Review
Broker statement  →       Parse data into           Fetch exchange rates,     View dashboard,
(trades, dividends)        categories + warnings     apply FIFO method,        tax form,
                           Store in database         compute taxes             export results
```

### Example: You sell 100 Apple shares

1. **Import phase:** The system reads your broker statement (IBKR CSV, IBI PDF or Schwab CSV), classifies every section, imports supported rows, and flags rows it skipped
2. **Organize phase:** Parsed data is stored with metadata (dates, amounts, currencies), while import warning summaries are attached to the tax-year session
3. **Calculate phase:**
   - Converts USD amounts to PLN using NBP exchange rates
   - Applies FIFO: matches your sale with your oldest purchase
   - Calculates your capital gain
   - Computes 19% tax owed
4. **Review phase:** You see results in the dashboard, then fill out PIT-38

---

## The Three Main Pages

### 1. Data Page (`/data`)

**Purpose:** Manage your import sessions, review raw data, edit entries

**What you do:**

- Click "Import Data" to upload your broker statement files (CSV or PDF)
- Select your broker: Interactive Brokers (IBKR, CSV), IBI Capital (PDF) or Charles Schwab (CSV)
- See all parsed trades, dividends, withholding taxes, and corporate actions in tables
- Review an amber warning banner if some statement rows were skipped
- Open the **Skipped** tab to inspect skipped rows during the current import session
- Edit or delete individual entries if needed
- Add what the statement does not contain: settlement dates, the tax treatment of a merger, other costs, transfers
- Manage multiple tax years (each creates a separate "session")

**Practical example:**

- Import your 2025 Interactive Brokers activity statement
- View 47 trades and 8 dividends organized in tables
- See that `Options` rows were skipped because that section is not supported yet
- Notice a trade with suspicious dates? Delete it and re-import correctly.

---

### 2. Dashboard Page (`/dashboard`)

**Purpose:** See your tax situation at a glance

**What you see:**

- **Metric cards** showing key numbers:
  - Total capital gains
  - Total dividend income
  - Taxes already withheld abroad
  - Total tax you owe
- **Gains vs Taxes** chart: shows your net profit and how much goes to taxes
- **Portfolio Composition** chart: how much is invested in each stock symbol
- **Proceeds vs Cost** chart: for each stock, what you sold it for vs. what you paid

**Practical example:**

- You see you have $15,000 in capital gains and will owe ~$2,850 in Polish taxes
- You received $800 in dividends, withheld $120 in US taxes, and owe ~$32 more to Poland
- Total due: ~$2,882

---

### 3. Tax Form Page (`/tax-form`)

**Purpose:** Auto-calculate your PIT-38 tax form and show exactly what to report

**What you see:**
The form displays PIT-38 sections in the same order as the official form:

1. **Section C — Capital Gains/Losses**
   - Proceeds from selling securities
   - Cost basis (what you paid)
   - Net gain or loss
2. **Section D — Tax Calculation**
   - Basis for tax = gain minus any previous losses
   - Tax owed = basis × 19%
   - Can optionally deduct losses from prior years

3. **Sections E & F — Crypto** (not supported: shown as placeholders, all fields are 0)

4. **Section G — Dividend Tax Summary** ([art. 30a](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30a/))
   - Total dividend income
   - Withholding tax paid abroad (capped per-dividend)
   - Additional tax owed to Poland (~4% after US withholding)

5. **Section H — Monthly Flat-Rate Tax** (placeholder)
   - Monthly fields are shown as unsupported zero placeholders

6. **Section J — OPP 1.5% Request** ([art. 45c](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-45c/))
   - Optional KRS, requested amount, purpose, and consent fields
   - The requested amount is displayed as 1.5% of supported PIT-38 tax due from poz. 35, rounded down to full 10 groszy
   - This is a request to redirect part of tax already due; it does not reduce the PIT-38 tax-to-pay value

**Calculation, Recalculate and stale results:** the page calculates automatically when the session has data but no results yet. After that, the single **Recalculate** button in the PIT-38 header recalculates on demand. Editing data, importing a backup or a database upgrade marks a calculated session as stale. So does a change of what the result used from a session for the year before: its date basis, whether it is calculated, and its year-end sales. Then an amber banner appears and copying PIT-38 values is disabled until you recalculate. Copying is also disabled while the results are a draft: missing NBP rates, missing cost basis, carry-in or account problems, or an open question listed in [Calculation Options and Notices](#11-calculation-options-and-notices). If a recalculation fails, the previous results are kept.

**PIT/ZG attachment:**

kloPIT generates PIT/ZG for **share income reported in PIT/ZG section C.3** alongside PIT-38 ([art. 45 ust. 1a ustawy o PIT](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-45/)). PIT/ZG reports:

- Country of income origin: item 6 country name and item 7 country code
- Income from abroad: item 29
- Tax paid abroad on that income: item 30

PIT/ZG is **required only for countries where foreign tax on the gain is credited** (art. 30b ust. 5a/5b updof; MF "Broszura do PIT-38 za 2025 r.", Część L). Share gains are normally taxable only in Poland under the treaties (OECD MC art. 13 ust. 5), but kloPIT does not assert that: it only knows whether you recorded foreign tax on a sell (the optional "Foreign tax paid on this sale" field in the trade form, sells only, with an optional payment date; converted at the NBP rate of D-1 of that date per art. 11a ust. 3, default the sell's tax date). Enter only tax the source state may levy under the treaty; tax withheld against the treaty must be reclaimed abroad, and Israeli trustee tax on the employment part does not belong there. The credit is PIT-38 poz. 34. Countries without a credit are shown muted as "Not required — no foreign tax on capital gains recorded for this country (informational)" and are not counted as attachments. The country is inferred from ISIN country mappings, and dividend ISINs are reused to fill the country for the same symbol when trade rows do not have a usable ISIN country.

**Capital gains always use the ISIN-prefix country.** An ADR such as TSM (`US8740391003`) is US in `TradeResult.country` and in PIT/ZG, even when its dividends come from another state. Only dividends use a different country for ADRs (see step 1 in "Dividend Tax"). A user country override can be scoped to dividends, gains or both (a missing scope means both). When filing electronically via e-Urząd Skarbowy, PIT/ZG is generated as part of the PIT-38 form. kloPIT shows the values you need to fill in.

Foreign dividends are settled in PIT-38 section G by default, not PIT/ZG. A disabled-by-default compatibility setting named **Show dividends in PIT/ZG** can add helper dividend rows to the PIT/ZG view when a user intentionally wants that extra view.

**Practical example:**

- Capital gains tax due: $2,850
- Dividend tax due: $32
- You request a 1.5% OPP transfer from the Section J helper
- **Total tax owed: $2,882** (the OPP request does not reduce the tax due)

---

## How The Calculations Work

This section documents the **exact algorithms** implemented in `src/core/tax/`. All calculations are pure TypeScript functions with no side effects.

### Pipeline Overview

The tax calculator (`calculator.ts`) orchestrates seven steps:

```
1. calculateCapitalGains()  →  TradeResult[]         (FIFO matching, PLN conversion)
2. calculateDividends()     →  DividendResult[]       (withholding matching, PLN conversion)
3. calculateCreditInterest()→  CreditInterestResult[] (PLN conversion, 19% flat rate)
4. computeLossDeduction()  →  lossDeduction         (poz. 30 via applyLossCarryForward, from the grosz-rounded poz. 28)
5. buildSummary()           →  TaxSummary             (aggregate totals for dashboard)
6. buildPit38()             →  Pit38Fields            (PIT-38 form field values with rounding)
7. buildPitZg()             →  PitZgFields[]          (per-country PIT/ZG C.3 share income, `required` only with foreign tax; optional dividend compatibility rows)
```

All inputs arrive **pre-enriched** with NBP exchange rates resolved by the service layer (`src/lib/services/tax.ts` with `rates.ts`) before reaching the calculator, which stays pure. The session's calculation options are passed in as plain arguments. The result (`TaxCalculationResult`) is `{ trades, dividends, creditInterests, summary, pit38, pitZg, lossDeduction, carryInWarnings }`.

---

### 1. Exchange Rates (NBP)

**Why:** You trade in USD or EUR, but Polish taxes are reported in PLN.

**Legal basis:** [Art. 11a ust. 1 ustawy o PIT](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-11a/) — income in foreign currencies is converted to PLN using the average NBP exchange rate from **the last business day preceding** the date of income. For costs: [art. 11a ust. 2](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-11a/) applies the same NBP rate principle (the last business day before the cost was incurred).

**How it works:**

- You import a US trade made on January 15, 2025, which settles on January 16
- The system fetches the NBP (Polish National Bank) exchange rate from **the last business day before** January 16, the tax date (see below)
- Converts your USD amount to PLN using that historical rate
- Stores the rate for your records

**Why the last business day before?** Polish tax law requires it ([art. 11a ust. 1](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-11a/)). Weekends and holidays don't have rates, so we go back to the last trading day.

**Implementation detail:** Each trade/dividend carries two exchange rates resolved before calculation:

- `exchangeRate` — NBP rate for the trade amount (price × quantity)
- `commissionExchangeRate` — NBP rate for the commission amount (may differ if commission currency differs from trade currency)

Both are the average NBP rate from the last business day before the trade's tax date: table A, or the last weekly table B for currencies outside it ([below](#currencies-outside-table-a)). Dividends, withholding tax, credit interest, fees and corporate-action cash use their own dates.

#### Tax date of a trade: settlement or trade day

**Legal basis:** revenue from a sale arises when ownership passes to the buyer ([art. 17 ust. 1ab pkt 1](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-17)). That one date decides both the NBP rate ([art. 11a ust. 1–2](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-11a)) and the tax year.

The session option `tradeDateBasis` says which day it is:

| Value                                 | Rate            | Tax year        | Support                                                                                                                                                                                                                                                                                                     |
| ------------------------------------- | --------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `settlement` (new sessions)           | Settlement date | Settlement date | [KIS 716620](https://eureka.mf.gov.pl/informacje/podglad/716620) (2026) accepted it for foreign shares, ETFs and bonds. [KIS 0112-KDIL2-1.4011.351.2024.1.JK](https://eureka.mf.gov.pl/informacje/podglad/588488) (2024) put a Warsaw-exchange sale of 29 December 2023, settled on 3 January 2024, in 2024 |
| `trade` (sessions from before DB v18) | Trade day       | Trade day       | We found no ruling that accepts it as a rule. Use it only if your broker's terms transfer ownership on the trade day, or to stay consistent with returns already filed                                                                                                                                      |
| `settlement-rate-only`                | Estimated T+2   | Trade day       | None. It is what the old T+2 switch did. Kept only for sessions that had it on, until you change it                                                                                                                                                                                                         |

The settlement date comes from the trade row when the statement or you supply it (never before the trade day). Otherwise `src/core/tax/settlement.ts` estimates it from the trade currency, as a stand-in for the market:

| Currency                          | Cycle                                                                                                                                                                                                                                   | Days without settlement                                                                                        |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| USD                               | T+3 before 5 September 2017 ([82 FR 15564](https://www.federalregister.gov/d/2017-06037)), T+2 before 28 May 2024, T+1 from that day                                                                                                    | Weekends, Federal Reserve holidays, Good Friday. A Sunday holiday moves to Monday; a Saturday one is not moved |
| EUR, PLN, CZK, DKK, HUF, RON, SEK | T+3 before 6 October 2014 ([ECB](https://www.ecb.europa.eu/press/intro/publications/html/t2s2014.en.html)), T+2 before 11 October 2027, T+1 from that day ([Regulation (EU) 2025/2075](https://eur-lex.europa.eu/eli/reg/2025/2075/oj)) | Weekends and TARGET closing days: 1 January, Good Friday, Easter Monday, 1 May, 25 and 26 December             |
| CAD                               | T+2 before 27 May 2024, T+1 from that day ([CSA Notice 24-101](https://fcnb.ca/sites/default/files/2023-12/2023-12-14-CSAN-24-101-E.pdf))                                                                                               | Weekends                                                                                                       |
| Others                            | T+2                                                                                                                                                                                                                                     | Weekends                                                                                                       |

The 2014 change was the date of most EU markets. Germany settled T+2 before it, and Spanish shares T+3 until 2016; the currency cannot tell them apart.

Examples: a US sale on 30 December 2027 settles on 31 December 2027. A US sale on 31 December 2026 settles in January 2027, so its income belongs to 2027. An estimate close to the year end can miss the year, so it raises a notice: check the broker's confirmation and enter the real date on the trade.

What the tax date does **not** change:

- FIFO order, splits, transfers and carry-in snapshots use the execution time.
- RSU / ESPP vests and purchases keep their own date: they are not market trades.
- Carry-in acquisition dates are used as entered, so enter the settlement date there.

The estimate assumes a market trade. For a buy or sale entered by hand that was not one (spin-off, rights issue, cash buyout), enter the day the shares changed owner as the settlement date.

**Year end.** Some sales are executed in December and settle in January:

- **Sold this year, settled next year:** not in this result. A notice lists them.
- **Sold last year, settled this year:** they belong to this year, but may already be in last year's return. If the app has a calculated session for last year that also uses `settlement`, they are counted without a question. Otherwise the form stays a draft until you say whether you already declared them. "Previous year" removes them from the result (their lots are still consumed); "this year" counts them. If last year's return contains them too, the strictly correct route is to correct that return ([art. 81 Ordynacji podatkowej](https://lexlege.pb.pl/ordynacja-podatkowa/art-81)) and declare them this year. A correction with an overpayment above PLN 10,000 needs a written justification since 1 October 2026 (Dz.U. 2026 poz. 846).
- **An answer is checked.** If you answered "previous year" but last year's calculated session uses `settlement` and left the sale out, no return contains it (`basis-switch-gap`). If you answered "this year" but that session counts the sale, both do (`boundary-sales-doubled`). The form is then a draft, lists the sales and offers both years. Either choice also sets the date basis of last year's session, so that the two agree; recalculate that session if it changed.
- **Import last year's statement as well.** This year's statement does not list trades made in the last days of December. If last year's session uses `settlement` and has such a sale that this session lacks, the form is a draft and lists it (`boundary-sales-missing`). Without a session for last year, a notice asks you to check, unless this session has a trade that was made last year and settled this year.
- **Keep one basis in consecutive years.** With `settlement` last year and `trade` this year, a sale made on 31 December would fall into neither. The app finds this gap when both sessions exist and keeps the form a draft. Buys that cover a short count as sales here.

#### Currencies outside table A

Table A holds the main currencies and appears every business day. Others, such as TWD, AED, SAR and KZT, are only in table B, which appears once a week. For them kloPIT uses **the last table B announced before the event date**; a table of the same day never counts.

Example: a TWD dividend paid on Thursday 20 March 2025 is converted at 0.1164 from table 011/B/NBP/2025 of 19 March. Paid on Wednesday 19 March, it is converted at 0.1168 from table 010/B/NBP/2025 of 12 March.

**Legal basis:** [art. 11a ust. 1–3](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-11a) asks for the average rate announced by NBP on the last business day before the event. It names no table, and on most days table B has no rate of that day. Applying the last announced table is **kloPIT's reading**: neither the act nor NBP says it for this case, and we found no tax ruling on table B. A result that uses such a rate therefore carries the info notice `nbp-table-b`.

**Background:** NBP's own resolutions say when table B is calculated. We read both as copies of its Official Journal at infor.pl.

| Rule                                                             | Resolution 51/2002 (Dz. Urz. NBP 2023 poz. 1), to 31 December 2025 | Resolution 44/2025 (Dz. Urz. NBP 2025 poz. 30), from 1 January 2026 |
| ---------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------- |
| Convertible currencies outside table A: every Wednesday          | § 2 pkt 3                                                          | § 2 ust. 1 pkt 3                                                    |
| If Wednesday is not a business day: the last business day before | § 2 pkt 4                                                          | § 2 ust. 1 pkt 4                                                    |
| Currencies listed in the annex, such as TWD: the same days       | § 3, § 4                                                           | § 3 ust. 1–2                                                        |
| Announced on the day of calculation                              | § 8 pkt 3                                                          | § 9 ust. 1 pkt 1                                                    |
| Announcement impossible: the last announced rates apply          | § 8 pkt 5                                                          | § 9 ust. 2                                                          |

**Which table is asked:** table A first. Table B is asked only when table A had no rate for the currency in the 14 days before the event, so no list of currencies is needed. An error or timeout on table A never leads to table B.

#### Russian roubles are refused

kloPIT does not convert RUB for any date, although NBP announces a rate. No RUB rate is fetched, and one cached by an earlier version is ignored. This is a decision of the project, not a tax rule: the income stays taxable in Poland.

A RUB row stays visible and counts as PLN 0. The notice `currency-unsupported` keeps the form a draft until the rows are deleted, also for a RUB buy that is still held. Sessions calculated by earlier versions change on the next calculation.

#### Fetching, caching and missing rates

**Fetching and caching:** Rates are fetched from the NBP API (at most 93 days per request) and cached in IndexedDB. NBP publishes its tables around 12:15 Warsaw time (table A on business days, table B once a week) and rejects requests for dates after today, so requests are always clamped to today (Europe/Warsaw). Days without a table are cached as holidays only once they are in the past; today's missing table is never cached. If the required rate is not published yet (an event dated today, or a settlement date in the future), it is reported as missing rather than replaced by an older rate. Recalculate after publication to pick up the correct rate.

**Missing rates:** If an NBP rate cannot be resolved (not yet published, or the fetch failed, e.g. while offline), the amount is converted at rate 0 and the row is flagged `rateUnavailable`. A missing rate on a **buy** is carried on its FIFO lot (through stock splits and mergers), so every sell that consumes that lot is also flagged (`rateUnavailable` + `costRateUnavailable`), even when the buy happened in an earlier year. `TaxSummary.missingRateCount` counts all flagged trade, dividend and credit-interest rows; when it is above 0 the dashboard shows a warning, and the Tax Form page shows a red banner, marks the form as a draft that must not be filed and disables copying PIT-38 values.

---

### 2. FIFO Method (First In, First Out)

**Legal basis:** [Art. 24 ust. 10 ustawy o PIT](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-24/) — when a taxpayer sells securities acquired at different prices and it is not possible to identify specific lots, the FIFO method must be used.

**Limit: lots you chose yourself.** In [KIS 0112-KDIL2-1.4011.592.2026.1.JK](https://eureka.mf.gov.pl/informacje/podglad/698271) the tax authority agreed that FIFO is not applied when the taxpayer picks specific lots at a foreign broker and can document the choice. kloPIT does not read such a choice from an IBKR or Schwab statement and always applies FIFO there, so its result for that sale will differ from the lots you chose. Only IBI lots are matched by lot id.

**Exact algorithm** (`capital-gains.ts`):

**Step 1 — Prepare carry-in positions.** Shares owned before the imported history starts (carry-ins) still carry their acquisition cost. Under [art. 23 ust. 1 pkt 38](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-23/) with [art. 30b ust. 2 pkt 1 ustawy o PIT](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30b/) that cost is deductible in the year the shares are **sold**, not in the year they were bought, so nothing was "already claimed". Each carry-in gets a PLN cost before the FIFO run:

- `costBasisPln` entered by the user is used as is.
- `costBasis` in a foreign currency is converted at the NBP rate from the last business day before the acquisition date ([art. 11a ust. 2](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-11a/)), so a foreign-currency cost requires an acquisition date. A cost without a currency is treated as PLN.
- A cost explicitly confirmed as zero is 0. This is only for shares from a qualifying incentive program not taxed when received ([art. 24 ust. 11](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-24/)); RSU or ESPP shares taxed at vesting or purchase have that taxed value as their cost.
- Otherwise the cost is **missing**: it counts as 0 PLN, but every sale that consumes the lot is flagged (`costBasisMissing`) on the dashboard and in the transactions table, and the tax form is marked as incomplete (copying disabled) until the cost is entered.

A carry-in must belong to a year before the tax year, and its acquisition date (if any) must fall on or before December 31 of that year.

Carry-ins are keyed by ISIN when known (the parser back-fills it from the statement's instrument list), falling back to the ISIN of a trade or corporate action with the same symbol, then to the symbol, so they match the trades that sell them. If imported buys explain a dated carry-in but none of them has its date, the row may describe other, older shares: a sale that uses those lots makes the form a draft (`carry-in-date-conflict`) until you check the carry-in. A corporate action's ISIN is not used for a symbol whose trades have no ISIN, since those trades are keyed by symbol.

**Step 2 — Build unified timeline.** All trades, corporate actions and carry-in positions are merged into a single timeline, sorted by datetime. A carry-in is placed at its acquisition date, so FIFO consumes lots in true acquisition order ([art. 24 ust. 10](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-24/)). An undated carry-in is placed just before the first imported trade of the instrument after the previous snapshot (and never after the end of its year), because shares the imported history cannot explain are assumed to be older than it. On the same datetime, **corporate actions are processed first, then carry-ins, then trades** (e.g., a stock split on the same day as a sale adjusts quantities first).

Carry-ins are treated as per-instrument **snapshots**: "held N shares at the end of year Y". Years are processed in ascending order. The holding implied by the imported events (and earlier snapshots) at December 31 of Y is compared with the snapshot. The shares it does not explain are modelled as one lot, priced like the oldest row, placed as follows. When every row of the snapshot has an acquisition date, that lot is placed at the earliest row date, even if imported trades are older or newer than it: FIFO is ordered by actual acquisition date ([art. 24 ust. 10](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-24/)), so an imported sell dated before it cannot consume those shares (if that leaves imported sells short, the snapshot is reported as `carry-in-inconsistent` and the form is a draft). If any row is undated, the lot goes before the earliest imported trade since the previous snapshot, as above. FIFO sells that lot before any later imported buy: the part that imported sells consume (shares sold before the snapshot) is seeded as a separate lot at that placement, and the part that survives to December 31 is the share of the snapshot the imported buys do not explain. The rest of the snapshot is explained by imported buys:

- If imported buys explain the whole snapshot, no carry-in row is seeded and a warning is shown (a later-year snapshot of the same shares, or a position fully explained by imported buys, is not double counted). Such rows need no acquisition cost and are not listed as missing one.
- If they explain part of it, only the rest is seeded. The latest-acquired rows are reduced first, a warning is shown, and the cost of a partly seeded row is pro-rated per share (with a separate warning).
- If the snapshot is below the implied holding, or imported sells would exceed the holding even with the unexplained shares, the imports and the snapshot disagree (missing or duplicate imports): the snapshot is skipped, a warning is shown, and the tax form is marked incomplete (copying disabled), because the calculation may still hold shares the broker no longer reports. If an imported sell then has no shares left to consume (e.g. a sell before the buys that the snapshot should have covered), the calculation stops with a short-sell error instead.

A merger target without an ISIN is matched through the same symbol → ISIN lookup, so its lots join the target's trades.

Splits dated after a carry-in's acquisition and up to December 31 of its year are assumed to be already reflected in its quantity and are not applied again (the lot of shares sold before the snapshot is converted back to the units of its placement the same way); later splits are applied by the timeline as usual.

**Step 3 — Process events in chronological order.**

FIFO queues are keyed by **account** and then by `ISIN` (preferred) or `symbol` (fallback), uppercased (plus the lot id for IBI lots sold by specific identification). See [FIFO per securities account](#fifo-per-securities-account) below.

**For a BUY trade:**

```
costPerSharePln      = price × exchangeRate
commissionPln        = commission × commissionExchangeRate
commissionPerSharePln = commissionPln / quantity

→ Push lot { quantity, costPerSharePln, commissionPerSharePln } to FIFO queue
```

**For a SELL trade:**

```
proceedsPln         = proceeds × exchangeRate              ← gross (PIT-38 poz. 22)
sellCommissionPln   = commission × commissionExchangeRate

totalCostPln = 0
remainingQty = sell quantity

WHILE remainingQty > 0 AND queue is not empty:
    lot = queue[0]  (oldest lot — FIFO)
    usedQty = min(remainingQty, lot.quantity)
    totalCostPln += usedQty × (lot.costPerSharePln + lot.commissionPerSharePln)
    remainingQty -= usedQty
    IF usedQty >= lot.quantity → remove lot from queue
    ELSE → reduce lot.quantity by usedQty

totalCostPln += sellCommissionPln                    ← sell commission is a cost (poz. 23)

gainLossPln = proceedsPln − totalCostPln
```

If the queue is empty before all shares are consumed, the calculator does not stop: the missing shares get cost 0, the sell is flagged `costBasisMissing` (it counts in `missingCostCount`, so the form is a draft) and a warning explains the likely cause (see below).

#### FIFO per securities account

[Art. 24 ust. 10 updof](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-24/) applies FIFO "odrębnie dla każdego rachunku papierów wartościowych" — separately for each securities account. Every trade, carry-in and corporate action therefore carries an `account` (`<broker>:<id>`, e.g. `ibkr:U123`, `schwab:default`, `manual:<label>`) and the queue key is `account|ISIN-or-symbol`. A sell at one account never consumes lots of another, even when those are older. Inside an account a specific lot may still be identified (IBI `lotId`), as confirmed by the tax authority ruling [KIS 0112-KDWL.4011.2.2025.1.TW](https://www.inforlex.pl/dok/tresc,FOB0000000000006951381,x.html).

- **Rows without an account (legacy).** If the session's rows have at most one distinct account, unstamped rows join it and the results are the same as before accounts existed. With several accounts, attributing an unstamped row to an account is always a guess, so it is never silent. Per instrument, dry runs over its connected component (the instrument plus everything tied to it by mergers or symbol/ISIN changes) compare the rows kept apart (the `unassigned` account) with the rows joined to each account that holds anything in its component (so an account with only the merger target's rows counts) (matched by ISIN or symbol, also across brokers that key differently). An account takes the rows only when joining lowers the instrument's total shortfall and adds none to that account; exactly one such account gives an informational `account-assumed` warning. With no shortfall, the rows stay apart and the result stays final only if joining any holder would leave the in-period sells unchanged. Every other case (several resolving accounts, none, or a choice that changes the result) stays `unassigned` and the `account-unassigned` warning makes the form a draft. Unassigned rows are never offered as transfer donors or receivers; assign an account on the Data page (the carry-in editor has the Account field too).
- **Corporate actions.** An action with an account changes that account's queues only. An action without one (legacy, or manual "all accounts") applies to every account holding the instrument. The same split reported twice (e.g. by two brokers, or a manual entry next to a timestamped import) is applied once per account: two splits are the same when they fall on the same local calendar day with the same ratio.
- **Carry-in snapshots** and their netting against imported trades run per (account, instrument), and the symbol → ISIN lookup is per account: a manual Schwab carry-in without an ISIN does not net against an IBKR ISIN queue.
- **Transfers.** A manual `transfer` corporate action ("Add transfer" on the Data page, Corporate actions tab; also offered by the `transfer-suggested` warning, prefilled) moves `quantity` shares from `fromAccount` to `toAccount` at its date. It is not a disposal (no proceeds, no income): the oldest lots of the source account move first (its IBI lot-id queues are merged by acquisition date), keep their PLN cost, flags (`costMissing`, rate unavailable) and incentive cost, and are inserted into the destination queue ordered by their original `acquiredAt`. The IBI `lotId` ends at the destination. On the same moment, splits and mergers apply before the transfer; a split or merger after it acts on the destination's queue. A source that holds too few shares moves what exists, never invents cost, raises `transfer-shortfall` and drafts the destination's later sells (like any shortfall). A transfer ties both accounts to the instrument for the unstamped-row joins, and its row is part of every dry run of its component, so a join that only lets the transfer be covered is found. IBKR "Transfers" rows are not imported (the counterpart is not reliably known); they stay a warning pointing to "Add transfer".
- **Transfers and carry-in snapshots.** A snapshot is the holding at the end of its year, so a transfer out of the same account between the previous snapshot and that year-end is already reflected in it. The reconciliation keeps such transfers (they draw from imported or earlier lots, so imports that already explain the year-end stay consistent), but the shares the snapshot adds are shielded: no transfer up to that year-end can draw from them. If nothing else can supply the moved shares, the transfer reports a `transfer-shortfall` (their cost is unknown) and the destination's later sells are drafts, even when the destination has a snapshot of its own. The source keeps the snapshot's shares, and a snapshot without cost is still asked for. A short transfer's explained part never makes its source a suggested donor for the destination's sells; other accounts holding the instrument still taint (the shares may have come from there), and any shortfall beyond the transfer is suggested as usual. A transfer after the snapshot year moves the snapshot's lots normally. A transfer row with the same account at both ends or a quantity ≤ 0 is ignored with a `transfer-invalid` warning.
- **Shortfalls.** A sell larger than the account's holding no longer throws. The missing shares have cost 0 and the sell is flagged `costBasisMissing`. If another account held the instrument at that time the app shows `transfer-suggested` (move the shares from that account); otherwise `shortfall-add-carry-in` (a carry-in is missing). Nothing is moved automatically (the user adds a transfer). Warnings are aggregated per (account, instrument, kind) with summed quantities and the earliest date, and a donor's holding is offered only once. Once a queue has had a shortfall (in any period), every later sell from it is also flagged `costBasisMissing`, because its remaining lots are likely mis-ordered.
- Each lot remembers its `acquiredAt` (buy date, or the carry-in placement date).

#### Short sales (IBKR)

IBKR's Trades `Code` column distinguishes opening (`O`) from closing (`C`, e.g. `C;P`) trades. An opening sell (negative quantity, code `O`) opens a **short lot** instead of being a shortfall; a closing buy (positive quantity, code `C`) covers open short lots FIFO. A row with both flags (`C;O`, `P;C;O`) closes the position and opens the opposite one with the remaining shares; proceeds and commission are split pro rata. Per [art. 24 ust. 13–14 ustawy o PIT](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-24/), income from a short sale is determined on the day the borrowed securities are returned or bought back:

```
proceedsPln = opening sell proceeds × opening sell's NBP rate   (art. 11a ust. 1)
costPln     = cover price × cover's NBP rate
            + cover commission × cover commission rate
            + opening sell commission × opening commission rate (art. 11a ust. 2)
gainLossPln = proceedsPln − costPln
```

The result is recorded on the cover (its tax date decides the year: the borrowed shares are returned when the cover settles), as a `sell` result with `short: true` and `openedAt` pointing at the opening sale. Covers consume short lots FIFO, matching IBKR's Realized P/L column. A stock split while short adjusts the open short lots with the same ratio as long lots. An open short at the end of the tax year records no result and raises a `short-position-open` warning. A closing buy with no opening short sale in the session is kept as a long lot, raises `short-cover-unmatched`, and makes the form a draft; import the earlier statement containing the opening sale into the same session (trades outside the tax year still feed the FIFO state). Covers after the tax year are not reported. A merger while a short is open is not calculated: it raises `short-position-merger` and makes the form a draft. Foreign tax on the opening sale stays with the short lot and is prorated on the cover.

**Borrow fees.** `Borrow Fee Details` rows are imported as transaction fees (description `Borrow Fee`). The session option `shortBorrowFees` decides whether they are a cost:

- `deduct` (new sessions): [art. 24 ust. 14](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-24) deducts the expenses that made the sold shares available. A fee belongs to the shorts of that instrument (and account, if known) whose borrowing period contains the fee date. The period runs from the settlement of the opening sale to the settlement of the cover, whichever `tradeDateBasis` is used. The fee is split by quantity and deducted in the year of the cover; for a short still open it waits.
- `exclude` (sessions from before DB v18): for shorts outside that regime. Art. 24 ust. 13 speaks of short sales on a regulated market, and [KIS 0112-KDIL2-1.4011.88.2022.2.AMN](https://eureka.mf.gov.pl/informacje/podglad/496960) refused a loan cost outside the statutory definition. Whether every US short qualifies is not settled.

Example: a short opened for 1,000 PLN and covered for 600 PLN with 100 PLN of fees costs 700 PLN. If only half is covered, 50 PLN of the fees count now. A fee that matches no short is left out and reported.

**Only sells whose tax date is in the tax period** are recorded as results. Buys and sells outside the period still affect the FIFO queue state (they are "processed through" to maintain correct lot ordering).

**Example:**

- Buy 100 AAPL on Jan 1 at $150 (NBP rate 4.0) → costPerSharePln = 600 PLN
- Buy 50 AAPL on Jan 15 at $160 (NBP rate 4.1) → costPerSharePln = 656 PLN
- Sell 120 AAPL on Jan 20 at $170 (NBP rate 4.05), commission $10

```
proceedsPln        = 120 × 170 × 4.05 = 82,620 PLN (gross)
sellCommissionPln  = 10 × 4.05 = 40.50 PLN

FIFO lot 1: 100 shares × 600 PLN = 60,000 PLN (+ buy commission)
FIFO lot 2:  20 shares × 656 PLN = 13,120 PLN (+ buy commission)
totalCostPln = 73,120 PLN + buy commissions + 40.50 sell commission

gainLossPln = 82,620 − totalCostPln
```

#### Employee incentive shares (RSU / ESPP)

Polish law has two regimes for shares received under an employee incentive programme, and the app cannot tell which one applies to you. You choose it per lot on **Data → Trades** (a bulk action sets it for all RSU / ESPP lots of a symbol):

- **Qualifying** — a programme of the company or its parent under a shareholders' resolution ([art. 24 ust. 11–12b](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-24/)). There is no income at acquisition; the cost on sale is the price actually paid plus commission (0 for RSU, the discounted price for ESPP).
- **Taxed at acquisition** — the vest or purchase was taxed as income (for example on a PIT-11). The cost on sale is the price paid plus commission plus the income already taxed ([art. 22 ust. 1d](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-22), [art. 23 ust. 1 pkt 38](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-23/)). Enter that income in PLN (`taxedIncomePln`, total for the lot); if left empty it is derived as (FMV per share − price) × quantity × the NBP rate of the vest date (last business day before it), as accepted in [KIS 0112-KDWL.4011.240.2026.1.JK](https://eureka.mf.gov.pl/informacje/podglad/718771). That income always uses the vest-date rate, whatever `tradeDateBasis` says. With neither, the cost is missing.

There is **no default**. A buy lot with source `rsu` / `espp` and no regime costs only the price paid (0 for RSU) and is flagged as cost-missing, exactly like a carry-in without a cost: every sale that consumes it is `costBasisMissing`, the tax form is a draft and copying is disabled. Rows saved before this feature have no regime, so they become cost-missing until you choose. The extra cost is folded into the lot's per-share cost, so splits and mergers carry it, and the missing flag, unchanged.

The Schwab parser records the vest FMV (`incentive.fmvPerShare`) for RSU lapses (price paid 0) and ESPP deposits, and warns when shares were sold or withheld for taxes (sell-to-cover). Only the net shares are imported (`NetSharesDeposited`), so for such a vest enter only the taxed income that falls on the net shares, not the whole amount from the PIT-11; the income derived from the FMV already covers the net shares only. IBI statements carry no FMV, so only the price paid is imported. Sessions with Schwab statements imported before this feature show a dismissible notice. Legacy Schwab rows cannot be told apart reliably, and a file imported before DB v18 is not recognized when it is imported again, so the notice asks the user to import all statements into a new session (or delete the old Schwab trades first).

---

### 3. Corporate Actions

**Implementation:** `corporate-actions.ts`

Corporate actions modify FIFO lots before subsequent trades are processed.

#### Stock Splits

**Legal basis:** Stock splits are not taxable events — they only change the number of shares and cost per share, preserving total cost basis.

```
factor = numerator / denominator

For each lot:
    lot.quantity          *= factor
    lot.costPerSharePln   /= factor
    lot.commissionPerSharePln /= factor
```

**Example:** 4-for-1 split (numerator=4, denominator=1, factor=4):

- 100 shares at 600 PLN/share → 400 shares at 150 PLN/share
- Total cost basis unchanged: 60,000 PLN

Supports both forward splits (factor > 1) and reverse splits (factor < 1).

#### Mergers

**Legal basis:** [art. 24 ust. 5 pkt 6 and 7a, ust. 8, 8da–8dc](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-24), [art. 22 ust. 1ga](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-22), [art. 30a ust. 1 pkt 4 and ust. 6](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30a). This is our reading of the statute; we found no ruling on a merger of two US companies.

Whether an exchange of shares is taxed depends on facts a broker statement does not contain, so you choose the treatment on the Data page (Corporate actions tab). Nothing is preselected. If neither ISIN starts with `PL`, the form suggests `taxable` and you confirm it.

| Treatment  | When                                                                                                                                                                                                                                                                                                                                                                                                             | New shares                                                                                                                                                                  | Cash                                           |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `neutral`  | Art. 24 ust. 8, only if ust. 8da is met (both companies Polish, a Polish company takes over an EU/EEA one, or the reverse) **and** ust. 8db does not apply (old shares from an earlier exchange, merger or division; a higher tax value of the new shares). The burden of proof is yours (ust. 8dc). Also a 1:1 replacement within one issuer ([KIS 718309](https://eureka.mf.gov.pl/informacje/podglad/718309)) | No income. One new lot per old lot, with its cost and purchase date                                                                                                         | Section G, 19%, no cost                        |
| `taxable`  | Every other exchange                                                                                                                                                                                                                                                                                                                                                                                             | Section G income = max(value of the new shares − cost of the old lots, 0), per merger and account. No loss arises. The new lots cost that value and are dated at the merger | Section G, 19%, no cost                        |
| Not chosen | —                                                                                                                                                                                                                                                                                                                                                                                                                | One new lot per old lot. The cost is split between cash and shares by value                                                                                                 | Counted as a partial sale. The form is a draft |

Section G income cannot be reduced by losses, from this year or earlier ones.

A `neutral` merger of shares that came from an earlier merger raises the notice `merger-neutral-repeated`: ust. 8db pkt 1 excludes them. The result does not change, because a 1:1 replacement within one issuer is not such a merger, and only you can tell.

**Example:** 10 shares that cost 1,000 PLN become new shares worth 1,500 PLN plus 500 PLN in cash.

| Treatment  | Poz. 22 / 23 | Section G income            | Cost of the new shares |
| ---------- | ------------ | --------------------------- | ---------------------- |
| `neutral`  | 0 / 0        | 500 (tax 95)                | 1,000                  |
| `taxable`  | 0 / 0        | 500 + 500 = 1,000 (tax 190) | 1,500                  |
| Not chosen | 500 / 250    | 0                           | 750 (draft)            |

With `taxable`, new shares worth only 800 PLN and no cash, there is no income and no loss, and the new shares cost 800 PLN.

Details:

- A cash-only buyout is an ordinary sale and needs no treatment.
- `taxable` without a value for the new shares cannot be calculated: the old cost is kept and the form is a draft (`merger-value-missing`).
- A question about a merger makes the form a draft only when the merger is in the tax year, or a sale in the tax year uses a lot that passed through it.
- The statement's cash total is used when it agrees within 1% with quantity × cash per share. Otherwise the product is used and `merger-cash-mismatch` is shown, which usually means that imported history lacks shares.
- New lots are inserted into the target's queue by acquisition date, so FIFO still sees the separate costs. Example: lots bought at 100 and 300, merged 1:1, one share sold: its cost is 100.
- The IBKR parser reads only "Cash and Stock Merger" rows. Other mergers, acquisitions and tender offers are reported as not imported. Enter a cash buyout as a sale, with the day the shares were taken over as the settlement date.

---

### 4. Capital Gains Tax (19%)

**Legal basis:** [Art. 30b ust. 1 ustawy o PIT](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30b/) — income from the sale of securities is taxed at a flat rate of 19%.

**Summary-level formula** (`buildSummary` in `calculator.ts`):

```
totalProceedsPln   = sum of proceedsPln for all sells
totalCostPln       = sum of costPln for all sells
capitalGainPln     = totalProceedsPln − totalCostPln
capitalGainTaxPln  = max(capitalGainPln, 0) × 0.19
```

Note: `capitalGainTaxPln` in the summary is the **pre-rounding, pre-deduction** value used for dashboard display. The PIT-38 form applies additional rounding and prior-year loss deductions (see Section 7 below).

**What counts as cost (koszty uzyskania przychodu):**

- **Buy price in PLN:** `price × NBP_rate_from_day_before_buy` ("day before" is counted from the tax date, here and below)
- **Buy commission in PLN:** `commission × NBP_rate_from_day_before_buy`
- **Sell commission in PLN:** `commission × NBP_rate_from_day_before_sell`, added to the cost of that sell (PIT-38 poz. 23)
- **Borrow fees** of covered shorts, with the option `deduct` (see [Short sales](#short-sales-ibkr))
- **Other costs** you enter on the Data page (see below)
- Buy price and buy commission are stored per-share in the FIFO lot and consumed proportionally on sell

**What counts as proceeds (przychody):**

- **Gross sell proceeds in PLN:** `proceeds × NBP_rate_from_day_before_sell` (poz. 22). The sell commission is not subtracted here; it is a cost (see above)

**Other costs (Data → Other costs).** Costs that belong to no single trade are added to poz. 23, converted at the NBP rate of the last business day before payment. They count before the loss deduction, so poz. 28 falls with them. Enter each cost once, in the session of the year in which you sold the securities it belongs to: a fee for securities not sold yet becomes a cost only when they are sold ([KIS 716620](https://eureka.mf.gov.pl/informacje/podglad/716620)). A cost paid in an earlier year therefore counts too, at the rate of its own payment date. A cost paid after 31 December of the tax year is left out with a notice.

- **Margin interest:** only the part of the credit spent on securities ([art. 23 ust. 1 pkt 38b](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-23), [MF brochure for 2026](https://podatki-arch.mf.gov.pl/media/11108/broszura-do-pit-38-za-2026-r-do-publikacji.pdf)).
- **Account and market-data fees:** accepted in [KIS 716620](https://eureka.mf.gov.pl/informacje/podglad/716620), only for securities already sold. The ruling names derivatives when it accepts market-data fees; using it for shares is our reading.
- **Not deductible:** VPS hosting, trading software licences and analytics subscriptions were refused in the same ruling.

In a year without sales they are left out and a notice says so.

**Rounding:** Tax base and tax owed are rounded to full złoty using mathematical rounding ([art. 63 § 1 Ordynacji podatkowej](https://lexlege.pb.pl/ordynacja-podatkowa/art-63/) — amounts ending in less than 50 groszy are discarded, 50 groszy and above are rounded up to the next full złoty).

---

### 5. Dividend Tax (19%) with a capped foreign tax credit

**Legal basis:**

- [Art. 30a ust. 1 pkt 4 ustawy o PIT](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30a/) — foreign dividends are taxed at a flat 19% (zryczałtowany podatek dochodowy).
- [Art. 30a ust. 2 ustawy o PIT](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30a/) — the rate is applied with regard to applicable double-tax treaties (UPO).
- [Art. 30a ust. 9 ustawy o PIT](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30a/) — the credit is the tax paid abroad, at most 19% of the gross income. Whether the treaty rate limits it further is disputed; see Step 3.
- [Art. 30a ust. 11 ustawy o PIT](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30a/) — foreign flat-rate tax under art. 30a ust. 1 pkt 1-5 and the foreign tax paid under ust. 9 are reported in the tax return.
- [Official PIT-38 guidance on podatki.gov.pl](https://www.podatki.gov.pl/twoj-e-pit/pit-38-za-2025-rok/) — identifies foreign art. 30a ust. 1 pkt 1-5 income, including dividends, as the source for the PIT-38 flat-rate tax and foreign-tax-credit fields.

**Exact algorithm** (`dividends.ts` + `treaty-rates.ts`):

**Step 1 — Pair reversals, group rows per dividend event and match withholding taxes.**

Rows from every imported year take part in matching, and the tax period is applied only afterwards, to events.

1. **Pair dividend reversals.** Each negative dividend row pairs with one unconsumed positive row with the same `ISIN ?? symbol`, currency and kind, dated on or before it (at most 366 days earlier) and with the exact opposite amount. The most recent such row wins; ties go to the same date, then input order. If the two most recent matches fall in different tax years and this year is one of them, `reversal-ambiguous` makes the form a draft and lists the reversal with the payments it may belong to. Approximate amounts are never paired across dates: the tool does not cut income on a guess. A paired reversal takes the original's date **and NBP rate**, so the pair cancels to exactly 0 PLN (a reversal annuls a receipt, it is not one). A re-post is its own receipt on its own date, at that date's D-1 rate ([art. 11a ust. 1](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-11a/)).
2. **Pair WHT refunds** with the withholding they undo, on the same rules. If several withholdings qualify, one on an event whose dividend was reversed the same day ranks first, then one on an event whose dividend nets to 0 or less, then the most recent. A paired refund takes the withholding's date and rate.
3. **Group** the legs by key `YYYY-MM-DD:ISIN:CURRENCY:KIND` of their effective date (`SYMBOL` if no ISIN), so a payment that is posted, reversed and re-posted on the same day (`100`, `-100`, `100`) is netted to a single event of `100`. ADR fees are counted once per event. A fee dated on a payment that was later reversed to 0 moves to the re-post of the same instrument made on the reversal day, so the re-post is not overstated.
4. **Attach unmatched WHT.** A withholding group whose date has no dividend event goes to the most recent earlier event of the same instrument within 366 days, otherwise to the earliest event up to 7 days later (WHT posted before its dividend). Events that still pay something (net above 0 after pairing) are preferred; an event reversed to 0 gets the withholding only when nothing else qualifies, because its credit would be capped at 0 and lost. Attached withholding keeps its own date and rate ([art. 11a ust. 3](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-11a/): day of payment); an attached partial refund uses the event's withholding rate. The event shows `wht-matched-by-symbol`.
   - **Tax on a sale is kept out.** Some US withholding is charged on a sale (§1446(f), partnerships), and art. 30a ust. 9 credits only tax on the dividend itself. A withholding row can carry a purpose: `dividend` when the IBKR description says so, or what you set in the withholding table. `sale` is never attached to a dividend; `dividend` always is.
   - A row **without** a purpose, dated from a sale of the same instrument to that sale's settlement, with no dividend nearer than the sale, is not attached. If the credit would change, `sale-tax-suspected` makes the form a draft until you set the purpose. Refunds are never screened on their own.
5. **Unmatched WHT is never dropped.** If nothing qualifies, a row with amount 0 and the withheld tax shown is emitted with `wht-unmatched`; nothing is credited (art. 30a ust. 9 credits only tax on income in the base). When a same-symbol sale is within 3 days, `likelySaleTax` points to US §1446(f) withholding on a partnership sale, which is not dividend tax. Only the rows posted in the tax year are shown, so a withholding and its refund that straddle New Year appear one per year. A net refund with no withholding or dividend in the data shows `wht-refund-unmatched`: if a credit for that tax was taken in an earlier year it must be added back in the year of the refund (art. 45 ust. 3a), or the earlier year's statement can be imported so the add-back is computed. Such info rows (`isInfo`) are left out of the dividend count, the withholding total, the charts and PIT/ZG.

**Year assignment.** The original's date decides the year. A reversal in a later year nets the event to 0 in the original year (`reversed-later`, `crossYear`): if that return is already filed, correct it under art. 81 of the Tax Ordinance (a justification is required when the overpayment exceeds PLN 10,000). In the later year the reversal is an info row (`reverses-prior-year`, amounts 0) and is not deducted there, because art. 30a income has no current-period correction. A later-year reversal whose original is not in the data stays floored with `net-negative`.

**Refund of WHT in a later year ([art. 45 ust. 3a](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-45/)).** A refund received in a later year than a still-valid dividend is not netted into the earlier year, which keeps the credit (`wht-refunded-later`). In the year of the refund an info row carries `addBackPln`: the earlier year's deductible withholding minus the same with the refund netted in. A refund of the part above the treaty cap, which was never deducted, adds back 0. PIT-38 section G reduces poz. 48 by the add-back and adds any remainder to poz. 47; the Ministry of Finance gives no field placement for it, but poz. 49 comes out the same either way. Art. 45 ust. 3a covers only amounts deducted before, so you can enter the credit you really claimed; the add-back never exceeds it. Without an entry the computed figure is used and a notice states the assumption. Example: a refund of 15 PLN with 0 PLN claimed adds back nothing.

**Polish dividends.** Poz. 47–49 are for income from abroad (art. 30a ust. 9 and 11). The return shows the tax on a dividend from Poland (`PL`) only if the payer did not withhold it ([art. 45 ust. 3 and 3b](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-45)):

- **No tax withheld:** 19% goes into poz. 46, in full PLN. A dividend of PLN 1,000 gives 190.
- **19% withheld:** the dividend is left out with the notice `polish-dividend-withheld`. A tax up to PLN 0.60 below 19% counts as full, because payers round base and tax to full PLN (art. 63 § 1 OP). If the tax was withheld for an omnibus account (art. 30a ust. 2a), enter the dividend yourself in poz. 65 (art. 45 ust. 3c).
- **Partly withheld:** the missing part goes into poz. 46 and the form is a draft (`polish-dividend`).

**Dividend country (ADRs and payments in lieu).** Art. 30a ust. 9 updof limits the credit to 19%. The lower limit comes from ust. 2 together with the treaty with the _source state_ of the dividend:

- **ADR ordinary dividends:** for IBKR instruments whose Financial Instrument Information `Type` column is `ADR` (the column is optional; absent means not an ADR), the issuer country is read from the ordinary-dividend withholding description suffix (`TSM(US8740391003) Cash Dividend ... - TW Tax` → `TW`; only a trailing uppercase 2-letter code is accepted). It replaces the ISIN country for dividends only, but a user override always wins. If the suffixes disagree (within a statement or across statements) no country is learned: the ISIN country is kept and the user is warned. Without a suffix on a withholding row the ISIN country is kept and an import warning asks the user to set the issuer country on the country mapping page. The W-8BEN lapse warning is suppressed for ADR rows whose resolved country is not US.
- **Check issuer (GLEIF):** a hand-entered ADR dividend, or one whose statement names no country, uses the US prefix of its ISIN. TSM shows the effect: on a dividend of PLN 1,000 with 21% withheld, the US cap credits 150 and leaves 40 to pay, while Taiwan's 10% credits 100 and leaves 90. For such a symbol the Country Mapping table offers a "Check issuer" button. It asks [GLEIF](https://www.gleif.org/), the global register of company identifiers, who issued the ISIN.
  - The button appears only for a valid US ISIN with an ordinary dividend, no override, no ADR country from the statement, no withholding rows that name several countries, and one ISIN for the symbol.
  - kloPIT offers the country only when the registered seat, the head office and the governing law agree and it has a treaty rate for that country. Otherwise it shows what GLEIF returned and asks for the country that withheld the tax. BABA (seat KY, head office HK) and ZTO (KY and KY) therefore get no suggestion.
  - Accepting stores an override for dividends only. Capital gains and PIT/ZG keep the ISIN country. If the rows changed after the check, nothing is saved.
  - Compare the answer with your broker's report: a registered seat is not proof of tax residence, and a record whose LEI registration has lapsed can hold an old address. About one US ISIN in four has no record, funds more often than companies.
- **Payment in lieu of dividend:** rows whose description contains "Payment in Lieu of Dividend" are separate events (`kind` is part of the grouping key), never feed ADR learning, and take their country from the `- XX Tax` suffix of their matched withholding row (US gives the US 15% cap); with no withholding they fall back to the ISIN country. **A user override always wins, except for payments in lieu, whose country is the state that withheld the tax** (crediting US-withheld tax under another treaty's cap would be contestable on audit). The dashboard names that country in the event's warning, and the country mapping page notes it under the treaty rate. Rows imported before `kind` existed are treated as ordinary dividends; re-import the statement to separate legacy payment-in-lieu rows. They never get the W-8BEN warning: withholding above the treaty rate is flagged as "the excess is not credited", and every such event carries an informational note that a payment in lieu is a substitute payment, not an issuer dividend, so its tax treatment should be checked.

**Step 2 — Net amounts and convert each event to PLN.**

Sign convention: dividend amounts are positive for payments and negative for reversals; withholding amounts are **negative for tax withheld** and **positive for refunds/reversals** (as in the Interactive Brokers CSV).

```
For each dividend event in the tax period:
    amountOriginal          = max(sum of dividend.amount − ADR fees, 0)
    amountPln               = amountOriginal × dividend.exchangeRate
    withholdingTaxOriginal  = max(−sum of tax.amount, 0)
    withholdingTaxPln       = max(−sum of (tax.amount × tax.exchangeRate), 0)
```

Only the dividend actually received is income ([art. 30a ust. 1 pkt 4](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30a/)) and only tax actually paid abroad can be credited ([art. 30a ust. 9](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30a/)), so a refunded withholding (`-15`, `+15`) nets to 0. Each withholding tax entry may have its own exchange rate (the NBP rate from the last business day before the withholding date). If dividend rows in one event have different rates, PLN amounts are summed per row.

Two non-fatal warnings flag suspicious nets: **net-negative** (the event's dividend rows sum below zero — probably a reversal of a payment from an earlier period that is not in the data; the amount is floored to 0) and **wht-net-refund** (refunds exceed withholding — often a withheld amount entered as a positive number; withholding is floored to 0).

**Step 3 — Per-dividend credit cap** (applied in `calculateDividends`, `dividends.ts`):

The session option `dividendCreditCap` sets the cap rate:

| Value              | Cap rate                                                                                                                                                                       | Support                                                                                                                                                                                                                                                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `treaty` (default) | The lower of the treaty rate for the source state and year of payment (`getDividendCreditCapRate` in `src/core/tax/treaty-rates.ts`) and 19%. 19% where no treaty rate applies | Art. 30a ust. 2 and 9; [KIS 574003](https://eureka.mf.gov.pl/informacje/podglad/574003) and [KIS 709525](https://eureka.mf.gov.pl/informacje/podglad/709525) (September 2026)                                                                                                                                            |
| `domestic19`       | 19%                                                                                                                                                                            | Art. 30a ust. 9 as written; [NSA II FSK 1171/22](https://www.inforlex.pl/dok/tresc,NSA.2023.001.100009430,Wyrok-NSA-z-dnia-28-lutego-2023-r-sygn-II-FSK-1171-22.html) (read at Inforlex, not at the court's portal); [KIS 666421](https://eureka.mf.gov.pl/informacje/podglad/666421), reissued after NSA II FSK 1302/22 |

`treaty` is the least contestable: KIS still applies it despite both judgments. `domestic19` lowers the tax but may be disputed, and a ruling protects only the person who asked for it. Tax above the treaty rate can also be reclaimed abroad. If you deduct it here and get it back later, it must be added back (art. 45 ust. 3a). Payments in lieu always keep the treaty cap, because neither judgment concerns them.

```
capRate               = domestic19 ? 0.19 : min(treatyRate(country, year) ?? 0.19, 0.19)
deductibleWithholding = min(withholdingTaxPln, amountPln × capRate)

totalDeductibleWithholdingPln = sum of deductibleWithholding for all dividends
dividendTaxOwedPln = max(totalDividendsPln × 0.19 − totalDeductibleWithholdingPln, 0) + totalDividendAddBackPln
```

Mapped treaty rates (portfolio / default column — the higher rate from each "X/Y" treaty entry, since individual investors virtually never hold the ≥10–25 % stakes required to unlock the reduced rate). Which treaties are in force: [Ministry of Finance treaty list](https://podatki.gov.pl/podatkowa-wspolpraca-miedzynarodowa/wykaz-umow-o-unikaniu-podwojnego-opodatkowania). All rates were checked in December 2026 against the treaty texts published by the Ministry of Finance or in the Journal of Laws (Dziennik Ustaw).

| ISO | Country              | Rate           | ISO | Country         | Rate          | ISO | Country         | Rate |
| --- | -------------------- | -------------- | --- | --------------- | ------------- | --- | --------------- | ---- |
| AE  | United Arab Emirates | 5 %            | GR  | Greece          | 19 %          | NL  | Netherlands     | 15 % |
| AL  | Albania              | 10 %           | HR  | Croatia         | 15 %          | NO  | Norway          | 15 % |
| AM  | Armenia              | 10 %           | HU  | Hungary         | 10 %          | NZ  | New Zealand     | 15 % |
| AT  | Austria              | 15 %           | ID  | Indonesia       | 15 %          | PH  | Philippines     | 15 % |
| AU  | Australia            | 15 %           | IE  | Ireland         | 15 %          | PT  | Portugal        | 15 % |
| AZ  | Azerbaijan           | 10 %           | IL  | Israel          | 10 %          | QA  | Qatar           | 5 %  |
| BA  | Bosnia & Herzegovina | 15 %           | IN  | India           | 10 %          | RO  | Romania         | 15 % |
| BD  | Bangladesh           | 15 %           | IR  | Iran            | 7 %           | RS  | Serbia          | 15 % |
| BE  | Belgium              | 10 %           | IS  | Iceland         | 15 %          | RU  | Russia          | 10 % |
| BG  | Bulgaria             | 10 %           | IT  | Italy           | 10 %          | SA  | Saudi Arabia    | 5 %  |
| BR  | Brazil               | 15 % from 2026 | JO  | Jordan          | 10 %          | SE  | Sweden          | 15 % |
| BY  | Belarus              | 15 %           | JP  | Japan           | 10 %          | SG  | Singapore       | 10 % |
| CA  | Canada               | 15 %           | KG  | Kyrgyzstan      | 10 %          | SI  | Slovenia        | 15 % |
| CH  | Switzerland          | 15 %           | KR  | Korea (South)   | 10 %          | SK  | Slovak Republic | 5 %  |
| CL  | Chile                | 15 %           | KW  | Kuwait          | 5 %           | SY  | Syria           | 10 % |
| CN  | China                | 10 %           | KZ  | Kazakhstan      | 15 %          | TH  | Thailand        | 19 % |
| CY  | Cyprus               | 5 %            | LB  | Lebanon         | 5 %           | TJ  | Tajikistan      | 15 % |
| CZ  | Czech Republic       | 5 %            | LK  | Sri Lanka       | 10 %          | TN  | Tunisia         | 10 % |
| DE  | Germany              | 15 %           | LT  | Lithuania       | 15 %          | TR  | Turkey          | 15 % |
| DK  | Denmark              | 15 %           | LU  | Luxembourg      | 15 %          | TW  | Taiwan          | 10 % |
| EE  | Estonia              | 15 %           | LV  | Latvia          | 15 %          | UA  | Ukraine         | 15 % |
| EG  | Egypt                | 12 %           | MA  | Morocco         | 15 %          | US  | United States   | 15 % |
| ES  | Spain                | 15 %           | MD  | Moldova         | 15 %          | UZ  | Uzbekistan      | 15 % |
| ET  | Ethiopia             | 10 %           | ME  | Montenegro      | 15 %          | VN  | Vietnam         | 15 % |
| FI  | Finland              | 15 %           | MK  | North Macedonia | 15 %          | ZA  | South Africa    | 15 % |
| FR  | France               | 15 %           | MN  | Mongolia        | 10 %          | ZW  | Zimbabwe        | 15 % |
| GB  | United Kingdom       | 10 %           | MX  | Mexico          | 15 %          |     |                 |      |
| GE  | Georgia              | 5 % from 2024  | MY  | Malaysia        | 5 % from 2024 |     |                 |      |

Notes:

- Greece (GR) — the treaty's dividend rate equals the Polish domestic 19 %, so there is effectively no foreign-credit benefit.
- Thailand (TH) — treaty rate is 20 %; stored at 19 % because the domestic cap applies anyway.
- Brazil (BR) — the treaty applies to dividends paid from 1 January 2026 (Dz.U. 2025 poz. 1604); 19 % before.
- Russia (RU) — 10 % under art. 7 of the 1992 treaty, as applied in [KIS 486463](https://eureka.mf.gov.pl/informacje/podglad/486463). Russia suspended parts of the treaty on its own in August 2023 and may withhold 15 %. According to KIS 0111-KDIB2-1.4010.107.2025.1.AR (30 May 2025, corporate tax; [read at Inforlex](https://www.inforlex.pl/dok/tresc,FOB0000000000006969135,x.html), not at Eureka) the treaty stays in force and the credit stops at 10 %.
- Belarus (BY) — 15 %. Belarus suspended arts. 10, 11 and 13 on its own from 1 June 2024 to 31 December 2026; [KIS 709525](https://eureka.mf.gov.pl/informacje/podglad/709525) keeps the treaty limit. In both cases the excess is not credited, and getting it back abroad may be impossible in practice.
- Algeria, Nigeria, Uruguay and Zambia are not in the table: their treaties were signed but never entered into force.
- Pakistan and Malta are not in the table: their treaties set no percentage limit on source tax for an individual (our reading of art. 10 of each).
- Georgia (GE) — 10 % for dividends paid up to the end of 2023 (treaty of 5 November 1999, Dz.U. 2006 poz. 1820, art. 10 ust. 2); 5 % from 2024 (treaty of 7 July 2021, Dz.U. 2023 poz. 563, art. 10 ust. 2).
- Malaysia (MY) — 0 % up to the end of 2023: art. 10 ust. 3 of the 1977 treaty (Dz.U. 1979 poz. 62) exempted dividends from any separate Malaysian tax, so in our reading there is nothing to credit (we found no ruling). 5 % from 2024 (Dz.U. 2023 poz. 582).
- Rates reflect the **portfolio** column (default, higher) from each treaty. Reduced inter-company rates (typically requiring ≥10–25 % ownership for 12–24 months) are intentionally not used by kloPIT.

All other countries (including unknown `XX`) fall back to the domestic 19 % cap. With the `treaty` cap, withholding above the treaty rate is **not** deductible in Poland; reclaim it from the foreign tax authority.

The per-dividend cap ensures that excess foreign tax on one dividend **cannot** offset tax owed on another dividend.

**Mathematical equivalence note:** Since `min(w, d × capRate) ≤ d × 0.19` for every dividend, the per-dividend owed amount is always ≥ 0, making the aggregate formula equivalent to summing per-dividend results.

#### ADR/GDR/CDI fee handling

Interactive Brokers Activity Statements may include depositary-receipt fees in the `Change in Dividend Accruals` section with `ADR` codes. kloPIT imports those rows as transaction fees when they relate to ADR/GDR/CDI instruments, but **does not reduce the dividend tax base by default**.

Why kloPIT handles them this way:

| Decision / assumption                                                                                                                       | Grounding                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ADR/GDR/CDI accrual rows are real broker-account fees, not parser noise.                                                                    | IBKR documents ADR/GDR/CDI fees as pass-through custody/depository charges assessed to accounts holding the receipt on the record date: [IBKR Other Fees — ADR/GDR/CDI Fees](https://www.interactivebrokers.com/en/pricing/other-fees.php).                                                                     |
| A fee that IBKR reports as a separate cash-account debit is treated separately from the dividend payment unless the user chooses otherwise. | IBKR's fee page describes separate pass-through charges and recommends checking the instrument prospectus, so the statement row is imported as a fee instead of silently folding it into a dividend amount: [IBKR Other Fees — ADR/GDR/CDI Fees](https://www.interactivebrokers.com/en/pricing/other-fees.php). |
| Default behavior is conservative: do not reduce the Polish art. 30a dividend base by ADR/GDR/CDI fees.                                      | Polish PIT art. 30a ust. 1 pkt 4 covers dividends, and art. 30a ust. 6 states that the flat-rate tax for the listed income types is collected without reducing revenue by tax-deductible costs: [PIT Act art. 30a](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30a/).              |
| Foreign dividend tax and foreign tax credit remain in PIT-38 section G.                                                                     | The Ministry of Finance PIT-38 guidance for 2025 describes foreign art. 30a income, including dividends, and the art. 30a ust. 9 foreign-tax-credit cap: [podatki.gov.pl — PIT-38 za 2025 rok](https://www.podatki.gov.pl/twoj-e-pit/pit-38-za-2025-rok/).                                                      |
| The opt-in setting has no legal support that we could find. It stays off by default, in every session, with a warning.                      | No ruling or statute supports it. Art. 30a ust. 6 taxes the gross dividend without costs, so the tax authority may add 19% of the fee plus interest.                                                                                                                                                            |

When the setting **Reduce dividends by matched ADR/GDR fees** is enabled, kloPIT matches an ADR/GDR/CDI fee to a dividend only by the same payment date and the same ISIN or symbol, and only in the same currency. The reduction is capped at the dividend amount, so it cannot create a negative dividend base.

**Both caps compared:** a US dividend of 1,000 PLN with 300 PLN withheld. `treaty`: 150 credited, 40 due. `domestic19`: 190 credited, 0 due.

**Example with US dividend (treaty cap at 15%):**

- Dividend: 100 PLN gross, broker withheld 19 PLN (≈19%, over the treaty rate).
  - Cap: min(15%, 19%) × 100 = 15 PLN
  - Deductible: min(19, 15) = **15 PLN** (4 PLN excess lost in PL — recover abroad)
  - To pay in PL: 100 × 19% − 15 = **4 PLN**

**Example with mixed amounts (same country, US):**

- Dividend A: 100 PLN gross, 30 PLN withheld.
  - Deductible: min(30, 100 × 0.15 = 15) = **15 PLN**
  - To pay: 19 − 15 = **4 PLN**
- Dividend B: 100 PLN gross, 0 PLN withheld.
  - Deductible: min(0, 15) = **0 PLN**
  - To pay: 19 − 0 = **19 PLN**
- **Total to pay: 23 PLN** (pooling would incorrectly yield 38 − 30 = 8 PLN).

---

### 6. Credit Interest Tax (19%)

**Legal basis:** [Art. 30a ust. 1 pkt 3 ustawy o PIT](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30a/) — interest on cash deposited with a broker is taxed at a flat 19% rate (zryczałtowany podatek dochodowy).

**Implementation:** `credit-interest.ts`

Credit interest is broker-paid interest on uninvested cash balances (e.g., "USD Credit Interest for Dec-2024"). It is **not** bond coupon interest and **not** Purchase Accrued Interest.

**Parser rules:**

- Only rows with `Credit Interest for` in the description and positive amounts are captured
- `Purchase Accrued Interest` rows are excluded per [art. 30a ust. 6](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30a/) (no cost deduction allowed for flat-rate income)
- Debit interest and other interest types are recorded as skipped rows

**Per-row calculation:**

```
amountPln       = amount × exchangeRate (NBP rate from last business day before payment date)
taxPlnGross     = amountPln × 0.19
foreignTaxPln   = 0 (IBKR LLC — US portfolio interest exemption)
```

**IBKR entity detection:** The parser reads `Statement,Data,BrokerName` from the CSV to determine the IBKR entity (e.g., "Interactive Brokers LLC" → US). This maps to the broker's country for future withholding tax support (IBIE Ireland clients may have WHT).

**PIT-38 treatment:** Credit interest goes to Section G alongside dividends. The 19% tax is combined with dividend tax in poz. 47, and any foreign tax credit would be included in poz. 48.

---

### 7. Rounding Rules

**Implementation:** `rounding.ts`

Three rounding functions are used, matching separate legal provisions (plus `floorToGrosz`, used only to floor the loss-deduction caps):

| Function         | Legal basis                                                                                                           | Algorithm                                                       | Used for                                                                                                                                    |
| ---------------- | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `roundToFullPln` | [Art. 63 § 1 Ordynacji podatkowej](https://lexlege.pb.pl/ordynacja-podatkowa/art-63/)                                 | Half-up rounding to full złoty (under 50 gr dropped)            | Tax base (poz. 31), capital gains tax due (poz. 35), dividend part of poz. 49, crypto placeholders (poz. 41/45), monthly placeholder fields |
| `roundToGrosz`   | Form field precision (`zł, gr`)                                                                                       | `Math.round(clean(amount × 100)) / 100` — nearest grosz         | PIT-38 Section C totals/gain/loss (poz. 22/23/26/27/28/29), dividend tax/credit parts of poz. 47/48                                         |
| `roundToGroszUp` | [Art. 63 § 1a Ordynacji podatkowej](https://lexlege.pb.pl/ordynacja-podatkowa/art-63/) — art. 30a ust. 1 pkt 1–3 only | `Math.ceil(clean(amount × 100)) / 100` — ceiling to full groszy | Interest part (art. 30a ust. 1 pkt 3) of poz. 47 and 49 — base and tax                                                                      |

**Precision handling:** every function first removes binary noise (`clean`: 15 significant digits, then ten decimals). Without it, 10,001.90 × 3.95 = 39,507.505 is stored just below the half grosz and would round to 39,507.50 instead of 39,507.51.

**PIT-38 Section G rounding note:** the MF PIT-38 (2025) guide, part G, says amounts in `poz. 46` and `poz. 49` are given in full złoty, except under [art. 63 § 1a OP](https://lexlege.pb.pl/ordynacja-podatkowa/art-63/) for income under art. 30a ust. 1 pkt 1–3, which is rounded up to full groszy. § 1a does not cover pkt 4 (dividends). kloPIT therefore computes section G per component (`sectionGForeignFlatTax`): the dividend part of `poz. 49` is rounded half-up to full złoty (art. 63 § 1), the interest part (pkt 3) is rounded up to the grosz (base and tax), and `poz. 49` is the sum. `poz. 47`/`poz. 48` are the sums of the per-part tax and credit; `poz. 51-52` stay at grosz precision (`paymentSummaryAmount` in `aggregates.ts`, which rounds to the nearest grosz).

---

### 8. PIT-38 Form Mapping

**Implementation:** `pit38.ts`

The `buildPit38()` function maps aggregated tax data to the fields of PIT-38(18), and this document uses that edition's numbers. Here is the exact computation for each populated field:

**Official grounding for field precision and labels:**

- [PIT forms on podatki.gov.pl](https://podatki.gov.pl/podatki-osobiste/pit/formularze-pit), the [list of PIT-38 editions by year](https://www.gov.pl/web/finanse/pit-38) and the linked [official PIT-38(18) PDF](https://www.gov.pl/attachment/1874d956-4063-4a9c-a65c-ab7b6bc7aa30)
- [Official PIT-38 brochure for 2025](https://www.podatki.gov.pl/media/g5ebnm2e/broszura-do-pit-38-za-2025-r.pdf)

**Form editions.** Field numbers depend on the tax year. The tax form shows the numbers printed on the edition for that year:

| Tax year    | Edition | Field numbers                                                                                                   |
| ----------- | ------- | --------------------------------------------------------------------------------------------------------------- |
| 2025, 2026  | (18)    | As in this document                                                                                             |
| 2024        | (17)    | From poz. 26 on, 2 lower (26 → 24, 30 → 28, 35 → 33, 51 → 49, 66 → 64). Poz. 24–25 (exempt income) do not exist |
| 2022, 2023  | (16)    | As 2024                                                                                                         |
| 2021        | (15)    | As 2024                                                                                                         |
| Before 2021 | —       | Worksheet without numbers                                                                                       |

The official PIT-38(18) form distinguishes between two kinds of amount fields:

- `zł, gr` fields: for example `poz. 20-30`, `33-34`, `36-40`, `43-44`, `47-49`
- full-PLN fields: for example `poz. 31`, `35`, `41`, `45`, and monthly fields in section `H`

This matters for UI copy/paste helpers: values copied into e-Urząd Skarbowy should match the precision implied by the official field label, not the internal floating-point representation used during intermediate calculations.

#### Section C — Capital Gains/Losses ([art. 30b ust. 1](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30b/))

```
poz20 = 0                                    // PIT-8C proceeds (N/A for foreign broker)
poz21 = 0                                    // PIT-8C costs
poz22 = roundToGrosz(totalProceedsPln)       // Other proceeds (foreign broker)
poz23 = roundToGrosz(totalCostPln)           // Other costs, incl. borrow fees and the "Other costs" tab
poz24 = 0                                    // Exempt proceeds (art. 21 ust. 1 pkt 105a)
poz25 = 0                                    // Exempt costs
poz26 = roundToGrosz(poz20 + poz22 − poz24)  // Total proceeds
poz27 = roundToGrosz(poz21 + poz23 − poz25)  // Total costs
poz28 = roundToGrosz(max(poz26 − poz27, 0))  // Gain (dochód)
poz29 = roundToGrosz(max(poz27 − poz26, 0))  // Loss (strata)
```

#### Section D — Tax Calculation

```
poz30 = applyLossCarryForward(priorLosses, poz28).deductedPln  // Prior-year loss deduction
poz31 = roundToFullPln(max(poz28 − poz30, 0))  // Tax base (podstawa obliczenia podatku)
poz33 = poz31 × 0.19                        // Tax amount (podatek)
poz34 = creditable foreign tax on gains      // per country min(paid, T × D_c/D), overall T × D_abroad/D (art. 30b ust. 5a); 0 when none entered
poz35 = roundToFullPln(max(poz33 − poz34, 0))  // Tax due (podatek należny)
```

`applyLossCarryForward` enforces the 5-year window and the limit of the method chosen for each loss — see Section 10.

**Solidarity levy.** A notice appears when poz. 28 − poz. 30 exceeds PLN 1,000,000 ([art. 30h](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30h)). Nothing is calculated: other income also counts, and the levy has its own return, DSF-1. The notice subtracts losses, as accepted in [KIS 702679](https://eureka.mf.gov.pl/informacje/podglad/702679).

#### Sections E & F — Crypto (placeholders, all zeros)

Crypto is not supported. Fields poz36–poz45 are set to 0.

#### Section G — Payment Summary (Dividends + Credit Interest)

**Grounding:**

- PIT-38(18) `poz. 46` is for art. 29, 30, and 30a flat-rate tax not collected by a payer, excluding the tax shown separately in `poz. 47`, `poz. 48`, and section H. kloPIT enters the tax on dividends from Poland that the payer did not withhold (`sectionGDomesticFlatTax`). Foreign dividends and credit interest are routed to `poz. 47-49`.
- PIT-38(18) `poz. 47` is the flat-rate tax from foreign art. 30a ust. 1 pkt 1-5 income (the form's scope; § 1a rounding applies only to pkt 1–3). This includes dividends and merger income under art. 30a ust. 1 pkt 4 (see [Mergers](#mergers)) and supported broker credit interest under art. 30a ust. 1 pkt 3.
- PIT-38(18) `poz. 48` is foreign tax paid under art. 30a ust. 9, converted to PLN and capped per part (art. 30a ust. 9) so each credit cannot exceed its own part's tax.
- PIT-38(18) `poz. 49` is the difference `poz. 47 - poz. 48`, computed per component: dividend difference to full złoty (art. 63 § 1), interest difference up to the grosz (art. 63 § 1a).
- PIT-38(18) `poz. 51` is `max(poz35 + poz45 + poz46 + poz49 - poz50, 0)`.

```
poz46 = 0                                                        // Other flat-rate tax (not applicable)
divTax    = roundToGrosz(totalDividendsPln × 0.19)
divCredit = roundToGrosz(min(totalDeductibleWithholdingPln, divTax))     // art. 30a ust. 9
intTax    = roundToGroszUp(roundToGroszUp(totalCreditInterestPln) × 0.19) // art. 63 § 1a
intCredit = roundToGrosz(min(totalCreditInterestForeignTaxPln, intTax))
poz47 = divTax + intTax                                          // Foreign flat-rate tax (19%)
poz48 = divCredit + intCredit                                    // Deductible foreign tax
poz49 = roundToFullPln(roundToGrosz(max(divTax − divCredit, 0)))  // dividends: art. 63 § 1
      + roundToGroszUp(max(intTax − intCredit, 0))               // interest:  art. 63 § 1a
poz50 = 0                                                        // Advance payments by payers
poz51 = paymentSummaryAmount(max(poz35 + poz45 + poz46 + poz49 − poz50, 0))  // TAX TO PAY
poz52 = paymentSummaryAmount(max(poz50 − (poz35 + poz45 + poz46 + poz49), 0))  // OVERPAYMENT
```

#### Section J — OPP 1.5% Request

```
poz66 = selected OPP KRS
poz67 = 1.5% × (poz35 + supported poz45), rounded down to full 10 groszy
poz68 = optional specific purpose
poz69 = consent to pass taxpayer details and poz67 amount to the OPP
```

kloPIT does not currently calculate crypto Section F, so supported `poz45` is always 0 and `poz67` is effectively based on `poz35`.
The amount is computed in integer grosze (`src/core/tax/opp.ts`) so float error can never drop it by 10 groszy (e.g. 180 zł → 2.70, not 2.60).

#### Sections H & I — Monthly Flat-Rate Tax (placeholders, all zeros)

Not supported. Fields poz53–poz65 are set to 0.

---

### 9. PIT/ZG Attachment (Per-Country)

**Implementation:** `pit-zg.ts`

**Legal basis:** [Art. 45 ust. 1a ustawy o PIT](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-45/) and PIT/ZG(8) section C.3 — PIT/ZG is filed per country, but only for income under art. 30b where foreign tax is credited (art. 30b ust. 5a/5b).

**Official grounding for field precision and labels:**

- [PIT/ZG page on gov.pl](https://www.gov.pl/web/finanse/pitzg)
- [Official PIT/ZG(8) PDF](https://www.gov.pl/attachment/213803ec-f7e6-4b15-b643-e25dc145e2bd)

The official PIT/ZG(8) form labels the reported income/tax amount boxes as `zł, gr`, so these values should be normalized to grosz precision when displayed or copied for filing.

**Default behavior:**

PIT/ZG is generated from sell trades by country. In the PIT/ZG view:

- item 6 is the Polish country name
- item 7 is the country code
- item 29 is income from abroad
- item 30 is tax paid abroad on the item 29 income, before the credit limit

For a country with a credit, both come only from the sells that carried foreign tax: PIT/ZG reports income "do których ma zastosowanie metoda odliczenia" (MF PIT-38 brochure, Część L). Leaving that country's untaxed sells out is our reading. For the other, informational countries item 29 is the net gain of all sells; if it is zero, item 30 is zero too.

**Required vs. informational:** `PitZgFields.required` is `true` only when the **credited** foreign tax is above 0 (art. 30b ust. 5a/5b updof; MF PIT-38 brochure, Część L: "do których ma zastosowanie metoda odliczenia podatku zapłaconego za granicą"; PIT/ZG(8) header). The credit is rounded to the grosz first, so an amount under half a grosz needs no attachment. A country whose taxed sells made a net loss, or a carry-forward that brings the tax to 0, gives credit 0 and is not required. Countries that are not required stay in the list with `required: false`; the tax form lists them separately and muted, and `requiredPitZg()` returns only the required ones.

**Cap (art. 30b ust. 5a):** with T = poz. 33 and D = poz. 28, the credit per country is min(tax paid, T × min(D_c / D, 1)), where D_c is the net gain of that country's sells that carried foreign tax. The sum is also limited to T × min(D_abroad / D, 1), scaling countries down proportionally. PIT/ZG poz. 30 shows the tax paid before the cap.

**Example:** US sells gain 100 with 15 of foreign tax and lose 200 without any; Canadian sells gain 400 and Polish ones 400. Poz. 34 = 15, and the US PIT/ZG shows poz. 29 = 100 and poz. 30 = 15.

Foreign dividends are art. 30a flat-rate income and stay in PIT-38 section G by default. They do not create PIT/ZG entries unless the user enables the compatibility setting.

**Optional dividend compatibility setting:**

The `/settings` page exposes **Show dividends in PIT/ZG**, disabled by default. When enabled, PIT/ZG also shows informational dividend rows (never required: PIT/ZG has no dividend field), next to the official PIT-38 section G values. This setting is intentionally narrow and does not replace the official PIT-38 section G dividend calculation.

**Country determination:** Extracted from the ISIN prefix (first 2 characters, ISO 3166-1 alpha-2), plus manual overrides from the country mapping table. Dividend ISIN mappings are reused for the same symbol when trade rows lack a usable ISIN country or resolve to `XX`. The displayed country name is always generated in Polish, regardless of app language, to match the official Polish form.

**Algorithm:**

```
For each sell trade:
    Group by country
    proceedsPln          += trade.proceedsPln
    costPln              += trade.costPln
    tradeForeignTaxPln   += trade.foreignTaxPln

T = poz. 33, D = poz. 28
For each country except PL and XX:
    D_c   = max(net income of its sells that carried foreign tax, 0)
    limit = T × min(D_c / D, 1)
    creditableForeignTaxPln = min(tradeForeignTaxPln, limit)

overall = T × min(D_abroad / D, 1)          // art. 30b ust. 5a
IF sum of credits > overall → scale every credit down proportionally

required = roundToGrosz(creditableForeignTaxPln) > 0
IF required → items 29 and 30 from the sells that carried foreign tax
ELSE        → gainPln / lossPln = net of all sells, credit = 0

If showDividendsInPitZg:
    For each dividend:
        Group by country
        dividendIncomePln        += div.amountPln
        dividendForeignTaxPln    += div.withholdingTaxPln
        deductibleDividendTaxPln += div.deductibleWithholdingPln
```

Results are sorted alphabetically by country code.

---

### 10. Prior Year Losses (Carry-Over)

**Implementation:** `src/core/tax/loss-carry-forward.ts`

**Legal basis:** [Art. 9 ust. 3 ustawy o PIT](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-9/) — a loss from a given income source can be deducted in the **5 consecutive tax years** after the year it was incurred. You choose the method for each loss on the `/prior-losses` page:

| Method           | Most you can deduct in one year                        | Legal basis                                                                                                                                                           |
| ---------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `half` (default) | 50% of the original loss                               | Art. 9 ust. 3 pkt 1                                                                                                                                                   |
| `one-off`        | PLN 5,000,000, once per loss; the rest by the 50% rule | Art. 9 ust. 3 pkt 2; [KIS 715021](https://eureka.mf.gov.pl/informacje/podglad/715021); [MF loss page](https://podatki.gov.pl/ulgi-i-odliczenia/odliczenie-straty-pit) |

The PLN 5,000,000 limit applies to each loss year separately, and the one-off deduction may take what is left after earlier 50% deductions. It is available for losses from 2019 on (Dz.U. 2018 poz. 2244, art. 38 ust. 1). For older losses, or when you mark it as already used, the 50% rule applies.

**Data model:** Each loss is a `PriorYearLoss { year, totalLossPln, alreadyDeductedPln, method?, oneOffUsed? }` in the `priorLosses` Dexie table, scoped per session. The `/prior-losses` page provides CRUD for these rows; `alreadyDeductedPln` is what earlier returns already deducted.

**Algorithm (`applyLossCarryForward`):**

```
For each priorLoss (oldest year first):
    ageInYears = currentYear − loss.year
    expired    = ageInYears > 5 || ageInYears <= 0
    oneOff     = loss.method == 'one-off' && !loss.oneOffUsed && loss.year >= 2019
    limit      = oneOff ? 5,000,000 : 0.5 × loss.totalLossPln
    cap        = expired ? 0 : floorToGrosz(min(limit,
                                    loss.totalLossPln − loss.alreadyDeductedPln))
    deducted   = min(cap, remainingGain)
    remainingGain −= deducted
    loss.alreadyDeductedPln += deducted  // returned in updatedLosses

poz30 = sum of deducted across all priorLosses
```

**Examples:**

- A loss of 100,000 PLN from 2025 and a gain of 100,000 PLN: `half` deducts 50,000, `one-off` 100,000.
- A loss of 8,000,000 PLN: `one-off` deducts at most 5,000,000.
- A loss of 200,000 PLN with 60,000 already deducted: `one-off` deducts up to 140,000.

**Guarantees:**

- Losses older than 5 years or newer than the tax session are silently skipped (a warning is attached for residuals lost to expiration).
- The limit is enforced per loss year. With `half`, a year never takes more than 50% of the original loss, whatever was deducted before.
- The one-off election counts as used only when the deduction exceeds 50% of the loss; up to 50% is allowed by pkt 1 anyway.
- The gain being reduced is the declared, grosz-rounded poz. 28 (not the unrounded sum of trades), and each cap is floored to the grosz, so poz. 30 is always a whole zł/gr amount that never exceeds the limit of any loss.
- `computeLossDeduction` (`src/core/tax/pit38.ts`) is the single production caller of `applyLossCarryForward`; its result feeds poz. 30, the per-year breakdown and the dashboard's post-LCF figures, so they always agree.
- The per-year breakdown (`perYear`) is persisted on the `taxSummary.lossDeduction` record and rendered in Section D of the PIT-38 form.

---

### 11. Calculation Options and Notices

**Options.** Where the law or the tax authority leaves room, the choice is a setting of the session (`/settings`), so a change never touches other years. The options used are stored with the result and shown on the tax form and dashboard.

| Option                       | Values                 | New session  | Session from before DB v18                                      | Details                                                  |
| ---------------------------- | ---------------------- | ------------ | --------------------------------------------------------------- | -------------------------------------------------------- |
| `tradeDateBasis`             | `settlement`, `trade`  | `settlement` | `trade`, or `settlement-rate-only` if the old T+2 switch was on | [Tax date](#tax-date-of-a-trade-settlement-or-trade-day) |
| `dividendCreditCap`          | `treaty`, `domestic19` | `treaty`     | `treaty`                                                        | Section 5, Step 3                                        |
| `shortBorrowFees`            | `deduct`, `exclude`    | `deduct`     | `exclude`                                                       | [Short sales](#short-sales-ibkr)                         |
| `reduceAdrFeesFromDividends` | off, on                | off          | Unchanged                                                       | [ADR fees](#adrgdrcdi-fee-handling)                      |

Existing sessions keep the options that match their earlier results. Error fixes and treaty corrections can still change a result, so calculated sessions are marked stale and show a one-time notice. If the return is not due yet, the notice also offers to switch to the settlement date. Nothing changes without a click.

Choices that belong to one row are made on that row: merger treatment, loss method, RSU / ESPP regime, purpose of a withholding.

**Notices.** The calculation stores what it found (`TaxSummary.notices`). A **draft** notice can change this year's result: the form stays a draft and copying is disabled until you act.

| Draft notice               | Raised when                                                                                                                                       | Cleared by                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `merger-unclassified`      | A merger that matters this year has no treatment                                                                                                  | Choosing one                                                               |
| `merger-value-missing`     | `taxable` without a value for the new shares                                                                                                      | Entering the value                                                         |
| `split-ratio-invalid`      | A sale or short cover uses shares held through a split whose stored ratio is 0 or missing                                                         | Entering the split ratio                                                   |
| `boundary-sales-undecided` | Sales from last year settled this year, and the app cannot tell whether you declared them                                                         | Answering the question                                                     |
| `basis-switch-gap`         | Neither year counts a sale from the end of last year, because of the date bases or because your answer contradicts last year's calculated session | Choosing the year in which it counts                                       |
| `boundary-sales-doubled`   | Your answer counts such a sale this year, and last year's calculated session counts it too                                                        | Choosing the year in which it counts                                       |
| `boundary-sales-missing`   | Last year's session leaves such a sale to this year, and this session does not have it                                                            | Importing last year's statement here                                       |
| `reversal-ambiguous`       | A dividend or tax reversal could belong to either of two years, or corrections exceed the payment                                                 | Deleting the reversal and the payment it cancels, or lowering that payment |
| `carry-in-date-conflict`   | A sale uses lots that replaced a dated carry-in with another date                                                                                 | Editing the carry-in                                                       |
| `country-conflict`         | Rows of one symbol carry ISINs of different countries, and foreign tax or a dividend depends on it                                                | Country mapping                                                            |
| `credit-country-unknown`   | Foreign tax is credited for an unknown country with the `treaty` cap                                                                              | Country mapping                                                            |
| `currency-unsupported`     | An amount in Russian roubles is part of the result                                                                                                | Deleting the rows and calculating that income outside kloPIT               |
| `polish-dividend`          | A dividend from Poland with less than 19% tax withheld                                                                                            | Correcting the withholding rows; otherwise fill in poz. 46 yourself        |
| `sale-tax-suspected`       | Withholding that is probably tax on a sale                                                                                                        | Setting its purpose                                                        |

| Info notice                                         | Meaning                                                                                                 |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `boundary-sales-counted`, `boundary-sales-excluded` | How last year's sales settled this year were treated                                                    |
| `settles-next-year`                                 | Sales of this year that belong to next year                                                             |
| `settlement-estimated-year-end`                     | An estimated settlement date within three business days of a year end                                   |
| `check-previous-december`                           | No trade in the session was made last year and settled this year, and there is no session for last year |
| `borrow-fee-unallocated`                            | A borrow fee matches no open short and is left out                                                      |
| `merger-cash-mismatch`                              | The statement's cash total does not match the shares held                                               |
| `merger-neutral-repeated`                           | A neutral merger of shares that came from an earlier merger (art. 24 ust. 8db pkt 1)                    |
| `nbp-table-b`                                       | Currencies converted at weekly NBP table B rates                                                        |
| `other-costs-after-year`                            | Other costs left out because they were paid after the year                                              |
| `other-costs-without-sales`                         | Other costs left out because the year has no sale                                                       |
| `polish-dividend-withheld`                          | A dividend from Poland left out because the payer withheld the tax                                      |
| `refund-add-back-assumed`                           | The add-back for refunded tax assumes you claimed the computed credit                                   |
| `skipped-rows`                                      | Statement rows that could not be read                                                                   |

The older checks (missing rate or cost, inconsistent carry-in, unassigned account, unmatched short cover, merger of a short) are separate counts and also make the form a draft.

---

### 12. What Is Outside the Calculation

These items are **not** in the result. The import reports the rows it recognizes.

- **Spin-offs.** [KIS 706572](https://eureka.mf.gov.pl/informacje/podglad/706572) (26 August 2026) taxed shares of a UK spin-off when received, as "other sources" at market value, outside PIT-38. It is one ruling, on shares from an incentive plan. If you follow it, enter the new shares as a buy at that value, with the day of receipt as the settlement date, so that cost and income use the same rate: it is their cost when sold ([art. 22 ust. 1d](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-22)).
- **Securities lending** (e.g. IBKR SYEP). Whether it is taxed at 19% or by the tax scale is not settled.
- **Return of capital.** Rows in the dividend section are imported as dividends, taxed at 19% in full. This is the cautious reading; we found no ruling on US shares or ETFs. Other rows are skipped.
- **Rights issues**, options, futures and bonds.
- **Currency gains.** Trades are converted at NBP rates, and no separate result is calculated for exchanging cash. Regular currency trading is income from other sources, outside PIT-38 ([KIS 721570](https://eureka.mf.gov.pl/informacje/podglad/721570)).
- **OKI accounts.** From 1 January 2027 their income is outside PIT and their losses are not PIT losses (Dz.U. 2026 poz. 1098). Do not enter their trades or dividends.
- **Securities cancelled in a bank resolution** (BFG decision). Since 2026 their cost is deductible without a sale (art. 22 ust. 1v, Dz.U. 2025 poz. 1838). There is no entry for it.
- **Amounts in Russian roubles** (RUB), see [Exchange Rates](#russian-roubles-are-refused).
- **Crypto-assets** (sections E and F).

From 1 January 2027 the rules for income from money on accounts and for redemption or a reduction of nominal value also change (Dz.U. 2026 poz. 1585). They are not implemented.

---

## Data Import

kloPIT has three parsers, selected on the import dialog: **Interactive Brokers** (Activity Statement CSV), **IBI Capital** (PDF: trade confirmations, ESPP and RSU statements) and **Charles Schwab** (CSV, equity awards: RSU lapses and ESPP deposits). Trades can also be entered manually. Every imported row is stamped with an account (`<broker>:<id>`), which drives per-account FIFO. The rest of this section describes the IBKR CSV in detail.

### What the app can read from your IBKR CSV

When you download your Activity Statement from Interactive Brokers and import it, the app extracts:

1. **Trades**
   - Symbol (e.g., "AAPL")
   - Date and time
   - Buy or sell
   - Quantity and price
   - Commissions
   - Settlement date, if the statement has a `Settle Date` or `Settlement Date` column

2. **Dividends**
   - Symbol
   - Date
   - Dividend amount (gross)
   - Currency

3. **Withholding Taxes**
   - How much tax was withheld on dividends
   - Its purpose (`dividend`), when the description says so
   - Usually 15% for US dividends

4. **Corporate Actions**
   - Stock splits (e.g., 4-for-1) and cash-and-stock mergers; you choose the tax treatment of a merger
   - Spin-offs, rights issues, returns of capital and other mergers, acquisitions or tender offers are not imported; each kind has its own warning
   - Allows correct quantity tracking after splits
   - Share transfers between accounts are not imported (see "Add transfer" above)

5. **Carry-In Positions**
   - Shares you owned before importing (from prior years)
   - Needed for accurate FIFO calculations
   - Imported from broker statements (e.g. IBKR Mark-to-Market prior quantity) without a cost; add the acquisition date and cost basis on the Data page, or confirm a zero cost for shares from a qualifying incentive program
   - Sales of carry-ins without a cost are flagged as "cost missing"

6. **Credit Interest**
   - Interest earned on uninvested cash balances
   - Currency and payment date
   - Only credit interest (positive amounts) — debit interest and purchase accrued interest are excluded

7. **Borrow Fees**
   - Stock-borrow charges from `Borrow Fee Details` (negative `Borrow Fee` postings)
   - Currency, value date, symbol and amount, stored as transaction fees (description `Borrow Fee`)
   - Deducted from covered shorts with the option `deduct` (see "Short sales"); non-negative reversal/credit rows are shown as skipped

### Files are imported whole or not at all

- **The same file twice:** each file's SHA-256 is stored with the session, and a file with identical content is refused. This compares whole files. Two statements with overlapping periods still duplicate the rows they share. Files imported before DB v18 have no stored hash. While the session has such a file of the same broker, a new file is refused if all its trades, dividends, taxes and interest are already in the session. For a file without any of these, its corporate actions, carry-ins and fees are compared.
- **Nothing found:** an IBI or Schwab file that yields no rows is an error, not an empty success.
- **One transaction:** rows, file record, broker country and warnings are stored together. If the session was deleted in the meantime, nothing is stored.
- **Unreadable values are never zero:** a trade with a missing or unreadable quantity, price, proceeds or commission is skipped and reported. So is a date that does not exist (31 February) and a number with a decimal comma (`1,5`); a comma is accepted only between groups of three digits (`1,234.50`).

### How import warnings work

IBKR Activity Statements contain many section types. kloPIT now classifies every section header into four buckets:

- **Supported** — parsed into app data (`Trades`, `Dividends`, `Withholding Tax`, `Corporate Actions`, `Interest` (credit interest), `Borrow Fee Details` (transaction fees), `Change in Dividend Accruals` (ADR fees), `Account Information` (account id), carry-in positions, statement year, symbol-to-ISIN mapping)
- **Ignorable** — safely skipped because they are statement metadata or redundant summaries
- **Known unsupported** — not parsed yet, but shown to you explicitly
- **Unknown** — unrecognized section names, also shown explicitly

This means the app no longer silently drops entire unsupported sections such as `Options`, `Futures`, `Forex P/L`, `Fees`, `Transfers`, or `Bond Interest Received`.

### What counts as a warning

Warnings appear in three situations:

1. A whole section is present but not supported yet
2. A row inside a supported section cannot be read, or is of a kind that is not imported: options and other non-stock trades (with their count), spin-offs, lending income and the like
3. The parser had to assume something, for example an account or an ADR's country

Rows skipped **by design** do not trigger warnings. For example:

- IBKR `Header`, `SubTotal`, and `Total` rows
- Per-section summary rows like `Total in EUR`
- Carry-in rows with zero quantity
- Interest rows that are not credit interest (e.g., Debit Interest) — recorded as known-unsupported skipped rows

### Where skipped data is shown

After import, kloPIT shows warnings in two layers:

- **Persistent session summary** — the `/data` page stores grouped warning summaries on the tax-year session, so the amber banner survives reload. Warnings are stored as codes and shown in the current language
- **Detailed skipped rows** — the `Skipped` tab shows section, kind, line number, and raw CSV line, but only during the current in-browser import session

If you reload the page later, the summary warnings remain, but raw skipped-row detail is gone. The same file cannot be imported again into that session: to see the rows, open the statement itself or import it into a new session.

---

## How Your Data is Stored

### IndexedDB: Browser Database

**What it is:** A database that lives on your computer, inside your browser.

**Why not just files?**

- Files don't persist after you close the browser
- IndexedDB is specifically designed for web apps that need local databases
- It can store gigabytes (more than enough for years of trading data)
- It's faster than files and doesn't require re-parsing everything

### Session Structure

A **session** = one tax year = one calculation workspace

Each session contains:

- **Trades table:** All buy and sell transactions
- **Dividends table:** All dividend income
- **Withholding table:** Tax withheld abroad
- **Transaction fees table:** ADR/GDR/CDI and similar fees
- **Corporate actions table:** Stock splits, mergers and manual share transfers between accounts
- **Carry-in positions table:** Prior year shares with optional acquisition date, cost basis (original currency or PLN) and cost status
- **Credit interest table:** Interest earned on uninvested cash
- **Prior losses table:** Losses from earlier years (`/prior-losses`)
- **Other costs table:** Margin interest, account and market-data fees not tied to one trade
- **Results table:** Calculated gains, losses, tax amounts
- **Tax summary:** Final PIT-38 form fields ready for reporting

Country overrides and the NBP rate cache are stored alongside the sessions. The database schema is currently version 18. Upgrades never delete input tables; derived results may be invalidated, and calculated sessions are then marked stale so you recalculate (a one-time notice explains changes to the rules).

**Example:**

- Session A: Tax year 2024 (47 trades, 8 dividends)
- Session B: Tax year 2025 (12 trades so far, 2 dividends)

You can have multiple sessions active simultaneously and compare them.

---

## Supported Brokers

Currently: **Interactive Brokers** (IBKR CSV), **IBI Capital** (PDF: confirmations, ESPP, RSU) and **Charles Schwab** (CSV, equity awards), plus manual entry.

To support a new broker:

1. Write a `ParserDefinition` (`CsvParserDefinition` or `PdfParserDefinition`, `src/core/parsers/types.ts`) that extracts fields from the file
2. Map those fields to the standard data model (trades, dividends, etc.)
3. Add it to `ALL_PARSERS` in `src/core/parsers/index.ts` and its id to `BrokerId` in `src/core/types.ts`; the import dialog lists it automatically

---

## Localization (Multiple Languages)

The app supports **three languages:**

- **English (EN)** — primary, fully translated
- **Polish (PL)** — fully translated
- **Ukrainian (UK)** — fully translated

**How it works:**

- All text is stored in `messages/en.json`, `messages/pl.json`, `messages/uk.json`
- The URL changes the language: `/` is English, `/pl/` is Polish, `/uk/` is Ukrainian
- All pages and forms are translated. The three files have the same keys

---

## What Happens When You Calculate Taxes

**Trigger:** Results update automatically: the Tax Form page calculates when a session has data but no results, and the **Recalculate** button (PIT-38 header) reruns it after you change data. Calculation also runs from the Data page action bar and the Dashboard, and automatically after a settings change on a calculated session.

**Process:**

1. **Load data** — Read the session and all its input rows from IndexedDB in one transaction, and keep a fingerprint of them for step 10
2. **Resolve exchange rates** — For each transaction, fetch the average NBP rate from the last business day before the event date (table A, or the last table B for currencies outside it). Each trade gets a tax date by the session's `tradeDateBasis` and two rates (amount + commission) for it. Each dividend and withholding tax entry gets its own rate.
3. **Capital gains** (`calculateCapitalGains`):
   - Add carry-in positions to the timeline at their acquisition date with their PLN cost (missing cost counts as 0 and is flagged)
   - Build unified timeline of trades + corporate actions, sorted chronologically
   - Process each event per securities account: buys push lots, corporate actions and transfers modify lots, sells consume lots via FIFO
   - Record sell results with PLN amounts for sells whose tax date is in the tax period
   - Spread borrow fees over covered shorts and pass merger income to section G
4. **Dividends** (`calculateDividends`):
   - Net dividend rows and withholding rows per event by (date, ISIN/symbol, currency) key, so reversals and refunds on the same day net out
   - Convert amounts and withholding to PLN using their respective exchange rates
5. **Credit interest** (`calculateCreditInterest`):
   - Filter interest rows to the tax period
   - Convert each payment to PLN using NBP rate
   - Calculate 19% flat tax per row
   - Foreign tax is 0 for IBKR LLC (US portfolio interest exemption)
6. **Loss deduction** (`computeLossDeduction`):
   - Apply prior-year losses (5-year window, limit of the method chosen per loss) once to the grosz-rounded poz. 28; the summary, PIT-38 and the per-year breakdown all use this result
7. **Summary** (`buildSummary`):
   - Aggregate proceeds, costs, and capital gain from all sell trades, and add other costs
   - Aggregate dividend amounts and apply per-dividend withholding cap ([art. 30a ust. 9](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30a/))
   - Aggregate credit interest amounts and their 19% flat tax
   - Compute raw (unrounded) tax amounts for dashboard display
8. **PIT-38** (`buildPit38`):
   - Map summary values to form fields with proper rounding
   - Use the loss deduction from the previous step as poz. 30
   - Round Section C totals and gain/loss to grosz precision before deriving the tax base
   - Round tax base and tax due to full PLN ([art. 63 § 1](https://lexlege.pb.pl/ordynacja-podatkowa/art-63/))
   - Round section G per component: dividend difference to full złoty ([art. 63 § 1](https://lexlege.pb.pl/ordynacja-podatkowa/art-63/)), credit interest tax up to the grosz ([art. 63 § 1a](https://lexlege.pb.pl/ordynacja-podatkowa/art-63/), art. 30a ust. 1 pkt 1–3 only)
   - Keep poz. 51/52 at grosz precision (`paymentSummaryAmount`) because PIT-38(18) labels these fields as `zł, gr`
9. **PIT/ZG** (`buildPitZg`):
   - Group sell trades by country for PIT/ZG C.3 items 29/30; a country is `required` only when credited foreign tax on gains is above 0
   - Use country names in Polish for item 6 and country codes for item 7
   - Reuse dividend ISIN mappings to fill a missing or unknown trade country for the same symbol
   - Optionally add dividend compatibility rows when `showDividendsInPitZg` is enabled
10. **Store & display** — Read the inputs again and compare them with the fingerprint, in the same transaction that saves the results. If you changed something meanwhile, the calculation runs once more. If the inputs change again, or the session is gone, nothing is saved and a message asks you to recalculate

**Time:** Usually < 1 second (depends on number of trades, mostly waiting for NBP rate API responses during the enrichment step). If the calculation fails, the previous results are kept.

---

## Privacy & Security

### What stays on your computer

- All broker statements
- All parsed trades and dividends
- All calculated tax results
- All exchange rates

### What leaves your computer

| Request to      | When                                                 | What it contains                                     |
| --------------- | ---------------------------------------------------- | ---------------------------------------------------- |
| `api.nbp.pl`    | A calculation or the rates page needs uncached rates | Currency code and dates                              |
| `api.gleif.org` | You click "Check issuer"                             | One ISIN, without cookies or the address of the page |

Both services also see your IP address and, from the `Origin` header that browsers add, that the request came from kloPIT. No amounts, quantities, account numbers or results are sent. Results of an issuer check are kept until you leave the page; only a country you accept is stored.

### What's never saved

- Your password or login credentials (never entered)
- Any personally identifiable information beyond what you import

### How deletion works

- Delete a session = clears entire database for that year
- Clear browser cache/cookies = entire local database is lost
- Recommend: export a backup (Settings → Backup) or screenshot your tax form before clearing

### Content-Security-Policy

GitHub Pages cannot set response headers, so SvelteKit's `kit.csp` (hash mode, configured in `vite.config.ts`) writes the policy as a `<meta http-equiv>` tag into every prerendered page and hashes its own inline bootstrap script:

```
default-src 'self'; worker-src 'self'; connect-src 'self' https://api.nbp.pl https://api.gleif.org;
font-src 'self'; img-src 'self' data: blob:; object-src 'none'; script-src 'self' 'sha256-…';
style-src 'self' 'unsafe-inline'; base-uri 'self'; form-action 'self'
```

- The browser blocks requests to any host other than the site itself, `api.nbp.pl` (exchange rates) and `api.gleif.org` (issuer lookup after a click). Clickjacking stays unmitigated: `frame-ancestors`, `report-uri` and `sandbox` cannot be set through a meta tag and GitHub Pages sends no headers.
- The theme/sidebar pre-paint script lives in `static/theme-init.js` and loads via `<script src>`, so scripts need no `'unsafe-inline'`.
- `'unsafe-inline'` stays for styles only: Unovis (emotion) injects `<style>` elements at runtime. Fonts are never inlined as `data:` URIs (`build.assetsInlineLimit` in `vite.config.ts`), so `font-src` is `'self'`.
- unpdf (pdf.js) parses PDFs on the main thread (no `Worker` is created) and needs neither `worker-src blob:` nor `'wasm-unsafe-eval'`. pdf.js registers the PDF's embedded fonts through the `FontFace` API, including a `data:` font URL; headless Firefox 158 reported no violation for that, and text extraction does not depend on the fonts. If a browser enforces `font-src` there, expect at most a console message, not a failed import.
- Verified in headless Firefox 158 against the built site: the IBKR sample and fixture CSVs, a Schwab equity-awards CSV, a PDF generated from the IBI RSU fixture, an NBP rate fetch (tax form), and theme and locale switching produced zero CSP violations.
- Redirect stubs (`/docs/brokerzy`, `/docs/dywidendy/usa-15-czy-19`) contain no app code and carry no CSP.
- `test/app-bundle.test.ts` asserts every prerendered page has the meta tag with this `connect-src` and no unsafe `script-src`, and that the client bundle references only allow-listed external hosts.

### Backup and restore

Settings → Backup exports every input table (sessions, trades, dividends, withholding taxes, carry-in positions, fees, credit interest, corporate actions including transfers, prior losses, other costs and country overrides, with all account fields and manual entries) to a JSON file. Dates are written as local wall-clock time (`{"$local": "2026-12-31T23:30:00.000"}`, format 2), so a sale late on 31 December stays on that day when the backup is restored in another time zone. Older files (format 1) hold instants: restore them in the time zone where they were made. The page warns about this. Calculated results and the NBP rate cache are not exported; they are recomputed.

Import replaces all local data in one transaction after a confirmation. Calculated sessions are then marked stale (same mechanism as the schema upgrades), so you recalculate to rebuild results. Backups made since DB v16 are upgraded on import by the same rules as the database. Newer ones, and older ones, are rejected with a message. Rows whose session no longer exists are left out of an export; on import they are dropped and counted, so they cannot block the file.

---

## Limitations & Future Features

### Current scope

- ✅ Stock trades (capital gains), including IBKR short sales (open/cover FIFO)
- ✅ Dividends (with foreign withholding)
- ✅ Corporate actions (stock splits, cash-and-stock mergers with a chosen tax treatment) and share transfers between accounts
- ✅ Per-account FIFO and RSU/ESPP incentive regimes
- ✅ Multi-currency support (any currency in NBP table A or B)
- ✅ Local JSON backup export and import (Settings → Backup)
- ✅ PIT-38 form fields sections C, D, G, with the field numbers of the edition for the tax year (2021 on)
- ✅ Prior-year losses: 50% per year or one-off up to PLN 5m
- ✅ Other costs: margin interest, account and market-data fees (manual entry)
- ✅ PIT/ZG C.3 attachment values for PIT-38 share income, required only where foreign tax on gains is credited
- ✅ OPP 1.5% Section J helper fields
- ✅ Credit interest (broker cash interest, art. 30a)
- ❌ Cryptocurrency (not supported; form sections E and F are placeholders)
- ✅ Brokers: IBKR (CSV), IBI Capital (PDF), Charles Schwab (CSV)
- ⏳ Other brokers (planned)

### Known limitations

- Short sales are recognized from IBKR's opening/closing `Code` column; other brokers' short trades and short positions carried in from a prior year are not yet supported (import the earlier statement into the session). A short ends when the cover settles; due dates of a share loan (art. 24 ust. 13) are not modelled.
- Settlement dates are estimated from the trade currency when the statement has none. Closures of single exchanges are not modelled, and markets outside the table in "Tax date" use T+2.
- Broker times are used as printed, not converted to Warsaw time.
- Country and cost lookups work per symbol and ISIN; two instruments with one ticker can be mixed up. The app reports such conflicts.
- See also [What Is Outside the Calculation](#12-what-is-outside-the-calculation).
- No automatic backup — data is local only. Export a backup (Settings → Backup) before clearing browser storage.
- No password-protected sessions — anyone with access to your computer can see data
- PIT-38 editions (15)–(18), tax years 2021–2026; a new edition needs a new field map

---

## Example: Complete Year End Tax Filing

**Scenario:** You're ready to file your 2026 Polish taxes before the April 30, 2027 deadline ([art. 45 ust. 1 ustawy o PIT](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-45/)).

**Step 1: Collect statements**

- Download your 2026 statements (e.g. an Interactive Brokers Activity Statement CSV, IBI PDFs or Schwab equity awards CSVs)
- Download the 2025 statement too: sales from the last days of December 2025 may have settled in 2026

**Step 2: Import in kloPIT**

- Open `/data` page
- Click "Import Data"
- Select broker (Interactive Brokers, IBI Capital or Charles Schwab)
- Upload your statement
- Review: are all 42 trades and 6 dividends showing?

**Step 3: Check raw data**

- See any errors in trades or dividends?
- Edit or delete rows as needed
- (e.g., a test trade that should be deleted)
- Choose the treatment of any merger, and enter other costs and prior losses

**Step 4: Calculate taxes**

- Go to `/tax-form`
- Results are calculated automatically (use **Recalculate** after changing data)
- System fetches all NBP rates, applies FIFO per account, computes everything
- Answer the open questions listed on the form; until then it is a draft

**Step 5: Review results**

- Dashboard shows: $18,500 gains, $2,800 tax owed, $150 dividend tax owed
- Form shows exact PIT-38 field values to copy into your official filing
- Copying is disabled while the session is stale (data changed since the last calculation, shown by an amber banner) or the results are incomplete; recalculate first. KRS, purpose details and consent in the OPP block stay copyable.

**Step 6: File with tax authority**

- Copy values from `/tax-form` into official PIT-38 on podatki.gov.pl
- Fill in the PIT/ZG attachment rows kloPIT marks as required (only countries where foreign tax on gains is credited)
- Submit and pay before April 30

---

## FAQ

**Q: Can I edit a trade after importing?**  
A: Yes, on the Data page. Find the trade in the table, click Edit, modify, and save.

**Q: What if I upload the same file twice?**  
A: The second one is refused: the session already has a file with the same content. A different file that covers the same period (e.g. a monthly and a yearly statement) is not recognized, so its rows are added again; delete the extra ones.

**Q: Can I export my results?**  
A: There is no export of calculated results: copy the values from the tax form (or take a screenshot). Settings → Backup exports your input data as JSON (calculated results and the NBP cache are recomputed on import).

**Q: What if NBP rates are unavailable?**  
A: Weekends and NBP holidays are normal: the app uses the last published rate before the event date, as art. 11a requires. If the required rate is not published yet (e.g. today's table, published around 12:15) or cannot be fetched, the affected rows are computed with rate 0 and flagged, the results are marked incomplete, and copying PIT-38 values is disabled. Recalculate later to fill them in.

**Q: Can I calculate taxes for multiple years at once?**  
A: Yes — create separate sessions for each year. Each has its own data and options. The only link is the year end: the app reads last year's session to see how sales that settled this year were treated.

**Q: Is this an official tax form?**  
A: No. The app helps you calculate amounts and organize data. You still submit an official PIT-38 form to the tax authority.

**Q: What about CGT from selling at a loss?**  
A: Losses are tracked and can offset gains up to limits, or be carried forward 5 years: up to 50% per year, or once up to PLN 5,000,000 (you choose per loss).

---

## Legal References

Key Polish tax law provisions used in kloPIT calculations:

| Topic                                        | Legal basis                                                            | Link                                                                                                                        |
| -------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| PIT-38 form obligation                       | Art. 45 ust. 1a pkt 1 ustawy o PIT                                     | [lexlege.pl](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-45/)                                  |
| Capital gains tax 19%                        | Art. 30b ust. 1 ustawy o PIT                                           | [lexlege.pl](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30b/)                                 |
| Dividend tax 19%                             | Art. 30a ust. 1 pkt 4 ustawy o PIT                                     | [lexlege.pl](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30a/)                                 |
| Credit interest tax 19%                      | Art. 30a ust. 1 pkt 3 ustawy o PIT                                     | [lexlege.pl](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30a/)                                 |
| Foreign tax deduction cap                    | Art. 30a ust. 9 ustawy o PIT                                           | [lexlege.pl](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30a/)                                 |
| FIFO method                                  | Art. 24 ust. 10 ustawy o PIT                                           | [lexlege.pl](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-24/)                                  |
| Short sale income and borrow fees            | Art. 24 ust. 13–14 ustawy o PIT                                        | [lexlege.pl](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-24/)                                  |
| Date of revenue (transfer of ownership)      | Art. 17 ust. 1ab pkt 1 ustawy o PIT                                    | [lexlege.pl](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-17)                                   |
| Mergers                                      | Art. 24 ust. 5 pkt 6 and 7a, ust. 8–8dc; art. 22 ust. 1ga ustawy o PIT | [lexlege.pl](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-24/)                                  |
| Margin interest                              | Art. 23 ust. 1 pkt 38b ustawy o PIT                                    | [lexlege.pl](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-23)                                   |
| Foreign tax credit on gains                  | Art. 30b ust. 5a–5b ustawy o PIT                                       | [lexlege.pl](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30b/)                                 |
| Refunded foreign tax                         | Art. 45 ust. 3a ustawy o PIT                                           | [lexlege.pl](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-45/)                                  |
| Solidarity levy (notice only)                | Art. 30h ustawy o PIT                                                  | [lexlege.pl](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30h)                                  |
| Correcting a return                          | Art. 81 Ordynacji podatkowej                                           | [lexlege.pl](https://lexlege.pb.pl/ordynacja-podatkowa/art-81)                                                              |
| Exchange rate conversion                     | Art. 11a ust. 1 ustawy o PIT                                           | [lexlege.pl](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-11a/)                                 |
| Loss carry-forward (5 years, 50% or one-off) | Art. 9 ust. 3 ustawy o PIT                                             | [lexlege.pl](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-9/)                                   |
| Rounding to full PLN                         | Art. 63 § 1 Ordynacji podatkowej                                       | [lexlege.pl](https://lexlege.pb.pl/ordynacja-podatkowa/art-63/)                                                             |
| Rounding up to full groszy (interest)        | Art. 63 § 1a OP, art. 30a ust. 1 pkt 1–3                               | [lexlege.pl](https://lexlege.pb.pl/ordynacja-podatkowa/art-63/)                                                             |
| OPP 1.5% donation                            | Art. 45c ustawy o PIT                                                  | [lexlege.pl](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-45c/)                                 |
| Filing deadline (April 30)                   | Art. 45 ust. 1 ustawy o PIT                                            | [lexlege.pl](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-45/)                                  |
| PIT/ZG attachment                            | Art. 45 ust. 1a ustawy o PIT                                           | [lexlege.pl](https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-45/)                                  |
| US-Poland tax treaty (dividends)             | Art. 11 Konwencji PL-US                                                | [isap.sejm.gov.pl](https://isap.sejm.gov.pl/isap.nsf/DocDetails.xsp?id=WDU19760310178)                                      |
| DTT withholding rates (all countries)        | Polish double-tax treaties (UPO)                                       | [MF treaty list](https://podatki.gov.pl/podatkowa-wspolpraca-miedzynarodowa/wykaz-umow-o-unikaniu-podwojnego-opodatkowania) |

**Full legal texts:**

- [Ustawa o podatku dochodowym od osób fizycznych (PIT)](https://isap.sejm.gov.pl/isap.nsf/DocDetails.xsp?id=WDU19910800350) — Dz.U. 1991 nr 80 poz. 350, consolidated text Dz.U. 2026 poz. 592
- [Ordynacja podatkowa](https://lexlege.pb.pl/ordynacja-podatkowa/) — Dz.U. 1997 nr 137 poz. 926

---

## Glossary

| Term                 | Meaning                                                                            |
| -------------------- | ---------------------------------------------------------------------------------- |
| **Credit Interest**  | Interest earned on uninvested cash held at a broker                                |
| **FIFO**             | First In, First Out — method to match sales with purchases                         |
| **NBP**              | Narodowy Bank Polski (Polish National Bank) — provides official exchange rates     |
| **PIT-38**           | Polish tax form for capital gains and dividends                                    |
| **PIT/ZG**           | Attachment to PIT-38 for foreign income with credited foreign tax — per country    |
| **OPP**              | Optional 1.5% request to transfer part of tax due to a public benefit organization |
| **Withholding Tax**  | Tax deducted by foreign broker (usually 15% US dividends)                          |
| **Carry-In**         | Shares owned from prior tax years                                                  |
| **Corporate Action** | Stock split, merger, transfer between accounts                                     |
| **Session**          | One tax year's workspace (trades + dividends + results)                            |
| **IndexedDB**        | Browser database where your data is stored locally                                 |

---

## Verification & Transparency

kloPIT treats the PIT-38 form page as a **summary view** — every number is computed from rows you can inspect on the Dashboard.

**How to audit your numbers:**

- **Capital gains (Sections C + D)** — `/dashboard#trades` shows each closed trade with proceeds (PLN), FIFO-matched cost basis (PLN), gain/loss (PLN), and the 19% tax on that trade. Totals at the bottom of the table tie to `poz. 22` (proceeds), `poz. 23` (costs, plus other costs you entered), `poz. 28` (gain) or `poz. 29` (loss). Prior-year loss deductions feeding `poz. 30` are broken down per-year in Section D.
- **Dividends and credit interest (Section G)** — `/dashboard#dividends` shows each dividend with PLN amount, effective foreign withholding %, the deductible % under the chosen cap, and PL tax-to-pay %. Totals correspond to `poz. 47` (19% flat-rate tax), `poz. 48` (deductible foreign tax), and `poz. 49` (tax difference).
- **Rounding** — section C form totals (`poz. 22/23/26/27/28/29`) and payment summary (`poz. 51/52`) are rounded to grosz precision. The base and capital-gains tax due (`poz. 31`, `poz. 35`) are rounded to full PLN (`roundToFullPln`). `poz. 49` is computed per component: the dividend part is rounded to full złoty (`roundToFullPln`, art. 63 § 1) and the credit-interest part up to the grosz (`roundToGroszUp`, art. 63 § 1a, pkt 1–3 only); `poz. 47`/`poz. 48` are sums of the parts. See `src/core/tax/pit38.ts`, `src/core/tax/rounding.ts`, and `src/core/tax/aggregates.ts`.

**Parser architecture.** Imports run through `ParserDefinition` implementations in `src/core/parsers/` (Interactive Brokers CSV, IBI Capital PDF, Charles Schwab CSV, manual entry). More brokers are on the roadmap — see `docs/ROADMAP.md`. Parser PRs are welcome.
