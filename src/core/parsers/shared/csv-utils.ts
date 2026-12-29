/**
 * Parse a CSV line per RFC 4180 — handles quoted fields, escaped quotes, commas
 * inside quotes
 */
export function parseCsvLine(args: { line: string }): string[] {
  let { line } = args;

  // Strip BOM
  if (line.charCodeAt(0) === 0xfeff) {
    line = line.slice(1);
  }

  const fields: string[] = [];
  let i = 0;

  while (i <= line.length) {
    if (i === line.length) {
      // Trailing comma produced an empty field
      fields.push('');
      break;
    }

    if (line[i] === '"') {
      // Quoted field
      let value = '';
      i++; // skip opening quote
      while (i < line.length) {
        if (line[i] === '"') {
          if (i + 1 < line.length && line[i + 1] === '"') {
            // Escaped quote
            value += '"';
            i += 2;
          } else {
            // Closing quote
            i++; // skip closing quote
            break;
          }
        } else {
          value += line[i];
          i++;
        }
      }
      fields.push(value);
      // Skip comma after quoted field
      if (i < line.length && line[i] === ',') {
        i++;
      } else {
        break;
      }
    } else {
      // Unquoted field
      const commaIdx = line.indexOf(',', i);
      if (commaIdx === -1) {
        fields.push(line.slice(i));
        break;
      } else {
        fields.push(line.slice(i, commaIdx));
        i = commaIdx + 1;
      }
    }
  }

  return fields;
}

/** Trim whitespace and strip surrounding quotes */
export function cleanField(args: { value: string }): string {
  let v = args.value.trim();
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) {
    v = v.slice(1, -1);
  }
  return v;
}

/**
 * A plain number, or one with commas between groups of three digits. The first
 * group cannot start with 0: "0,123" is a decimal comma.
 */
const DECIMAL_RE =
  /^[+-]?(?:[1-9]\d{0,2}(?:,\d{3})+(?:\.\d*)?|\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

/**
 * Parse a decimal number with `.` as the decimal mark and `,` as the thousands
 * separator ("1,234.56"). A comma anywhere else is an error, not ignored: "1,5"
 * from a statement saved in a European locale would otherwise become 15. For
 * brokers with EU-formatted numbers, call `parseDecimalLocale({ value, locale:
 * 'eu' })` instead. Returns undefined on failure.
 */
export function parseDecimal(args: { value: string }): number | undefined {
  const trimmed = args.value.trim();
  if (!DECIMAL_RE.test(trimmed)) return undefined;
  const num = Number(trimmed.replace(/,/g, ''));
  return Number.isFinite(num) ? num : undefined;
}

export type NumericLocale = 'anglo' | 'eu';

/**
 * Locale-aware decimal parser.
 *
 * - `anglo`: `.` decimal, `,` thousands (e.g. "1,234.56" → 1234.56)
 * - `eu`: `,` decimal, `.` or ` ` thousands (e.g. "1 234,56" → 1234.56)
 */
export function parseDecimalLocale(args: {
  value: string;
  locale: NumericLocale;
}): number | undefined {
  if (args.locale === 'anglo') return parseDecimal({ value: args.value });

  const trimmed = args.value.trim();
  if (trimmed === '') return undefined;

  const num = Number(trimmed.replace(/[\s.]/g, '').replace(',', '.'));
  return Number.isNaN(num) ? undefined : num;
}

/**
 * A local calendar date, or undefined when the parts name no real day (31 Feb
 * would otherwise roll over into March, possibly into another tax year).
 */
export function calendarDate(args: {
  year: number;
  /** 1-12 */
  month: number;
  day: number;
}): Date | undefined {
  const { year, month, day } = args;
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
    ? date
    : undefined;
}

const DATE_TIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})(?:(?:,\s*|\s+)(\d{2}):(\d{2}):(\d{2}))?$/;

/**
 * Parse a date/time string IN IBKR ACTIVITY STATEMENT FORMAT. Supports three
 * known IBKR variants:
 *
 * 1. "yyyy-MM-dd, HH:mm:ss" (quoted datetime with comma)
 * 2. "yyyy-MM-dd HH:mm:ss" (space separator)
 * 3. "yyyy-MM-dd" (date-only)
 *
 * Returns undefined on failure, also for a day or time that does not exist.
 *
 * This helper is IBKR-specific. New brokers using different formats (e.g.
 * "dd.MM.yyyy") must provide their own parser.
 */
export function parseDateTime(args: { value: string }): Date | undefined {
  const match = DATE_TIME_RE.exec(args.value.trim());
  if (!match) return undefined;
  const [year, month, day, hour, min, sec] = match
    .slice(1)
    .map((part) => Number(part || 0));
  const date = calendarDate({ year, month, day });
  if (!date || hour > 23 || min > 59 || sec > 59) return undefined;
  // The time is not compared after this: a US trade time can fall into the hour
  // the user's own time zone skips in spring.
  date.setHours(hour, min, sec);
  return date;
}
