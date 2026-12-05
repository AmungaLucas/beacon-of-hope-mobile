// The home screen, rebuilt as the V3 "daily sanctuary": a compact header with
// the streak pill, a time-based greeting, the devotional hero with the daily
// journey folded into it, the one-tap heart check-in with a seven-day strip,
// quick actions, the verse of the day, and a light "keep growing" list. The
// full month calendar and the streak words moved one tap deeper, into the
// history sheet. Every previous capability survives: same check-in save, same
// autosaving note, same backfill, same journey, same archive.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { navigate, openBible, openDrawer, openTab } from '../navigation/actions';
import { devotionalText, filterDevotionals, formatReference, type Devotional } from '@bhope/shared';
import { api } from '../lib/api';
import { useLiveRefresh } from '../lib/use-live-refresh';
import { useApp } from '../lib/context';
import { getPassage, syncThoughtQueue } from '../lib/storage';
import {
  backfillYesterday,
  fetchJourneyStatus,
  fetchMoodHistory,
  flushOutbox,
  getJourneyProgress,
  getMoodEntry,
  isJourneyCompleted,
  listMoodDays,
  saveMoodEntry,
  type JourneyStatus,
  type MoodEntry,
} from '../lib/journey';
import {
  JOURNEY_MOODS,
  calendarDaysBetween,
  localDay,
  mergeMoodDays,
  moodCalendar,
  moodEncouragement,
  moodTone,
  streakMilestone,
  weekStrip,
  weeklyInsight,
  type MoodDay,
} from '../lib/journey-kit';
import { pickVerseOfDay, type VerseOfDay } from '../lib/verse-of-the-day';
import { HeartWeek } from '../components/heart-week';
import { MoodHistorySheet } from '../components/mood-history-sheet';
import {
  Body,
  fonts,
  Icon,
  IconButton,
  Input,
  Label,
  Screen,
  Sheet,
  Title,
  useUi,
  type IconName,
} from '../components/ui';

const TONE_INK: Record<string, string> = {
  warm: '#956527',
  calm: '#46634E',
  heavy: '#54675E',
};
const TONE_SELECTED_BG: Record<string, string> = {
  warm: '#F6E8CF',
  calm: '#E5EBE0',
  heavy: '#E4E9E6',
};
const TONE_SELECTED_BORDER: Record<string, string> = {
  warm: '#9B7134',
  calm: '#41614E',
  heavy: '#54675E',
};
const RESPONSE_BG: Record<string, string> = {
  warm: '#F5E8D9',
  calm: '#E9EEE3',
  heavy: '#E8ECE9',
};

/** The journey is five steps now: heart, word, journal, prayer, complete. */
export const JOURNEY_STEPS = 5;

/** First sentence only — the full verse stays one tap away in the sheet. */
function verseExcerpt(verse: string): string {
  const end = verse.search(/[.!?](\s|$)/);
  const first = end === -1 ? verse : verse.slice(0, end + 1);
  return first.length > 130 ? `${first.slice(0, 127).trimEnd()}…` : first;
}

const gentleHaptic = () => {
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
};

