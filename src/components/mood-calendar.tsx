// The month calendar that replaces the dot strip: each day a square colored by
// that day's mood (gold = grateful/joyful, green = peaceful/hopeful, dim =
// empty), grace days marked with a quiet gold ring and dot, today pulsing.
// Horizontal paging, oldest month first, current month last — the calendar is
// both the streak and the mood history.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { fonts, useUi } from './ui';
import { MOOD_TONE_COLORS, moodLabel, moodTone, type CalendarMonth } from '../lib/journey-kit';

// 2024-01-01 is a Monday — the anchor for the Monday-first weekday row.
const WEEKDAY_ANCHOR = Date.UTC(2024, 0, 1);

export function MoodCalendar({
  months,
  language,
}: {
  months: CalendarMonth[];
  language: 'en' | 'sw';
}) {
  const { colors } = useUi();
  const [pageWidth, setPageWidth] = useState(0);
  // The animation value is created once (useMemo, not a ref read in render —
  // the React compiler forbids touching ref.current while rendering).
  const pulse = useMemo(() => new Animated.Value(0), []);
  const scroller = useRef<ScrollViewInstance | null>(null);
  const locale = language === 'sw' ? 'sw' : 'en-GB';

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 850, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 850, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  // The calendar opens on the current month: once the pages have laid out,
  // jump to the end from an effect (never during render).
  useEffect(() => {
    if (pageWidth > 0 && months.length > 0) {
      scroller.current?.scrollToEnd({ animated: false });
    }
  }, [pageWidth, months.length]);

  const weekdays = useMemo(
    () =>
      Array.from({ length: 7 }, (_, index) =>
        new Intl.DateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' }).format(
          new Date(WEEKDAY_ANCHOR + index * 86_400_000),
        ),
      ),
    [locale],
  );

  const current = months[months.length - 1];
  const today = current ? [...current.days.filter((day) => !day.future)].pop()?.day ?? null : null;

  return (
    <View
      onLayout={(event) => setPageWidth(event.nativeEvent.layout.width)}
      style={{ width: '100%' }}
    >
      {pageWidth > 0 && current ? (
        <ScrollView
          ref={scroller}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
        >
          {months.map((month) => {
            const cell = Math.floor((pageWidth - 6 * 4) / 7);
            return (
              <View key={month.key} style={{ width: pageWidth, gap: 10, paddingBottom: 2 }}>
                <Text style={styles.monthLabel}>{month.label}</Text>
                <View style={styles.weekRow}>
                  {weekdays.map((name, index) => (
                    <Text key={index} style={[styles.weekday, { width: cell }]}>
                      {name}
                    </Text>
                  ))}
                </View>
                <View style={styles.grid}>
                  {Array.from({ length: month.leadingBlanks }).map((_, index) => (
                    <View key={`blank-${index}`} style={{ width: cell, height: cell }} />
                  ))}
                  {month.days.map((item) => {
                    const quiet = !item.mood;
                    const isToday = item.day === today;
                    return (
                      <View key={item.day} style={{ width: cell, height: cell }}>
                        <View
                          accessible
                          accessibilityLabel={`${item.day}${item.mood ? `, ${moodLabel(item.mood, language)}` : ''}${
                            item.grace ? (language === 'sw' ? ', neema ilishika nafasi' : ', grace kept your place') : ''
                          }`}
                          style={[
                            styles.square,
                            {
                              backgroundColor: item.mood
                                ? MOOD_TONE_COLORS[moodTone(item.mood)]
                                : colors.soft,
                              opacity: item.future || item.outside ? 0.35 : 1,
                            },
                            quiet && { borderWidth: 1, borderColor: colors.line },
                            item.grace && { borderWidth: 1.5, borderColor: colors.gold },
                          ]}
                        >
                          {isToday ? (
                            <Animated.View
                              style={[
                                styles.pulseRing,
                                {
                                  borderColor: colors.green,
                                  opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0.1] }),
                                  transform: [
                                    { scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.4] }) },
                                  ],
                                },
                              ]}
                            />
                          ) : null}
                        </View>
                        {item.grace ? <View style={[styles.graceDot, { backgroundColor: colors.gold }]} /> : null}
                      </View>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  monthLabel: { fontFamily: fonts.medium, fontSize: 12, color: '#8A9485', letterSpacing: 1 },
  weekRow: { flexDirection: 'row', gap: 4 },
  weekday: {
    fontFamily: fonts.medium,
    fontSize: 9,
    textAlign: 'center',
    color: '#B4BCA9',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  square: { flex: 1, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  pulseRing: { position: 'absolute', width: '100%', height: '100%', borderRadius: 7, borderWidth: 2 },
  graceDot: {
    position: 'absolute',
    bottom: -1,
    alignSelf: 'center',
    width: 4,
    height: 4,
    borderRadius: 2,
    overflow: 'visible',
  },
});
