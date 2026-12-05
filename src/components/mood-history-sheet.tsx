// The history behind "View history" and the streak pill: the streak's warm
// words on top, then Week / Month tabs. The month tab carries the full
// calendar pager (90 days, grace rings, today pulsing) that used to sit on
// the home screen — same data, one tap deeper.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fonts, Icon, Sheet, useUi } from './ui';
import { HeartWeek } from './heart-week';
import { MoodCalendar } from './mood-calendar';
import {
  MOOD_TONE_COLORS,
  streakCopy,
  streakMilestone,
  weekRecap,
  type CalendarMonth,
  type StreakInfo,
  type WeekStripCell,
} from '../lib/journey-kit';

export function MoodHistorySheet({
  visible,
  onClose,
  language,
  streak,
  completedToday,
  weekDays,
  months,
  insight,
}: {
  visible: boolean;
  onClose: () => void;
  language: 'en' | 'sw';
  streak: StreakInfo | null;
  completedToday: boolean;
  weekDays: WeekStripCell[];
  months: CalendarMonth[];
  insight: string | null;
}) {
  const { colors } = useUi();
  const [tab, setTab] = useState<'week' | 'month'>('week');
  const sw = language === 'sw';
  const copy = streak ? streakCopy(streak, completedToday, language) : null;
  const milestone = streak ? streakMilestone(streak.currentStreak) : null;
  const recap = weekRecap(weekDays, language);

  const rangeLabel =
    weekDays.length === 7
      ? `${shortDay(weekDays[0].day, localeOf(language))} – ${shortDay(weekDays[6].day, localeOf(language))}`
      : '';

  return (
    <Sheet visible={visible} onClose={onClose} title={sw ? 'Moyo wako kwa muda' : 'Your heart over time'}>
      {copy ? (
        <View style={[styles.streak, { backgroundColor: colors.peach }]}>
          <Icon name={streak && streak.currentStreak > 0 ? 'flame-outline' : 'leaf-outline'} size={20} color={colors.gold} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontFamily: fonts.serif, fontSize: 17, color: colors.ink }}>{copy.headline}</Text>
            <Text style={{ fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: colors.muted }}>
              {copy.detail}
            </Text>
            {milestone && milestone.current ? (
              <Text style={{ fontFamily: fonts.medium, fontSize: 11.5, color: '#795119' }}>
                {sw
                  ? `✦ ${milestone.current.name.sw}`
                  : `✦ ${milestone.current.name.en}`}
                {milestone.daysToNext > 0
                  ? (sw
                      ? ` · ${milestone.daysToNext} zaidi hadi “${milestone.next.name.sw}”`
                      : ` · ${milestone.daysToNext} more to “${milestone.next.name.en}”`)
                  : ''}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}

      <View style={[styles.tabs, { backgroundColor: colors.soft }]}>
        {(
          [
            ['week', sw ? 'Wiki' : 'Week'],
            ['month', sw ? 'Mwezi' : 'Month'],
          ] as ['week' | 'month', string][]
        ).map(([value, label]) => (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityState={{ selected: tab === value }}
            onPress={() => setTab(value)}
            style={[styles.tab, tab === value && { backgroundColor: colors.green }]}
          >
            <Text style={[styles.tabText, { color: tab === value ? '#FFFFFF' : colors.muted }]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {tab === 'week' ? (
        <View style={{ gap: 12 }}>
          {rangeLabel ? (
            <Text style={styles.range}>{rangeLabel}</Text>
          ) : null}
          <HeartWeek days={weekDays} language={language} dotSize={38} />
          <View style={[styles.recap, { backgroundColor: colors.soft }]}>
            <Text style={{ fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: colors.ink }}>
              {recap}
            </Text>
          </View>
          <Text style={[styles.hint, { color: colors.muted }]}>
            {sw
              ? 'Rangi ya kila duara ni moyo wa siku hiyo.'
              : 'Each circle carries that day’s heart.'}
          </Text>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <MoodCalendar months={months} language={language} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {(
              [
                [MOOD_TONE_COLORS.warm, sw ? 'Shukrani · Furaha' : 'Grateful · Joyful'],
                [MOOD_TONE_COLORS.calm, sw ? 'Amani · Tumaini' : 'Peaceful · Hopeful'],
                [MOOD_TONE_COLORS.heavy, sw ? 'Siku za mzigo' : 'Heavy days'],
              ] as [string, string][]
            ).map(([swatch, label]) => (
              <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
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
                <Text style={{ fontFamily: fonts.body, fontSize: 10, color: colors.muted }}>{label}</Text>
              </View>
            ))}
          </View>
          {insight ? <Text style={[styles.hint, { color: colors.muted }]}>{insight}</Text> : null}
        </View>
      )}
    </Sheet>
  );
}

const localeOf = (language: 'en' | 'sw') => (language === 'sw' ? 'sw' : 'en-GB');

function shortDay(day: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${day}T12:00:00Z`),
  );
}

const styles = StyleSheet.create({
  streak: { borderRadius: 14, padding: 14, gap: 8, flexDirection: 'row', alignItems: 'center' },
  tabs: { flexDirection: 'row', borderRadius: 13, padding: 3 },
  tab: { flex: 1, minHeight: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  tabText: { fontFamily: fonts.medium, fontSize: 13 },
  range: { fontFamily: fonts.body, fontSize: 11, color: '#7C8A7E' },
  recap: { borderRadius: 12, padding: 12 },
  hint: { fontFamily: fonts.body, fontSize: 11.5, lineHeight: 17 },
});
