// The daily journey: one guided flow — mood, Scripture, reading, reflection,
// journal, prayer, completion. Offline-first: every write lands on the device
// immediately and syncs through the outbox when a connection exists.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { goBack, navigate, openBible, openTab } from '../navigation/actions';
import { devotionalText, formatReference, type Devotional } from '@bhope/shared';
import { useApp } from '../lib/context';
import { getPassage } from '../lib/storage';
import { getJournalEntry, getMoodEntry, markJourneyComplete, saveJournalEntry, saveMoodEntry, flushOutbox, fetchJourneyStatus } from '../lib/journey';
import { JOURNEY_MOODS, streakCopy, localDay, type StreakInfo } from '../lib/journey-kit';
import { Body, Button, fonts, Icon, IconButton, Input, Label, Screen, useUi, type IconName } from '../components/ui';

const STEP_TITLES = [
  { en: 'How is your heart today?', sw: 'Moyo wako uko hivi vipi leo?' },
  { en: 'A word for today', sw: 'Neno la leo' },
  { en: 'Take it in', sw: 'Pokea neno' },
  { en: 'Sit with the question', sw: 'Kaa na swali' },
  { en: 'Your journal', sw: 'Daftari yako' },
  { en: 'A moment of prayer', sw: 'Muda wa kuombea' },
  { en: 'Journey complete', sw: 'Safari imekamilika' },
] as const;

const STEP_HINTS = [
  { en: 'One tap. No wrong answers, and nobody sees this but you.', sw: 'Bofya moja. Hakuna jibu lisilofaa, wewe mwenyewe tu huona.' },
  { en: 'Read it slowly. You can open the whole chapter any time.', sw: 'Soma taratibu. Unaweza kufungua mtaaswa wowote wakati wowote.' },
  { en: 'Let the reflection settle before you write anything.', sw: 'Acha tafakari itulie kabla ya kuandika.' },
  { en: 'There is no mark for this. Only honesty.', sw: 'Hakuna alama hapa. Ukweli tu.' },
  { en: 'Your words are yours. They save on this device and export any time.', sw: 'Maneno yako ni yako. Yanahifadhiwa kifaanv na kuletwa nje wakati wowote.' },
  { en: 'Use the prayer, or sit quietly. Both count.', sw: 'Tumia maombi, au tulia kimya. Vyote viwili ni sawa.' },
  { en: 'Come back tomorrow. Miss a day — your place is kept, quietly.', sw: 'Rudi kesho. Ukikosa siku, nafasi yako inashikiliwa kwa upole.' },
] as const;

export default function Journey() {
  const { colors, styles } = useUi();
  const { language, devotionals, user } = useApp();
  const sw = language === 'sw';
  const devotional: Devotional | undefined = devotionals[0];
  const text = devotional ? devotionalText(devotional, language) : undefined;
  const day = localDay();

  const [step, setStep] = useState(0);
  const [mood, setMood] = useState<string | null>(null);
  const [moodNote, setMoodNote] = useState('');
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
  const journalTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    void getMoodEntry(day).then((entry) => {
      if (active && entry) {
        setMood(entry.mood);
        setMoodNote(entry.note);
      }
    });
    return () => {
      active = false;
    };
  }, [day]);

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
        if (status?.streak) setReveal(status.streak);
      }
    } catch {
      /* completion is already on the device; the next flush syncs it */
    } finally {
      setBusy(false);
      setStep(6);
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
        {step < 6 ? <IconButton name="arrow-back" label="Go back" onPress={back} /> : <View style={{ width: 40 }} />}
        <View style={{ flex: 1, gap: 8 }}>
          <Text style={{ fontFamily: fonts.serif, fontSize: 21, color: colors.ink }}>
            {sw ? 'Safari ya leo' : 'Today’s journey'}
          </Text>
          {step < 6 ? (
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
          {moodEntry ? (
            <View style={{ gap: 10 }}>
              <Label>{sw ? 'CHAGUO LA HIYARI (SI LA LAZIMA)' : 'OPTIONAL NOTE'}</Label>
              <Input
                multiline
                value={moodNote}
                maxLength={280}
                onChangeText={setMoodNote}
                placeholder={sw ? 'Maneno machache ya moyo…' : 'A few words for your heart…'}
              />
              <Button secondary onPress={() => void saveMoodEntry(mood!, moodNote, day).then(() => setStep(1))}>
                {sw ? 'Hifadhi na endelea' : 'Save and continue'}
              </Button>
            </View>
          ) : null}
        </View>
      ) : null}

      {step === 1 ? (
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
      ) : null}

      {step === 2 ? (
        <View style={{ gap: 22 }}>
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
          <Button secondary icon="arrow-forward" onPress={() => navigate('Devotional', { id: devotional.id })}>
            {sw ? 'Fungua tafakari kamili' : 'Open the full reading'}
          </Button>
        </View>
      ) : null}

      {step === 3 ? (
        <View style={[styles.card, { backgroundColor: colors.peach, gap: 14 }]}>
          <Label>{sw ? 'SWALI KWA MOYO' : 'TAKE IT TO HEART'}</Label>
          <Text style={{ fontFamily: fonts.serif, fontSize: 23, lineHeight: 33, color: colors.ink }}>
            {text.question}
          </Text>
        </View>
      ) : null}

      {step === 4 ? (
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

      {step === 5 ? (
        <View style={{ gap: 16 }}>
          <Text
            style={{ fontFamily: fonts.italic, fontSize: 19, lineHeight: 31, color: colors.green }}
          >
            {text.prayer}
          </Text>
        </View>
      ) : null}

      {step === 6 ? (
        <View style={{ gap: 24 }}>
          <View style={[styles.card, { backgroundColor: colors.soft, gap: 10, alignItems: 'center', paddingVertical: 30 }]}>
            <Icon name={reveal && reveal.currentStreak > 0 ? 'flame-outline' : 'leaf-outline'} size={34} color={colors.green} />
            {reveal ? (
              <>
                <Text style={{ fontFamily: fonts.serif, fontSize: 42, color: colors.ink }}>
                  {streakCopy(reveal, true, language).headline}
                </Text>
                <Body muted style={{ textAlign: 'center' }}>
                  {streakCopy(reveal, true, language).detail}
                </Body>
                {reveal.longestStreak > reveal.currentStreak ? (
                  <Body muted>
                    {sw
                      ? `Mstari wako mrefu zaidi: siku ${reveal.longestStreak}`
                      : `Your longest so far: ${reveal.longestStreak} days`}
                  </Body>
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
              </>
            )}
          </View>
          <Button onPress={() => openTab('Today')}>{sw ? 'Rudi leo' : 'Return to today'}</Button>
        </View>
      ) : null}

      {step > 0 && step < 6 ? (
        <Button
          onPress={() => (step === 5 ? void complete() : setStep(step + 1))}
          busy={busy}
          icon={step === 5 ? 'checkmark-outline' : 'arrow-forward'}
        >
          {step === 5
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
