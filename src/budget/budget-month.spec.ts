import { getCurrentMonth, getMonthRange } from './budget-month';

describe('getMonthRange', () => {
  it.each([
    ['2026-03', '2026-03-01', '2026-03-31'],
    ['2026-12', '2026-12-01', '2026-12-31'],
    ['2028-02', '2028-02-01', '2028-02-29'],
    ['0050-02', '0050-02-01', '0050-02-28'],
  ])('goes from the first to the last day of %s', (month, first, last) => {
    expect(getMonthRange(month)).toEqual({
      firstDay: new Date(first),
      lastDay: new Date(last),
    });
  });
});

describe('getCurrentMonth', () => {
  afterEach(() => jest.useRealTimers());

  it.each([
    ['the first minute', new Date(2026, 2, 1, 0, 1)],
    ['the last minute', new Date(2026, 2, 31, 23, 59)],
  ])('is the month of the server calendar in %s of it', (_moment, now) => {
    jest.useFakeTimers().setSystemTime(now);

    expect(getCurrentMonth()).toBe('2026-03');
  });
});
