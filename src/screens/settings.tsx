import { useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useApp } from '../lib/context';
import { themes, type ThemeId } from '../lib/themes';
import { listJournalEntries, requestJournalExport } from '../lib/journey';
import { formatJournalExport } from '../lib/journey-kit';
import {
  Body,
  Button,
  Icon,
  IconButton,
  Label,
  LanguageSwitch,
  Screen,
  fonts,
  useUi,
} from '../components/ui';
export default function Settings() {
  const { colors, styles } = useUi();
  const { language, bibleLanguage, theme, setTheme, fontSize, setFontSize, user } = useApp();
  const sw = language === 'sw';
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState('');

  async function exportJournal() {
    setExporting(true);
    setExportMsg('');
    try {
      const remote = user ? await requestJournalExport() : null;
      const entries = remote?.journal?.length
        ? remote.journal.map((row) => ({
            day: String(row.date ?? ''),
            prompt: typeof row.prompt === 'string' ? row.prompt : '',
            body: typeof row.body === 'string' ? row.body : '',
          }))
        : (await listJournalEntries()).map((entry) => ({
            day: entry.day,
            prompt: entry.prompt,
            body: entry.body,
          }));
      if (!entries.length) {
        setExportMsg(
          sw ? 'Daftari yako bado ni tupu.' : 'Your journal is still empty. Write today’s journey first.',
        );
        return;
      }
      const text = formatJournalExport(entries, language, new Date().toISOString());
      try {
        await Share.share({ message: text, title: 'Beacon of Hope — journal' });
      } catch {
        await Clipboard.setStringAsync(text);
        setExportMsg(sw ? 'Imenakiliwa kwenye clipboard.' : 'Copied to your clipboard.');
        return;
      }
      setExportMsg(
        remote
          ? sw ? 'Daftari kamili (kifaanv na akaunti) imetolewa.' : 'Full journal (device and account) exported.'
          : sw ? 'Daftari la kifaanv imetolewa.' : 'This device’s journal exported.',
      );
    } catch {
      setExportMsg(
        sw ? 'Kuletwa nje hakikufanya. Jaribu tena.' : 'The export didn’t finish. Please try again.',
      );
    } finally {
      setExporting(false);
    }
  }
  return (
    <Screen>
      <View style={styles.card}>
        <View style={styles.row}>
          <Body>{sw ? 'Lugha ya programu' : 'App language'}</Body>
          <LanguageSwitch />
        </View>
        <Body muted>
          {sw
            ? 'Lugha ya menyu na tafakari. Lugha ya Biblia inachaguliwa ndani ya Biblia.'
            : 'Controls menus and devotionals. Choose your Bible language separately in the reader.'}
        </Body>
      </View>
      <View style={{ gap: 12 }}>
        <Label>{sw ? 'MWONEKANO' : 'COLOR THEME'}</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {(Object.keys(themes) as ThemeId[]).map((id) => (
            <Pressable
              key={id}
              accessibilityRole="radio"
              accessibilityLabel={`Theme ${themes[id].name}`}
              accessibilityState={{ checked: theme === id }}
              aria-checked={theme === id}
              onPress={() => setTheme(id)}
              style={{
                width: '48%',
                borderWidth: 2,
                borderColor: theme === id ? colors.green : colors.line,
                backgroundColor: themes[id].colors.background,
                padding: 14,
                borderRadius: 16,
                gap: 12,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                <View
                  style={{
                    width: 25,
                    height: 25,
                    borderRadius: 13,
                    backgroundColor: themes[id].colors.ink,
                  }}
                />
                <View
                  style={{
                    width: 25,
                    height: 25,
                    borderRadius: 13,
                    backgroundColor: themes[id].colors.soft,
                  }}
                />
                <View
                  style={{
                    width: 25,
                    height: 25,
                    borderRadius: 13,
                    backgroundColor: themes[id].colors.gold,
                  }}
                />
                {theme === id ? (
                  <Icon name="checkmark-circle" size={20} color={themes[id].colors.ink} />
                ) : null}
              </View>
              <Text style={{ fontFamily: fonts.medium, color: themes[id].colors.ink }}>
                {sw ? themes[id].nameSw : themes[id].name}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={styles.card}>
        <View style={styles.row}>
          <Body>{sw ? 'Ukubwa wa maandishi' : 'Bible text size'}</Body>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <IconButton
              name="remove"
              label="Smaller text"
              onPress={() => setFontSize(fontSize - 2)}
            />
            <Text style={{ fontFamily: fonts.serif, color: colors.ink }}>Aa</Text>
            <IconButton name="add" label="Larger text" onPress={() => setFontSize(fontSize + 2)} />
          </View>
        </View>
        <Text
          style={{
            fontFamily: fonts.serif,
            fontSize,
            lineHeight: fontSize * 1.6,
            color: colors.ink,
          }}
        >
          {bibleLanguage === 'sw'
            ? 'Neno lako ni taa ya miguu yangu, na mwanga wa njia yangu.'
            : 'Thy word is a lamp unto my feet, and a light unto my path.'}
        </Text>
      </View>
      <View style={{ gap: 12 }}>
        <Label>{sw ? 'DAFTARI YAKO' : 'YOUR JOURNAL'}</Label>
        <View style={[styles.card, { gap: 12 }]}>
          <Body>
            {sw
              ? 'Mawazo yako ni yako. Hifadhiwa kifaanv, husawazishwa na akaunti yako, na kuletwa nje wakati wowote.'
              : 'Your reflections are yours. Saved on this device, synced to your account, and exportable any time.'}
          </Body>
          <Button secondary busy={exporting} onPress={() => void exportJournal()}>
            {sw ? 'Leta daftari nje' : 'Export my journal'}
          </Button>
          {exportMsg ? <Body muted>{exportMsg}</Body> : null}
        </View>
      </View>
      <Body muted>
        {sw
          ? 'Mapendeleo yako yanahifadhiwa kwenye kifaa hiki.'
          : 'Preferences are saved on this device.'}
      </Body>
    </Screen>
  );
}
