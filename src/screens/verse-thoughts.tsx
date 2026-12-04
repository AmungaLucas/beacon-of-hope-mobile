// Community verse thoughts: the Glorify-style public conversation on a verse.
// Guests can read; signing in unlocks the composer. Offline, cached thoughts
// still render and a written thought stays as a local draft that replays via
// the sync queue when the app is online. Chapter mode groups contributions by
// verse; verse mode shows the thread and the composer for one verse.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRoute } from '@react-navigation/native';
import { books, formatReference, type Reference } from '@bhope/shared';
import { goBack, type VerseThoughtsParams } from '../navigation/actions';
import { useApp } from '../lib/context';
import {
  getChapterThoughtCounts,
  getVerseThoughts,
  publishThought,
  removeOwnThought,
  reportVerseThought,
  updateOwnThought,
  type ThoughtRecord,
} from '../lib/storage';
import { Body, Button, fonts, Icon, Label, Screen, useUi } from '../components/ui';

type Mode = { kind: 'chapter' } | { kind: 'verse'; verse: number };

export default function VerseThoughts() {
  const { colors, styles } = useUi();
  const params = (useRoute().params ?? {}) as VerseThoughtsParams;
  const { language, user } = useApp();
  const sw = language === 'sw';
  const [mode, setMode] = useState<Mode>(params.verse ? { kind: 'verse', verse: params.verse } : { kind: 'chapter' });
  const reference: Reference = {
    bookId: params.bookId,
    chapter: params.chapter,
    verseStart: mode.kind === 'verse' ? mode.verse : undefined,
    verseEnd: mode.kind === 'verse' ? mode.verse : undefined,
  };
  const [thread, setThread] = useState<{ total: number; contributors: number; items: ThoughtRecord[] } | null>(null);
  const [chapter, setChapter] = useState<{ thoughts: number; contributors: number; verses: { verse: number; thoughts: number; contributors: number }[] } | null>(null);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<{ clientUuid: string; body: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const book = books.find((item) => item.id === params.bookId);
  const verseLabel =
    mode.kind === 'verse' ? formatReference(reference, language) : formatReference({ bookId: params.bookId, chapter: params.chapter }, language);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (mode.kind === 'verse') {
        setThread(await getVerseThoughts(params.bookId, params.chapter, mode.verse));
      } else {
        setChapter(await getChapterThoughtCounts(params.bookId, params.chapter));
      }
    } catch {
      setError(sw ? 'Hakuweza kupakia mawazo. Angalia mtandao wako.' : 'Thoughts could not load right now.');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode.kind, mode.kind === 'verse' ? mode.verse : 0, params.bookId, params.chapter, sw]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useEffect(() => {
    void load();
  }, [load]);

  async function send() {
    const text = draft.trim();
    if (!user) return;
    if (mode.kind !== 'verse' || !text || sending) return;
    setSending(true);
    setError('');
    try {
      if (editing) {
        await updateOwnThought(editing.clientUuid, text);
        setEditing(null);
        setDraft('');
        await load();
      } else {
        const record = await publishThought({ bookId: params.bookId, chapter: params.chapter, verse: mode.verse, body: text });
        setDraft('');
        await load();
        if (record.offline) {
          setError(sw ? 'Imehifadhiwa kama rasimu. Itatumwa mtandaoni ukirudi kwenye mtandao.' : 'Saved as a draft. It publishes automatically when you are back online.');
        }
      }
    } catch {
      setError(sw ? 'Iingia kwenye akaunti kushiriki mawazo.' : 'Sign in to share your thoughts.');
    } finally {
      setSending(false);
    }
  }

  function confirmDelete(record: ThoughtRecord) {
    Alert.alert(sw ? 'Futa wazo?' : 'Delete this thought?', record.body.slice(0, 80), [
      { text: sw ? 'Ghairi' : 'Cancel', style: 'cancel' },
      {
        text: sw ? 'Futa' : 'Delete',
        style: 'destructive',
        onPress: () => {
          void removeOwnThought(record.clientUuid).then(load);
        },
      },
    ]);
  }

  function confirmReport(record: ThoughtRecord) {
    Alert.alert(sw ? 'Taarifa mawazo haya?' : 'Report this thought?', record.body.slice(0, 80), [
      { text: sw ? 'Ghairi' : 'Cancel', style: 'cancel' },
      {
        text: sw ? 'Taarifa' : 'Report',
        style: 'destructive',
        onPress: () => {
          void reportVerseThought(record.id).then(load).catch(() => setError(sw ? 'Imeshindikana kutuma taarifa.' : 'The report could not be sent.'));
        },
      },
    ]);
  }

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => goBack()}
          style={{ minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: colors.soft }}
        >
          <Icon name="arrow-back" size={18} color={colors.ink} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Label>{sw ? 'MAWAZO YA JAMAA' : 'COMMUNITY THOUGHTS'}</Label>
          <Text style={{ fontFamily: fonts.bold, fontSize: 17, color: colors.ink }}>{verseLabel}</Text>
        </View>
        {mode.kind === 'verse' && thread ? (
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.green }}>{thread.total}</Text>
            <Text style={{ fontFamily: fonts.body, fontSize: 10, color: colors.muted }}>
              {sw ? 'mawazo' : 'thoughts'}
            </Text>
          </View>
        ) : null}
      </View>
      {mode.kind === 'chapter' ? (
        <View style={{ gap: 8 }}>
          <Body muted>
            {sw
              ? `Watu ${chapter?.contributors ?? 0} wamechangia katika ${book?.sw ?? ''} ${params.chapter}.`
              : `${chapter?.contributors ?? 0} people have contributed across ${book?.en ?? ''} ${params.chapter}.`}
          </Body>
          {loading ? <ActivityIndicator color={colors.green} /> : null}
          {(chapter?.verses ?? []).map((item) => (
            <Pressable
              key={item.verse}
              accessibilityRole="button"
              accessibilityLabel={`Thoughts on verse ${item.verse}`}
              onPress={() => setMode({ kind: 'verse', verse: item.verse })}
              style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}
            >
              <Icon name="chatbubbles-outline" size={18} color={colors.green} />
              <Text style={{ fontFamily: fonts.medium, color: colors.ink, flex: 1 }}>
                {sw ? 'Mstari' : 'Verse'} {item.verse}
              </Text>
              <Text style={{ fontFamily: fonts.bold, color: colors.green }}>{item.thoughts}</Text>
            </Pressable>
          ))}
          {!loading && !(chapter?.verses ?? []).length ? (
            <Body muted>
              {sw ? 'Bado hakuna mawazo katika mstari huu. Kuwa wa kwanza kushiriki.' : 'No thoughts here yet. Be the first to share.'}
            </Body>
          ) : null}
          {error ? <Body muted>{error}</Body> : null}
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          {loading ? <ActivityIndicator color={colors.green} /> : null}
          {(thread?.items ?? []).map((item) => (
            <View key={item.clientUuid} style={[styles.card, { gap: 8 }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.green }}>
                  <Text style={{ fontFamily: fonts.bold, fontSize: 10, color: '#fff' }}>
                    {(item.name || '?').slice(0, 1).toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: fonts.medium, fontSize: 13, color: colors.ink }}>{item.name}</Text>
                  <Text style={{ fontFamily: fonts.body, fontSize: 10, color: colors.muted }}>
                    {new Date(item.createdAt).toLocaleDateString(sw ? 'sw-KE' : 'en-GB', { day: 'numeric', month: 'short' })}
                    {item.edited ? (sw ? ' · imbadilishwa' : ' · edited') : ''}
                    {item.offline ? (sw ? ' · rasimu' : ' · draft') : ''}
                  </Text>
                </View>
                {item.mine ? (
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Edit your thought"
                      onPress={() => {
                        setEditing({ clientUuid: item.clientUuid, body: item.body });
                        setDraft(item.body);
                      }}
                      style={{ minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Icon name="create-outline" size={16} color={colors.muted} />
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Delete your thought"
                      onPress={() => confirmDelete(item)}
                      style={{ minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Icon name="trash-outline" size={16} color={colors.muted} />
                    </Pressable>
                  </View>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Report this thought"
                    onPress={() => confirmReport(item)}
                    style={{ minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Icon name="flag-outline" size={16} color={colors.muted} />
                  </Pressable>
                )}
              </View>
              <Text style={{ fontFamily: fonts.body, fontSize: 14, lineHeight: 22, color: colors.ink }}>{item.body}</Text>
            </View>
          ))}
          {!loading && !(thread?.items ?? []).length ? (
            <Body muted>
              {sw ? 'Bado hakuna mawazo. Kuwa wa kwanza kushiriki wazo hapa.' : 'No thoughts yet. Be the first to share here.'}
            </Body>
          ) : null}
          {error ? <Body muted>{error}</Body> : null}
          {user ? (
            <View style={[styles.card, { gap: 10 }]}>
              <Body muted>
                {sw ? `Shiriki mawazo yako kuhusu ${verseLabel}.` : `Share your thoughts on ${verseLabel}.`}
              </Body>
              <TextInput
                accessibilityLabel="Write a thought"
                placeholder={sw ? 'Andika wazo wako…' : 'Write your thought…'}
                placeholderTextColor={colors.muted}
                value={draft}
                onChangeText={setDraft}
                multiline
                maxLength={1000}
                style={{
                  minHeight: 84,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: colors.line,
                  padding: 12,
                  fontFamily: fonts.body,
                  fontSize: 14,
                  color: colors.ink,
                  textAlignVertical: 'top',
                }}
              />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Button onPress={() => void send()} disabled={!draft.trim() || sending} busy={sending}>
                    {editing ? (sw ? 'Hifadhi mabadiliko' : 'Save changes') : sw ? 'Shiriki' : 'Publish'}
                  </Button>
                </View>
                {editing ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Cancel editing"
                    onPress={() => {
                      setEditing(null);
                      setDraft('');
                    }}
                    style={{ minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Icon name="close" size={16} color={colors.muted} />
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : (
            <Body muted>
              {sw ? 'Ingia kwenye akaunti kushiriki mawazo yako. Kusoma ni bure.' : 'Sign in to share your thoughts. Reading is open to everyone.'}
            </Body>
          )}
        </View>
      )}
    </Screen>
  );
}
