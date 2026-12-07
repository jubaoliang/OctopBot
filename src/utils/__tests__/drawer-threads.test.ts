import {
  filterThreadGroups,
  parseThreadTime,
  sectionThreads,
  threadSection,
} from '../drawer-threads';

/** Local wall-clock time, so day boundaries hold in any test time zone. */
const local = (y: number, m: number, d: number, h = 0, min = 0, s = 0, ms = 0) =>
  new Date(y, m - 1, d, h, min, s, ms).getTime();

// Mid-morning on a Tuesday.
const NOW = local(2026, 12, 8, 10, 30);

describe('threadSection', () => {
  it('puts anything since local midnight in Today', () => {
    expect(threadSection(local(2026, 12, 8, 0, 0, 0, 0), NOW)).toBe('today');
    expect(threadSection(NOW, NOW)).toBe('today');
  });

  it('switches to Yesterday one millisecond before midnight', () => {
    expect(threadSection(local(2026, 12, 7, 23, 59, 59, 999), NOW)).toBe('yesterday');
    expect(threadSection(local(2026, 12, 7, 0, 0), NOW)).toBe('yesterday');
  });

  it('counts calendar days, not 24-hour spans', () => {
    // Five minutes after midnight, a message from five minutes before it is
    // already yesterday even though less than a day has passed.
    const justAfterMidnight = local(2026, 12, 8, 0, 5);
    expect(threadSection(local(2026, 12, 7, 23, 55), justAfterMidnight)).toBe('yesterday');
  });

  it('covers two to seven days back with Previous 7 days', () => {
    expect(threadSection(local(2026, 12, 6, 23, 59), NOW)).toBe('previous7Days');
    expect(threadSection(local(2026, 12, 1, 0, 0), NOW)).toBe('previous7Days');
    expect(threadSection(local(2026, 11, 30, 23, 59, 59, 999), NOW)).toBe('earlier');
  });

  it('crosses month and year boundaries', () => {
    const newYear = local(2027, 1, 1, 9);
    expect(threadSection(local(2026, 12, 31, 22), newYear)).toBe('yesterday');
    expect(threadSection(local(2026, 12, 26, 12), newYear)).toBe('previous7Days');
    expect(threadSection(local(2026, 12, 24, 12), newYear)).toBe('earlier');
  });

  it('treats unknown times as Earlier and future times as Today', () => {
    expect(threadSection(null, NOW)).toBe('earlier');
    expect(threadSection(0, NOW)).toBe('earlier');
    expect(threadSection(Number.NaN, NOW)).toBe('earlier');
    expect(threadSection(local(2026, 12, 9, 8), NOW)).toBe('today');
  });
});

describe('parseThreadTime', () => {
  it('parses ISO timestamps and rejects missing or bad ones', () => {
    expect(parseThreadTime('2026-12-08T02:30:00Z')).toBe(Date.UTC(2026, 11, 8, 2, 30));
    expect(parseThreadTime(null)).toBeNull();
    expect(parseThreadTime(undefined)).toBeNull();
    expect(parseThreadTime('')).toBeNull();
    expect(parseThreadTime('not a date')).toBeNull();
  });
});

describe('sectionThreads', () => {
  const thread = (id: string, lastActive: number | null, pinned = false) => ({
    id,
    lastActive,
    pinned,
  });

  it('groups in display order, keeps input order and drops empty sections', () => {
    const items = [
      thread('pinned-old', local(2026, 10, 1), true),
      thread('today-a', local(2026, 12, 8, 9)),
      thread('today-b', local(2026, 12, 8, 1)),
      thread('old', local(2026, 11, 1)),
      thread('yesterday', local(2026, 12, 7, 18)),
      thread('unknown', null),
    ];
    expect(
      sectionThreads(items, NOW).map(({ section, items: rows }) => [section, rows.map(r => r.id)]),
    ).toEqual([
      ['pinned', ['pinned-old']],
      ['today', ['today-a', 'today-b']],
      ['yesterday', ['yesterday']],
      ['earlier', ['old', 'unknown']],
    ]);
  });

  it('returns no sections for an empty list', () => {
    expect(sectionThreads([], NOW)).toEqual([]);
  });
});

describe('filterThreadGroups', () => {
  const groups = [
    {
      name: 'Ops Bot',
      items: [{ title: 'Disk usage report' }, { title: '' }, { title: '周报草稿' }],
    },
    { name: 'Writer', items: [{ title: 'Weekly REPORT outline' }, { title: 'Poem' }] },
  ];

  it('returns every group for a blank query', () => {
    expect(filterThreadGroups(groups, '  ', 'New chat')).toEqual(groups);
  });

  it('matches thread titles case-insensitively and drops empty groups', () => {
    expect(filterThreadGroups(groups, 'report', 'New chat')).toEqual([
      { name: 'Ops Bot', items: [{ title: 'Disk usage report' }] },
      { name: 'Writer', items: [{ title: 'Weekly REPORT outline' }] },
    ]);
    expect(filterThreadGroups(groups, '周报', 'New chat')).toEqual([
      { name: 'Ops Bot', items: [{ title: '周报草稿' }] },
    ]);
    expect(filterThreadGroups(groups, 'nothing like this', 'New chat')).toEqual([]);
  });

  it('keeps all threads of a group whose expert name matches', () => {
    expect(filterThreadGroups(groups, ' ops ', 'New chat')).toEqual([groups[0]]);
  });

  it('matches untitled threads by the label shown for them', () => {
    expect(filterThreadGroups(groups, 'new chat', 'New chat')).toEqual([
      { name: 'Ops Bot', items: [{ title: '' }] },
    ]);
  });
});
