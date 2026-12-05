const test = require('node:test');
const assert = require('node:assert/strict');
const {
  localDay,
  addCalendarDays,
  calendarDaysBetween,
  tzOffsetString,
  streakCopy,
  formatJournalExport,
  JOURNEY_MOODS,
} = require('../src/lib/journey-kit.ts');

test('formatJournalExport sorts by day and never locks the content in', () => {
  const text = formatJournalExport(
    [
      { day: '2026-12-04', prompt: 'Take it to heart', body: '  Today I noticed grace.  ' },
      { day: '2026-12-02', prompt: '', body: '' },
    ],
    'en',
    '2026-12-04T09:00:00Z',
  );
  const order = text.indexOf('— 2026-12-02 —');
  assert.ok(order < text.indexOf('— 2026-12-04 —'), 'entries are chronological');
  assert.match(text, /Your journal — Beacon of Hope/);
  assert.match(text, /2026-12-04T09:00:00Z/, 'export stamp is included');
  assert.match(text, /\(empty\)/, 'an empty entry is marked, not dropped');
  assert.match(text, /Today I noticed grace\./, 'body text survives trimmed');
  assert.ok(!text.includes('undefined'), 'no undefined leakage');
});

test('formatJournalExport has a Swahili variant', () => {
  const text = formatJournalExport([{ day: '2026-12-04', body: 'Amani' }], 'sw', '2026-12-04T09:00:00Z');
  assert.match(text, /Daftari yako — Beacon of Hope/);
  assert.match(text, /Amani/);
});

test('localDay renders the device-local ISO calendar day', () => {
  // Fixed instants: asserted against the local zone they run in.
  const noonUtc = new Date('2026-12-04T12:00:00Z');
  assert.match(localDay(noonUtc), /^\d{4}-\d{2}-\d{2}$/);
  const lateNight = new Date('2026-12-04T23:59:00Z');
  assert.equal(localDay(lateNight), new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(lateNight));
});

test('tzOffsetString matches the device offset shape', () => {
  const value = tzOffsetString(new Date());
  assert.match(value, /^(Z|[+-]\d{2}:\d{2})$/);
  const minutes = -new Date().getTimezoneOffset();
  if (minutes === 0) assert.equal(value, 'Z');
  if (minutes === 180) assert.equal(value, '+03:00');
});

test('addCalendarDays and calendarDaysBetween stay stable across month ends', () => {
  assert.equal(addCalendarDays('2026-12-01', -1), '2026-11-30');
  assert.equal(addCalendarDays('2027-01-01', -1), '2026-12-31');
  assert.equal(calendarDaysBetween('2026-11-04', '2026-12-04'), 30);
  assert.equal(calendarDaysBetween('2026-12-04', '2026-12-04'), 0);
  assert.equal(calendarDaysBetween('2026-12-04', '2026-12-03'), -1);
});

test('the eight moods match the server-validated set, warm-first for display', () => {
  // Server contract (src/journey.js MOODS) validates membership, not order.
  assert.deepEqual(
    [...JOURNEY_MOODS.map((m) => m.id)].sort(),
    ['anxious', 'discouraged', 'grateful', 'hopeful', 'joyful', 'numb', 'peaceful', 'weary'].sort(),
  );
  // Display order groups the lighter moods first (UX choice, documented here).
  assert.deepEqual(
    JOURNEY_MOODS.map((m) => m.id),
    ['grateful', 'peaceful', 'hopeful', 'joyful', 'weary', 'anxious', 'discouraged', 'numb'],
  );
  for (const mood of JOURNEY_MOODS) {
    assert.ok(mood.en && mood.sw && mood.icon, `mood ${mood.id} is fully labelled`);
  }
});

// Presentation mapping — the copy contract of the journey card.
test('completed today: continued streak grows quietly', () => {
  const copy = streakCopy(
    { state: 'continued', currentStreak: 3, longestStreak: 12, graceDaysTotal: 2, graceRemaining: 1, lastCompletedDate: '2026-12-04' },
    true,
    'en',
  );
  assert.equal(copy.headline, 'Day 3');
  assert.match(copy.detail, /streak is growing/);
});

