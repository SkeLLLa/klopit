import { TAX_RATE } from '../types.js';

/** A treaty dividend rate and the first payment year it applies to. */
export interface TreatyDividendRate {
  /** Decimal rate (0.15 = 15%). */
  rate: number;
  /** First year of payment covered by the treaty; absent = all years. */
  fromYear?: number;
  /**
   * Decimal rate of the previous treaty, for payments before `fromYear`; may be 0.
   * Absent = no treaty then, so the domestic 19% cap applies.
   */
  earlierRate?: number;
}

/**
 * Maximum creditable foreign withholding tax rate on dividends, per country of
 * the dividend-paying entity (ISO 3166-1 alpha-2), from the Polish double-tax
 * treaties (UPO) in force as of 2026-12.
 *
 * Countries not present in this map fall back to the domestic 19% cap from art.
 * 30a ust. 9 ustawy o PIT. A missing entry over-credits at most by (19% −
 * treaty rate) × gross dividend; a wrong entry would under-credit real tax.
 *
 * Rates below are the **portfolio** (default, higher) dividend rate from each
 * treaty — kloPIT targets individual investors who virtually never hold the
 * ≥10–25 % stakes required to unlock the reduced inter-company rate.
 *
 * Which treaties are in force: Ministry of Finance treaty list
 * (https://podatki.gov.pl/podatkowa-wspolpraca-miedzynarodowa/wykaz-umow-o-unikaniu-podwojnego-opodatkowania).
 *
 * Left out on purpose, so the 19% cap applies:
 *
 * - DZ, NG, UY, ZM: treaties signed but never in force (the MF list has no
 *   entry-into-force date).
 * - PK: art. 10 ust. 1-2 limit the tax only for companies holding at least one
 *   third of the payer, so an individual has no treaty limit.
 * - MT: the 10% in art. 10 ust. 2 lit. b limits Polish tax; lit. c caps Maltese
 *   tax by the tax on the underlying profits, not by a percentage.
 */
