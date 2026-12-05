// "Your heart this week" — seven quiet circles, Monday-first (the same week
// convention as the month grid). A day with a check-in shows that mood's icon
// on its tone color; empty days carry their date number; the days still ahead
// stay dashed; today is outlined; grace days keep their quiet gold ring.
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fonts, Icon, useUi, type IconName } from './ui';
import {
  JOURNEY_MOODS,
  MOOD_TONE_COLORS,
  moodLabel,
  moodTone,
  type WeekStripCell,
} from '../lib/journey-kit';

const TONE_INK: Record<string, string> = { warm: '#6B4A13', calm: '#244C36', heavy: '#43594D' };

export function HeartWeek({
  days,
  language,
  dotSize = 30,
}: {
  days: WeekStripCell[];
  language: 'en' | 'sw';
  dotSize?: number;
}) {
  const { colors } = useUi();
  const locale = language === 'sw' ? 'sw' : 'en-GB';
  const labels = useMemo(
    () =>
      days.map((cell) =>
        new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
          new Date(`${cell.day}T12:00:00Z`),
        ),
      ),
    [days, locale],
  );
  const fullDates = useMemo(
    () =>
      days.map((cell) =>
        new Intl.DateTimeFormat(locale, {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          timeZone: 'UTC',
        }).format(new Date(`${cell.day}T12:00:00Z`)),
      ),
    [days, locale],
  );
  return (
    <View style={styles.row}>
      {days.map((cell, index) => {
        const mood = cell.mood ? JOURNEY_MOODS.find((item) => item.id === cell.mood) : null;
        const tone = cell.mood ? moodTone(cell.mood) : null;
        return (
          <View key={cell.day} accessible={false} style={styles.cell}>
            <Text style={styles.weekday}>{labels[index]}</Text>
            <View
              accessible
              accessibilityLabel={`${fullDates[index]}, ${
                mood
                  ? moodLabel(cell.mood!, language)
                  : cell.future
                    ? (language === 'sw' ? 'bado' : 'not yet')
                    : (language === 'sw' ? 'hakuna kuhakiki' : 'no check-in')
              }${cell.grace ? (language === 'sw' ? ', neema ilishika nafasi' : ', grace kept your place') : ''}`}
              style={[
                styles.dot,
                {
                  width: dotSize,
                  height: dotSize,
                  borderRadius: dotSize / 2,
                  backgroundColor: colors.soft,
                },
                tone ? { backgroundColor: MOOD_TONE_COLORS[tone] } : null,
                cell.future && {
                  backgroundColor: 'transparent',
                  borderWidth: 1.3,
                  borderColor: '#9DAA9A',
                  borderStyle: 'dashed',
                },
                cell.isToday && !cell.future && { borderWidth: 1.5, borderColor: colors.green },
                cell.grace && !cell.isToday && { borderWidth: 1.5, borderColor: colors.gold },
              ]}
            >
              {mood ? (
                <Icon name={mood.icon as IconName} size={dotSize * 0.5} color={TONE_INK[tone ?? 'heavy']} />
              ) : (
                <Text style={[styles.dayNumber, { color: cell.future ? '#9DAA9A' : '#5F7064' }]}>
                  {Number(cell.day.slice(8, 10))}
                </Text>
              )}
            </View>
            {cell.grace ? <View style={[styles.graceDot, { backgroundColor: colors.gold }]} /> : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 2 },
  cell: { flex: 1, alignItems: 'center', gap: 5 },
  weekday: { fontFamily: fonts.body, fontSize: 9.5, color: '#7C8A7E' },
  dot: { alignItems: 'center', justifyContent: 'center' },
  dayNumber: { fontFamily: fonts.bold, fontSize: 11 },
  graceDot: {
    position: 'absolute',
    bottom: -1,
    width: 4,
    height: 4,
    borderRadius: 2,
    overflow: 'visible',
  },
});
