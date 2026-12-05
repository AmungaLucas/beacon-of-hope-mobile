// Pure journey helpers — no React Native or Expo imports, so node tests can
// require this file directly. The streak presentation mapping lives here so
// client and product spec stay one reviewable surface.

export type JourneyState = 'continued' | 'grace_applied' | 'fresh_start';

export interface StreakInfo {
  state: JourneyState;
  currentStreak: number;
  longestStreak: number;
  graceDaysTotal: number;
  graceRemaining: number;
  lastCompletedDate: string | null;
  /** Days the silent grace kept alive — persisted server truth, most recent
   *  last. Present on /journey/status; the calendar marks them quietly. */
  gracedDates?: string[];
}

export interface JourneyMood {
  id: string;
  en: string;
  sw: string;
  icon: string;
}

// The eight check-in moods (server-validated list; icons are Ionicons names).
export const JOURNEY_MOODS: JourneyMood[] = [
  { id: 'grateful', en: 'Grateful', sw: 'Shukrani', icon: 'heart-outline' },
  { id: 'peaceful', en: 'Peaceful', sw: 'Amani', icon: 'leaf-outline' },
  { id: 'hopeful', en: 'Hopeful', sw: 'Tumaini', icon: 'sunny-outline' },
  { id: 'joyful', en: 'Joyful', sw: 'Furaha', icon: 'sunny-outline' },
  { id: 'weary', en: 'Weary', sw: 'Uchovu', icon: 'bed-outline' },
  { id: 'anxious', en: 'Anxious', sw: 'Wasiwasi', icon: 'cloud-outline' },
  { id: 'discouraged', en: 'Discouraged', sw: 'Kukata tamaa', icon: 'rainy-outline' },
  { id: 'numb', en: 'Numb', sw: 'Hisi tupu', icon: 'moon-outline' },
];

export type MoodTone = 'warm' | 'calm' | 'heavy';

/** The heart's three tones: warm ones glow gold, calm ones rest green, heavy
 *  ones sit quiet. Presentation only — never a diagnosis. */
export function moodTone(mood: string): MoodTone {
  if (mood === 'grateful' || mood === 'joyful') return 'warm';
  if (mood === 'peaceful' || mood === 'hopeful') return 'calm';
  return 'heavy';
}

/** Light tone fills for the week strip and month calendar (V3 sanctuary
 *  identity): quiet surfaces that carry an icon or a number without shouting. */
export const MOOD_TONE_COLORS: Record<MoodTone, string> = {
  warm: '#EAD4A6',
  calm: '#D5E7D8',
  heavy: '#DCE3DF',
};

export interface MoodEncouragement {
  line: { en: string; sw: string };
  /** Scripture the encouragement leans on (localized book names come from
   *  formatReference; each ref also appears in that mood's verse pool). */
  ref: { bookId: number; chapter: number; verseStart: number };
}

/** One warm, Scripture-rooted sentence per mood — shown right after the
 *  check-in. Never advice, never judgment; a thought to sit with. */
export const MOOD_ENCOURAGEMENT: Record<string, MoodEncouragement> = {
  grateful: {
    line: {
      en: 'Gratitude opens the heart. Name one small thing you are thankful for tonight.',
      sw: 'Shukrani huifungua moyo. Taja jambo moja dogo unaloshukuru leo.',
    },
    ref: { bookId: 52, chapter: 5, verseStart: 18 },
  },
  joyful: {
    line: {
      en: 'Let this joy spill over. Is there someone you can share it with?',
      sw: 'Iache furaha hii itaneemeka. Kuna mtu unayemweza kushirikisha?',
    },
    ref: { bookId: 19, chapter: 16, verseStart: 11 },
  },
  peaceful: {
    line: {
      en: 'Rest here for a moment. You are held, even in the quiet.',
      sw: 'Pumzika hapa kwa muda. Unashikiliwa, hata katika utulivu.',
    },
    ref: { bookId: 43, chapter: 14, verseStart: 27 },
  },
  hopeful: {
    line: {
      en: 'Hope grows quietly. Keep walking, one small step at a time.',
      sw: 'Tumaini linakua kimya. Endelea kutembea, hatua moja ndogo kwa wakati.',
    },
    ref: { bookId: 45, chapter: 15, verseStart: 13 },
  },
  weary: {
    line: {
      en: 'Come as you are. Rest is being offered to you tonight.',
      sw: 'Njoo ukiileavyo moyo wako. Pumziko linakujilia leo.',
    },
    ref: { bookId: 40, chapter: 11, verseStart: 28 },
  },
  anxious: {
    line: {
      en: 'Bring it all to God, one worry at a time. You do not carry it alone.',
      sw: 'Mpeleka Mungu yote, wasiwasi mmoja kwa mmoja. Haubebi peke yako.',
    },
    ref: { bookId: 50, chapter: 4, verseStart: 6 },
  },
  discouraged: {
    line: {
      en: 'You are seen, even when the way forward is hard to see.',
      sw: 'Umeonekana, hata njia mbele inapokuwa ngumu kuiona.',
    },
    ref: { bookId: 19, chapter: 42, verseStart: 11 },
  },
  numb: {
    line: {
      en: 'Feeling very little is still something God sees. You do not have to force anything.',
      sw: 'Kuhisi kidogo sana ni kitu Mungu anaona. Hulazimiki kufanya chochote.',
    },
    ref: { bookId: 19, chapter: 34, verseStart: 18 },
  },
};

