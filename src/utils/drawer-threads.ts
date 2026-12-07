/**
 * Drawer task-tree helpers: title search and date sections. Pure, so the
 * drawer can refilter on every keystroke and the day boundaries are tested
 * with an injected clock.
 */

export type ThreadSection = 'pinned' | 'today' | 'yesterday' | 'previous7Days' | 'earlier';

/** Display order of the sections; empty ones are left out. */
export const THREAD_SECTION_ORDER: readonly ThreadSection[] = [
  'pinned',
  'today',
  'yesterday',
  'previous7Days',
  'earlier',
];

const DAY_MS = 86_400_000;

function startOfLocalDay(ms: number): number {
  const day = new Date(ms);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}

/**
 * Date section of a conversation last active at `at` (epoch ms), counted in
 * local calendar days before `now`. Unknown times fall to Earlier; a time
 * past `now` (clock skew) counts as Today.
 */
export function threadSection(at: number | null, now: number): Exclude<ThreadSection, 'pinned'> {
  if (at === null || !Number.isFinite(at) || at <= 0) {
    return 'earlier';
  }
  // Rounded so a 23 or 25 hour day across a DST change still counts as one.
  const days = Math.round((startOfLocalDay(now) - startOfLocalDay(at)) / DAY_MS);
  if (days <= 0) {
    return 'today';
  }
  if (days === 1) {
    return 'yesterday';
  }
  if (days <= 7) {
    return 'previous7Days';
  }
  return 'earlier';
}

/** Epoch ms of a server timestamp, or null when missing or unparsable. */
export function parseThreadTime(value: string | null | undefined): number | null {
  if (!value) {
    return null;
  }
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

interface SectionableThread {
  pinned: boolean;
  /** Epoch ms of the last activity, null when unknown. */
  lastActive: number | null;
}

/**
 * Splits a thread list into date sections in display order. Pinned threads
 * form their own section whatever their date; order inside a section is the
 * input order (the server already returns most recent first).
 */
export function sectionThreads<T extends SectionableThread>(
  items: readonly T[],
  now: number,
): { section: ThreadSection; items: T[] }[] {
  const buckets = new Map<ThreadSection, T[]>();
  for (const item of items) {
    const section = item.pinned ? 'pinned' : threadSection(item.lastActive, now);
    const bucket = buckets.get(section);
    if (bucket) {
      bucket.push(item);
    } else {
      buckets.set(section, [item]);
    }
  }
  return THREAD_SECTION_ORDER.flatMap(section => {
    const bucket = buckets.get(section);
    return bucket ? [{ section, items: bucket }] : [];
  });
}

interface SearchableGroup<T> {
  name: string;
  items: T[];
}

/**
 * Filters expert groups by a free-text query. A group whose name matches
 * keeps all its threads; otherwise only threads whose title matches stay,
 * and groups left empty drop out. Untitled threads are matched by
 * `untitled` — the label the drawer shows for them. An empty query returns
 * the groups untouched.
 */
export function filterThreadGroups<T extends { title: string }, G extends SearchableGroup<T>>(
  groups: readonly G[],
  query: string,
  untitled: string,
): G[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) {
    return [...groups];
  }
  const matches = (text: string) => text.toLocaleLowerCase().includes(needle);
  return groups.flatMap(group => {
    if (matches(group.name)) {
      return [group];
    }
    const items = group.items.filter(item => matches(item.title || untitled));
    return items.length > 0 ? [{ ...group, items }] : [];
  });
}
