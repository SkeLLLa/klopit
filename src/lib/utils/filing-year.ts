export interface FilingYear {
  /** Tax year of the next PIT-38 to file. */
  year: number;
  /** Last day to file it, as DD.MM.YYYY. */
  deadline: string;
}

const pad = (n: number): string => String(n).padStart(2, '0');

/**
 * Last filing day in `calendarYear`: 30 April (art. 45 ust. 1 ustawy o PIT). A
 * deadline on a Saturday or a public holiday moves to the next working day
 * (art. 12 § 5 Ordynacji podatkowej). 1 May is a public holiday, so both a
 * Saturday and a Sunday 30 April move to 2 May.
 */
function getDeadlineDay(calendarYear: number): { day: number; month: number } {
  const weekday = new Date(calendarYear, 3, 30).getDay();
  return weekday === 0 || weekday === 6
    ? { day: 2, month: 5 }
    : { day: 30, month: 4 };
}

/**
 * Tax year whose PIT-38 is due next: the previous year up to and including the
 * deadline, the current year after it. `today` is read as a calendar day in
 * Poland, whatever the time zone of the browser or build machine.
 */
export function getFilingYear(args: { today: Date }): FilingYear {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Warsaw',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(args.today);
  const read = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value);

  const currentYear = read('year');
  const { day, month } = getDeadlineDay(currentYear);
  const isPastDeadline = read('month') * 100 + read('day') > month * 100 + day;

  const year = isPastDeadline ? currentYear : currentYear - 1;
  const due = getDeadlineDay(year + 1);
  return {
    year,
    deadline: `${pad(due.day)}.${pad(due.month)}.${String(year + 1)}`,
  };
}
