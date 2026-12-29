import type { Pit38Position } from '../../core/types.js';

/**
 * Every field number the app shows: the stored values plus the rows of
 * PIT-38(18) it does not calculate (purpose of filing, tax rates, OPP
 * request).
 */
export type Pit38FormField = Pit38Position | 6 | 32 | 42 | 66 | 67 | 68 | 69;

export type Pit38Edition = 15 | 16 | 17 | 18;

/** First year whose form is mapped; earlier results are shown without numbers. */
export const FIRST_PIT38_YEAR = 2021;

/** First year of PIT/ZG(8), the edition the app follows. */
const FIRST_PIT_ZG_YEAR = 2023;

/**
 * PIT-38 edition of a tax year, checked in the official PDFs at
 * https://www.gov.pl/web/finanse/pit-38: (15) for 2021, (16) for 2022 and 2023,
 * (17) for 2024, (18) for 2025 and 2026. Later years use the newest known
 * edition.
 */
export function pit38Edition(args: { year: number }): Pit38Edition | undefined {
  if (args.year < FIRST_PIT38_YEAR) return undefined;
  if (args.year === 2021) return 15;
  if (args.year <= 2023) return 16;
  return args.year === 2024 ? 17 : 18;
}

/**
 * Number printed on the form of `year` for a field, given by its PIT-38(18)
 * number. Edition (18) added the row for income exempt under art. 21 ust. 1 pkt
 * 105a updof (poz. 24 and 25), so in (15) to (17) every later number is lower
 * by 2. `undefined`: the form has no such field, or its edition is not mapped.
 */
export function pit38Position(args: {
  position: Pit38FormField;
  year: number;
}): number | undefined {
  const edition = pit38Edition({ year: args.year });
  if (edition === undefined) return undefined;
  if (edition === 18 || args.position < 24) return args.position;
  return args.position < 26 ? undefined : args.position - 2;
}

/** Number of a PIT/ZG(8) field; `undefined` for years with an older edition. */
export function pitZgPosition(args: {
  position: 6 | 7 | 29 | 30;
  year: number;
}): number | undefined {
  return args.year < FIRST_PIT_ZG_YEAR ? undefined : args.position;
}
