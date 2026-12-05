import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { navigate, openTab } from '../navigation/actions';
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
  streakCopy,
  weeklyInsight,
  type MoodDay,
} from '../lib/journey-kit';
import { pickVerseOfDay, type VerseOfDay } from '../lib/verse-of-the-day';
import { MoodCalendar } from '../components/mood-calendar';
import { Body, fonts, Icon, Input, Label, Screen, Title, useUi, type IconName } from '../components/ui';
export default function Today() {
  const { colors, styles } = useUi();
  const local = makeLocal(colors);
  const { language, user, devotionals: cachedDevotionals, rememberDevotionals } = useApp();
  const sw = language === 'sw';
  const [journeyDone, setJourneyDone] = useState(false);
  const [moodToday, setMoodToday] = useState<MoodEntry | null>(null);
  const [moodNote, setMoodNote] = useState('');
  const [noteSaved, setNoteSaved] = useState(false);
  const [moodDays, setMoodDays] = useState<MoodDay[]>([]);
  const [status, setStatus] = useState<JourneyStatus | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [backfilling, setBackfilling] = useState(false);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useLiveRefresh(
    useCallback(
      async (signal) => {
        const items = await api<Devotional[]>('/devotionals', { signal, cache: 'no-store' });
        if (!signal.aborted && items.length) rememberDevotionals(items);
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
  const text = devotionalText(devotional, language);
  // The check-in note lives on the Today card now; Journey reads it prefilled.
  useEffect(() => {
    setMoodNote(moodToday?.note ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moodToday?.day]);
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
  const todayDay = localDay();
  const streak = status?.streak ?? null;
  const completedToday = journeyDone || Boolean(status?.completed);
  const cardCopy = user && streak ? streakCopy(streak, completedToday, language) : null;
  const graceDays = status?.streak?.gracedDates ?? [];
  const calendarMonths = moodCalendar(moodDays, graceDays, todayDay, 3, language);
  const insight = weeklyInsight(moodDays, language);
  const backfillEligible =
    Boolean(user) &&
    !completedToday &&
    streak?.lastCompletedDate != null &&
    calendarDaysBetween(streak.lastCompletedDate, todayDay) === 1;
  return (
    <Screen>
      <View style={{ gap: 10 }}>
        <Label>{date.toUpperCase()}</Label>
        <Title>{sw ? 'Mwanga mdogo\nkwa siku yako.' : 'A little light\nfor your day.'}</Title>
        <Body muted>
          {sw ? 'Tulia. Soma. Kua katika tumaini.' : 'Slow down. Find your peace. Grow in hope.'}
        </Body>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Read today's devotional"
        onPress={() => navigate('Devotional', { id: devotional.id })}
      >
        <LinearGradient colors={[colors.hero, colors.heroEnd]} style={local.hero}>
          <View pointerEvents="none" style={local.orbit} />
          <View pointerEvents="none" style={local.orbit2} />
          <View pointerEvents="none" style={local.sun} />
          <View style={styles.row}>
            <View style={local.heroBadge}>
              <Icon name="sparkles-outline" color="#E7D8AD" size={13} />
              <Text style={local.heroBadgeText}>
                {sw ? 'TAFAKARI YA LEO' : 'TODAY’S DEVOTIONAL'}
              </Text>
            </View>
            <Text style={local.minutes}>
              {devotional.minutes} {sw ? 'dakika' : 'min read'}
            </Text>
          </View>
          <Text style={local.heroTitle}>{text.title}</Text>
          <Text style={local.heroSubtitle}>{text.subtitle}</Text>
          <View style={local.heroReference}>
            <Icon name="book-outline" color="#D5DCC9" size={15} />
            <Text style={local.heroReferenceText}>{formatReference(devotional, language)}</Text>
          </View>
          <View style={local.heroButton}>
            <Text style={local.heroButtonText}>
              {sw ? 'Anza kutafakari' : 'Begin your reflection'}
            </Text>
            <Icon name="arrow-forward" size={19} />
          </View>
        </LinearGradient>
      </Pressable>
      <View style={[styles.card, { backgroundColor: colors.soft, gap: 16 }]}>
        <View style={styles.row}>
          <Icon name="trail-sign-outline" size={22} color={colors.green} />
          <Label>{sw ? 'SAFARI YA KILA SIKU' : 'DAILY JOURNEY'}</Label>
        </View>
        <View style={{ gap: 6 }}>
          <Text style={local.journeyTitle}>
            {cardCopy
              ? cardCopy.headline
              : completedToday
                ? sw
                  ? 'Safari ya leo imekamilika'
                  : 'Today’s journey is complete'
                : sw
                  ? 'Anza safari ya leo'
                  : 'Begin today’s journey'}
          </Text>
          <Body muted>
            {cardCopy
              ? cardCopy.detail
              : completedToday
                ? sw
                  ? 'Umetulia leo. Rudi kesho.'
                  : 'You slowed down today. Come back tomorrow.'
                : sw
                  ? 'Hatua za utulivu: moyo wako, Neno, tafakari, daftari, maombi.'
                  : 'Calm steps: your heart, the Word, reflection, journal, prayer.'}
          </Body>
        </View>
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
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open today's journey"
          onPress={() => navigate('Journey')}
          style={local.journeyButton}
        >
          <Text style={local.journeyButtonText}>
            {completedToday
              ? (sw ? 'Rudia hatua za leo' : 'Revisit today’s steps')
              : progress && progress > 0
                ? (sw ? `Endelea · ${progress} kati ya 7` : `Continue · ${progress} of 7`)
                : (sw ? 'Anza safari ya leo' : 'Begin today’s journey')}
          </Text>
          <Icon name="arrow-forward" size={18} color={colors.ink} />
        </Pressable>
      </View>
      <View style={{ gap: 12 }}>
        <Label>{sw ? 'MOYO WAKO LEO' : 'YOUR HEART TODAY'}</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {JOURNEY_MOODS.map((item) => {
            const active = moodToday?.mood === item.id;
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
                  void saveMoodEntry(item.id, moodNote).catch(() => undefined);
                }}
                style={[local.moodChip, active && { borderColor: colors.green, backgroundColor: colors.soft }]}
              >
                <Icon name={item.icon as IconName} size={14} color={active ? colors.green : colors.muted} />
                <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.ink }}>
                  {sw ? item.sw : item.en}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {moodToday ? (
          <Body muted>
            {sw ? 'Imehifadhiwa. Unaweza kubadilisha wakati wowote.' : 'Saved. You can update it any time.'}
          </Body>
        ) : null}
        <View style={{ gap: 8 }}>
          <Label>{sw ? 'CHAGUO LA HIYARI (SI LA LAZIMA)' : 'OPTIONAL NOTE'}</Label>
          <Input
            multiline
            value={moodNote}
            maxLength={280}
            onChangeText={handleNoteChange}
            placeholder={sw ? 'Maneno machache ya moyo…' : 'A few words for your heart…'}
          />
          {noteSaved ? (
            <Text style={{ fontFamily: fonts.body, fontSize: 11, color: colors.muted }}>
              {sw ? '✓ Imehifadhiwa' : '✓ Saved'}
            </Text>
          ) : null}
        </View>
        <View
          accessible
          accessibilityLabel={`${sw ? 'Moyo wako kwa muda' : 'Your heart over time'}${insight ? `, ${insight}` : ''}`}
          style={{ gap: 10 }}
        >
          <Label>{sw ? 'MOYO WAKO KWA MUDA' : 'YOUR HEART OVER TIME'}</Label>
          <MoodCalendar months={calendarMonths} language={language} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {(
              [
                [colors.gold, sw ? 'Shukrani · Furaha' : 'Grateful · Joyful'],
                [colors.green, sw ? 'Amani · Tumaini' : 'Peaceful · Hopeful'],
                [colors.soft, sw ? 'bado' : 'not yet'],
              ] as [string, string][]
            ).map(([swatch, text]) => (
              <View key={text} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 3,
                    backgroundColor: swatch,
                    borderWidth: 1,
                    borderColor: colors.line,
                  }}
                />
                <Text style={{ fontFamily: fonts.body, fontSize: 10, color: colors.muted }}>{text}</Text>
              </View>
            ))}
          </View>
          <Body muted>
            {insight ??
              (sw
                ? 'Siku zinaandikwa hapa — rangi ya kila mraba ni moyo wako wa siku hiyo.'
                : 'Your days gather here — each square is that day’s heart.')}
          </Body>
        </View>
      </View>
      <View style={{ gap: 14 }}>
        <Label>{sw ? 'NAFASI KWA NAFSI YAKO' : 'MAKE ROOM FOR YOUR SOUL'}</Label>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => openTab('Bible')}
            style={local.quickCard}
          >
            <View style={local.quickIcon}>
              <Icon name="book-outline" />
            </View>
            <Text style={local.quickTitle}>{sw ? 'Fungua Biblia' : 'Open your Bible'}</Text>
            <Text style={local.quickText}>
              {sw ? 'Neno kwa kila hatua' : 'A word for every season'}
            </Text>
            <Icon name="arrow-forward" size={17} color={colors.muted} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => openTab('Notebook')}
            style={[local.quickCard, { backgroundColor: colors.peach }]}
          >
            <View style={[local.quickIcon, { backgroundColor: '#E7E2CF' }]}>
              <Icon name="create-outline" />
            </View>
            <Text style={local.quickTitle}>{sw ? 'Weka mawazo' : 'Capture a thought'}</Text>
            <Text style={local.quickText}>
              {sw ? 'Nafasi ya kutafakari' : 'Your space to reflect'}
            </Text>
            <Icon name="arrow-forward" size={17} color={colors.muted} />
          </Pressable>
        </View>
      </View>
      {verse ? (
        <View style={local.verseCard}>
          <View style={styles.row}>
            <Label>{sw ? 'NENO LA KUKUBEBA' : 'A WORD TO CARRY WITH YOU'}</Label>
            <Icon name="leaf-outline" size={19} color={colors.green} />
          </View>
          <Text style={local.verse}>{verse}</Text>
          <Text style={local.verseCaption}>
            {verseRef
              ? formatReference({ ...verseRef, verseStart: verseRef.verseStart }, language).toUpperCase()
              : ''}
          </Text>
        </View>
      ) : null}
      {devotionals[1] ? (
        <View style={{ gap: 14 }}>
          <View style={styles.row}>
            <Text style={local.sectionTitle}>{sw ? 'Endelea kukua' : 'Keep growing'}</Text>
            <Icon name="leaf-outline" size={17} />
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => navigate('Devotional', { id: devotionals[1].id })}
            style={local.nextCard}
          >
            <View style={local.nextIcon}>
              <Icon name="water-outline" size={23} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ fontFamily: fonts.medium, color: colors.ink, fontSize: 15 }}>
                {devotionalText(devotionals[1], language).title}
              </Text>
              <Text style={local.quickText}>
                {formatReference(devotionals[1], language)} · {devotionals[1].minutes} min
              </Text>
            </View>
            <Icon name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Browse past devotionals"
        onPress={() => navigate('DevotionalArchive')}
        style={[styles.card, { backgroundColor: colors.soft, gap: 14 }]}
      >
        <View style={styles.row}>
          <Icon name="library-outline" color={colors.green} size={26} />
          <Icon name="arrow-forward" size={20} />
        </View>
        <View style={{ gap: 7 }}>
          <Text style={local.sectionTitle}>{sw ? 'Tafakari zilizopita' : 'Past devotionals'}</Text>
          <Body muted>
            {sw
              ? 'Rudia neno lililokupa tumaini. Tafuta kwa kichwa au tarehe.'
              : 'Return to a word that stayed with you. Browse by title or date.'}
          </Body>
        </View>
      </Pressable>
      <Text style={local.footer}>
        {sw
          ? 'Imara katika Neno. Tunakua katika tumaini.'
          : 'Rooted in Scripture. Growing in hope.'}
      </Text>
    </Screen>
  );
}
const makeLocal = (colors: import('../lib/themes').Palette) =>
  StyleSheet.create({
    logo: {
      width: 36,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      backgroundColor: '#EBEBD9',
    },
    wordmark: { fontFamily: fonts.serif, fontSize: 18, color: colors.ink },
    hero: { borderRadius: 26, padding: 24, overflow: 'hidden', gap: 15 },
    heroBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: '#FFFFFF12',
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 20,
    },
    heroBadgeText: { fontFamily: fonts.bold, fontSize: 8, letterSpacing: 1.25, color: '#E7D8AD' },
    minutes: { fontFamily: fonts.body, color: '#C6D3C2', fontSize: 10 },
    heroTitle: {
      fontFamily: fonts.serif,
      fontSize: 31,
      lineHeight: 40,
      color: '#FFFEF4',
      maxWidth: 265,
      marginTop: 10,
    },
    heroSubtitle: {
      fontFamily: fonts.body,
      color: '#D3DDCB',
      fontSize: 13,
      lineHeight: 22,
      maxWidth: 250,
    },
    heroReference: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    heroReferenceText: { color: '#DFE6D8', fontFamily: fonts.medium, fontSize: 12 },
    heroButton: {
      backgroundColor: colors.background,
      borderRadius: 14,
      padding: 16,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 8,
    },
    heroButtonText: { fontFamily: fonts.bold, fontSize: 13, color: colors.ink },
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
    quickCard: { flex: 1, borderRadius: 20, backgroundColor: colors.soft, padding: 18, gap: 10 },
    quickIcon: {
      width: 37,
      height: 37,
      backgroundColor: colors.line,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    quickTitle: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
    quickText: { fontFamily: fonts.body, fontSize: 11, lineHeight: 17, color: colors.muted },
    journeyTitle: { fontFamily: fonts.serif, fontSize: 22, color: colors.ink },
    journeyButton: {
      backgroundColor: colors.background,
      borderRadius: 14,
      padding: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    journeyButtonText: { fontFamily: fonts.bold, fontSize: 13, color: colors.ink },
    backfillChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: 12,
      backgroundColor: '#E7ECE4',
    },
    backfillText: { fontFamily: fonts.medium, fontSize: 12, color: colors.ink, flex: 1 },
    moodChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      paddingVertical: 9,
      paddingHorizontal: 13,
      borderRadius: 14,
      borderWidth: 1.5,
      borderColor: colors.line,
    },
    verseCard: {
      backgroundColor: colors.peach,
      borderRadius: 22,
      padding: 22,
      gap: 18,
      borderWidth: 1,
      borderColor: colors.line,
    },
    verse: { fontFamily: fonts.italic, fontSize: 20, lineHeight: 31, color: colors.ink },
    verseCaption: { fontFamily: fonts.bold, fontSize: 9, color: '#8C7955', letterSpacing: 2 },
    sectionTitle: { fontFamily: fonts.serif, fontSize: 23, color: colors.ink },
    nextCard: {
      padding: 16,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 18,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: '#FFFFFF80',
    },
    nextIcon: {
      width: 45,
      height: 49,
      borderRadius: 15,
      backgroundColor: '#E7ECE4',
      alignItems: 'center',
      justifyContent: 'center',
    },
    footer: {
      fontFamily: fonts.body,
      fontSize: 10,
      textAlign: 'center',
      color: '#8A9485',
      marginTop: 3,
    },
  });