export const TREATY_DIVIDEND_RATE_MAP: ReadonlyMap<string, TreatyDividendRate> =
  new Map<string, TreatyDividendRate>([
    ['AE', { rate: 0.05 }], // United Arab Emirates
    ['AL', { rate: 0.1 }], // Albania
    ['AM', { rate: 0.1 }], // Armenia
    ['AT', { rate: 0.15 }], // Austria
    ['AU', { rate: 0.15 }], // Australia
    ['AZ', { rate: 0.1 }], // Azerbaijan
    ['BA', { rate: 0.15 }], // Bosnia & Herzegovina
    ['BD', { rate: 0.15 }], // Bangladesh
    ['BE', { rate: 0.1 }], // Belgium
    ['BG', { rate: 0.1 }], // Bulgaria
    // Brazil: in force 6 Nov 2025, applies to dividends paid from 1 Jan 2026
    // (Dz.U. 2025 poz. 1604)
    ['BR', { rate: 0.15, fromYear: 2026 }],
    // Belarus: suspended arts. 10, 11 and 13 on its own from 1 June 2024; the
    // limit stays (KIS 0114-KDIP3-1.4011.721.2026.2.PT,
    // https://eureka.mf.gov.pl/informacje/podglad/709525)
    ['BY', { rate: 0.15 }],
    ['CA', { rate: 0.15 }], // Canada
    ['CH', { rate: 0.15 }], // Switzerland
    ['CL', { rate: 0.15 }], // Chile
    ['CN', { rate: 0.1 }], // China
    ['CY', { rate: 0.05 }], // Cyprus
    ['CZ', { rate: 0.05 }], // Czech Republic
    ['DE', { rate: 0.15 }], // Germany
    ['DK', { rate: 0.15 }], // Denmark
    ['EE', { rate: 0.15 }], // Estonia
    ['EG', { rate: 0.12 }], // Egypt
    ['ES', { rate: 0.15 }], // Spain
    ['ET', { rate: 0.1 }], // Ethiopia
    ['FI', { rate: 0.15 }], // Finland
    ['FR', { rate: 0.15 }], // France
    ['GB', { rate: 0.1 }], // United Kingdom
    // Georgia: treaty of 7 July 2021 (Dz.U. 2023 poz. 563), art. 10 ust. 2, from
    // 1 Jan 2024; before, treaty of 5 Nov 1999 (Dz.U. 2006 poz. 1820), art. 10
    // ust. 2
    ['GE', { rate: 0.05, fromYear: 2024, earlierRate: 0.1 }],
    ['GR', { rate: 0.19 }], // Greece (treaty rate equals domestic)
    ['HR', { rate: 0.15 }], // Croatia
    ['HU', { rate: 0.1 }], // Hungary
    ['ID', { rate: 0.15 }], // Indonesia
    ['IE', { rate: 0.15 }], // Ireland
    ['IL', { rate: 0.1 }], // Israel
    ['IN', { rate: 0.1 }], // India
    ['IR', { rate: 0.07 }], // Iran
    ['IS', { rate: 0.15 }], // Iceland
    ['IT', { rate: 0.1 }], // Italy
    ['JO', { rate: 0.1 }], // Jordan
    ['JP', { rate: 0.1 }], // Japan
    ['KG', { rate: 0.1 }], // Kyrgyzstan
    ['KR', { rate: 0.1 }], // Korea (South)
    ['KW', { rate: 0.05 }], // Kuwait
    ['KZ', { rate: 0.15 }], // Kazakhstan
    ['LB', { rate: 0.05 }], // Lebanon
    ['LK', { rate: 0.1 }], // Sri Lanka
    ['LT', { rate: 0.15 }], // Lithuania
    ['LU', { rate: 0.15 }], // Luxembourg
    ['LV', { rate: 0.15 }], // Latvia
    ['MA', { rate: 0.15 }], // Morocco
    ['MD', { rate: 0.15 }], // Moldova
    ['ME', { rate: 0.15 }], // Montenegro
    ['MK', { rate: 0.15 }], // North Macedonia
    ['MN', { rate: 0.1 }], // Mongolia
    ['MX', { rate: 0.15 }], // Mexico
    // Malaysia: treaty of 2013 (Dz.U. 2023 poz. 582) from 1 Jan 2024. Before,
    // art. 10 ust. 3 of the 1977 treaty (Dz.U. 1979 poz. 62) exempted dividends
    // from Malaysian tax beyond the tax on the company's income, and art. 21
    // ust. 2 has no tax sparing: nothing to credit. Our reading, no ruling found.
    ['MY', { rate: 0.05, fromYear: 2024, earlierRate: 0 }],
    ['NL', { rate: 0.15 }], // Netherlands
    ['NO', { rate: 0.15 }], // Norway
    ['NZ', { rate: 0.15 }], // New Zealand
    ['PH', { rate: 0.15 }], // Philippines
    ['PT', { rate: 0.15 }], // Portugal
    ['QA', { rate: 0.05 }], // Qatar
    ['RO', { rate: 0.15 }], // Romania
    ['RS', { rate: 0.15 }], // Serbia
    // Russia: 1992 treaty art. 7, applied by KIS in 0112-KDIL2-1.4011.1113.2021.1.TR
    // (https://eureka.mf.gov.pl/informacje/podglad/486463). Russia's own
    // suspension of August 2023 does not change the limit: KIS
    // 0111-KDIB2-1.4010.107.2025.1.AR (corporate tax, read at Inforlex)
    ['RU', { rate: 0.1 }],
    ['SA', { rate: 0.05 }], // Saudi Arabia
    ['SE', { rate: 0.15 }], // Sweden
    ['SG', { rate: 0.1 }], // Singapore
    ['SI', { rate: 0.15 }], // Slovenia
    ['SK', { rate: 0.05 }], // Slovak Republic
    ['SY', { rate: 0.1 }], // Syria
    ['TH', { rate: 0.19 }], // Thailand (DTT rate is 20 %; stored at domestic 19 % cap)
    ['TJ', { rate: 0.15 }], // Tajikistan
    ['TN', { rate: 0.1 }], // Tunisia
    ['TR', { rate: 0.15 }], // Turkey
    ['TW', { rate: 0.1 }], // Taiwan
    ['UA', { rate: 0.15 }], // Ukraine
    ['US', { rate: 0.15 }], // United States
    ['UZ', { rate: 0.15 }], // Uzbekistan
    ['VN', { rate: 0.15 }], // Vietnam
    ['ZA', { rate: 0.15 }], // South Africa
    ['ZW', { rate: 0.15 }], // Zimbabwe
  ]);

/**
 * Maximum creditable foreign withholding tax rate for a given issuer country
 * and year of payment (art. 30a ust. 2 and 9 ustawy o PIT). Returns the rate of
 * the treaty that applied in that year, capped at the Polish domestic rate
 * (19%). Countries without a treaty rate for that year fall back to the
 * domestic rate.
 */
export function getDividendCreditCapRate(args: {
  country: string;
  /** Year the dividend was paid. */
  year: number;
}): number {
  const treaty = TREATY_DIVIDEND_RATE_MAP.get(args.country.toUpperCase());
  const isEarlier = args.year < (treaty?.fromYear ?? -Infinity);
  const rate = isEarlier ? treaty?.earlierRate : treaty?.rate;
  return Math.min(rate ?? TAX_RATE, TAX_RATE);
}
