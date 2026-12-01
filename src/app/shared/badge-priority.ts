export type BadgePriority = 'low' | 'medium' | 'high';
export interface BadgeSource { category: string; count: number; }
export const BADGE_LABELS: Record<BadgePriority, string> = { low: 'Bassa', medium: 'Media', high: 'Alta' };
export function highestBadgePriority(sources: BadgeSource[], priorities: Record<string, BadgePriority>): BadgePriority {
  const ranks = { low: 0, medium: 1, high: 2 };
  let result: BadgePriority = 'low';
  for (const source of sources) {
    if (!Number.isFinite(source.count) || source.count <= 0) continue;
    const value = priorities[source.category];
    const priority = value === 'low' || value === 'medium' ? value : 'high';
    if (ranks[priority] > ranks[result]) result = priority;
  }
  return result;
}
