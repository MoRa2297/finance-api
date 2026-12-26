import { Frequency } from '@prisma/client';
import { getDueDates, hasRuleEnded } from './recurring-dates';

const toDays = (dates: Date[]) =>
  dates.map((date) => date.toISOString().slice(0, 10));

describe('getDueDates', () => {
  it('gives nothing between two occurrences of a monthly rule', () => {
    const dueDates = getDueDates({
      frequency: Frequency.MONTHLY,
      startDate: new Date('2026-01-01'),
      lastGeneratedDate: new Date('2026-01-01'),
      today: new Date('2026-01-31'),
    });

    expect(dueDates).toEqual([]);
  });

  it('gives the next occurrence on its day', () => {
    const dueDates = getDueDates({
      frequency: Frequency.MONTHLY,
      startDate: new Date('2026-01-01'),
      lastGeneratedDate: new Date('2026-01-01'),
      today: new Date('2026-02-01'),
    });

    expect(toDays(dueDates)).toEqual(['2026-02-01']);
  });

  it('gives each occurrence missed since the last one', () => {
    const dueDates = getDueDates({
      frequency: Frequency.WEEKLY,
      startDate: new Date('2026-01-05'),
      lastGeneratedDate: new Date('2026-01-05'),
      today: new Date('2026-01-20'),
    });

    expect(toDays(dueDates)).toEqual(['2026-01-12', '2026-01-19']);
  });

  it('starts from the start date when nothing was generated', () => {
    const dueDates = getDueDates({
      frequency: Frequency.DAILY,
      startDate: new Date('2026-01-01'),
      lastGeneratedDate: null,
      today: new Date('2026-01-02'),
    });

    expect(toDays(dueDates)).toEqual(['2026-01-01', '2026-01-02']);
  });

  it('uses the last day of a short month, then returns to the first day chosen', () => {
    const dueDates = getDueDates({
      frequency: Frequency.MONTHLY,
      startDate: new Date('2026-01-31'),
      lastGeneratedDate: null,
      today: new Date('2026-03-31'),
    });

    expect(toDays(dueDates)).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
    ]);
  });
});

describe('hasRuleEnded', () => {
  const today = new Date('2026-06-15');

  it('keeps a rule active on its last day', () => {
    expect(hasRuleEnded(new Date('2026-06-15'), today)).toBe(false);
  });

  it('ends a rule on the day after its last day', () => {
    expect(hasRuleEnded(new Date('2026-06-14'), today)).toBe(true);
  });
});
