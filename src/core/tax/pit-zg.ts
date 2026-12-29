import {
  type DividendResult,
  type PitZgFields,
  type TradeResult,
} from '../types.js';
import { getPolishCountryName } from './country-names.js';
import { roundToGrosz } from './rounding.js';

export interface BuildPitZgArgs {
  trades: TradeResult[];
  dividends: DividendResult[];
  showDividends: boolean;
  /** PIT-38 poz. 33: 19% of rounded poz. 31. */
  taxBeforeCreditPln: number;
  /** PIT-38 poz. 28: net income before loss carry-forward. */
  totalIncomePln: number;
}

export function buildPitZg(args: BuildPitZgArgs): PitZgFields[] {
  const {
    trades,
    dividends,
    showDividends,
    taxBeforeCreditPln,
    totalIncomePln,
  } = args;
  const countries = new Map<string, PitZgFields>();
  const paidByCountry = new Map<string, number>();

  function getEntry(country: string): PitZgFields {
    let entry = countries.get(country);
    if (!entry) {
      entry = {
        country,
        countryNamePl: getPolishCountryName({ country }),
        required: false,
      };
      countries.set(country, entry);
    }
    return entry;
  }

  for (const trade of trades) {
    if (trade.type !== 'sell') continue;

    const entry = getEntry(trade.country);

    entry.proceedsPln = (entry.proceedsPln ?? 0) + trade.proceedsPln;
    entry.costPln = (entry.costPln ?? 0) + trade.costPln;
    entry.tradeForeignTaxPln =
      (entry.tradeForeignTaxPln ?? 0) + trade.foreignTaxPln;
    paidByCountry.set(
      trade.country,
      (paidByCountry.get(trade.country) ?? 0) + trade.foreignTaxPln,
    );
  }

  for (const entry of countries.values()) {
    const net = (entry.proceedsPln ?? 0) - (entry.costPln ?? 0);
    entry.gainPln = Math.max(net, 0);
    entry.lossPln = Math.max(-net, 0);
    if (entry.gainPln === 0) {
      entry.tradeForeignTaxPln = 0;
    }
  }

  if (showDividends) {
    for (const div of dividends) {
      // PIT/ZG is for income from abroad.
      if (div.isInfo || div.isDomestic) continue;
      const entry = getEntry(div.country);
      entry.dividendIncomePln = (entry.dividendIncomePln ?? 0) + div.amountPln;
      entry.dividendForeignTaxPln =
        (entry.dividendForeignTaxPln ?? 0) + div.withholdingTaxPln;
      entry.deductibleDividendTaxPln =
        (entry.deductibleDividendTaxPln ?? 0) + div.deductibleWithholdingPln;
    }
  }

  // PIT/ZG is required only where a foreign tax is actually credited (art. 30b
  // ust. 5a/5b updof), at least 0.01 after rounding. Per-country limit (treaty credit articles):
  // L_c = T * min(D_c / D, 1), where D_c is the net income of the sells that
  // carried foreign tax. Overall limit (ust. 5a): L = T * min(D_abroad / D, 1);
  // when it binds, per-country credits are scaled down proportionally.
  // Dividend-only compatibility rows are never required: dividends are
  // credited in PIT-38 section G (art. 30a).
  const allSells = trades.filter((trade) => trade.type === 'sell');
  const income = totalIncomePln;
  const tax = taxBeforeCreditPln;
  const abroadIncome = Math.max(
    allSells
      .filter((t) => t.country !== 'PL' && t.country !== 'XX')
      .reduce((sum, t) => sum + (t.proceedsPln - t.costPln), 0),
    0,
  );
  const overallLimit =
    income > 0 ? tax * Math.min(abroadIncome / income, 1) : 0;

  const taxedByCountry = new Map<string, { proceeds: number; cost: number }>();
  for (const trade of allSells) {
    if (trade.foreignTaxPln <= 0) continue;
    const taxed = taxedByCountry.get(trade.country) ?? { proceeds: 0, cost: 0 };
    taxed.proceeds += trade.proceedsPln;
    taxed.cost += trade.costPln;
    taxedByCountry.set(trade.country, taxed);
  }

  let totalCredit = 0;
  for (const entry of countries.values()) {
    const taxed = taxedByCountry.get(entry.country);
    const taxedIncome = Math.max(
      (taxed?.proceeds ?? 0) - (taxed?.cost ?? 0),
      0,
    );
    // No credit for Poland or an unknown country.
    const limit =
      income > 0 && entry.country !== 'PL' && entry.country !== 'XX'
        ? tax * Math.min(taxedIncome / income, 1)
        : 0;
    entry.creditableForeignTaxPln = Math.max(
      Math.min(paidByCountry.get(entry.country) ?? 0, limit),
      0,
    );
    totalCredit += entry.creditableForeignTaxPln;
  }
  const cap = Math.min(overallLimit, tax);
  const scale = totalCredit > cap && totalCredit > 0 ? cap / totalCredit : 1;
  for (const entry of countries.values()) {
    const credit = (entry.creditableForeignTaxPln ?? 0) * scale;
    entry.required = roundToGrosz({ amount: credit }) > 0;
    // A credit under half a grosz is dropped, so poz. 34 is never larger than
    // what the required attachments support.
    entry.creditableForeignTaxPln = entry.required ? credit : 0;

    // Poz. 29 and 30 of a filed attachment come from the sells that carried
    // foreign tax, the same set that supports the credit: PIT/ZG reports income
    // "do których ma zastosowanie metoda odliczenia" (MF PIT-38 brochure, part
    // L). Our reading: untaxed sells of that country stay out. Informational
    // cards keep the net of all sells.
    const taxed = taxedByCountry.get(entry.country);
    if (entry.required && taxed) {
      entry.proceedsPln = taxed.proceeds;
      entry.costPln = taxed.cost;
      entry.gainPln = taxed.proceeds - taxed.cost;
      entry.lossPln = 0;
      entry.tradeForeignTaxPln = paidByCountry.get(entry.country) ?? 0;
    }
  }

  return [...countries.values()].toSorted((a, b) =>
    a.country.localeCompare(b.country),
  );
}

/** PIT/ZG attachments that must actually be filed (foreign tax credited). */
export function requiredPitZg(list: PitZgFields[]): PitZgFields[] {
  return list.filter((entry) => entry.required);
}

/** Sum of creditable foreign tax on gains: PIT-38 poz. 34. */
export function creditableGainsForeignTaxPln(list: PitZgFields[]): number {
  return roundToGrosz({
    amount: list.reduce((sum, e) => sum + (e.creditableForeignTaxPln ?? 0), 0),
  });
}