test('completed today: first day has its own welcome', () => {
  const copy = streakCopy(
    { state: 'continued', currentStreak: 1, longestStreak: 1, graceDaysTotal: 2, graceRemaining: 2, lastCompletedDate: '2026-12-04' },
    true,
    'en',
  );
  assert.equal(copy.headline, 'Day 1');
  assert.match(copy.detail, /first day is complete/);
});

test('grace applied: warm, silent about mechanics, never shaming', () => {
  const en = streakCopy(
    { state: 'grace_applied', currentStreak: 3, longestStreak: 12, graceDaysTotal: 2, graceRemaining: 1, lastCompletedDate: '2026-12-04' },
    true,
    'en',
  );
  assert.equal(en.headline, 'Day 3');
  assert.match(en.detail, /kept your place/);
  assert.ok(!/grace/i.test(en.detail + en.headline), 'grace mechanic is never named');
  const sw = streakCopy(
    { state: 'grace_applied', currentStreak: 3, longestStreak: 12, graceDaysTotal: 2, graceRemaining: 1, lastCompletedDate: '2026-12-04' },
    true,
    'sw',
  );
  assert.equal(sw.headline, 'Siku 3');
});

test('day pending: the run is alive and waiting', () => {
  const copy = streakCopy(
    { state: 'continued', currentStreak: 3, longestStreak: 12, graceDaysTotal: 2, graceRemaining: 2, lastCompletedDate: '2026-12-03' },
    false,
    'en',
  );
  assert.equal(copy.headline, 'Day 3 awaits');
  assert.match(copy.detail, /keep it going/);
});

test('fresh start: invited, never scolded', () => {
  const copy = streakCopy(
    { state: 'fresh_start', currentStreak: 0, longestStreak: 12, graceDaysTotal: 2, graceRemaining: 2, lastCompletedDate: '2026-12-02' },
    false,
    'en',
  );
  assert.equal(copy.headline, 'Begin your streak today');
  assert.ok(!/miss|fail|broke|lost/i.test(copy.detail), 'no shame language');
});

test('every copy string exists in both languages', () => {
  const states = [
    { state: 'continued', currentStreak: 5, longestStreak: 5, graceDaysTotal: 2, graceRemaining: 2, lastCompletedDate: '2026-12-04' },
    { state: 'grace_applied', currentStreak: 5, longestStreak: 5, graceDaysTotal: 2, graceRemaining: 1, lastCompletedDate: '2026-12-04' },
    { state: 'fresh_start', currentStreak: 0, longestStreak: 5, graceDaysTotal: 2, graceRemaining: 2, lastCompletedDate: '2026-12-02' },
  ];
  for (const info of states)
    for (const completed of [true, false])
      for (const language of ['en', 'sw']) {
        const copy = streakCopy(info, completed, language);
        assert.ok(copy.headline.length > 0 && copy.detail.length > 0);
      }
});

/* ====== mood patterns: the shape of a heart, never a diagnosis ====== */

const {
  mergeMoodDays,
  moodPattern,
  moodPatternCopy,
  moodColorToken,
  moodLabel,
  moodCalendar,
  weekSquares,
  weeklyInsight,
  moodTone,
  MOOD_TONE_COLORS,
  MOOD_ENCOURAGEMENTS,
  moodEncouragement,
  streakMilestone,
  STREAK_MILESTONES,
  journeyCountCopy,
  weekRecap,
  weekStrip,
} = require('../src/lib/journey-kit.ts');

const day = (n) => `2026-12-${String(n).padStart(2, '0')}`;

test('moodPattern builds the exact window oldest to newest, across month boundaries', () => {
  const pattern = moodPattern([{ day: day(4), mood: 'grateful', updatedAt: '2026-12-04T09:00:00Z' }], day(4), 5);
  assert.equal(pattern.cells.length, 5);
  assert.equal(pattern.cells[0].day, '2026-11-30');
  assert.equal(pattern.cells[4].day, day(4));
  assert.equal(pattern.cells[4].mood, 'grateful');
  assert.equal(pattern.cells[3].mood, null);
  assert.equal(pattern.checkedIn, 1);
});

test('moodPattern keeps the newest edit when a day was checked in twice', () => {
  const pattern = moodPattern(
    [
      { day: day(2), mood: 'weary', updatedAt: '2026-12-02T08:00:00Z' },
      { day: day(2), mood: 'peaceful', updatedAt: '2026-12-02T20:00:00Z' },
    ],
    day(4),
    7,
  );
  const edited = pattern.cells.find((cell) => cell.day === day(2));
  assert.equal(edited?.mood, 'peaceful', 'the evening edit wins');
});

