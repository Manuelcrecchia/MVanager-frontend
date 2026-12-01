import { highestBadgePriority } from './badge-priority';

describe('Importanza dei badge', () => {
  it('parte da alta per categorie nuove o non configurate', () => {
    expect(highestBadgePriority([{ category: 'NOTES', count: 1 }], {})).toBe('high');
  });
  it('mostra verde per sole note basse e rosso anche per un solo ticket alto', () => {
    const sources = [{ category: 'NOTES', count: 100 }, { category: 'CUSTOMER_TICKETS', count: 0 }];
    const preferences = { NOTES: 'low', CUSTOMER_TICKETS: 'high' } as const;
    expect(highestBadgePriority(sources, preferences)).toBe('low');
    sources[1].count = 1;
    expect(highestBadgePriority(sources, preferences)).toBe('high');
  });
  it('mostra giallo per un gruppo con bassa e media e ignora categorie senza avvisi', () => {
    expect(highestBadgePriority([{ category: 'NOTES', count: 9 }, { category: 'DEADLINES', count: 1 }, { category: 'TICKETS', count: 0 }], { NOTES: 'low', DEADLINES: 'medium', TICKETS: 'high' })).toBe('medium');
  });
});
