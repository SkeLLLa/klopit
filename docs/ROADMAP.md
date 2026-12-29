# kloPIT Roadmap & Feature Summary (2026-12-29)

Open and partially done work, organized by priority tier. Finished items are removed; see [CHANGELOG.md](CHANGELOG.md) for what shipped.

**Shipped brokers:** Interactive Brokers (CSV), IBI (PDF: confirmations, ESPP, RSU), Charles Schwab (CSV, equity awards). Manual entry covers trades, transfers, dividends with their withholding tax, other costs, and carry-in positions; credit interest and splits/mergers are edit-only (P1.8, P1.9).

---

## P0: High priority issues

| ID       | Feature                          | Brief Description                                                                                                                                                                                                                                 | Status |
| -------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| **P0.3** | Warsaw TZ Conversion             | Convert IBKR NY timestamps to Warsaw TZ at parse time. Fixes tax-year assignment and D-1 NBP lookups. `parseDateTime` (`src/core/parsers/shared/csv-utils.ts`) still builds a local-time `Date` from the statement string without any conversion. |        |
| **P0.6** | A6 Schwab parser check           | Verify the Schwab parser against a real export. Blocked on a sample statement. Schwab rows have no ISIN, so their country resolves to `XX` (unknown) until the user maps it in the country table.                                                 |        |
| **P0.8** | More IBKR merger and buyout rows | Only "Cash and Stock Merger" is parsed. Cash-only, stock-only and tender rows are reported (`merger-not-imported`) and entered by hand. Blocked on sample statements.                                                                             |        |
| **P0.9** | Spin-offs                        | Engine for new shares received: market value on receipt as their cost, income outside PIT-38 (KIS 706572), or a neutral split where art. 24 ust. 8 applies. Today the rows are only reported. Blocked on a sample statement.                      |        |

---

## P1: Export & Calculation Quality

Ready-to-file tax outputs and calculation refinements.

| ID        | Feature                             | Brief Description                                                                                                                                                                                         | Status |
| --------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| **P1.1**  | e-Deklaracje XML                    | Schema-valid XML for PIT-38(18) + embedded PIT/ZG. Direct download → upload to e-Urząd Skarbowy. Build-time XSD validation.                                                                               |        |
| **P1.2**  | PIT/ZG Export                       | Printable PIT/ZG(8) cards per country + XML attachment. Verified `poz.` numbering and item 6/7 country display.                                                                                           |        |
| **P1.3**  | Loss CF Consistency                 | Audit all export formats (UI, PDF, CSV, XML) read from single `TaxSummary` source. No recalculation drift.                                                                                                |        |
| **P1.7**  | IBKR §1446(f) PTP withholding       | Auto-import US §1446(f) withholding on PTP sales as foreign tax on gains. Today a suspected row is kept off dividends (`sale-tax-suspected`) and entered by hand per sell. Blocked on a sample statement. |        |
| **P1.8**  | Manual credit interest              | Add form for credit interest with a foreign-tax field. `RawCreditInterest` has no foreign tax and `credit-interest.ts` hard-codes it to 0 (plan 14, F1).                                                  |        |
| **P1.9**  | Manual split/merger                 | Add form for splits and mergers. Today only transfers can be entered, and an imported merger can be classified; a split is modelled through trade quantities (plan 14, F2).                               |        |
| **P1.10** | Manual payment in lieu              | Let the dividend form enter `kind: 'payment-in-lieu'` with its `taxCountry` and the `pil-excess-not-credited` rules. Edited imported PIL rows keep their kind (plan 14, F4).                              |        |
| **P1.11** | Dividend account and event identity | Dividends are matched by date, instrument and currency, not by account or payment. Two accounts paying the same dividend on one day become one event.                                                     |        |
| **P1.12** | Dated carry-in reconciliation       | Compare dated carry-in rows with imported buys lot by lot. Today a date that no buy explains only raises `carry-in-date-conflict`.                                                                        |        |
| **P1.13** | Lot-ID and missing-ISIN resolution  | Join lots of one instrument when some rows lack the ISIN or carry a lot id. Today the shortfall makes the form a draft.                                                                                   |        |
| **P1.14** | Country per instrument              | Countries are kept per symbol, so two instruments with one ticker share one. Today `country-conflict` asks for a mapping.                                                                                 |        |
| **P1.15** | Securities lending                  | Import lending income once its tax treatment is settled (19% or tax scale). Today the rows are only reported. Blocked on a sample statement.                                                              |        |
| **P1.16** | Due dates of share loans            | Art. 24 ust. 13 also covers shares due but not returned. Today only the settlement of the cover counts.                                                                                                   |        |
| **P1.17** | Omnibus-account dividends           | Fill in poz. 65 for Polish dividends with tax withheld under art. 30a ust. 2a (art. 45 ust. 3c). Today the notice says to enter them by hand.                                                             |        |
| **P1.18** | Settlement cycles of more markets   | The United Kingdom and Switzerland use T+2 and weekends only, and Canada has no holidays. Verify their T+1 dates and holidays at an official source.                                                      |        |
| **P1.19** | Remaining treaty rates              | Check the 22 rates matched only to PwC against the treaty texts, and the Georgian and Malaysian rates before 2024.                                                                                        |        |
| **P1.20** | 2027 rules                          | New wording for income from money on accounts and for redemption or a reduction of nominal value (Dz.U. 2026 poz. 1585), and the PIT-38 edition for 2027.                                                 |        |