test('mergeMoodDays keeps the device copy on ties and takes the account when provably newer', () => {
  const local = [{ day: day(1), mood: 'grateful', updatedAt: '2026-12-01T10:00:00Z' }];
  const account = [{ day: day(1), mood: 'hopeful', updatedAt: '2026-12-01T10:00:00Z' }];
  assert.equal(mergeMoodDays([local, account])[0].mood, 'grateful', 'tie: device stays source of truth');
  const newerAccount = [{ day: day(1), mood: 'hopeful', updatedAt: '2026-12-01T11:00:00Z' }];
  assert.equal(mergeMoodDays([local, newerAccount])[0].mood, 'hopeful');
  const bad = [{ day: 'not-a-day', mood: 'joyful', updatedAt: '2026-12-02T09:00:00Z' }];
  assert.equal(mergeMoodDays([bad]).length, 0, 'malformed days never enter the pattern');
});

test('moodPattern counts sort by frequency then mood-list order; empty window is honest', () => {
  const entries = [
    { day: day(1), mood: 'anxious', updatedAt: 'x1' },
    { day: day(2), mood: 'peaceful', updatedAt: 'x2' },
    { day: day(3), mood: 'peaceful', updatedAt: 'x3' },
    { day: day(4), mood: 'anxious', updatedAt: 'x4' },
    { day: day(5), mood: 'grateful', updatedAt: 'x5' },
    { day: day(6), mood: 'peaceful', updatedAt: 'x6' },
  ];
  const pattern = moodPattern(entries, day(6), 7);
  assert.deepEqual(
    pattern.counts.map((row) => row.mood),
    ['peaceful', 'anxious', 'grateful'],
    'ties keep the documented mood order',
  );
  assert.equal(pattern.topMood, 'peaceful');
  const empty = moodPattern([], day(6), 7);
  assert.equal(empty.topMood, null);
  assert.equal(empty.checkedIn, 0);
  assert.equal(empty.counts.length, 0);
});

test('mood pattern cells carry days and moods only — never notes', () => {
  const pattern = moodPattern([{ day: day(4), mood: 'grateful', updatedAt: 'x' }], day(4), 3);
  for (const cell of pattern.cells) assert.deepEqual(Object.keys(cell).sort(), ['day', 'mood']);
  for (const row of pattern.counts) assert.deepEqual(Object.keys(row).sort(), ['count', 'mood']);
  const copy = moodPatternCopy(pattern, 'en');
  assert.ok(!JSON.stringify({ pattern, copy }).includes('updatedAt'), 'no bookkeeping fields leak');
});

test('moodPatternCopy stays warm and bilingual through its three states', () => {
  const empty = moodPatternCopy(moodPattern([], day(6), 30), 'en');
  assert.match(empty.headline, /YOUR HEART OVER TIME/);
  assert.match(empty.detail, /Check in on a few days/);
  const emptySw = moodPatternCopy(moodPattern([], day(6), 30), 'sw');
  assert.match(emptySw.headline, /MOYO WAKO KWA MUDA/);
  const one = moodPatternCopy(
    moodPattern([{ day: day(6), mood: 'weary', updatedAt: 'x' }], day(6), 30),
    'en',
  );
  assert.match(one.detail, /One check-in so far/);
  const many = moodPatternCopy(
    moodPattern(
      [
        { day: day(4), mood: 'grateful', updatedAt: 'a' },
        { day: day(5), mood: 'grateful', updatedAt: 'b' },
        { day: day(6), mood: 'peaceful', updatedAt: 'c' },
      ],
      day(6),
      30,
    ),
    'en',
  );
  assert.match(many.detail, /3 check-ins, mostly Grateful/);
  const manySw = moodPatternCopy(
    moodPattern(
      [
        { day: day(4), mood: 'grateful', updatedAt: 'a' },
        { day: day(5), mood: 'grateful', updatedAt: 'b' },
        { day: day(6), mood: 'peaceful', updatedAt: 'c' },
      ],
      day(6),
      30,
    ),
    'sw',
  );
  assert.match(manySw.detail, /Siku 3 zilizowahi kurekodiwa, haswa Shukrani/);
});

