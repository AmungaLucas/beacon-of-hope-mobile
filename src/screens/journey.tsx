// The daily journey, restructured to five steps — Heart, Word, Journal,
// Prayer, Complete. "Sit with the question" and "Take it in" folded into the
// Word step so the Scripture, reflection and question read as one moment.
// The heart step never re-asks: when Today already holds the check-in, it
// shows the summary and continues. Offline-first: every write lands on the
// device immediately and syncs through the outbox when a connection exists.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { goBack, navigate, openBible, openTab } from '../navigation/actions';
import { devotionalText, formatReference, publicationDay, type Devotional } from '@bhope/shared';
import { useApp } from '../lib/context';
import { getPassage } from '../lib/storage';
import {
  clearJourneyProgress,
  countJourneyCompletions,
  fetchJourneyStatus,
  flushOutbox,
  getJourneyProgress,
  getJournalEntry,
  getMoodEntry,
  isJourneyCompleted,
  listMoodDays,
  markJourneyComplete,
  saveJournalEntry,
  saveJourneyProgress,
  saveMoodEntry,
} from '../lib/journey';
import {
  JOURNEY_MOODS,
  MOOD_TONE_COLORS,
  addCalendarDays,
  journeyCountCopy,
  localDay,
  moodTone,
  streakCopy,
  streakMilestone,
  weekRecap,
  weekSquares,
  weekStrip,
  type MoodDay,
  type StreakInfo,
} from '../lib/journey-kit';
import { Body, Button, fonts, Icon, IconButton, Input, Label, Screen, useUi, type IconName } from '../components/ui';

const STEP_TITLES = [
  { en: 'How is your heart today?', sw: 'Moyo wako uko hivi vipi leo?' },
  { en: 'A word for today', sw: 'Neno la leo' },
  { en: 'Your journal', sw: 'Daftari yako' },
  { en: 'A moment of prayer', sw: 'Muda wa kuombea' },
  { en: 'Journey complete', sw: 'Safari imekamilika' },
] as const;

const STEP_HINTS = [
  { en: 'One tap. No wrong answers, and nobody sees this but you.', sw: 'Bofya moja. Hakuna jibu lisilofaa, wewe mwenyewe tu huona.' },
  { en: 'Read it slowly. Let the question settle before you write anything.', sw: 'Soma taratibu. Acha swali litulie kabla ya kuandika.' },
  { en: 'Your words are yours. They save on this device and export any time.', sw: 'Maneno yako ni yako. Yanahifadhiwa kifaanv na kuletwa nje wakati wowote.' },
  { en: 'Use the prayer, or sit quietly. Both count.', sw: 'Tumia maombi, au tulia kimya. Vyote viwili ni sawa.' },
  { en: 'Come back tomorrow. Miss a day — your place is kept, quietly.', sw: 'Rudi kesho. Ukikosa siku, nafasi yako inashikiliwa kwa upole.' },
] as const;

const LAST_STEP = 3; // prayer — the step whose button completes the journey
const COMPLETE_STEP = 4; // the celebration

