import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import * as Crypto from 'expo-crypto';
import type { Donation } from '@bhope/shared';
import { api, apiUrl } from '../lib/api';
import { getGivingRecovery, setGivingRecovery, clearGivingRecovery } from '../lib/giving-recovery';
import { useApp } from '../lib/context';
import { navigate } from '../navigation/actions';
import {
  Body,
  Button,
  Empty,
  fonts,
  Icon,
  Input,
  Label,
  Screen,
  Sheet,
  Title,
  useUi,
} from '../components/ui';
import { CardCheckout, type CardEvent } from '../components/card-checkout';
import { useLiveRefresh } from '../lib/use-live-refresh';
type Capabilities = { mpesa: boolean; card: boolean; minimum: number; maximum: number };
type StartedGift = {
  donation: Donation;
  token?: string;
  accessCode?: string | null;
  checkoutUrl: string | null;
  message?: string;
};
type RefreshResult = Donation & { accessCode?: string | null; checkoutUrl?: string | null };
type Phase = 'form' | 'mpesa' | 'card' | 'result';
const newToken = () => `${Crypto.randomUUID()}${Crypto.randomUUID()}`.replace(/-/g, '');
const freshIdentity = () => ({ key: Crypto.randomUUID(), token: newToken() });
export function Giving() {
  const insets = useSafeAreaInsets();
  const { colors, styles } = useUi();
  const { language, user } = useApp();
  const sw = language === 'sw';
  const [capabilities, setCapabilities] = useState<Capabilities>({
    mpesa: false,
    card: false,
    minimum: 10,
    maximum: 50000,
  });
  const [amount, setAmount] = useState('250');
  const [method, setMethod] = useState<'mpesa' | 'card'>('mpesa');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [sheet, setSheet] = useState(false);
  const [phase, setPhase] = useState<Phase>('form');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [gift, setGift] = useState<StartedGift | null>(null);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [pollingPaused, setPollingPaused] = useState(false);
  const [checking, setChecking] = useState(false);
  const giftRef = useRef(gift);
  useEffect(() => {
    giftRef.current = gift;
  }, [gift]);
  const identity = useRef(freshIdentity());
  useEffect(() => {
    let active = true;
    void getGivingRecovery()
      .then((raw) => {
        if (!raw || !active) return;
        const saved = JSON.parse(raw);
        if (saved.apiUrl !== apiUrl || !saved.identity?.key || !saved.identity?.token) return;
        identity.current = saved.identity;
        setAmount(String(saved.amount));
        setMethod(saved.method === 'card' ? 'card' : 'mpesa');
        // Only an unfinished gift is restored. A completed one never blocks
        // the screen — giving again must always be one tap away.
        if (saved.gift?.donation?.status === 'pending') setGift(saved.gift);
        else void clearGivingRecovery().catch(() => undefined);
      })
      .catch(() => {
        if (active)
          setError(
            'Your previous gift could not be restored. Check your payment messages before starting another gift.',
          );
      })
      .finally(() => {
        if (active) setRecoveryReady(true);
      });
    if (apiUrl)
      void api<{ giving: Capabilities }>('/config')
        .then((result) => {
          if (active) setCapabilities(result.giving);
        })
        .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  const rememberGift = useCallback(
    (result?: StartedGift) =>
      setGivingRecovery(
        JSON.stringify({
          apiUrl,
          identity: identity.current,
          amount: result?.donation.amount ?? Number(amount),
          method: result?.donation.method ?? method,
          gift: result,
        }),
      ),
    [amount, method],
  );
  const discardGift = useCallback(() => {
    void clearGivingRecovery().catch(() => undefined);
    giftRef.current = null;
    setGift(null);
    identity.current = freshIdentity();
  }, []);
  const refreshPayment = useCallback(async (signal: AbortSignal) => {
    const current = giftRef.current;
    if (!current || current.donation.status !== 'pending') return false;
    setChecking(true);
    try {
      const result = await api<RefreshResult>(
        `/donations/${current.donation.id}/refresh${current.token ? `?token=${encodeURIComponent(current.token)}` : ''}`,
        { method: 'POST', body: '{}', signal },
      );
      if (signal.aborted) return false;
      const updated: StartedGift = {
        ...current,
        donation: result,
        accessCode: result.accessCode ?? current.accessCode,
        checkoutUrl: result.checkoutUrl ?? current.checkoutUrl,
      };
      giftRef.current = updated;
      setGift(updated);
      setError('');
      if (result.status === 'pending') {
        try {
          await rememberGift(updated);
        } catch {
          setError(
            'Your payment status was updated, but this device could not save the receipt. Keep your payment reference.',
          );
        }
        return true;
      }
      // Terminal: drop the recovery record so nothing holds the giver hostage.
      void clearGivingRecovery().catch(() => undefined);
      setPollingPaused(false);
      setPhase('result');
      return false;
    } finally {
      if (!signal.aborted) setChecking(false);
    }
  }, [rememberGift]);
  useLiveRefresh(refreshPayment, {
    enabled: gift?.donation.status === 'pending' && !pollingPaused && phase !== 'card',
    // Fast checks: the poller fires immediately when the attempt starts and
    // then every 5s, so a completed M-Pesa prompt confirms within seconds.
    intervalMs: 5000,
    maxAttempts: 48,
    onLimit: () => setPollingPaused(true),
    onError: () =>
      setError(
        'Confirmation is taking longer. We will keep checking automatically; please do not send another payment.',
      ),
  });
  async function give() {
    if (
      !Number.isInteger(Number(amount)) ||
      Number(amount) < capabilities.minimum ||
      Number(amount) > capabilities.maximum
    ) {
      setError(
        `Choose a whole amount between KES ${capabilities.minimum} and ${capabilities.maximum}.`,
      );
      return;
    }
    setBusy(true);
    setError('');
    try {
      // A new attempt after a finished (or missing) gift always gets a fresh
      // idempotency key; retries of the same attempt keep theirs.
      if (!giftRef.current || giftRef.current.donation.status !== 'pending')
        identity.current = freshIdentity();
      // Persist before making the request so an uncertain response can safely use the same key.
      await rememberGift();
      const result = await api<StartedGift>('/donations', {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(amount),
          method,
          phone: method === 'mpesa' ? phone : undefined,
          email: method === 'card' ? email || user?.email : undefined,
          idempotencyKey: identity.current.key,
          clientToken: identity.current.token,
        }),
      });
      giftRef.current = result;
      setGift(result);
      setPollingPaused(false);
      setPhase(result.donation.method === 'mpesa' ? 'mpesa' : 'card');
      await rememberGift(result);
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : 'This giving request could not be started.',
      );
    } finally {
      setBusy(false);
    }
  }
  function checkNow() {
    void refreshPayment(new AbortController().signal);
  }
  function openSheet(atPhase: Phase = 'form') {
    Keyboard.dismiss();
    setError('');
    setPhase(atPhase);
    setSheet(true);
  }
  function closeSheet() {
    setSheet(false);
    // A finished result never lingers: reopening starts a fresh form.
    if (phase === 'result' && gift?.donation.status !== 'pending') discardGift();
  }
  const donation = gift?.donation;
  const terminal = donation ? donation.status !== 'pending' : false;
  const pending = donation?.status === 'pending';
  const failureText =
    donation?.failureReason ??
    (donation?.status === 'reversed'
      ? 'The provider reports that this payment was reversed.'
      : sw
        ? 'Malipo hayakukamilika. Hakuna zawadi iliyorekodiwa.'
        : 'This payment was not completed. No successful donation has been recorded.');
  function resultView() {
    if (!donation) return null;
    if (donation.status === 'success')
      return (
        <>
          <Icon name="checkmark-circle-outline" size={42} color={colors.green} />
          <Title style={{ fontSize: 30 }}>KES {donation.amount.toLocaleString()}</Title>
          <Body style={{ textAlign: 'center' }}>
            {sw
              ? 'Zawadi yako imethibitishwa. Asante kwa kuchocholea huduma hii.'
              : 'Your gift has been confirmed. Thank you for helping this ministry grow.'}
          </Body>
          <Body muted style={{ textAlign: 'center' }}>
            {sw ? 'Kumbukumbu' : 'Reference'}: {donation.reference}
          </Body>
          <Button
            onPress={() => {
              discardGift();
              setPhase('form');
            }}
            icon="heart-outline"
          >
            {sw ? 'Toa tena' : 'Give again'}
          </Button>
          <Button
            secondary
            onPress={() => {
              discardGift();
              setSheet(false);
            }}
          >
            {sw ? 'Sawa' : 'Done'}
          </Button>
        </>
      );
    if (terminal)
      return (
        <>
          <Icon name="alert-circle-outline" size={42} color={colors.muted} />
          <Title style={{ fontSize: 30 }}>KES {donation.amount.toLocaleString()}</Title>
          <Body style={{ textAlign: 'center' }}>{failureText}</Body>
          <Body muted style={{ textAlign: 'center' }}>
            {sw ? 'Hakuna zawadi iliyorekodiwa.' : 'No successful donation has been recorded.'}
          </Body>
          <Body muted style={{ textAlign: 'center' }}>
            {sw ? 'Kumbukumbu' : 'Reference'}: {donation.reference}
          </Body>
          <Button
            onPress={() => {
              discardGift();
              setPhase('form');
            }}
            icon="refresh-outline"
          >
            {sw ? 'Jaribu tena' : 'Try again'}
          </Button>
        </>
      );
    return (
      <>
        <Icon name="time-outline" size={42} color={colors.muted} />
        <Title style={{ fontSize: 30 }}>KES {donation.amount.toLocaleString()}</Title>
        <Body style={{ textAlign: 'center' }}>
          {gift?.message ||
            (donation.method === 'mpesa'
              ? sw
                ? 'Malipo yanathibitishwa na Safaricom. Yanapokamilika yataonyeshwa hapa.'
                : 'Safaricom is confirming this payment. It will be updated here as soon as it completes.'
              : sw
                ? 'Kamilisha malipo katika ukurasa salama wa Paystack.'
                : 'Finish your payment in Paystack’s secure checkout.')}
        </Body>
        {!pollingPaused ? <ActivityIndicator size="small" color={colors.green} /> : null}
        <Body muted style={{ textAlign: 'center' }}>
          {pollingPaused
            ? sw
              ? 'Malipo bado yanasubiri. Thibitisha ukiwa tayari.'
              : 'This payment is still pending. Resume checks when you are ready.'
            : checking
              ? sw
                ? 'Inathibitisha…'
                : 'Verifying your payment…'
              : sw
                ? 'Hali hujasasishwa yenyewe.'
                : 'Status updates automatically.'}
        </Body>
        {pollingPaused ? (
          <Button secondary icon="refresh-outline" onPress={() => setPollingPaused(false)}>
            {sw ? 'Endelea kuthibitisha' : 'Resume payment checks'}
          </Button>
        ) : null}
        {donation.method === 'card' && gift?.accessCode ? (
          <Button secondary onPress={() => setPhase('card')}>
            {sw ? 'Endelea kulipa kadi' : 'Resume card checkout'}
          </Button>
        ) : null}
        <Button
          secondary
          onPress={() => {
            setPhase('form');
            setSheet(false);
          }}
        >
          {sw ? 'Anza nyingine' : 'Start another gift'}
        </Button>
        <Body muted style={{ textAlign: 'center' }}>
          {sw ? 'Kumbukumbu' : 'Reference'}: {donation.reference}
        </Body>
      </>
    );
  }
  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      enabled={Platform.OS !== 'web'}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={insets.top + (Platform.OS === 'ios' ? 44 : 64)}
    >
      <Screen>
        <View style={{ gap: 10 }}>
          <Label>{sw ? 'WEMA UNAENDELEA' : 'A LITTLE KINDNESS GOES ON'}</Label>
          <Title>{sw ? 'Saidia mwanga\nuendelee.' : 'Help keep\nthe light shining.'}</Title>
          <Body muted>
            {sw
              ? 'Kila zawadi ni ya hiari. Tumaini linabaki bure.'
              : 'Every gift is optional. Hope stays freely available.'}
          </Body>
        </View>
        <View style={[styles.card, { backgroundColor: colors.ink, borderWidth: 0 }]}>
          <Icon name="heart-outline" size={30} color="#E0D5A9" />
          <Text style={{ fontFamily: fonts.serif, color: '#F9F8E9', fontSize: 27, lineHeight: 38 }}>
            {sw
              ? 'Kwa huduma hii.\nKwa watu wanaohitaji.'
              : 'For this little space.\nFor people who need hope.'}
          </Text>
          <Text style={{ fontFamily: fonts.body, color: '#D0DBCA', fontSize: 13, lineHeight: 23 }}>
            {sw
              ? 'Lengo letu ni kuendeleza jukwaa hili na kusaidia watu wenye uhitaji. Tutashiriki taarifa kuhusu matumizi ya fedha.'
              : 'Our aim is to sustain this platform and support people in need. We will share updates on how funds are used.'}
          </Text>
        </View>
        {pending ? (
          <View style={styles.card}>
            <View style={styles.row}>
              <Text style={{ fontFamily: fonts.serif, fontSize: 22, color: colors.ink }}>
                KES {donation!.amount.toLocaleString()}
              </Text>
              <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.muted }}>
                {sw ? 'Inasubiri' : 'In progress'}
              </Text>
            </View>
            <Body muted>
              {donation!.method === 'mpesa'
                ? sw
                  ? 'Zawadi hii bado inasubiri uthibitisho wa Safaricom.'
                  : 'This gift is still waiting for Safaricom’s confirmation.'
                : sw
                  ? 'Zawadi hii bado haijakamilika katika Paystack.'
                  : 'This gift has not been finished in Paystack yet.'}
            </Body>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Button secondary onPress={() => openSheet('result')}>
                  {sw ? 'Thibitisha' : 'Check status'}
                </Button>
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  secondary
                  onPress={() => {
                    discardGift();
                    setError('');
                  }}
                >
                  {sw ? 'Acha' : 'Leave it'}
                </Button>
              </View>
            </View>
          </View>
        ) : null}
        <View style={{ gap: 14 }}>
          <Label>{sw ? 'CHAGUA ZAWADI YAKO · KES' : 'CHOOSE YOUR GIFT · KES'}</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {[100, 250, 500, 1000].map((value) => (
              <Pressable
                accessibilityRole="button"
                key={value}
                onPress={() => setAmount(String(value))}
                style={[
                  styles.chip,
                  { flex: 1, justifyContent: 'center', minWidth: 64, paddingVertical: 15 },
                  amount === String(value) && { backgroundColor: colors.ink },
                ]}
              >
                <Text style={[styles.chipText, amount === String(value) && { color: '#fff' }]}>
                  {value.toLocaleString()}
                </Text>
              </Pressable>
            ))}
          </View>
          <Input
            accessibilityLabel="Donation amount in KES"
            placeholder="Another amount"
            value={amount}
            onChangeText={setAmount}
            keyboardType="numeric"
            returnKeyType="done"
            onSubmitEditing={Keyboard.dismiss}
          />
        </View>
        <Button disabled={!recoveryReady} icon="heart-outline" onPress={() => openSheet('form')}>
          {sw ? 'Chagua njia ya kutoa' : 'Choose how to give'}
        </Button>
        {!capabilities.mpesa && !capabilities.card ? (
          <Body muted>
            {sw
              ? 'Njia za kutoa zitawezeshwa hivi karibuni.'
              : 'Giving methods will be available here once the ministry’s payment setup is ready.'}
          </Body>
        ) : null}
        {!user ? (
          <View style={styles.card}>
            <Body>
              You can give as a guest. Sign in first if you want this gift included in your
              account’s donation history.
            </Body>
            <Button secondary onPress={() => navigate('Account')}>
              Sign in for giving history
            </Button>
          </View>
        ) : null}
        <Body muted>
          Daily devotionals, Bible reading, and your notebook remain free. Giving does not unlock
          content or features.
        </Body>
        <Sheet
          visible={sheet}
          title={
            phase === 'form'
              ? sw
                ? 'Zawadi yako ya tumaini'
                : 'Your gift of hope'
              : phase === 'mpesa'
                ? sw
                  ? 'Angalia simu yako'
                  : 'Check your phone'
                : phase === 'card'
                  ? sw
                    ? 'Malipo ya kadi'
                    : 'Secure card checkout'
                  : donation?.status === 'success'
                    ? sw
                      ? 'Asante kwa tumaini.'
                      : 'Thank you for a little hope.'
                    : sw
                      ? 'Zawadi yako'
                      : 'Your gift'
          }
          onClose={closeSheet}
          center
        >
          {phase === 'form' ? (
            <>
              <Title style={{ fontSize: 30 }}>KES {Number(amount || 0).toLocaleString()}</Title>
              <View style={{ flexDirection: 'row', gap: 10, alignSelf: 'stretch' }}>
                {(['mpesa', 'card'] as const).map((value) => (
                  <Pressable
                    accessibilityRole="button"
                    key={value}
                    onPress={() => setMethod(value)}
                    style={[
                      styles.chip,
                      { flex: 1, justifyContent: 'center', paddingVertical: 15 },
                      method === value && { backgroundColor: colors.ink },
                    ]}
                  >
                    <Icon
                      name={value === 'mpesa' ? 'phone-portrait-outline' : 'card-outline'}
                      color={method === value ? '#fff' : colors.ink}
                      size={18}
                    />
                    <Text style={[styles.chipText, method === value && { color: '#fff' }]}>
                      {value === 'mpesa' ? 'M-Pesa' : 'Card'}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {method === 'mpesa' ? (
                <Input
                  accessibilityLabel="M-Pesa phone number"
                  placeholder="07… or 2547…"
                  keyboardType="phone-pad"
                  value={phone}
                  onChangeText={setPhone}
                />
              ) : (
                <Input
                  accessibilityLabel="Receipt email"
                  placeholder="Email for your receipt"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  value={email || user?.email || ''}
                  onChangeText={setEmail}
                />
              )}
              <Body muted style={{ textAlign: 'center' }}>
                {method === 'mpesa'
                  ? 'Safaricom will ask you to confirm the amount on your phone. Your M-Pesa PIN stays with Safaricom.'
                  : 'Card details are entered right here in this sheet — Paystack’s secure card box opens below. Beacon of Hope never sees your card number.'}
              </Body>
              {!capabilities[method] ? (
                <Body muted style={{ textAlign: 'center' }}>
                  This payment method is not available yet.
                </Body>
              ) : null}
              <Button disabled={!capabilities[method]} busy={busy} onPress={() => void give()}>
                {method === 'mpesa'
                  ? sw
                    ? 'Tuma ombi la M-Pesa'
                    : 'Request M-Pesa prompt'
                  : sw
                    ? 'Lipa kadi hapa'
                    : 'Pay with card here'}
              </Button>
            </>
          ) : phase === 'mpesa' && donation ? (
            <>
              <Icon name="phone-portrait-outline" size={42} color={colors.green} />
              <Title style={{ fontSize: 30 }}>KES {donation.amount.toLocaleString()}</Title>
              <Body style={{ textAlign: 'center' }}>
                {sw
                  ? `Safaricom imetuma ombi kwa ${phone}. Ingiza PIN yako ya M-Pesa kuthibitisha.`
                  : `Safaricom has sent a prompt to ${phone}. Enter your M-Pesa PIN to confirm KES ${donation.amount.toLocaleString()}.`}
              </Body>
              <Body muted style={{ textAlign: 'center' }}>
                {pollingPaused
                  ? sw
                    ? 'Ombi bado linaendesha. Thibitisha ukiwa tayari.'
                    : 'The request is still open. Resume checks when you are ready.'
                  : checking
                    ? sw
                      ? 'Inathibitisha…'
                      : 'Verifying your payment…'
                    : sw
                      ? 'Tunathibitisha kila sekunde chache. Hali hujasasishwa yenyewe.'
                      : 'Checking with Safaricom every few seconds — status updates automatically.'}
              </Body>
              {!pollingPaused ? (
                <ActivityIndicator size="small" color={colors.green} />
              ) : null}
              {pollingPaused ? (
                <Button secondary icon="refresh-outline" onPress={() => setPollingPaused(false)}>
                  {sw ? 'Endelea kuthibitisha' : 'Resume payment checks'}
                </Button>
              ) : null}
              <Button
                secondary
                onPress={() => {
                  setPollingPaused(true);
                  setPhase('result');
                }}
              >
                {sw
                  ? 'Sitasha — nitathibitisha baadaye'
                  : 'Stop waiting · I will check later'}
              </Button>
              <Button secondary onPress={() => setPhase('form')}>
                {sw ? 'Badilisha namba' : 'Use a different number or amount'}
              </Button>
              <Body muted style={{ textAlign: 'center' }}>
                {sw
                  ? 'Usitume malipo mawili kwa namba moja kwa Wakati mmoja.'
                  : 'Never send two prompts to the same phone at once.'}
              </Body>
            </>
          ) : phase === 'card' && donation ? (
            gift?.accessCode ? (
              <CardCheckout
                accessCode={gift.accessCode}
                checkoutUrl={gift.checkoutUrl}
                onFinished={() => {
                  setPhase('result');
                  checkNow();
                }}
                onEvent={(event: CardEvent, message?: string) => {
                  if (event === 'success') {
                    setPhase('result');
                    checkNow();
                    return;
                  }
                  if (event === 'cancelled') {
                    setPhase('result');
                    return;
                  }
                  setError(message || 'The secure checkout could not load. Try the hosted page below.');
                }}
              />
            ) : (
              <>
                <Body muted style={{ textAlign: 'center' }}>
                  {sw
                    ? 'Malipo ya kadi hayapatikani bado. Angalia hali au anza nyingine.'
                    : 'The card checkout is not open yet. Check the payment status or start another gift.'}
                </Body>
                <Button secondary onPress={() => setPhase('result')}>
                  {sw ? 'Angalia hali' : 'Check status'}
                </Button>
              </>
            )
          ) : (
            resultView()
          )}
          {error ? (
            <Text style={[styles.error, { textAlign: 'center', alignSelf: 'stretch' }]}>{error}</Text>
          ) : null}
        </Sheet>
      </Screen>
    </KeyboardAvoidingView>
  );
}
export function DonationHistory() {
  const { colors, styles } = useUi();
  const { user, language } = useApp();
  const sw = language === 'sw';
  const [items, setItems] = useState<Donation[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      let active = true;
      setLoading(true);
      api<Donation[]>('/donations/history')
        .then((result) => {
          if (active) {
            setItems(result);
            setError('');
          }
        })
        .catch((failure) => {
          if (active) setError(failure.message);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }, [user]),
  );
  return (
    <Screen>
      <View style={{ gap: 8 }}>
        <Label>{sw ? 'WEMA WAKO UNAHESABIWA' : 'A RECORD OF YOUR KINDNESS'}</Label>
        <Title>{sw ? 'Safari yako ya kutoa.' : 'Your giving journey.'}</Title>
        <Body muted>
          {sw
            ? 'Zawadi zilizopewa uthibitisho huonyeshwa kando na zinazosubiri.'
            : 'Confirmed gifts are shown separately from payments still in progress.'}
        </Body>
      </View>
      {!user ? (
        <>
          <Empty icon="receipt-outline" title="Your giving, together in one place">
            Sign in to view gifts linked to your account. You can still give without creating an
            account.
          </Empty>
          <Button onPress={() => navigate('Account')}>Sign in / Create account</Button>
        </>
      ) : loading ? (
        <ActivityIndicator color={colors.ink} />
      ) : error ? (
        <Text style={styles.error}>{error}</Text>
      ) : items.length ? (
        items.map((item) => (
          <View key={item.id} style={styles.card}>
            <View style={styles.row}>
              <Text style={{ fontFamily: fonts.serif, fontSize: 25, color: colors.ink }}>
                KES {item.amount.toLocaleString()}
              </Text>
              <Text
                style={{
                  fontFamily: fonts.medium,
                  color: item.status === 'success' ? colors.green : colors.muted,
                  fontSize: 12,
                }}
              >
                {item.status === 'success'
                  ? 'Confirmed'
                  : item.status === 'pending'
                    ? 'Pending'
                    : item.status === 'reversed'
                      ? 'Reversed'
                      : 'Not completed'}
              </Text>
            </View>
            <Body muted>
              {item.method === 'mpesa' ? 'M-Pesa' : 'Card'} ·{' '}
              {new Date(item.createdAt).toLocaleDateString()}
            </Body>
            {item.status === 'failed' && item.failureReason ? (
              <Body muted>{item.failureReason}</Body>
            ) : null}
            <Text style={{ fontFamily: fonts.body, fontSize: 10, color: colors.muted }}>
              {item.reference}
            </Text>
          </View>
        ))
      ) : (
        <Empty icon="heart-outline" title="No gifts recorded yet">
          Your account-linked giving history will appear here. Gifts made as a guest are not
          automatically linked.
        </Empty>
      )}
    </Screen>
  );
}