---

## P3: Quality, Audit & Performance

Integration tests and hardening (IBKR-focused).

| ID       | Feature                     | Brief Description                                                                                                                                                   | Status  |
| -------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| **P3.3** | NBP Error Handling          | Done: HTTP 404 (no table that day) is told apart from network errors. Open: retry on network errors, structured logging per walkback hop.                           | Partial |
| **P3.4** | E2E Fixture Tests (IBKR)    | Parser and calculator tests run on `test/fixtures/ib/*.csv`. Open: CSV → `Pit38Fields` golden-file assertions on every `poz.`.                                      | Partial |
| **P3.5** | Totals Validation (IBKR)    | Compare IBKR parser aggregates against statement totals (±0.02 PLN). Catch layout drift & partial-parse bugs early.                                                 |         |
| **P3.6** | Import vs manual duplicates | Warn at import when a dividend or withholding row has the same match key and amount as a manual row, so a later import does not credit the tax twice (plan 14, F3). |         |

---

## Samples Needed

The code for these rows was written **without a real statement**: their wording or columns are assumed. An anonymised sample lets us check that and, later, import more of them. Please attach one to an [issue](https://github.com/SkeLLLa/klopit/issues).

| Broker | Rows                                                       | Used by          |
| ------ | ---------------------------------------------------------- | ---------------- |
| IBKR   | Spin-off                                                   | P0.9             |
| IBKR   | Rights issue                                               | Warning only     |
| IBKR   | Cash buyout, stock-only merger, tender offer               | P0.8             |
| IBKR   | Securities lending (SYEP) interest                         | P1.15            |
| IBKR   | Return of capital, as a corporate action or in `Dividends` | Warning only     |
| IBKR   | Withholding under §1446(f) on a partnership sale           | P1.7             |
| IBKR   | Trades with a `Settle Date` or `Settlement Date` column    | Settlement dates |
| Schwab | Equity awards export                                       | P0.6             |

---

## Optional: Additional Brokers (Nice-to-Have)

Support for alternative brokers beyond the shipped IBKR, IBI and Schwab parsers. Lower priority.

| ID        | Feature            | Brief Description                                                                                                                                          | Status |
| --------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| **OPT.1** | Trading 212 Parser | CSV parser for T212. Handle GBX → GBP normalization; route free-shares / cashback with warnings.                                                           |        |
| **OPT.2** | DEGIRO Parser      | CSV parser for DEGIRO Account + Transactions exports. Correctly match dividend ↔ withholding rows. Use settlement dates from the export where it has them. |        |
| **OPT.3** | Revolut Parsers    | PDF parser for stock P&L; CSV parser for crypto. Use browser-compatible WASM PDF extraction. Totals-validation check (±0.02 PLN).                          |        |
| **OPT.4** | Crypto Sections    | Populate PIT-38 Sekcja E/F (art. 30b ust. 1a). Cash-basis (no FIFO); separate 5-year loss window. Replace the placeholder fields.                          |        |

---
