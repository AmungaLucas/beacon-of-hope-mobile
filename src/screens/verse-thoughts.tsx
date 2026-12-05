// Community verse thoughts — Reddit-shaped threading with a WhatsApp composer.
// A guide line connects a top-level comment to its indented replies. Own comments can be
// edited for 10 minutes after posting and deleted any time; anyone can report
// another member's comment or reply through the 3-dot menu in its header.
// The composer stays pinned at the bottom like a chat: a flat field with only
// a bottom border plus a send button. Guests read; members publish; offline
// drafts queue and replay when online.
import { useCallback, useRef, useState, type ComponentRef } from 'react';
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

// Comments lock for editing ten minutes after they are posted; drafts are
// still local and can be reworked freely until they publish.
const EDIT_WINDOW_MS = 10 * 60 * 1000;

// Whether the 10-minute edit window is still open is decided once, when the
// thread loads (an event, not render — Date.now() never runs while rendering),
// and travels with the record through the thread state.
type ThreadRecord = ThoughtRecord & { editOpen?: boolean };

function markEditOpen(record: ThoughtRecord, nowMs: number): ThreadRecord {
  return {
    ...record,
    editOpen: record.offline || nowMs - new Date(record.createdAt).getTime() <= EDIT_WINDOW_MS,
    replies: (record.replies ?? []).map((reply) => markEditOpen(reply, nowMs)),
  };
}

