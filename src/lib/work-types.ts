/** Trail work types and formatting. Pure, so it can be unit-tested with plain Node (`npm test`). */

/** Must match the check constraint on maintenance_logs.work_types. */
export type WorkType = 'brushing' | 'blowdown' | 'tread' | 'drainage' | 'signage' | 'bridge' | 'litter' | 'other';

/** `label` for buttons; `phrase` for sentences like "Cleared blowdown, brushing". */
export const WORK_TYPES: { key: WorkType; label: string; phrase: string }[] = [
  { key: 'blowdown', label: 'Cleared blowdown', phrase: 'cleared blowdown' },
  { key: 'brushing', label: 'Brushing', phrase: 'brushing' },
  { key: 'tread', label: 'Tread repair', phrase: 'tread repair' },
  { key: 'drainage', label: 'Drainage', phrase: 'drainage' },
  { key: 'signage', label: 'Signs', phrase: 'signs' },
  { key: 'bridge', label: 'Bridge', phrase: 'bridge work' },
  { key: 'litter', label: 'Litter pickup', phrase: 'litter pickup' },
  { key: 'other', label: 'Other', phrase: 'other work' },
];

const PHRASE = new Map(WORK_TYPES.map((w) => [w.key as string, w.phrase]));

/** "Cleared blowdown, brushing" (or "Trail work" if none were ticked). */
export function describeWork(types: string[]): string {
  const text = types.map((t) => PHRASE.get(t) ?? t).join(', ');
  return text ? text[0].toUpperCase() + text.slice(1) : 'Trail work';
}

/** Reads a typed hours value ("2", "1.5", "1,5"); null if blank, NaN if not a sensible number. */
export function parseHours(text: string): number | null {
  const trimmed = text.trim().replace(',', '.');
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0 && n < 10000 ? Math.round(n * 100) / 100 : NaN;
}
