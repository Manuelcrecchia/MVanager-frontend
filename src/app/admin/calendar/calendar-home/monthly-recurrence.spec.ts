import { CalendarHomeComponent } from './calendar-home.component';

describe('Monthly calendar recurrence', () => {
  function component() {
    return new CalendarHomeComponent({} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any);
  }
  function event(rule: string, start = new Date(2026, 10, 1, 10)) {
    return { id: 1, title: 'Collaudo', categories: 'work', start, end: new Date(start.getTime() + 3600000), recurrenceRule: rule, recurrenceException: [] } as any;
  }
  function dates(rule: string, start?: Date) {
    return component().expandRule(event(rule, start), new Date(2026, 10, 1), new Date(2027, 5, 30, 23, 59)).map(item => `${item.start.getFullYear()}-${String(item.start.getMonth() + 1).padStart(2, '0')}-${String(item.start.getDate()).padStart(2, '0')} ${item.start.getHours()}`);
  }
  it('generates every two months on the 25th, preserving local time across DST', () => {
    expect(dates('FREQ=MONTHLY;INTERVAL=2;BYMONTHDAY=25')).toEqual(['2026-11-25 10', '2027-01-25 10', '2027-03-25 10', '2027-05-25 10']);
  });
  it('expands first, second, third, fourth and last Thursday', () => {
    const expected: Record<string, number[]> = { '1': [4, 1, 3], '2': [11, 8, 10], '3': [18, 15, 17], '4': [25, 22, 24], '-1': [25, 29, 24] };
    for (const ordinal of Object.keys(expected)) {
      const results = component().expandRule(event(`FREQ=MONTHLY;INTERVAL=2;BYDAY=${ordinal}TH`, new Date(2027, 1, 1, 10)), new Date(2027, 1, 1), new Date(2027, 5, 30, 23, 59));
      expect(results.map(item => item.start.getDate())).withContext(ordinal).toEqual(expected[ordinal]);
      expect(results.every(item => item.start.getDay() === 4 && item.start.getHours() === 10)).toBeTrue();
    }
  });
  it('skips missing dates and never generates before the start date', () => {
    expect(dates('FREQ=MONTHLY;INTERVAL=2;BYMONTHDAY=25', new Date(2026, 10, 30, 10))).toEqual(['2027-01-25 10', '2027-03-25 10', '2027-05-25 10']);
    expect(dates('FREQ=MONTHLY;BYMONTHDAY=31', new Date(2027, 0, 1, 10))).toEqual(['2027-01-31 10', '2027-03-31 10', '2027-05-31 10']);
    expect(dates('FREQ=MONTHLY;BYMONTHDAY=-1;COUNT=3', new Date(2027, 0, 1, 10))).toEqual(['2027-01-31 10', '2027-02-28 10', '2027-03-31 10']);
  });
  it('counts excluded occurrences and respects the inclusive end date', () => {
    const cmp = component(), series = event('FREQ=MONTHLY;INTERVAL=2;BYDAY=1TH;COUNT=3');
    series.recurrenceException = [cmp.toICSDate(new Date(2027, 0, 7, 10))];
    expect(cmp.expandRule(series, new Date(2026, 10, 1), new Date(2027, 5, 30)).map(item => item.start.getMonth())).toEqual([10, 2]);
    expect(dates('FREQ=MONTHLY;INTERVAL=2;BYDAY=1TH;UNTIL=20270107')).toEqual(['2026-11-05 10', '2027-01-07 10']);
  });
  it('builds and restores both selectors independently of the starting day', () => {
    const cmp = component(); cmp.popupStartDate = '2026-11-01T10:00'; cmp.restoreMonthlyRecurrence();
    cmp.recurrenceEnabled = true; cmp.recurrenceFreq = 'MONTHLY'; cmp.recurrenceInterval = 2; cmp.recurrenceEndType = 'never';
    cmp.recurrenceMonthDay = 25;
    expect(cmp.buildRRule()).toBe('FREQ=MONTHLY;INTERVAL=2;BYMONTHDAY=25');
    for (const ordinal of [1, 2, 3, 4, -1]) {
      const rule = `FREQ=MONTHLY;INTERVAL=2;BYDAY=${ordinal}TH`;
      cmp.restoreMonthlyRecurrence(cmp.parseRRule(rule));
      expect(cmp.recurrenceMonthlyMode).toBe('weekday'); expect(cmp.recurrenceMonthOrdinal).toBe(ordinal); expect(cmp.recurrenceMonthWeekday).toBe('TH'); expect(cmp.buildRRule()).toBe(rule);
    }
  });
  it('preserves older implicit and multi-day rules until their monthly selector is changed', () => {
    const cmp = component(); cmp.popupStartDate = '2026-11-25T10:00'; cmp.recurrenceEnabled = true; cmp.recurrenceFreq = 'MONTHLY'; cmp.recurrenceEndType = 'never';
    for (const rule of ['FREQ=MONTHLY', 'FREQ=MONTHLY;BYDAY=1TH,-1TH', 'FREQ=MONTHLY;BYMONTHDAY=1,25']) {
      cmp.restoreMonthlyRecurrence(cmp.parseRRule(rule)); expect(cmp.buildRRule()).toBe(rule);
    }
    expect(cmp.monthlyHasMultipleDays).toBeTrue();
    cmp.recurrenceMonthlyEdited = true; cmp.recurrenceMonthDay = 10;
    expect(cmp.buildRRule()).toBe('FREQ=MONTHLY;BYMONTHDAY=10'); expect(cmp.monthlyHasMultipleDays).toBeFalse();
  });
  it('blocks invalid repetition intervals before sending a save', () => {
    const cmp = component(); const showError = jasmine.createSpy('showError'); (cmp as any).popupService = { showError };
    cmp.popupTitle = 'Collaudo'; cmp.popupStartDate = '2026-11-01T10:00'; cmp.popupEndDate = '2026-11-01T11:00'; cmp.popupCategory = 'work'; cmp.recurrenceEnabled = true; cmp.recurrenceInterval = 0;
    cmp.saveEvent(); expect(showError).toHaveBeenCalled();
    cmp.recurrenceInterval = 2; expect(cmp.recurrenceValidationError()).toBe('');
  });
  it('never skips February when navigating from the end of a month, including the date picker', () => {
    const cmp = component(); spyOn(cmp, 'buildGrid'); cmp.currentView = 'month';
    cmp.currentDate = new Date(2027, 0, 31, 10); cmp.next();
    expect(cmp.currentDate.getMonth()).toBe(1); expect(cmp.currentDate.getDate()).toBe(28);
    cmp.currentDate = new Date(2028, 2, 31, 10); cmp.prev();
    expect(cmp.currentDate.getMonth()).toBe(1); expect(cmp.currentDate.getDate()).toBe(29);
    cmp.miniCalDate = new Date(2027, 0, 31); cmp.miniNext(); expect(cmp.miniCalDate.getMonth()).toBe(1);
    cmp.miniCalDate = new Date(2027, 2, 31); cmp.miniPrev(); expect(cmp.miniCalDate.getMonth()).toBe(1);
  });
});