export default function VerseThoughts() {
  const { colors } = useUi();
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
  const [thread, setThread] = useState<{ total: number; contributors: number; items: ThreadRecord[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const composerInput = useRef<ComponentRef<typeof TextInput>>(null);
  const [composerFocused, setComposerFocused] = useState(false);
  const [replyingTo, setReplyingTo] = useState<{ id: string; name: string } | null>(null);
  const [editing, setEditing] = useState<ThreadRecord | null>(null);

  const load = useCallback(async () => {
    try {
      setError('');
      const loaded = await getVerseThoughts(params.bookId, params.chapter, params.verse ?? 1);
      const nowMs = Date.now();
      setThread({ ...loaded, items: loaded.items.map((item) => markEditOpen(item, nowMs)) });
    } catch {
      setError(sw ? 'Mawazo hayakupatikana kwa sasa.' : 'Thoughts could not load right now.');
    } finally {
      setLoading(false);
    }
  }, [params.bookId, params.chapter, params.verse, sw]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function like(record: ThreadRecord) {
    // Optimistic: flip immediately, revert if the network disagrees.
    const apply = (items: ThreadRecord[]): ThreadRecord[] =>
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
        await updateOwnThought(editing, text);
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
          void removeOwnThought(record)
            .then(load)
            .catch(() => setError(sw ? 'Haikuweza kufutwa. Jaribu tena.' : 'Could not delete that thought. Try again.'));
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

  function ownActions(record: ThreadRecord) {
    return (
      <View style={{ flexDirection: 'row', gap: 14 }}>
        {record.editOpen ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Edit your thought"
            onPress={() => {
              setEditing(record);
              setReplyingTo(null);
              setDraft(record.body);
              composerInput.current?.focus();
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

  // Moderation lives in one compact spot: the 3-dot menu in the header of
  // anything this member did not write.
  function moderationDot(record: ThoughtRecord) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="More options"
        onPress={() => confirmReport(record)}
        hitSlop={8}
        style={{ paddingHorizontal: 2 }}
      >
        <Icon name="ellipsis-vertical" size={16} color={colors.muted} />
      </Pressable>
    );
  }

  function avatar(initial: string, size: number) {
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.green,
        }}
      >
        <Text style={{ fontFamily: fonts.bold, fontSize: size * 0.38, color: '#fff' }}>
          {initial}
        </Text>
      </View>
    );
  }

  function stamp(record: ThoughtRecord) {
    const when = new Date(record.createdAt).toLocaleDateString(sw ? 'sw-KE' : 'en-GB', {
      day: 'numeric',
      month: 'short',
    });
    return (
      <>
        {when}
        {record.edited ? (sw ? ' · imebadilishwa' : ' · edited') : ''}
        {record.offline ? (sw ? ' · rasimu' : ' · draft') : ''}
      </>
    );
  }

  function likeAction(record: ThoughtRecord) {
    return (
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
    );
  }

  function commentCard(record: ThreadRecord, hasReplies: boolean) {
    return (
      <View
        style={{
          borderRadius: 14,
          ...(hasReplies ? { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, borderBottomWidth: 0 } : {}),
          borderWidth: 1,
          borderColor: colors.line,
          backgroundColor: colors.paper,
          padding: 12,
          gap: 8,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {avatar((record.name || '?').slice(0, 1).toUpperCase(), 30)}
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: fonts.medium, fontSize: 13, color: colors.ink }}>
              {record.mine && !record.name ? (sw ? 'Wewe' : 'You') : record.name}
            </Text>
            <Text style={{ fontFamily: fonts.body, fontSize: 10, color: colors.muted }}>
              {stamp(record)}
            </Text>
          </View>
          {!record.mine && !record.offline ? moderationDot(record) : null}
        </View>
        <Text style={{ fontFamily: fonts.body, fontSize: 14, lineHeight: 22, color: colors.ink }}>
          {record.body}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
          {likeAction(record)}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reply"
            onPress={() => {
              setReplyingTo({ id: record.id, name: record.name });
              if (editing) setDraft('');
              setEditing(null);
              composerInput.current?.focus();
            }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
          >
            <Icon name="chatbubble-outline" size={15} color={colors.muted} />
            <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.muted }}>
              {sw ? 'Jibu' : 'Reply'}
            </Text>
          </Pressable>
          {record.mine || record.offline ? ownActions(record) : null}
        </View>
      </View>
    );
  }

  // Replies read like Reddit: flat rows hanging under the parent card behind
  // the guide line, no second layer of boxes.
  function replyRow(record: ThreadRecord) {
    return (
      <View key={record.clientUuid} style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
          {avatar((record.name || '?').slice(0, 1).toUpperCase(), 22)}
          <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.ink, flexShrink: 1 }}>
            {record.mine && !record.name ? (sw ? 'Wewe' : 'You') : record.name}
          </Text>
          <Text style={{ fontFamily: fonts.body, fontSize: 10, color: colors.muted, flexShrink: 1 }}>
            {stamp(record)}
          </Text>
          {!record.mine && !record.offline ? moderationDot(record) : null}
        </View>
        <Text style={{ marginLeft: 29, fontFamily: fonts.body, fontSize: 13, lineHeight: 20, color: colors.ink }}>
          {record.body}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18, marginLeft: 29 }}>
          {likeAction(record)}
          {record.mine || record.offline ? ownActions(record) : null}
        </View>
      </View>
    );
  }

  function thoughtItem(record: ThreadRecord) {
    const replies = record.replies ?? [];
    return (
      <View key={record.clientUuid}>
        {commentCard(record, replies.length > 0)}
        {replies.length ? (
          <View
            style={{
              borderWidth: 1,
              borderTopWidth: 0,
              borderColor: colors.line,
              borderBottomLeftRadius: 14,
              borderBottomRightRadius: 14,
              backgroundColor: colors.paper,
              paddingLeft: 26,
              paddingRight: 12,
              paddingBottom: 12,
            }}
          >
            <View style={{ borderLeftWidth: 1, borderLeftColor: colors.line, paddingLeft: 12, paddingTop: 8, gap: 14 }}>
              {replies.map((reply) => replyRow(reply))}
            </View>
          </View>
        ) : null}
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
          contentContainerStyle={{ paddingHorizontal: 3, paddingTop: 12, paddingBottom: 12, gap: 10 }}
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
          {(thread?.items ?? []).map((item) => thoughtItem(item))}
        </ScrollView>
        <View
          style={{
            borderTopWidth: 1,
            borderTopColor: colors.line,
            backgroundColor: colors.background,
            paddingHorizontal: 14,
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
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
            <TextInput
              ref={composerInput}
              accessibilityLabel="Write a thought"
              placeholder={composerPlaceholder}
              placeholderTextColor={colors.muted}
              value={draft}
              onChangeText={setDraft}
              onFocus={() => setComposerFocused(true)}
              onBlur={() => setComposerFocused(false)}
              multiline
              maxLength={1000}
              style={{
                flex: 1,
                minHeight: 40,
                maxHeight: 120,
                borderBottomWidth: 1.5,
                borderBottomColor:
                  composerFocused || draft.trim() ? colors.green : colors.line,
                backgroundColor: 'transparent',
                paddingHorizontal: 2,
                paddingTop: 10,
                paddingBottom: 8,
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
                width: 40,
                height: 40,
                borderRadius: 20,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: draft.trim() ? colors.green : colors.line,
                marginBottom: 2,
              }}
            >
              <Icon
                name={sending ? 'hourglass-outline' : 'paper-plane'}
                size={18}
                color={draft.trim() ? '#fff' : colors.muted}
              />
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