test('mood colors: the warm ones gather, the heavy ones sit quiet, labels localize', () => {
  assert.equal(moodColorToken('grateful'), 'gold');
  assert.equal(moodColorToken('joyful'), 'gold');
  assert.equal(moodColorToken('peaceful'), 'green');
  assert.equal(moodColorToken('hopeful'), 'green');
  assert.equal(moodColorToken('weary'), 'muted');
  assert.equal(moodColorToken('numb'), 'muted');
  assert.equal(moodColorToken('unknown-mood'), 'muted');
  assert.equal(moodLabel('grateful', 'en'), 'Grateful');
  assert.equal(moodLabel('grateful', 'sw'), 'Shukrani');
  assert.equal(moodLabel('mystery', 'en'), 'mystery');
});

test('moodPattern rejects malformed days and out-of-range windows', () => {
  assert.throws(() => moodPattern([], '2026-13-40', 30));
  assert.throws(() => moodPattern([], day(4), 0));
  assert.throws(() => moodPattern([], day(4), 91));
  assert.doesNotThrow(() => moodPattern([{ day: 'bad', mood: 'x', updatedAt: '' }], day(4), 7));
});

// --- The mood calendar: one visual for streak + history ---

test('moodCalendar builds month grids, marks grace, dims the outside and the future', () => {
  const entries = [
    { day: '2026-12-04', mood: 'grateful', updatedAt: '2026-12-04T19:00:00' },
    { day: '2026-12-05', mood: 'peaceful', updatedAt: '2026-12-05T07:30:00' },
    { day: '2026-10-10', mood: 'joyful', updatedAt: '2026-10-10T12:00:00' },
  ];
  const pages = moodCalendar(entries, ['2026-12-03'], '2026-12-05', 4, 'en');
  assert.equal(pages.length, 4);
  assert.deepEqual(
    pages.map((month) => month.key),
    ['2026-09', '2026-10', '2026-11', '2026-12'],
    'pages run oldest to newest',
  );
  const december = pages[3];
  // 2026-12-01 is a Tuesday → one blank on a Monday-first grid.
  assert.equal(december.leadingBlanks, 1);
  const day4 = december.days.find((cell) => cell.day === '2026-12-04');
  assert.equal(day4.mood, 'grateful');
  const day3 = december.days.find((cell) => cell.day === '2026-12-03');
  assert.equal(day3.grace, true, 'the gap grace kept alive is marked');
  const day6 = december.days.find((cell) => cell.day === '2026-12-06');
  assert.equal(day6.future, true, 'the rest of the current month renders dim');
  const october = pages[1];
  assert.equal(october.days.find((cell) => cell.day === '2026-10-10').mood, 'joyful');
  assert.equal(
    october.days.find((cell) => cell.day === '2026-09-30'),
    undefined,
    'no ghost days outside the month',
  );
  const september = pages[0];
  // The 90-day window starts 2026-09-07 (asOf − 89): earlier days stay on the
  // grid for a clean month shape but render dim.
  assert.equal(september.days.find((cell) => cell.day === '2026-09-02').outside, true);
  assert.equal(september.days.find((cell) => cell.day === '2026-09-08').outside, false);
  assert.throws(() => moodCalendar([], [], '2026-13-40', 3), 'malformed asOf is rejected');
});

test('weekSquares returns the last seven days, oldest first, with grace', () => {
  const entries = [{ day: '2026-12-03', mood: 'hopeful', updatedAt: 'x' }];
  const week = weekSquares(entries, ['2026-12-01'], '2026-12-05');
  assert.equal(week.length, 7);
  assert.deepEqual(
    week.map((cell) => cell.day),
    ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'],
  );
  assert.equal(week[0].mood, null);
  assert.equal(week[2].grace, true);
  assert.equal(week[4].mood, 'hopeful');
  assert.equal(week[6].day, '2026-12-05');
});