export default function Today() {
  const { colors, styles } = useUi();
  const local = makeLocal(colors);
  const { language, user, devotionals: cachedDevotionals, rememberDevotionals } = useApp();
  const sw = language === 'sw';
  const [journeyDone, setJourneyDone] = useState(false);
  const [moodToday, setMoodToday] = useState<MoodEntry | null>(null);
  const [moodNote, setMoodNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteSaved, setNoteSaved] = useState(false);
  const [moodDays, setMoodDays] = useState<MoodDay[]>([]);
  const [status, setStatus] = useState<JourneyStatus | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [backfilling, setBackfilling] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [verseOpen, setVerseOpen] = useState(false);
  const [seenMoodDay, setSeenMoodDay] = useState<string | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useLiveRefresh(
    useCallback(
      async (signal) => {
        // The devotional fetch stands alone: when the network is gone, the
        // cache and seeds carry the screen, and the journey reads below still
        // run — a completed journey must reach the home even offline.
        try {
          const items = await api<Devotional[]>('/devotionals', { signal, cache: 'no-store' });
          if (!signal.aborted && items.length) rememberDevotionals(items);
        } catch {
          /* offline — the cache and the seeds stand in */
        }
        void flushOutbox().catch(() => undefined);
        void syncThoughtQueue().catch(() => undefined);
        try {
          const done = await isJourneyCompleted();
          if (!signal.aborted) setJourneyDone(done);
          const moodEntry = await getMoodEntry();
          if (!signal.aborted && moodEntry) setMoodToday(moodEntry);
          const step = await getJourneyProgress();
          if (!signal.aborted) setProgress(step);
          // Calendar history: device first, the account fills days other devices made.
          const [localHistory, accountHistory] = await Promise.all([
            listMoodDays(90),
            fetchMoodHistory(90),
          ]);
          if (!signal.aborted) setMoodDays(mergeMoodDays([localHistory, accountHistory]));
          if (user) {
            const fresh = await fetchJourneyStatus();
            if (!signal.aborted) setStatus(fresh);
          } else if (!signal.aborted) {
            setStatus(null);
          }
        } catch {
          /* offline stays local — the outbox replays when connected */
        }
      },
      [rememberDevotionals, user],
    ),
  );
  const devotionals = filterDevotionals(cachedDevotionals);
  const [verse, setVerse] = useState('');
  const [verseRef, setVerseRef] = useState<VerseOfDay | null>(null);
  const devotional = devotionals[0];
  const text = devotional ? devotionalText(devotional, language) : undefined;
  // The check-in note lives on the Today card now; Journey reads it prefilled.
  // Adjusting state during render (React's derived-state pattern) — when a new
  // day's entry arrives, the note and its panel follow it.
  if (moodToday?.day && moodToday.day !== seenMoodDay) {
    setSeenMoodDay(moodToday.day);
    setMoodNote(moodToday.note ?? '');
    setNoteOpen(Boolean(moodToday.note));
  }
  useEffect(
    () => () => {
      if (noteTimer.current) clearTimeout(noteTimer.current);
    },
    [],
  );
  const handleNoteChange = (value: string) => {
    setMoodNote(value);
    setNoteSaved(false);
    if (!moodToday) return;
    if (noteTimer.current) clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => {
      void saveMoodEntry(moodToday.mood, value)
        .then(() => setNoteSaved(true))
        .catch(() => undefined);
    }, 700);
  };
  useEffect(() => {
    let active = true;
    const ref = pickVerseOfDay(moodToday?.mood ?? null);
    getPassage(ref, language)
      .then((items) => {
        if (active) {
          setVerse(items[0]?.text ?? '');
          setVerseRef(ref);
        }
      })
      .catch(() => {
        if (active) setVerse('');
      });
    return () => {
      active = false;
    };
  }, [language, moodToday]);
  const date = new Intl.DateTimeFormat(sw ? 'sw-KE' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());
  const hour = new Date().getHours();
  const greeting =
    hour < 12
      ? (sw ? 'Habari za asubuhi.' : 'Good morning.')
      : hour < 18
        ? (sw ? 'Habari za mchana.' : 'Good afternoon.')
        : (sw ? 'Habari za jioni.' : 'Good evening.');
  const todayDay = localDay();
  const streak = status?.streak ?? null;
  const completedToday = journeyDone || Boolean(status?.completed);
  const graceDays = status?.streak?.gracedDates ?? [];
  const calendarMonths = moodCalendar(moodDays, graceDays, todayDay, 3, language);
  const week = weekStrip(moodDays, graceDays, todayDay);
  const insight = weeklyInsight(moodDays, language);
  const stepsDone = completedToday ? JOURNEY_STEPS : Math.min(progress ?? 0, JOURNEY_STEPS);
  const encouragement = moodToday ? moodEncouragement(moodToday.mood, todayDay) : undefined;
  const tone = moodToday ? moodTone(moodToday.mood) : null;
  const moodMeta = moodToday ? JOURNEY_MOODS.find((item) => item.id === moodToday.mood) : undefined;
  const milestone = streak ? streakMilestone(streak.currentStreak) : null;
  const backfillEligible =
    Boolean(user) &&
    !completedToday &&
    streak?.lastCompletedDate != null &&
    calendarDaysBetween(streak.lastCompletedDate, todayDay) === 1;
  return (
    <Screen safeTop contentStyle={{ paddingHorizontal: 18, paddingBottom: 36, gap: 15 }}>
      <View style={styles.row}>
        <IconButton name="menu-outline" label={sw ? 'Fungua menyu' : 'Open More menu'} onPress={openDrawer} />
        <Text style={local.wordmark}>
          beacon of hope
          <Text style={{ color: colors.gold }}>.</Text>
        </Text>
        {streak && streak.currentStreak > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              sw ? `Mstari wa siku ${streak.currentStreak}` : `${streak.currentStreak}-day streak`
            }
            onPress={() => setHistoryOpen(true)}
            style={({ pressed }) => [local.streakPill, pressed && { opacity: 0.85 }]}
          >
            <Icon name="flame-outline" size={15} color={colors.gold} />
            <Text style={local.streakText}>
              {sw ? `Siku ${streak.currentStreak}` : `${streak.currentStreak}-day streak`}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <View style={{ gap: 6 }}>
        <Label>{date.toUpperCase()}</Label>
        <Title style={{ fontSize: 31, lineHeight: 38 }}>{greeting}</Title>
        <Body muted>{sw ? 'Mwanga mdogo kwa siku yako.' : 'A little light for your day.'}</Body>
      </View>
      {devotional && text ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={sw ? 'Soma tafakari ya leo' : 'Read today’s devotional'}
          onPress={() => navigate('Devotional', { id: devotional.id })}
        >
          <LinearGradient colors={[colors.hero, colors.heroEnd]} style={local.hero}>
            <View pointerEvents="none" style={local.orbit} />
            <View pointerEvents="none" style={local.orbit2} />
            <View pointerEvents="none" style={local.sun} />
            <View style={local.heroBadge}>
              <Icon name="sparkles-outline" color="#E7D8AD" size={13} />
              <Text style={local.heroBadgeText}>
                {sw ? 'TAFAKARI YA LEO' : 'TODAY’S DEVOTIONAL'}
              </Text>
            </View>
            <Text style={local.heroTitle}>{text.title}</Text>
            <Text style={local.heroSubtitle}>{text.subtitle}</Text>
            <View style={local.heroReference}>
              <Icon name="book-outline" color="#D5DCC9" size={15} />
              <Text style={local.heroReferenceText}>{formatReference(devotional, language)}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={sw ? 'Fungua tafakari kamili' : 'Open the full devotional'}
              onPress={() => navigate('Devotional', { id: devotional.id })}
              style={({ pressed }) => [local.heroButton, pressed && { opacity: 0.85 }]}
            >
              <Text style={local.heroButtonText}>
                {sw ? 'Anza kutafakari' : 'Begin reflection'}
                <Text style={local.heroButtonSmall}>
                  {'  ·  '}
                  {devotional.minutes} {sw ? 'dakika' : 'min'}
                </Text>
              </Text>
              <Icon name="arrow-forward" size={19} color={colors.onHero} />
            </Pressable>
          </LinearGradient>
        </Pressable>
      ) : null}
      {backfillEligible ? (
        <Pressable
          accessibilityRole="button"
          disabled={backfilling}
          onPress={() => {
            setBackfilling(true);
            void backfillYesterday()
              .then(() => fetchJourneyStatus())
              .then((fresh) => {
                if (fresh) setStatus(fresh);
                return isJourneyCompleted();
              })
              .then((done) => setJourneyDone(done))
              .catch(() => undefined)
              .finally(() => setBackfilling(false));
          }}
          style={[local.backfillChip, backfilling && { opacity: 0.6 }]}
        >
          <Icon name="time-outline" size={14} color={colors.green} />
          <Text style={local.backfillText}>
            {sw ? 'Jana halijakamilika — maliza sasa?' : 'Yesterday was left open — finish it now?'}
          </Text>
        </Pressable>
      ) : null}
      <View style={[styles.card, { backgroundColor: colors.paper, borderRadius: 20, padding: 16, gap: 12 }]}>
        <Text style={local.heartTitle}>{sw ? 'Moyo wako uko hivi vipi leo?' : 'How is your heart today?'}</Text>
        <Body muted style={{ fontSize: 12.5, lineHeight: 18 }}>
          {sw ? 'Gusa inavyohisi kweli hapa sasa — hakuna jibu lisilofaa.' : 'Tap what feels true right now — no wrong answers.'}
        </Body>
        <View style={local.moodGrid}>
          {JOURNEY_MOODS.map((item) => {
            const active = moodToday?.mood === item.id;
            const itemTone = moodTone(item.id);
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={sw ? item.sw : item.en}
                accessibilityState={{ selected: active }}
                onPress={() => {
                  setMoodToday({
                    day: localDay(),
                    mood: item.id,
                    note: moodNote,
                    updatedAt: new Date().toISOString(),
                  });
                  setNoteOpen(true);
                  setNoteSaved(false);
                  gentleHaptic();
                  void saveMoodEntry(item.id, moodNote).catch(() => undefined);
                }}
                style={[
                  local.moodCell,
                  active && {
                    backgroundColor: TONE_SELECTED_BG[itemTone],
                    borderColor: TONE_SELECTED_BORDER[itemTone],
                    borderWidth: 2,
                  },
                ]}
              >
                <Icon name={item.icon as IconName} size={19} color={TONE_INK[itemTone]} />
                <Text style={local.moodCellText}>{sw ? item.sw : item.en}</Text>
              </Pressable>
            );
          })}
        </View>
        {moodToday && encouragement ? (
          <View style={[local.response, { backgroundColor: RESPONSE_BG[tone ?? 'calm'] }]}>
            <View style={styles.row}>
              <View style={local.checkedIn}>
                <Icon name="checkmark" size={14} color={colors.green} />
                <Text style={local.checkedInText}>
                  {sw ? 'Umehakiki' : 'Checked in'} · {moodMeta ? (sw ? moodMeta.sw : moodMeta.en) : ''}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  noteOpen ? (sw ? 'Ficha andiko' : 'Hide note') : (sw ? 'Ongeza andiko' : 'Add note')
                }
                onPress={() => setNoteOpen((open) => !open)}
              >
                <Text style={local.noteToggle}>
                  {noteOpen
                    ? (sw ? 'Ficha andiko' : 'Hide note')
                    : moodNote
                      ? (sw ? 'Badilisha andiko' : 'Edit note')
                      : (sw ? '+ Ongeza andiko' : '+ Add note')}
                </Text>
              </Pressable>
            </View>
            <Text style={local.encouragement}>
              {sw ? encouragement.line.sw : encouragement.line.en}
            </Text>
            <Text style={local.encouragementRef}>
              {sw ? 'Wazo kutoka ' : 'A thought from '}
              {formatReference(encouragement.ref, language)}
            </Text>
            {completedToday ? (
              <View style={local.nextRow}>
                <Icon name="checkmark-circle" size={15} color={colors.green} />
                <Text style={local.nextText}>
                  {sw ? 'Safari ya leo imekamilika — moyo na neno vimekutana.' : 'Journey complete today — heart and word have met.'}
                </Text>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={sw ? 'Endelea safari na neno la leo' : 'Continue the journey with today’s word'}
                onPress={() => navigate('Journey')}
                style={({ pressed }) => [local.nextButton, pressed && { opacity: 0.9 }]}
              >
                <Text style={local.nextButtonText}>
                  {sw ? 'Ifuatayo · Neno la leo' : 'Next · A word for today'}
                </Text>
                <Icon name="arrow-forward" size={15} color={colors.onHero} />
              </Pressable>
            )}
          </View>
        ) : null}
        {moodToday && noteOpen ? (
          <View style={{ gap: 8 }}>
            <Input
              multiline
              value={moodNote}
              maxLength={280}
              onChangeText={handleNoteChange}
              placeholder={sw ? 'Maneno machache ya moyo…' : 'A few words for your heart…'}
            />
            {noteSaved ? (
              <Text style={local.savedText}>{sw ? '✓ Imehifadhiwa' : '✓ Saved'}</Text>
            ) : null}
          </View>
        ) : null}
        <View style={[local.historyDivider, { borderTopColor: colors.line }]} />
        <View style={styles.row}>
          <Text style={local.weekTitle}>{sw ? 'Moyo wako wiki hii' : 'Your heart this week'}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={sw ? 'Fungua historia ya moyo' : 'Open mood history'}
            onPress={() => setHistoryOpen(true)}
          >
            <Text style={local.historyLink}>{sw ? 'Historia ›' : 'View history ›'}</Text>
          </Pressable>
        </View>
        <HeartWeek days={week} language={language} />
      </View>
      <View style={[styles.card, { backgroundColor: colors.paper, borderRadius: 20, padding: 16, gap: 12 }]}>
        <View style={styles.row}>
          <View style={local.checkedIn}>
            <Icon name="flame-outline" size={17} color={colors.gold} />
            <Text style={local.journeyTitle}>{sw ? 'Safari ya kila siku' : 'Your daily journey'}</Text>
          </View>
          {streak && streak.currentStreak > 0 ? (
            <Text style={local.streakChip}>
              {sw ? `Siku ${streak.currentStreak}` : `Day ${streak.currentStreak}`}
            </Text>
          ) : null}
        </View>
        <View style={local.trackRow}>
          <View style={local.track}>
            {Array.from({ length: JOURNEY_STEPS }, (_, index) => (
              <View
                key={index}
                style={[local.trackSegment, { backgroundColor: index < stepsDone ? colors.gold : colors.line }]}
              />
            ))}
          </View>
          <Text style={local.trackLabel}>
            {completedToday
              ? (sw ? 'imekamilika ✓' : 'complete ✓')
              : `${stepsDone}/${JOURNEY_STEPS} ${sw ? 'hatua' : 'steps'}`}
          </Text>
        </View>
        <Text style={local.milestoneLine}>
          {milestone && milestone.daysToNext > 0
            ? sw
              ? `${milestone.daysToNext} zaidi hadi “${milestone.next.name.sw}”${milestone.current ? ` · ✦ ${milestone.current.name.sw}` : ''}.`
              : `${milestone.daysToNext} more to “${milestone.next.name.en}”${milestone.current ? ` · ✦ ${milestone.current.name.en}` : ''}.`
            : milestone?.current
              ? (sw ? `✦ ${milestone.current.name.sw} — nakisiwa sherehe.` : `✦ ${milestone.current.name.en} — celebrated today.`)
              : (sw ? 'Hatua tatu za kwanza zinafika mwanga wa kwanza.' : 'Three days in, your first light arrives.')}
        </Text>
        {completedToday ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={sw ? 'Fungua historia na rekodi yako' : 'Open your history and streak'}
            onPress={() => setHistoryOpen(true)}
            style={({ pressed }) => [local.journeyButton, { backgroundColor: colors.soft }, pressed && { opacity: 0.9 }]}
          >
            <Text style={[local.journeyButtonText, { color: colors.ink }]}>
              {sw ? 'Rekodi yako na wiki hii' : 'Your streak and this week'}
            </Text>
            <Icon name="chevron-forward" size={16} color={colors.muted} />
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={sw ? 'Endelea safari' : 'Continue the journey'}
            onPress={() => navigate('Journey')}
            style={({ pressed }) => [local.journeyButton, { backgroundColor: colors.soft }, pressed && { opacity: 0.9 }]}
          >
            <Text style={[local.journeyButtonText, { color: colors.ink }]}>
              {stepsDone > 0
                ? (sw ? `Endelea · hatua ${stepsDone}` : `Continue · step ${stepsDone + 1}`)
                : (sw ? 'Anza safari ya leo' : 'Begin today’s journey')}
            </Text>
            <Icon name="arrow-forward" size={16} color={colors.ink} />
          </Pressable>
        )}
      </View>
      <View style={{ flexDirection: 'row', gap: 9 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={sw ? 'Fungua Biblia' : 'Open your Bible'}
          onPress={() => openTab('Bible')}
          style={({ pressed }) => [local.quickButton, { backgroundColor: colors.soft }, pressed && { opacity: 0.9 }]}
        >
          <Icon name="book-outline" size={19} />
          <Text style={[local.quickText, { flex: 1 }]}>{sw ? 'Biblia' : 'Bible'}</Text>
          <Icon name="chevron-forward" size={15} color={colors.muted} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={sw ? 'Fungua daftari' : 'Open your notebook'}
          onPress={() => openTab('Notebook')}
          style={({ pressed }) => [local.quickButton, { backgroundColor: colors.peach }, pressed && { opacity: 0.9 }]}
        >
          <Icon name="create-outline" size={19} />
          <Text style={[local.quickText, { flex: 1 }]}>{sw ? 'Daftari' : 'Notebook'}</Text>
          <Icon name="chevron-forward" size={15} color={colors.muted} />
        </Pressable>
      </View>
      {verse ? (
        <View style={[local.verseCard, { borderColor: colors.line }]}>
          <Label color="#765721">{sw ? 'NENO LA KUKUBEBA' : 'A WORD TO CARRY WITH YOU'}</Label>
          <Text style={local.verse}>{verseExcerpt(verse)}</Text>
          <View style={styles.row}>
            <Text style={local.verseCaption}>
              {verseRef
                ? `${formatReference({ ...verseRef, verseStart: verseRef.verseStart }, language).toUpperCase()} · ${sw ? 'KIFUNGU' : 'EXCERPT'}`
                : ''}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={sw ? 'Soma kifungu kamili' : 'Read the full verse'}
              onPress={() => setVerseOpen(true)}
            >
              <Text style={local.verseLink}>{sw ? 'Soma kifungu ›' : 'Read full verse ›'}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {devotionals.length > 1 ? (
        <View style={{ gap: 4 }}>
          <View style={styles.row}>
            <Text style={local.sectionTitle}>{sw ? 'Endelea kukua' : 'Keep growing'}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={sw ? 'Fungua tafakari zote' : 'Browse past devotionals'}
              onPress={() => navigate('DevotionalArchive')}
            >
              <Text style={local.historyLink}>{sw ? 'Zote ›' : 'View all ›'}</Text>
            </Pressable>
          </View>
          {devotionals.slice(1, 3).map((item, index, list) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              onPress={() => navigate('Devotional', { id: item.id })}
              style={[local.growItem, index < list.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.line }]}
            >
              <View style={local.growThumb}>
                <Icon name="book-outline" size={18} color={colors.green} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={local.growTitle}>{devotionalText(item, language).title}</Text>
                <Text style={local.growMeta}>
                  {formatReference(item, language)} · {item.minutes} {sw ? 'dakika' : 'min'}
                </Text>
              </View>
              <Icon name="chevron-forward" size={17} color={colors.muted} />
            </Pressable>
          ))}
        </View>
      ) : null}
      <Text style={local.footer}>
        {sw
          ? 'Imara katika Neno. Tunakua katika tumaini.'
          : 'Rooted in Scripture. Growing in hope.'}
      </Text>
      <MoodHistorySheet
        visible={historyOpen}
        onClose={() => setHistoryOpen(false)}
        language={language}
        streak={streak}
        completedToday={completedToday}
        weekDays={week}
        months={calendarMonths}
        insight={insight}
      />
      <Sheet
        visible={verseOpen}
        onClose={() => setVerseOpen(false)}
        title={sw ? 'Neno la kukubeba' : 'A word to carry with you'}
      >
        <Text style={local.verseSheetText}>{verse}</Text>
        {verseRef ? (
          <>
            <Text style={local.verseCaption}>
              {formatReference({ ...verseRef, verseStart: verseRef.verseStart }, language).toUpperCase()}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setVerseOpen(false);
                openBible({ ...verseRef, verseStart: verseRef.verseStart });
              }}
              style={local.verseBibleButton}
            >
              <Icon name="book-outline" size={18} color={colors.ink} />
              <Text style={local.verseBibleText}>{sw ? 'Soma katika Biblia' : 'Read in Bible'}</Text>
            </Pressable>
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}
const makeLocal = (colors: import('../lib/themes').Palette) =>
  StyleSheet.create({
    wordmark: { fontFamily: fonts.serif, fontSize: 19, color: colors.ink, flex: 1, marginLeft: 4 },
    streakPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.peach,
      borderColor: '#E8D8B9',
      borderWidth: 1,
      borderRadius: 22,
      paddingHorizontal: 11,
      paddingVertical: 8,
    },
    streakText: { fontFamily: fonts.bold, fontSize: 11.5, color: '#795119' },
    hero: { borderRadius: 23, padding: 17, overflow: 'hidden', gap: 10 },
    heroBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 6,
    },
    heroBadgeText: { fontFamily: fonts.bold, fontSize: 9, letterSpacing: 1.45, color: '#D6E5D8' },
    heroTitle: {
      fontFamily: fonts.serif,
      fontSize: 27,
      lineHeight: 32,
      color: '#FFF9EB',
      maxWidth: 280,
      marginTop: 3,
    },
    heroSubtitle: {
      fontFamily: fonts.body,
      color: '#E2EAE0',
      fontSize: 13,
      lineHeight: 19,
      maxWidth: 285,
    },
    heroReference: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 2 },
    heroReferenceText: { color: '#E2EAE0', fontFamily: fonts.medium, fontSize: 12 },
    heroButton: {
      borderWidth: 1,
      borderColor: '#FFF9EB66',
      borderRadius: 13,
      minHeight: 48,
      paddingHorizontal: 14,
      paddingVertical: 11,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 5,
    },
    heroButtonText: { fontFamily: fonts.bold, fontSize: 14, color: colors.onHero },
    heroButtonSmall: { fontFamily: fonts.medium, fontSize: 11, color: colors.heroMuted },
    journeyTitle: { fontFamily: fonts.serif, fontSize: 19, color: colors.ink },
    streakChip: {
      fontFamily: fonts.bold,
      fontSize: 11.5,
      color: '#795119',
      backgroundColor: colors.peach,
      borderColor: '#E8D8B9',
      borderWidth: 1,
      borderRadius: 14,
      overflow: 'hidden',
      paddingHorizontal: 9,
      paddingVertical: 4,
    },
    trackRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    track: { flexDirection: 'row', gap: 4, flex: 1 },
    trackSegment: { height: 5, flex: 1, borderRadius: 4 },
    trackLabel: { fontFamily: fonts.medium, fontSize: 11.5, color: colors.muted },
    milestoneLine: { fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: colors.muted },
    journeyButton: {
      borderRadius: 13,
      minHeight: 46,
      paddingHorizontal: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    journeyButtonText: { fontFamily: fonts.bold, fontSize: 13.5 },
    nextRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
    nextText: { fontFamily: fonts.medium, fontSize: 12, color: '#355D46', flex: 1 },
    nextButton: {
      backgroundColor: colors.green,
      borderRadius: 12,
      minHeight: 42,
      paddingHorizontal: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 6,
    },
    nextButtonText: { fontFamily: fonts.bold, fontSize: 12.5, color: colors.onHero },
    orbit: {
      position: 'absolute',
      height: 280,
      width: 280,
      borderWidth: 1,
      borderColor: '#DDE2A91A',
      borderRadius: 140,
      right: -135,
      top: 50,
    },
    orbit2: {
      position: 'absolute',
      height: 220,
      width: 220,
      borderWidth: 1,
      borderColor: '#DDE2A91A',
      borderRadius: 110,
      right: -105,
      top: 80,
    },
    sun: {
      position: 'absolute',
      height: 75,
      width: 75,
      borderRadius: 40,
      right: -18,
      top: 130,
      backgroundColor: '#D2B36D24',
    },
    backfillChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: 12,
      backgroundColor: colors.soft,
    },
    backfillText: { fontFamily: fonts.medium, fontSize: 12, color: colors.ink, flex: 1 },
    heartTitle: { fontFamily: fonts.serif, fontSize: 20, lineHeight: 25, color: colors.ink },
    moodGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    moodCell: {
      flexBasis: '23.5%',
      minHeight: 52,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: '#F8F8F2',
      paddingVertical: 6,
      paddingHorizontal: 2,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
    },
    moodCellText: {
      fontFamily: fonts.medium,
      fontSize: 10.5,
      lineHeight: 13,
      textAlign: 'center',
      color: colors.ink,
    },
    response: { borderRadius: 12, padding: 10, gap: 4 },
    checkedIn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    checkedInText: { fontFamily: fonts.bold, fontSize: 11.5, color: '#355D46' },
    noteToggle: { fontFamily: fonts.bold, fontSize: 11.5, color: colors.green },
    encouragement: { fontFamily: fonts.serif, fontSize: 14, lineHeight: 20, color: colors.ink },
    encouragementRef: { fontFamily: fonts.body, fontSize: 11, color: colors.muted },
    savedText: { fontFamily: fonts.body, fontSize: 11, color: colors.muted },
    historyDivider: { borderTopWidth: 1, marginTop: 2, paddingTop: 12 },
    weekTitle: { fontFamily: fonts.bold, fontSize: 12.5, color: colors.ink },
    historyLink: { fontFamily: fonts.bold, fontSize: 12, color: '#365F49' },
    quickButton: {
      flex: 1,
      minHeight: 58,
      borderRadius: 15,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 12,
    },
    quickText: { fontFamily: fonts.bold, fontSize: 13.5, color: colors.ink },
    verseCard: {
      backgroundColor: colors.peach,
      borderRadius: 17,
      padding: 15,
      gap: 8,
      borderWidth: 1,
    },
    verse: { fontFamily: fonts.italic, fontSize: 17, lineHeight: 24, color: colors.ink },
    verseCaption: { fontFamily: fonts.bold, fontSize: 9.5, color: '#765721', letterSpacing: 1.6 },
    verseLink: { fontFamily: fonts.bold, fontSize: 12, color: '#765721' },
    verseSheetText: { fontFamily: fonts.italic, fontSize: 19, lineHeight: 30, color: colors.ink },
    verseBibleButton: {
      borderRadius: 13,
      minHeight: 48,
      paddingHorizontal: 16,
      backgroundColor: colors.soft,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 9,
      marginTop: 6,
    },
    verseBibleText: { fontFamily: fonts.bold, fontSize: 13.5, color: colors.ink },
    sectionTitle: { fontFamily: fonts.serif, fontSize: 21, color: colors.ink },
    growItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 11,
      minHeight: 52,
    },
    growThumb: {
      width: 37,
      height: 37,
      borderRadius: 11,
      backgroundColor: colors.soft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    growTitle: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
    growMeta: { fontFamily: fonts.body, fontSize: 11.5, color: colors.muted },
    footer: {
      fontFamily: fonts.body,
      fontSize: 10,
      textAlign: 'center',
      color: '#8A9485',
      marginTop: 3,
    },
  });
