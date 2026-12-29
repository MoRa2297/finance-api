import { getToday } from '@common/dates/today';

interface IDateRange {
  firstDay: Date;
  lastDay: Date;
}

export const getCurrentMonth = (): string =>
  getToday().toISOString().slice(0, 'YYYY-MM'.length);

export const getMonthRange = (month: string): IDateRange => {
  const firstDay = new Date(`${month}-01`);
  const lastDay = new Date(firstDay);
  lastDay.setUTCMonth(firstDay.getUTCMonth() + 1, 0);

  return { firstDay, lastDay };
};