test('weeklyInsight: silent until a real pattern, then one honest line', () => {
  assert.equal(weeklyInsight([], 'en'), null);
  assert.equal(weeklyInsight([{ day: '2026-11-29', mood: 'peaceful', updatedAt: '' }], 'en'), null);
  // Three Sundays, calm (gold/green); two Mondays, heavy; every check-in in the
  // local evening. Local-time stamps keep the hour deterministic in any zone.
  const entries = [
    { day: '2026-11-15', mood: 'peaceful', updatedAt: '2026-11-15T21:00:00' },
    { day: '2026-11-16', mood: 'numb', updatedAt: '2026-11-16T21:30:00' },
    { day: '2026-11-22', mood: 'hopeful', updatedAt: '2026-11-22T20:45:00' },
    { day: '2026-11-23', mood: 'weary', updatedAt: '2026-11-23T21:15:00' },
    { day: '2026-11-29', mood: 'grateful', updatedAt: '2026-11-29T22:00:00' },
  ];
  assert.equal(
    weeklyInsight(entries, 'en'),
    'You check in most evenings; Sunday is your calmest day.',
  );
  const sw = weeklyInsight(entries, 'sw');
  assert.match(sw, /jioni/);
  assert.match(sw, /Jumapili/);
  // A heavy-only history says nothing about calm days.
  const heavy = entries.map((entry) => ({ ...entry, mood: 'anxious' }));
  assert.equal(weeklyInsight(heavy, 'en'), 'You check in most evenings.');
});

/* ====== the V3 sanctuary: tones, encouragements, the weekly strip ====== */

test('moodTone maps the eight moods onto three tones', () => {
  assert.equal(moodTone('grateful'), 'warm');
  assert.equal(moodTone('joyful'), 'warm');
  assert.equal(moodTone('peaceful'), 'calm');
  assert.equal(moodTone('hopeful'), 'calm');
  for (const quiet of ['weary', 'anxious', 'discouraged', 'numb'])
    assert.equal(moodTone(quiet), 'heavy');
  // Unknown ids stay quiet — never invented into warmth.
  assert.equal(moodTone('anything-else'), 'heavy');
});

