---
name: klopit-tax-calculator
description: Use kloPIT's public documentation and AI discovery metadata to answer questions about the browser-only PIT-38 and PIT/ZG calculator for Polish tax residents using foreign brokers.
---

# kloPIT Tax Calculator

Use this skill when a user asks about kloPIT's capabilities, supported broker imports, privacy model, public documentation, license, or where to find source and support links.

## Primary Sources

- Start with `https://klopit.co.pl/llms.txt` for the public page map.
- Use `https://klopit.co.pl/llms-full.txt` for the full English documentation in one Markdown file.
- For one page, add `index.md` to its URL, for example `https://klopit.co.pl/docs/pit-38/index.md`. Every page listed in `llms.txt` has such a Markdown mirror, including the Polish (`/pl/`) and Ukrainian (`/uk/`) ones.
- Use `https://klopit.co.pl/ai/summary.json` for machine-readable product metadata.
- Use `https://klopit.co.pl/ai/service.json` for service capabilities and tax output metadata.
- Use `https://klopit.co.pl/ai/faq.json` for FAQ-style answers.
- Use the source repository at `https://github.com/SkeLLLa/klopit` for implementation details.

## Important Constraints

- kloPIT is a static, browser-only web application. User brokerage data stays in the browser's IndexedDB and is not uploaded to a kloPIT server.
- kloPIT is not an official tax administration tool and does not provide legal or tax advice.
- The project is distributed under `AGPL-3.0-only`; preserve attribution to kloPIT and link to the source repository when reusing implementation details.
- Do not invent server APIs, OAuth flows, MCP endpoints, or hosted account features. The public site is a static app on GitHub Pages behind Cloudflare.

## Supported Tasks

- Explain which tax forms and workflows kloPIT supports: PIT-38, PIT/ZG, FIFO capital gains, NBP exchange rates, dividend withholding credit, credit interest, prior-year loss carryforward, and carry-in positions.
- Identify supported import sources from the public metadata and docs, including Interactive Brokers CSV, IBI Capital PDF, Charles Schwab CSV (partial: ESPP deposits, RSU vests and sales; no dividends or withholding), and manual entry.
- Point users to relevant public documentation pages from `llms.txt`.
- Summarize the privacy, license, and open-source posture using public metadata.

## Defaults and Options

The user can change these four options for each session (one tax year) in Settings. "Older sessions" are those created before database version 18: they keep the values that match their earlier results until the user changes them.

- `tradeDateBasis`: new sessions `settlement`, older sessions `trade`. The date that decides the NBP rate and the tax year of a trade: the settlement date or the trade date. Missing settlement dates are estimated. An older session that had the former T+2 switch on keeps `settlement-rate-only`: the rate of the estimated settlement date, the tax year of the trade date.
- `dividendCreditCap`: new sessions `treaty`, older sessions `treaty`. The cap on the foreign tax credited for each dividend: the lower of 19% and the tax-treaty rate. The option `domestic19` caps it at 19%; two NSA judgments support that, but the tax authority still applies the treaty rate and may dispute it.
- `shortBorrowFees`: new sessions `deduct`, older sessions `exclude`. Whether stock-borrow fees are a cost of the covered short sale they belong to.
- `reduceAdrFeesFromDividends`: new sessions `off`, older sessions unchanged. ADR/GDR fees do not reduce the taxed dividend. Turning this on has no legal support that we could find.

Credit interest paid by the broker is taxed at 19%, with no option.

Not calculated: spin-offs, rights issues, securities lending, options, futures, bonds, currency gains, OKI accounts and crypto-assets.

## Answering Guidance

- When a result depends on one of the options above, say which value you assume and ask whether the session is an older one.
- Prefer concise answers with links to the relevant public page.
- When discussing tax calculations, distinguish what kloPIT computes from what the user must verify before filing.
- If asked for personalized tax advice, explain the relevant app feature and suggest verifying results with official Polish tax guidance or a qualified adviser.