/** Today's calendar date in the DEVICE timezone, YYYY-MM-DD (en-CA gives ISO order). */
export function localDay(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** The device timezone offset as +HH:MM / -HH:MM / Z (server audit field). */
export function tzOffsetString(date: Date = new Date()): string {
  const minutes = -date.getTimezoneOffset();
  if (minutes === 0) return 'Z';
  const sign = minutes > 0 ? '+' : '-';
  const abs = Math.abs(minutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `${sign}${hh}:${mm}`;
}

function dayMs(day: string): number {
  return Date.parse(`${day}T12:00:00Z`);
}

/** Add n calendar days to a YYYY-MM-DD string (noon-UTC arithmetic, DST-safe). */
export function addCalendarDays(day: string, n: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`invalid day: ${day}`);
  return new Date(dayMs(day) + n * 86_400_000).toISOString().slice(0, 10);
}

/** Whole calendar days from a to b (b later than a is positive). */
export function calendarDaysBetween(a: string, b: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a) || !/^\d{4}-\d{2}-\d{2}$/.test(b))
    throw new Error(`invalid days: ${a} ${b}`);
  return Math.round((dayMs(b) - dayMs(a)) / 86_400_000);
}

export interface ExportableEntry {
  day: string;
  prompt?: string;
  body: string;
}

/** Human-readable plaintext export — the journal leaves in the same shape it
 *  lives in, with no lock-in (product commitment). */