test('every tone has a light fill so the calendar never shouts', () => {
  assert.deepEqual(Object.keys(MOOD_TONE_COLORS).sort(), ['calm', 'heavy', 'warm']);
  for (const fill of Object.values(MOOD_TONE_COLORS)) assert.match(fill, /^#[0-9A-F]{6}$/i);
});

test('every mood has a full encouragement library: six variants, bilingual, real references', () => {
  for (const mood of JOURNEY_MOODS) {
    const variants = MOOD_ENCOURAGEMENTS[mood.id];
    assert.ok(Array.isArray(variants) && variants.length >= 6, `${mood.id} has a rotation of encouragements`);
    for (const found of variants) {
      assert.match(found.line.en, /[.?]$/, 'the English line ends like speech');
      assert.ok(found.line.sw.trim().length > 10, `${mood.id} has a Swahili line`);
      assert.ok(Number.isInteger(found.ref.bookId) && found.ref.bookId > 0);
      assert.ok(found.ref.chapter > 0 && found.ref.verseStart > 0);
    }
  }
  // The numb encouragement still carries the line the prototype brought: Psalm 34:18.
  assert.equal(MOOD_ENCOURAGEMENTS.numb[0].ref.bookId, 19);
  assert.equal(MOOD_ENCOURAGEMENTS.numb[0].ref.chapter, 34);
  assert.equal(MOOD_ENCOURAGEMENTS.numb[0].ref.verseStart, 18);
});

test('moodEncouragement rotates through the year deterministically', () => {
  const monday = moodEncouragement('numb', '2026-01-05');
  const tuesday = moodEncouragement('numb', '2026-01-06');
  const sameMonday = moodEncouragement('numb', '2026-01-05');
  assert.equal(monday.line.en, sameMonday.line.en, 'the same day never flickers');
  assert.notEqual(monday.line.en, tuesday.line.en, 'the next day moves the thought');
  for (const mood of JOURNEY_MOODS) {
    const seen = new Set();
    for (let i = 1; i <= 366; i += 1) {
      const day = `2027-${String(Math.ceil(i / 31)).padStart(2, '0')}-${String(((i - 1) % 28) + 1).padStart(2, '0')}`;
      seen.add(moodEncouragement(mood.id, day).line.en);
    }
    assert.ok(seen.size >= 4, `${mood.id} rotates through several variants over a year`);
  }
});

test('weekStrip returns the Monday-first week holding asOf, with today and future flagged', () => {
  // 2026-12-05 is a Saturday; its week runs Mon 2026-11-30 → Sun 2026-12-06.
  const entries = [{ day: day(4), mood: 'grateful', updatedAt: '2026-12-04T20:00:00Z' }];
  const week = weekStrip(entries, ['2026-12-01'], day(5));
  assert.equal(week.length, 7);
  assert.equal(week[0].day, '2026-11-30');
  assert.equal(week[6].day, '2026-12-06');
  assert.equal(week[4].day, day(4));
  assert.equal(week[4].mood, 'grateful', 'Friday carries its mood');
  assert.equal(week[1].day, '2026-12-01');
  assert.equal(week[1].grace, true, 'Tuesday kept by grace');
  assert.equal(week[6].future, true, 'Sunday has not happened yet');
  const today = week.filter((cell) => cell.isToday);
  assert.equal(today.length, 1);
  assert.equal(today[0].day, day(5));
});

/* ====== milestones and the weekly recap: rewarded, not watched ====== */

test('streakMilestone marks reached names and the honest distance to the next', () => {
  const fresh = streakMilestone(0);
  assert.equal(fresh.current, null);
  assert.equal(fresh.next.day, 3);
  assert.equal(fresh.daysToNext, 3);
  const first = streakMilestone(3);
  assert.equal(first.current?.day, 3);
  assert.equal(first.current?.name.en, 'First light');
  assert.equal(first.next.day, 7);
  assert.equal(first.daysToNext, 4);
  const week = streakMilestone(7);
  assert.equal(week.current?.name.en, 'A week of light');
  assert.equal(week.daysToNext, 7);
  // Beyond the last marker the road still speaks kindly.
  const year = streakMilestone(400);
  assert.equal(year.current?.day, 365);
  assert.equal(year.daysToNext, 0);
  for (const item of STREAK_MILESTONES) assert.ok(item.name.sw.length > 3);
});

test('journeyCountCopy celebrates totals and flags the milestone days', () => {
  assert.equal(journeyCountCopy(1, 'en').label, 'Your 1st journey');
  assert.equal(journeyCountCopy(2, 'en').label, 'Your 2nd journey');
  assert.equal(journeyCountCopy(3, 'en').label, 'Your 3rd journey');
  assert.equal(journeyCountCopy(4, 'en').label, 'Your 4th journey');
  assert.equal(journeyCountCopy(11, 'en').label, 'Your 11th journey');
  assert.equal(journeyCountCopy(12, 'en').label, 'Your 12th journey');
  const thirty = journeyCountCopy(30, 'en');
  assert.equal(thirty.milestone, true);
  assert.match(thirty.label, /30 journeys of devotion/);
  assert.equal(journeyCountCopy(31, 'en').milestone, false);
  const swCopy = journeyCountCopy(30, 'sw');
  assert.match(swCopy.label, /Safari 30/);
});

test('weekRecap counts the lived days and names the week honestly', () => {
  assert.equal(weekRecap([], 'en'), 'A fresh week with no days yet.');
  // The 2026-12-05 week: Mon 30 … Sat 5 (today), Sun 6 future.
  const entries = [
    { day: '2026-11-30', mood: 'grateful', updatedAt: '' },
    { day: '2026-12-01', mood: 'peaceful', updatedAt: '' },
    { day: '2026-12-02', mood: 'joyful', updatedAt: '' },
  ];
  const week = weekStrip(entries, [], '2026-12-05');
  const recap = weekRecap(week, 'en');
  assert.match(recap, /3 of 6 days/);
  assert.match(recap, /grateful and joyful/, 'two warm days name the lean');
  const full = weekStrip(
    ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'].map(
      (d) => ({ day: d, mood: 'peaceful', updatedAt: '' }),
    ),
    [],
    '2026-12-05',
  );
  assert.equal(weekRecap(full, 'en'), 'You checked in every day this week. Your week leaned peaceful.');
  const empty = weekStrip([], [], '2026-12-05');
  assert.equal(weekRecap(empty, 'en'), 'A quiet week so far — one tap is all it takes.');
  const heavyWeek = weekStrip([{ day: '2026-12-01', mood: 'weary', updatedAt: '' }, { day: '2026-12-03', mood: 'numb', updatedAt: '' }], [], '2026-12-05');
  assert.match(weekRecap(heavyWeek, 'en'), /heavy week — grace holds that too/);
  const swRecap = weekRecap(week, 'sw');
  assert.match(swRecap, /kati ya 6/);
  assert.match(weekRecap(empty, 'sw'), /Wiki tulivu/);
});