export default function Journey() {
  const { colors, styles } = useUi();
  const local = makeLocal(colors);
  const { language, devotionals, user } = useApp();
  const sw = language === 'sw';
  const devotional: Devotional | undefined = devotionals[0];
  const text = devotional ? devotionalText(devotional, language) : undefined;
  const day = localDay();
  const tomorrow = addCalendarDays(day, 1);
  const tomorrowTeaser =
    devotionals.find((item) => publicationDay(item.publishAt) === tomorrow) ?? null;

  const [step, setStep] = useState(0);
  const [mood, setMood] = useState<string | null>(null);
  const [moodNote, setMoodNote] = useState('');
  const [preFilled, setPreFilled] = useState(false);
  const [showChips, setShowChips] = useState(false);
  const [weekMood, setWeekMood] = useState<MoodDay[]>([]);
  const [gracedDates, setGracedDates] = useState<string[]>([]);
  const [verses, setVerses] = useState<{ key: string; verses: { verse: number; text: string }[] }>({
    key: '',
    verses: [],
  });
  const readingKey = `${devotional?.id ?? ''}:${language}`;
  const versesForStep = verses.key === readingKey ? verses.verses : [];
  const loadingVerses = verses.key !== readingKey;
  const [journal, setJournal] = useState('');
  const [journalSaved, setJournalSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reveal, setReveal] = useState<StreakInfo | null>(null);
  const [totalJourneys, setTotalJourneys] = useState<number | null>(null);
  const journalTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    void getMoodEntry(day).then((entry) => {
      if (!active || !entry) return;
      setMood(entry.mood);
      setMoodNote(entry.note);
      setPreFilled(true); // checked in from the Today card — never ask twice
    });
    void listMoodDays(7).then((days) => {
      if (active) setWeekMood(days);
    });
    void countJourneyCompletions().then((total) => {
      if (active) setTotalJourneys(total);
    });
    void (async () => {
      const [saved, done] = await Promise.all([getJourneyProgress(day), isJourneyCompleted(day)]);
      if (active && !done && saved && saved >= 1 && saved <= LAST_STEP) setStep(saved);
    })();
    return () => {
      active = false;
    };
  }, [day]);

  // The Today card resumes from here ("Continue · N of 5"); completing clears it.
  useEffect(() => {
    if (step >= 1 && step <= LAST_STEP) void saveJourneyProgress(day, step);
    if (step === COMPLETE_STEP) void clearJourneyProgress(day);
  }, [step, day]);

  useEffect(() => {
    let active = true;
    if (!devotional) return;
    getPassage(devotional, language)
      .then((passage) => {
        if (!active) return;
        setVerses({
          key: readingKey,
          verses: passage.map((verse) => ({ verse: verse.verse, text: verse.text })),
        });
      })
      .catch(() => {
        if (active) setVerses({ key: readingKey, verses: [] });
      });
    return () => {
      active = false;
    };
  }, [devotional, language, readingKey]);

  useEffect(() => {
    let active = true;
    void getJournalEntry(day).then((entry) => {
      if (active && entry?.body) setJournal(entry.body);
    });
    return () => {
      active = false;
    };
  }, [day]);

  const queueJournalSave = useCallback(
    (value: string) => {
      setJournal(value);
      setJournalSaved(false);
      if (journalTimer.current) clearTimeout(journalTimer.current);
      journalTimer.current = setTimeout(() => {
        void saveJournalEntry(value, {
          devotionalId: devotional?.id ?? '',
          prompt: text?.question ?? '',
          day,
        })
          .then(() => setJournalSaved(true))
          .catch(() => undefined);
      }, 900);
    },
    [devotional?.id, text?.question, day],
  );

  useEffect(
    () => () => {
      if (journalTimer.current) clearTimeout(journalTimer.current);
    },
    [],
  );

  const moodEntry = useMemo(() => JOURNEY_MOODS.find((item) => item.id === mood), [mood]);

  async function pickMood(id: string) {
    setMood(id);
    try {
      await saveMoodEntry(id, moodNote, day);
    } catch {
      /* local-first: the outbox retry covers sync, the step continues offline */
    }
    setStep(1);
  }

  async function complete() {
    if (!devotional) return;
    setBusy(true);
    try {
      await markJourneyComplete(devotional.id, 'journey', day);
      await flushOutbox();
      if (user) {
        const status = await fetchJourneyStatus(day);
        if (status?.streak) {
          setReveal(status.streak);
          setGracedDates(status.streak.gracedDates ?? []);
        }
      }
    } catch {
      /* completion is already on the device; the next flush syncs it */
    } finally {
      setBusy(false);
      void countJourneyCompletions().then((total) => setTotalJourneys(total));
      setStep(COMPLETE_STEP);
    }
  }

  function back() {
    if (step === 0) goBack();
    else setStep(step - 1);
  }

  const header = (
    <View
      style={{
        paddingHorizontal: 16,
        paddingTop: 10,
        paddingBottom: 14,
        borderBottomWidth: 1,
        borderBottomColor: colors.line,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {step < COMPLETE_STEP ? <IconButton name="arrow-back" label="Go back" onPress={back} /> : <View style={{ width: 40 }} />}
        <View style={{ flex: 1, gap: 8 }}>
          <Text style={{ fontFamily: fonts.serif, fontSize: 21, color: colors.ink }}>
            {sw ? 'Safari ya leo' : 'Today’s journey'}
          </Text>
          {step < COMPLETE_STEP ? (
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {STEP_TITLES.map((_, index) => (
                <View
                  key={index}
                  style={{
                    height: 5,
                    flex: 1,
                    borderRadius: 3,
                    backgroundColor: index <= step ? colors.green : colors.line,
                  }}
                />
              ))}
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );

  if (!devotional || !text)
    return (
      <Screen safeTop safeBottom header={header}>
        <Body>
          {sw
            ? 'Tafakari ya leo bado inaandaliwa. Rudi hivi karibuni.'
            : 'Today’s reading is still on its way. Check back shortly.'}
        </Body>
        <Button secondary onPress={() => openTab('Today')}>
          {sw ? 'Rudi leo' : 'Return to today'}
        </Button>
      </Screen>
    );

  const hint = STEP_HINTS[step];
  const streak = reveal;
  const milestone = streak ? streakMilestone(streak.currentStreak) : null;
  const onMilestone = Boolean(milestone?.current && milestone.current.day === streak?.currentStreak);
  const countCopy = totalJourneys && totalJourneys > 0 ? journeyCountCopy(totalJourneys, language) : null;
  const recap = weekRecap(weekStrip(weekMood, gracedDates, day), language);

  return (
    <Screen safeTop safeBottom header={header} contentStyle={{ gap: 26 }}>
      <View style={{ gap: 6 }}>
        <Text accessibilityRole="header" style={{ fontFamily: fonts.serif, fontSize: 27, lineHeight: 36, color: colors.ink }}>
          {STEP_TITLES[step][sw ? 'sw' : 'en']}
        </Text>
        <Body muted>{hint[sw ? 'sw' : 'en']}</Body>
      </View>

      {step === 0 ? (
        <View style={{ gap: 22 }}>
          {preFilled && moodEntry && !showChips ? (
            // One check-in, one home: the journey acknowledges, never re-asks.
            <View style={[styles.card, { backgroundColor: colors.soft, gap: 12 }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 20,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: MOOD_TONE_COLORS[moodTone(moodEntry.id)],
                  }}
                >
                  <Icon name={moodEntry.icon as IconName} size={19} color={colors.ink} />
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={{ fontFamily: fonts.medium, fontSize: 15, color: colors.ink }}>
                    {sw ? moodEntry.sw : moodEntry.en}
                  </Text>
                  <Body muted style={{ fontSize: 12 }}>
                    {sw ? 'Umehakiki leo — moyo wako umeshika nafasi yake.' : 'You checked in today — your heart holds its place here.'}
                  </Body>
                </View>
                <Icon name="checkmark-circle" size={20} color={colors.green} />
              </View>
              <Button onPress={() => setStep(1)} icon="arrow-forward">
                {sw ? 'Endelea na neno la leo' : 'Continue to today’s word'}
              </Button>
              <Pressable accessibilityRole="button" onPress={() => setShowChips(true)}>
                <Text style={{ fontFamily: fonts.body, fontSize: 12, color: colors.muted, textAlign: 'center' }}>
                  {sw ? 'Sio sahihi? Gusa kubadilisha.' : 'Not quite right? Tap to adjust.'}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {JOURNEY_MOODS.map((item) => {
                const active = mood === item.id;
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityLabel={sw ? item.sw : item.en}
                    accessibilityState={{ selected: active }}
                    onPress={() => void pickMood(item.id)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                      paddingVertical: 12,
                      paddingHorizontal: 16,
                      borderRadius: 16,
                      borderWidth: 2,
                      borderColor: active ? colors.green : colors.line,
                      backgroundColor: active ? colors.soft : 'transparent',
                    }}
                  >
                    <Icon name={item.icon as IconName} size={17} color={active ? colors.green : colors.muted} />
                    <Text style={{ fontFamily: fonts.medium, fontSize: 14, color: colors.ink }}>
                      {sw ? item.sw : item.en}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
          {preFilled && moodEntry && showChips ? (
            <Body muted>
              {sw
                ? 'Gusa hali mpya — andiko lako linabaki.'
                : 'Tap a new feeling — your note stays with it.'}
            </Body>
          ) : null}
        </View>
      ) : null}

      {step === 1 ? (
        <View style={{ gap: 20 }}>
          <View style={[styles.card, { backgroundColor: colors.soft, gap: 16 }]}>
            <Label>{formatReference(devotional, language).toUpperCase()}</Label>
            {loadingVerses ? (
              <ActivityIndicator color={colors.green} />
            ) : versesForStep.length ? (
              versesForStep.map((verse) => (
                <Text
                  key={verse.verse}
                  style={{ fontFamily: fonts.serif, fontSize: 19, lineHeight: 32, color: colors.ink }}
                >
                  <Text style={{ fontSize: 11, color: colors.muted }}>{verse.verse} </Text>
                  {verse.text}
                </Text>
              ))
            ) : (
              <Body muted>
                {sw ? 'Kifungu hakipatikani kwa sasa.' : 'The passage is not available right now.'}
              </Body>
            )}
            <Button secondary icon="book-outline" onPress={() => openBible(devotional)}>
              {sw ? 'Soma katika Biblia' : 'Read in Bible'}
            </Button>
          </View>
          <View style={{ gap: 8 }}>
            <Text style={{ fontFamily: fonts.medium, fontSize: 15, color: colors.green }}>
              {text.title}
            </Text>
            <Text
              selectable
              style={{ fontFamily: fonts.body, fontSize: 16, lineHeight: 26, color: colors.ink }}
            >
              {text.reflection}
            </Text>
          </View>
          <View style={[styles.card, { backgroundColor: colors.peach, gap: 14 }]}>
            <Label>{sw ? 'SWALI KWA MOYO' : 'TAKE IT TO HEART'}</Label>
            <Text style={{ fontFamily: fonts.serif, fontSize: 23, lineHeight: 33, color: colors.ink }}>
              {text.question}
            </Text>
          </View>
        </View>
      ) : null}

      {step === 2 ? (
        <View style={{ gap: 12 }}>
          <Input
            multiline
            value={journal}
            onChangeText={queueJournalSave}
            placeholder={sw ? 'Andika hapa… kila kitu kinahifadhiwa wakati unaandika.' : 'Write here… everything saves as you type.'}
            style={{ minHeight: 220, textAlignVertical: 'top', lineHeight: 24 }}
          />
          <Text style={{ fontFamily: fonts.body, fontSize: 11, color: colors.muted }}>
            {journalSaved
              ? sw
                ? '✓ Imehifadhiwa kifaanv'
                : '✓ Saved on this device'
              : sw
                ? 'Hujakamilika — tunahifadhi unapoandika'
                : 'It’s yours — we save as you write'}
          </Text>
        </View>
      ) : null}

      {step === 3 ? (
        <View style={{ gap: 16 }}>
          <Text
            style={{ fontFamily: fonts.italic, fontSize: 19, lineHeight: 31, color: colors.green }}
          >
            {text.prayer}
          </Text>
        </View>
      ) : null}

      {step === COMPLETE_STEP ? (
        <View style={{ gap: 22 }}>
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.soft,
                gap: 12,
                alignItems: 'center',
                paddingVertical: 30,
              },
              onMilestone && local.milestoneGlow,
            ]}
          >
            <View
              style={[
                local.revealBadge,
                onMilestone && { borderColor: colors.gold, borderWidth: 2 },
              ]}
            >
              <Icon
                name={streak && streak.currentStreak > 0 ? 'flame-outline' : 'leaf-outline'}
                size={52}
                color={streak && streak.currentStreak > 0 ? colors.gold : colors.green}
              />
            </View>
            {streak ? (
              <>
                <Text style={{ fontFamily: fonts.serif, fontSize: 40, color: colors.ink }}>
                  {streakCopy(streak, true, language).headline}
                </Text>
                <Body muted style={{ textAlign: 'center' }}>
                  {streakCopy(streak, true, language).detail}
                </Body>
                {milestone?.current ? (
                  <View style={[local.badge, onMilestone && { borderColor: colors.gold }]}>
                    <Icon name="sparkles-outline" size={14} color={colors.gold} />
                    <Text style={local.badgeText}>
                      {sw
                        ? `✦ ${milestone.current.name.sw}`
                        : `✦ Milestone reached — ${milestone.current.name.en}`}
                    </Text>
                  </View>
                ) : null}
                {milestone && milestone.daysToNext > 0 ? (
                  <Body muted style={{ textAlign: 'center', fontSize: 12 }}>
                    {sw
                      ? `${milestone.daysToNext} zaidi hadi “${milestone.next.name.sw}”.`
                      : `${milestone.daysToNext} more to “${milestone.next.name.en}”.`}
                  </Body>
                ) : null}
                <View style={local.weekRow}>
                  {weekSquares(weekMood, gracedDates, day).map((cell) => (
                    <View
                      key={cell.day}
                      testID={`reveal-square-${cell.day}`}
                      style={[
                        local.weekSquare,
                        {
                          backgroundColor: cell.mood ? MOOD_TONE_COLORS[moodTone(cell.mood)] : colors.soft,
                          borderWidth: cell.mood ? 0 : 1,
                          borderColor: colors.line,
                        },
                      ]}
                    />
                  ))}
                </View>
                <Text style={{ fontFamily: fonts.body, fontSize: 12, color: colors.muted, textAlign: 'center' }}>
                  {recap}
                </Text>
                {streak.longestStreak > 0 ? (
                  <View style={local.badge}>
                    <Icon name="trophy-outline" size={14} color={colors.gold} />
                    <Text style={local.badgeText}>
                      {sw
                        ? `Mstari mrefu zaidi: siku ${streak.longestStreak}`
                        : `Longest streak: ${streak.longestStreak} days`}
                    </Text>
                  </View>
                ) : null}
              </>
            ) : (
              <>
                <Text style={{ fontFamily: fonts.serif, fontSize: 30, color: colors.ink }}>
                  {sw ? 'Safari ya leo imekamilika' : 'Today’s journey is complete'}
                </Text>
                <Body muted style={{ textAlign: 'center' }}>
                  {sw
                    ? 'Kila kitu kimehifadhiwa kifaanv. Ingia ukati na kusawazika utakapokuwa mtandaoni.'
                    : 'Everything is saved on this device. Sign in and it will sync when you’re online.'}
                </Body>
                <View style={local.weekRow}>
                  {weekSquares(weekMood, gracedDates, day).map((cell) => (
                    <View
                      key={cell.day}
                      testID={`reveal-square-${cell.day}`}
                      style={[
                        local.weekSquare,
                        {
                          backgroundColor: cell.mood ? MOOD_TONE_COLORS[moodTone(cell.mood)] : colors.soft,
                          borderWidth: cell.mood ? 0 : 1,
                          borderColor: colors.line,
                        },
                      ]}
                    />
                  ))}
                </View>
                <Text style={{ fontFamily: fonts.body, fontSize: 12, color: colors.muted, textAlign: 'center' }}>
                  {recap}
                </Text>
              </>
            )}
            {countCopy ? (
              <Text
                style={[
                  { fontFamily: fonts.medium, fontSize: 13, color: colors.ink, textAlign: 'center' },
                  countCopy.milestone && { color: colors.gold },
                ]}
              >
                {countCopy.label}
              </Text>
            ) : null}
          </View>
          {tomorrowTeaser ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => navigate('Devotional', { id: tomorrowTeaser.id })}
              style={local.teaser}
            >
              <Icon name="leaf-outline" size={19} color={colors.green} />
              <View style={{ flex: 1, gap: 3 }}>
                <Label>{sw ? 'KESHO' : 'TOMORROW'}</Label>
                <Text style={{ fontFamily: fonts.medium, fontSize: 14, color: colors.ink }}>
                  {devotionalText(tomorrowTeaser, language).title}
                </Text>
              </View>
              <Icon name="arrow-forward" size={16} color={colors.muted} />
            </Pressable>
          ) : (
            <Body muted style={{ textAlign: 'center' }}>
              {sw
                ? 'Kesho kuna neno jipya la kukutana nawe.'
                : 'Tomorrow brings a fresh word to meet you.'}
            </Body>
          )}
          <Button onPress={() => openTab('Today')}>{sw ? 'Rudi leo' : 'Return to today'}</Button>
        </View>
      ) : null}

      {step > 0 && step < COMPLETE_STEP ? (
        <Button
          onPress={() => (step === LAST_STEP ? void complete() : setStep(step + 1))}
          busy={busy}
          icon={step === LAST_STEP ? 'checkmark-outline' : 'arrow-forward'}
        >
          {step === LAST_STEP
            ? sw
              ? 'Nimekamilika'
              : 'I’ve completed today’s journey'
            : sw
              ? 'Endelea'
              : 'Continue'}
        </Button>
      ) : null}
    </Screen>
  );
}

const makeLocal = (colors: import('../lib/themes').Palette) =>
  StyleSheet.create({
    revealBadge: {
      width: 104,
      height: 104,
      borderRadius: 52,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.line,
    },
    milestoneGlow: {
      shadowColor: '#E0B25A',
      shadowOpacity: 0.35,
      shadowRadius: 24,
      shadowOffset: { width: 0, height: 0 },
      elevation: 8,
    },
    weekRow: { flexDirection: 'row', gap: 6, marginTop: 4 },
    weekSquare: { width: 26, height: 26, borderRadius: 7 },
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 16,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.line,
    },
    badgeText: { fontFamily: fonts.medium, fontSize: 12, color: colors.ink },
    teaser: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 16,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: '#FFFFFF80',
    },
  });
