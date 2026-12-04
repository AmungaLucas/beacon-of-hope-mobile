// Community verse thoughts — Facebook-shaped conversation with a WhatsApp
// composer. The screen respects the status bar via safe-area insets, threads
// render as cards with like / reply actions (one flattened level), and the
// composer sits pinned at the bottom like a chat: text field + send button.
// Guests read; members publish; offline drafts queue and replay when online.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatReference, type Reference } from '@bhope/shared';
import { goBack, type VerseThoughtsParams } from '../navigation/actions';
import { useApp } from '../lib/context';
import {
  getVerseThoughts,
  publishThought,
  removeOwnThought,
  reportVerseThought,
  toggleVerseThoughtLike,
  updateOwnThought,
  type ThoughtRecord,
} from '../lib/storage';
import { Body, Icon, Label, fonts, Screen, useUi } from '../components/ui';

export default function VerseThoughts() {
  const { colors, styles } = useUi();
  const insets = useSafeAreaInsets();
  const params = (useRoute().params ?? {}) as VerseThoughtsParams;
  const { language, user } = useApp();
  const sw = language === 'sw';
  const reference: Reference = {
    bookId: params.bookId,
    chapter: params.chapter,
    verseStart: params.verse,
    verseEnd: params.verse,
  };
  const verseLabel = formatReference(reference, language);
  const [thread, setThread] = useState<{ total: number; contributors: number; items: ThoughtRecord[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [replyingTo, setReplyingTo] = useState<{ id: string; name: string } | null>(null);
  const [editing, setEditing] = useState<{ clientUuid: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setError('');
      setThread(await getVerseThoughts(params.bookId, params.chapter, params.verse ?? 1));
    } catch {
      setError(sw ? 'Mawazo hayakupatikana kwa sasa.' : 'Thoughts could not load right now.');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.bookId, params.chapter, params.verse, sw]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useEffect(() => {
    void load();
  }, [load]);

  async function like(record: ThoughtRecord) {
    // Optimistic: flip immediately, revert if the network disagrees.
    const apply = (items: ThoughtRecord[]): ThoughtRecord[] =>
      items.map((item) =>
        item.id === record.id || item.clientUuid === record.clientUuid
          ? { ...item, liked: !item.liked, likes: item.likes + (item.liked ? -1 : 1) }
          : { ...item, replies: apply(item.replies ?? []) },
      );
    setThread((current) => (current ? { ...current, items: apply(current.items) } : current));
    try {
      await toggleVerseThoughtLike(record.id);
    } catch {
      setThread((current) => (current ? { ...current, items: apply(current.items) } : current));
      setError(sw ? 'Kipenda hakiwezi kuunganishwa kwa sasa.' : 'That like may not have synced.');
    }
  }

  async function send() {
    const text = draft.trim();
    if (!text || sending) return;
    if (!user) {
      setError(sw ? 'Ingia kwenye akaunti kushiriki mawazo.' : 'Sign in to share your thoughts.');
      return;
    }
    setSending(true);
    setError('');
    try {
      if (editing) {
        await updateOwnThought(editing.clientUuid, text);
        setEditing(null);
      } else {
        const record = await publishThought({
          bookId: params.bookId,
          chapter: params.chapter,
          verse: params.verse ?? 1,
          body: text,
          parentThoughtId: replyingTo?.id,
        });
        if (record.offline) {
          setError(sw ? 'Imehifadhiwa kama rasimu — itatumwa ukirudi mtandaoni.' : 'Saved as a draft — it publishes when you are back online.');
        }
        setReplyingTo(null);
      }
      setDraft('');
      await load();
    } catch {
      setError(sw ? 'Ishindikana kutuma. Jaribu tena.' : 'Could not send that. Try again.');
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
    Alert.alert(sw ? 'Taarifa wazo hili?' : 'Report this thought?', record.body.slice(0, 80), [
      { text: sw ? 'Ghairi' : 'Cancel', style: 'cancel' },
      {
        text: sw ? 'Taarifa' : 'Report',
        style: 'destructive',
        onPress: () => {
          void reportVerseThought(record.id).then(load).catch(() => undefined);
        },
      },
    ]);
  }

  function actionIcon(record: ThoughtRecord, isReply: boolean) {
    if (record.mine || record.offline) {
      return (
        <View style={{ flexDirection: 'row', gap: 14 }}>
          {!isReply ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit your thought"
              onPress={() => {
                setEditing({ clientUuid: record.clientUuid });
                setReplyingTo(null);
                setDraft(record.body);
              }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
            >
              <Icon name="create-outline" size={15} color={colors.muted} />
              <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.muted }}>
                {sw ? 'Badilisha' : 'Edit'}
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Delete your thought"
            onPress={() => confirmDelete(record)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
          >
            <Icon name="trash-outline" size={15} color={colors.muted} />
            <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.muted }}>
              {sw ? 'Futa' : 'Delete'}
            </Text>
          </Pressable>
        </View>
      );
    }
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Report this thought"
        onPress={() => confirmReport(record)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
      >
        <Icon name="flag-outline" size={15} color={colors.muted} />
        <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.muted }}>
          {sw ? 'Taarifa' : 'Report'}
        </Text>
      </Pressable>
    );
  }

  function thoughtCard(record: ThoughtRecord, isReply: boolean) {
    const when = new Date(record.createdAt).toLocaleDateString(sw ? 'sw-KE' : 'en-GB', {
      day: 'numeric',
      month: 'short',
    });
    return (
      <View
        key={record.clientUuid}
        style={[
          {
            borderRadius: 14,
            borderWidth: 1,
            borderColor: colors.line,
            backgroundColor: colors.paper,
            padding: 12,
            gap: 8,
          },
          isReply ? { marginLeft: 26, backgroundColor: colors.soft, borderWidth: 0 } : null,
        ]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View
            style={{
              width: 30,
              height: 30,
              borderRadius: 15,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.green,
            }}
          >
            <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: '#fff' }}>
              {(record.name || '?').slice(0, 1).toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: fonts.medium, fontSize: 13, color: colors.ink }}>
              {record.mine && !record.name ? (sw ? 'Wewe' : 'You') : record.name}
            </Text>
            <Text style={{ fontFamily: fonts.body, fontSize: 10, color: colors.muted }}>
              {when}
              {record.edited ? (sw ? ' · imebadilishwa' : ' · edited') : ''}
              {record.offline ? (sw ? ' · rasimu' : ' · draft') : ''}
            </Text>
          </View>
        </View>
        <Text style={{ fontFamily: fonts.body, fontSize: 14, lineHeight: 22, color: colors.ink }}>
          {record.body}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={record.liked ? 'Unlike' : 'Like'}
            onPress={() => void like(record)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
          >
            <Icon name={record.liked ? 'heart' : 'heart-outline'} size={16} color={record.liked ? '#c0392b' : colors.muted} />
            <Text
              style={{
                fontFamily: fonts.medium,
                fontSize: 12,
                color: record.liked ? '#c0392b' : colors.muted,
              }}
            >
              {record.likes > 0 ? record.likes : sw ? 'Kipenda' : 'Like'}
            </Text>
          </Pressable>
          {!isReply ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Reply"
              onPress={() => {
                setReplyingTo({ id: record.id, name: record.name });
                setEditing(null);
              }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
            >
              <Icon name="chatbubble-outline" size={15} color={colors.muted} />
              <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.muted }}>
                {record.replyCount ? `${record.replyCount} ${sw ? 'majibu' : 'replies'}` : sw ? 'Jibu' : 'Reply'}
              </Text>
            </Pressable>
          ) : null}
          {actionIcon(record, isReply)}
        </View>
        {(record.replies ?? []).map((reply) => thoughtCard(reply, true))}
      </View>
    );
  }

  const composerPlaceholder = editing
    ? sw
      ? 'Badilisha wazo lako…'
      : 'Edit your thought…'
    : replyingTo
      ? sw
        ? `Jibu ${replyingTo.name}…`
        : `Reply to ${replyingTo.name}…`
      : sw
        ? `Shiriki wazo lako kuhusu ${verseLabel}…`
        : `Share your thought on ${verseLabel}…`;

  return (
    <Screen>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: insets.top + 6 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => goBack()}
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.soft,
            }}
          >
            <Icon name="arrow-back" size={18} color={colors.ink} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Label>{sw ? 'MAWAZO YA JAMAA' : 'COMMUNITY THOUGHTS'}</Label>
            <Text style={{ fontFamily: fonts.bold, fontSize: 17, color: colors.ink }}>{verseLabel}</Text>
          </View>
          {thread ? (
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.green }}>{thread.total}</Text>
              <Text style={{ fontFamily: fonts.body, fontSize: 9, color: colors.muted }}>
                {sw ? 'mawazo' : 'thoughts'}
              </Text>
            </View>
          ) : null}
        </View>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 16, paddingTop: 12, paddingBottom: 12, gap: 10 }}
          keyboardShouldPersistTaps="handled"
        >
          {loading ? <ActivityIndicator color={colors.green} /> : null}
          {error ? <Body muted>{error}</Body> : null}
          {!loading && thread && !thread.items.length ? (
            <Body muted>
              {sw
                ? 'Bado hakuna mawazo hapa. Kuwa wa kwanza kushiriki — soma, jibu, pendelea.'
                : 'No thoughts here yet. Be the first to share — post, reply, like.'}
            </Body>
          ) : null}
          {(thread?.items ?? []).map((item) => thoughtCard(item, false))}
        </ScrollView>
        <View
          style={{
            borderTopWidth: 1,
            borderTopColor: colors.line,
            backgroundColor: colors.background,
            paddingHorizontal: 12,
            paddingTop: 8,
            paddingBottom: Math.max(insets.bottom, 10),
            gap: 6,
          }}
        >
          {replyingTo || editing ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ fontFamily: fonts.body, fontSize: 11, color: colors.muted, flex: 1 }} numberOfLines={1}>
                {editing
                  ? sw
                    ? 'Unabadilisha wazo lako'
                    : 'Editing your thought'
                  : sw
                    ? `Unajibu ${replyingTo?.name}`
                    : `Replying to ${replyingTo?.name}`}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancel"
                onPress={() => {
                  setReplyingTo(null);
                  setEditing(null);
                  setDraft('');
                }}
              >
                <Icon name="close" size={15} color={colors.muted} />
              </Pressable>
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            <TextInput
              accessibilityLabel="Write a thought"
              placeholder={composerPlaceholder}
              placeholderTextColor={colors.muted}
              value={draft}
              onChangeText={setDraft}
              multiline
              maxLength={1000}
              style={{
                flex: 1,
                minHeight: 42,
                maxHeight: 120,
                borderRadius: 21,
                borderWidth: 1,
                borderColor: colors.line,
                backgroundColor: colors.paper,
                paddingHorizontal: 14,
                paddingTop: 11,
                paddingBottom: 9,
                fontFamily: fonts.body,
                fontSize: 14,
                color: colors.ink,
              }}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={editing ? 'Save changes' : 'Send thought'}
              onPress={() => void send()}
              disabled={!draft.trim() || sending}
              style={{
                width: 42,
                height: 42,
                borderRadius: 21,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: draft.trim() ? colors.green : colors.line,
              }}
            >
              <Icon name={sending ? 'hourglass-outline' : 'arrow-up'} size={20} color={draft.trim() ? '#fff' : colors.muted} />
            </Pressable>
          </View>
          {!user ? (
            <Text style={{ fontFamily: fonts.body, fontSize: 10, color: colors.muted }}>
              {sw
                ? 'Kusoma ni kwa wote. Ingia kwenye akaunti kushiriki.'
                : 'Reading is open to everyone. Sign in to share.'}
            </Text>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