export function formatJournalExport(
  entries: ExportableEntry[],
  language: 'en' | 'sw',
  exportedAt: string,
): string {
  const sw = language === 'sw';
  const lines = [
    sw ? 'Daftari yako — Beacon of Hope' : 'Your journal — Beacon of Hope',
    exportedAt,
    '',
  ];
  const ordered = [...entries].sort((a, b) => a.day.localeCompare(b.day));
  for (const entry of ordered) {
    lines.push(`— ${entry.day} —`);
    if (entry.prompt) lines.push(entry.prompt);
    lines.push(entry.body.trim() || (sw ? '(tupu)' : '(empty)'));
    lines.push('');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

export interface StreakCopy {
  headline: string;
  detail: string;
}

/**
 * Presentation mapping for the journey card (product spec table I). Grace is
 * silent and warm — it is never named as a mechanic, never sold, never shaming.
 * The server computes the numbers; this only turns state + numbers into words.
 */
export function streakCopy(
  info: StreakInfo,
  completedToday: boolean,
  language: 'en' | 'sw',
): StreakCopy {
  const sw = language === 'sw';
  const n = info.currentStreak;

  if (completedToday) {
    if (info.state === 'grace_applied')
      return {
        headline: sw ? `Siku ${n}` : `Day ${n}`,
        detail: sw
          ? 'Tulishika nafasi yako ulipokuwa mbali. Hakuna kilichopotea.'
          : 'We kept your place while you were away. Nothing was lost.',
      };
    return {
      headline: sw ? `Siku ${n}` : `Day ${n}`,
      detail:
        n <= 1
          ? sw
            ? 'Siku yako ya kwanza imekamilika. Rudi kesho.'
            : 'Your first day is complete. Come back tomorrow.'
          : sw
            ? 'Mstari wako unaendelea. Rudi kesho.'
            : 'Your streak is growing. Come back tomorrow.',
    };
  }

  if (info.state === 'continued' && n > 0)
    return {
      headline: sw ? `Siku ${n} inakusubiri` : `Day ${n} awaits`,
      detail: sw ? 'Maliza safari ya leo, mstari unaendelea.' : 'Finish today’s journey to keep it going.',
    };
  if (info.state === 'grace_applied' && n > 0)
    return {
      headline: sw ? `Siku ${n} inakusubiri` : `Day ${n} awaits`,
      detail: sw ? 'Tulishika nafasi yako. Maliza safari ya leo.' : 'We kept your place. Finish today’s journey.',
    };
  return {
    headline: sw ? 'Anza mstari wako leo' : 'Begin your streak today',
    detail: sw ? 'Hatua moja ya utulivu kwa siku.' : 'One gentle step a day.',
  };
}

// --- Mood patterns: the shape of a heart over time, never a diagnosis ---
// One dot per calendar day, colored warm (gold/green) or quiet (muted). The
// pattern is presentation only: it carries days and mood ids, never notes.

export interface MoodDay {
  day: string;
  mood: string;
  updatedAt: string;
}

export interface MoodPatternCell {
  day: string;
  mood: string | null;
}

export interface MoodPattern {
  cells: MoodPatternCell[]; // oldest → newest, exactly `days` long
  counts: { mood: string; count: number }[];
  topMood: string | null;
  checkedIn: number;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Merge mood lists (local first, then account): the newest edit wins a day;
 *  on equal timestamps the earlier list keeps it, so the device stays source
 *  of truth until the account is provably ahead. */
export function mergeMoodDays(lists: MoodDay[][]): MoodDay[] {
  const byDay = new Map<string, MoodDay>();
  for (const list of lists)
    for (const entry of list) {
      if (!DAY_RE.test(entry.day)) continue;
      const current = byDay.get(entry.day);
      if (!current || entry.updatedAt > current.updatedAt) byDay.set(entry.day, entry);
    }
  return [...byDay.values()];
}

/** The warm ones gather; the heavy ones sit quiet. Mood → theme token name. */
export function moodColorToken(mood: string): 'gold' | 'green' | 'muted' {
  if (mood === 'grateful' || mood === 'joyful') return 'gold';
  if (mood === 'peaceful' || mood === 'hopeful') return 'green';
  return 'muted';
}

export function moodLabel(mood: string, language: 'en' | 'sw'): string {
  const found = JOURNEY_MOODS.find((item) => item.id === mood);
  if (!found) return mood;
  return language === 'sw' ? found.sw : found.en;
}

export function moodPattern(entries: MoodDay[], asOf: string, days = 30): MoodPattern {
  if (!DAY_RE.test(asOf)) throw new Error(`invalid day: ${asOf}`);
  if (!Number.isInteger(days) || days < 1 || days > 90) throw new Error(`invalid window: ${days}`);

  const byDay = new Map<string, string>();
  for (const entry of mergeMoodDays([entries]))
    if (byDay.get(entry.day) === undefined) byDay.set(entry.day, entry.mood);

  const cells: MoodPatternCell[] = [];
  for (let offset = -(days - 1); offset <= 0; offset += 1)
    cells.push({ day: addCalendarDays(asOf, offset), mood: byDay.get(addCalendarDays(asOf, offset)) ?? null });

  const tally = new Map<string, number>();
  for (const cell of cells) if (cell.mood) tally.set(cell.mood, (tally.get(cell.mood) ?? 0) + 1);
  const moodOrder = (mood: string) => {
    const index = JOURNEY_MOODS.findIndex((item) => item.id === mood);
    return index === -1 ? JOURNEY_MOODS.length : index;
  };
  const counts = [...tally.entries()]
    .map(([mood, count]) => ({ mood, count }))
    .sort((a, b) => b.count - a.count || moodOrder(a.mood) - moodOrder(b.mood));

  return {
    cells,
    counts,
    topMood: counts[0]?.mood ?? null,
    checkedIn: cells.reduce((sum, cell) => sum + (cell.mood ? 1 : 0), 0),
  };
}

export interface MoodPatternCopy {
  headline: string;
  detail: string;
}

/** Warm, non-clinical copy under the dot strip. Notes never appear here. */
export function moodPatternCopy(pattern: MoodPattern, language: 'en' | 'sw'): MoodPatternCopy {
  const sw = language === 'sw';
  const headline = sw ? 'MOYO WAKO KWA MUDA' : 'YOUR HEART OVER TIME';
  if (pattern.checkedIn === 0)
    return {
      headline,
      detail: sw
        ? 'Weka alama siku chache na muundo wako uendelee kuonekana hapa.'
        : 'Check in on a few days and your pattern will gather here.',
    };
  if (pattern.checkedIn === 1)
    return {
      headline,
      detail: sw
        ? 'Siku moja hadi sasa — muundo unaendelea kukusanyika.'
        : 'One check-in so far — the pattern gathers as you go.',
    };
  const top = pattern.topMood ? moodLabel(pattern.topMood, language) : '';
  return {
    headline,
    detail: sw
      ? `Siku ${pattern.checkedIn} zilizowahi kurekodiwa, haswa ${top}.`
      : `${pattern.checkedIn} check-ins, mostly ${top}.`,
  };
}

// --- Mood calendar: one month grid replaces the dot strip. The calendar is
// both the streak and the mood history — a square per day colored by that
// day's heart, grace days marked quietly, today pulsing. Scrollable back 90
// days; GitHub-squares familiarity does the teaching for you. ---

export interface CalendarCell {
  day: string;
  mood: string | null;
  grace: boolean;   // a missed day the silent grace kept alive
  outside: boolean; // older than the 90-day window
  future: boolean;  // later than asOf (tail of the current month)
}

export interface CalendarMonth {
  key: string;           // YYYY-MM
  label: string;         // localized month + year
  leadingBlanks: number; // Monday-first grid offset
  days: CalendarCell[];  // oldest → newest within the month
}

function buildMonth(
  year: number,
  month: number,
  byDay: Map<string, string>,
  graceSet: Set<string>,
  windowStart: string,
  asOf: string,
  language: 'en' | 'sw',
): CalendarMonth {
  const firstWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay(); // 0 = Sunday
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const days: CalendarCell[] = [];
  for (let d = 1; d <= daysInMonth; d += 1) {
    const day = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    days.push({
      day,
      mood: byDay.get(day) ?? null,
      grace: day <= asOf && day >= windowStart && graceSet.has(day),
      outside: day < windowStart,
      future: day > asOf,
    });
  }
  const label = new Intl.DateTimeFormat(language === 'sw' ? 'sw' : 'en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month, 1)));
  return {
    key: `${year}-${String(month + 1).padStart(2, '0')}`,
    label,
    leadingBlanks: (firstWeekday + 6) % 7, // weeks start on Monday (EAT convention)
    days,
  };
}

/** Month grids ending with the current month, oldest page first. Days older
 *  than the 90-day window stay on the grid but render dim (`outside`). */
export function moodCalendar(
  entries: MoodDay[],
  graceDays: string[],
  asOf: string,
  months = 3,
  language: 'en' | 'sw' = 'en',
): CalendarMonth[] {
  if (!DAY_RE.test(asOf)) throw new Error(`invalid day: ${asOf}`);
  const windowStart = addCalendarDays(asOf, -89);
  const byDay = new Map<string, string>();
  for (const entry of mergeMoodDays([entries]))
    if (byDay.get(entry.day) === undefined) byDay.set(entry.day, entry.mood);
  const graceSet = new Set(graceDays);
  const anchor = new Date(dayMs(asOf));
  const pages: CalendarMonth[] = [];
  for (let back = months - 1; back >= 0; back -= 1)
    pages.push(
      buildMonth(anchor.getUTCFullYear(), anchor.getUTCMonth() - back, byDay, graceSet, windowStart, asOf, language),
    );
  return pages;
}

/** The completion reveal's week row: the last seven days, oldest → newest. */
export function weekSquares(entries: MoodDay[], graceDays: string[], asOf: string): CalendarCell[] {
  const byDay = new Map<string, string>();
  for (const entry of mergeMoodDays([entries]))
    if (byDay.get(entry.day) === undefined) byDay.set(entry.day, entry.mood);
  const graceSet = new Set(graceDays);
  const days: CalendarCell[] = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    const day = addCalendarDays(asOf, offset);
    days.push({
      day,
      mood: byDay.get(day) ?? null,
      grace: graceSet.has(day),
      outside: false,
      future: false,
    });
  }
  return days;
}

export interface WeekStripCell {
  day: string;
  mood: string | null;
  grace: boolean;
  isToday: boolean;
  future: boolean;
}

/** The home screen's "Your heart this week": the Monday-first calendar week
 *  holding `asOf` (EAT convention, same as the month grid) — past days carry
 *  their mood, today is outlined, the rest of the week stays quiet. */
export function weekStrip(entries: MoodDay[], graceDays: string[], asOf: string): WeekStripCell[] {
  if (!DAY_RE.test(asOf)) throw new Error(`invalid day: ${asOf}`);
  const byDay = new Map<string, string>();
  for (const entry of mergeMoodDays([entries]))
    if (byDay.get(entry.day) === undefined) byDay.set(entry.day, entry.mood);
  const graceSet = new Set(graceDays);
  const anchor = new Date(dayMs(asOf));
  const mondayOffset = -(anchor.getUTCDay() + 6) % 7; // 0 = Sunday → Monday start
  const days: WeekStripCell[] = [];
  for (let offset = mondayOffset; offset < mondayOffset + 7; offset += 1) {
    const day = addCalendarDays(asOf, offset);
    days.push({
      day,
      mood: byDay.get(day) ?? null,
      grace: graceSet.has(day),
      isToday: day === asOf,
      future: day > asOf,
    });
  }
  return days;
}

// --- One weekly insight line, computed from data already on the device ---

const WEEKDAY_FORMAT: Record<'en' | 'sw', Intl.DateTimeFormat> = {
  en: new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }),
  sw: new Intl.DateTimeFormat('sw', { weekday: 'long', timeZone: 'UTC' }),
};

function weekdayName(day: string, language: 'en' | 'sw'): string {
  return WEEKDAY_FORMAT[language].format(new Date(`${day}T12:00:00Z`));
}

/** “You check in most evenings; Sunday is your calmest day.” Honest and cheap:
 *  it stays null until there is a real pattern (3+ check-ins, a clear
 *  time-of-day lean, a weekday with two or more calm days). */
export function weeklyInsight(entries: MoodDay[], language: 'en' | 'sw'): string | null {
  const usable = mergeMoodDays([entries]);
  if (usable.length < 3) return null;
  const sw = language === 'sw';

  const periods = { morning: 0, afternoon: 0, evening: 0 };
  for (const entry of usable) {
    const at = Date.parse(entry.updatedAt);
    if (Number.isNaN(at)) continue;
    const hour = new Date(at).getHours();
    if (hour < 12) periods.morning += 1;
    else if (hour < 18) periods.afternoon += 1;
    else periods.evening += 1;
  }
  const periodTotal = periods.morning + periods.afternoon + periods.evening;
  const [topPeriod, topCount] = (Object.entries(periods) as [keyof typeof periods, number][]).sort(
    (a, b) => b[1] - a[1],
  )[0];

  const parts: string[] = [];
  if (topCount >= 3 && topCount >= Math.ceil(periodTotal / 2)) {
    const noun = sw
      ? { morning: 'asubuhi', afternoon: 'mchana', evening: 'jioni' }[topPeriod]
      : { morning: 'mornings', afternoon: 'afternoons', evening: 'evenings' }[topPeriod];
    parts.push(sw ? `Unahakiki zaidi ${noun}` : `You check in most ${noun}`);
  }

  const calmByWeekday = new Map<number, string>();
  const calmCounts = new Map<number, number>();
  for (const entry of usable) {
    if (moodColorToken(entry.mood) === 'muted') continue;
    const weekday = new Date(`${entry.day}T12:00:00Z`).getUTCDay();
    calmCounts.set(weekday, (calmCounts.get(weekday) ?? 0) + 1);
    calmByWeekday.set(weekday, entry.day);
  }
  const [calmWeekday, calmCount] = [...calmCounts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
  if (calmWeekday !== undefined && calmCount >= 2) {
    const name = weekdayName(calmByWeekday.get(calmWeekday)!, language);
    parts.push(sw ? `${name} ni siku yako tulivu zaidi` : `${name} is your calmest day`);
  }

  return parts.length ? `${parts.join('; ')}.` : null;
}
