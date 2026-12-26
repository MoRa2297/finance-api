import { Frequency } from '@prisma/client';

interface IStep {
  unit: 'day' | 'month';
  count: number;
}

interface IDueDatesOptions {
  frequency: Frequency;
  startDate: Date;
  lastGeneratedDate: Date | null;
  today: Date;
}

const STEP_BY_FREQUENCY: Record<Frequency, IStep> = {
  DAILY: { unit: 'day', count: 1 },
  WEEKLY: { unit: 'day', count: 7 },
  BIWEEKLY: { unit: 'day', count: 14 },
  MONTHLY: { unit: 'month', count: 1 },
  BIMONTHLY: { unit: 'month', count: 2 },
  QUARTERLY: { unit: 'month', count: 3 },
  SEMIANNUAL: { unit: 'month', count: 6 },
  YEARLY: { unit: 'month', count: 12 },
};

// Counts from the start date, so a rule of the 31st returns to the 31st after February.
const getOccurrence = (
  startDate: Date,
  frequency: Frequency,
  index: number,
): Date => {
  const { unit, count } = STEP_BY_FREQUENCY[frequency];
  const year = startDate.getUTCFullYear();
  const month = startDate.getUTCMonth();
  const day = startDate.getUTCDate();

  if (unit === 'day') {
    return new Date(Date.UTC(year, month, day + count * index));
  }

  const targetMonth = month + count * index;
  const lastDayOfMonth = new Date(
    Date.UTC(year, targetMonth + 1, 0),
  ).getUTCDate();
  return new Date(Date.UTC(year, targetMonth, Math.min(day, lastDayOfMonth)));
};

// The calendar day of the server, written like the date columns: midnight UTC.
export const getToday = (): Date => {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
};

// The end date is the last active day.
export const hasRuleEnded = (endDate: Date | null, today: Date): boolean =>
  endDate !== null && endDate < today;

// Occurrences up to this date are never created, so a changed rule starts from today.
export const getLastSkippedDate = (lastGeneratedDate: Date | null): Date => {
  const yesterday = getToday();
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);

  return lastGeneratedDate && lastGeneratedDate > yesterday
    ? lastGeneratedDate
    : yesterday;
};

export const getDueDates = ({
  frequency,
  startDate,
  lastGeneratedDate,
  today,
}: IDueDatesOptions): Date[] => {
  const dueDates: Date[] = [];
  let index = 0;
  let occurrence = getOccurrence(startDate, frequency, index);

  while (occurrence <= today) {
    if (!lastGeneratedDate || occurrence > lastGeneratedDate) {
      dueDates.push(occurrence);
    }
    index += 1;
    occurrence = getOccurrence(startDate, frequency, index);
  }

  return dueDates;
};
