import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { api } from '../lib/api';
import { clearToken, setToken } from '../lib/session';
import { Body, Button, fonts, Icon, Input, Label, Screen, Title, useUi } from '../components/ui';
import { useApp } from '../lib/context';
interface User {
  id: string;
  name: string;
  email: string;
  role: string;
}
export default function AccountScreen() {
  const { colors, styles } = useUi();
  const { refreshUser } = useApp();
  const [user, setUser] = useState<User | null>(null);
  const [register, setRegister] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [connection, setConnection] = useState('');
  async function testConnection() {
    setTestingConnection(true);
    setConnection('');
    try {
      const result = await api<{
        service?: string;
        apiVersion?: number;
        client?: string;
        build?: string;
      }>('/health');
      if (
        result.service !== 'beacon-of-hope-api' ||
        result.apiVersion !== 1 ||
        result.client !== 'mobile'
      )
        throw new Error('Upload the clean mobile backend before testing this connection.');
      setConnection('Connected · ' + result.build);
    } catch (failure) {
      setConnection(
        failure instanceof Error ? failure.message : 'The API connection could not be checked.',
      );
    } finally {
      setTestingConnection(false);
    }
  }
  useEffect(() => {
    let active = true;
    void api<User>('/auth/me')
      .then((result) => {
        if (active) setUser(result);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  async function submit() {
    setBusy(true);
    setError('');
    try {
      const result = await api<{ user: User; token: string }>(
        register ? '/auth/register' : '/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({
            email: email.trim(),
            password,
            ...(register ? { name: name.trim() } : {}),
          }),
        },
      );
      await setToken(result.token);
      await refreshUser();
      setUser(result.user);
      setPassword('');
      setPasswordVisible(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    setBusy(true);
    try {
      await api('/auth/logout', { method: 'POST' });
      await clearToken();
      await refreshUser();
      setUser(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not sign out.');
    } finally {
      setBusy(false);
    }
  }
  // The Play Store requires a real self-service deletion path — and it is the
  // honest thing to offer. Two steps: the quiet link, then the clear choice.
  async function deleteAccount() {
    setBusy(true);
    setError('');
    try {
      await api('/auth/me', { method: 'DELETE' });
      await clearToken();
      await refreshUser();
      setUser(null);
      setConfirmDelete(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not delete the account.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Screen>
      <Title>
        {user
          ? `Welcome, ${user.name.split(' ')[0]}.`
          : register
            ? 'A place to belong.'
            : 'Welcome back.'}
      </Title>
      <Body muted>
        {user
          ? 'Your account connects you to AI assistance. Your notebook is saved locally on this device.'
          : 'Your Bible and notebook are always available without an account. Sign in when you want AI assistance.'}
      </Body>
      {user ? (
        <View style={styles.card}>
          <Label>YOUR ACCOUNT</Label>
          <Body>{user.email}</Body>
          <Button secondary busy={busy} onPress={() => void logout()}>
            Sign out
          </Button>
          {confirmDelete ? (
            <View style={{ gap: 10 }}>
              <Body muted>
                Deleting your account erases your moods, journal, streak and community
                thoughts from the server. Donation records stay with the finance trail, but
                no longer carry your name. This cannot be undone.
              </Body>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Delete my account permanently"
                disabled={busy}
                onPress={() => void deleteAccount()}
                style={({ pressed }) => ({
                  backgroundColor: '#8C3A2B',
                  borderRadius: 14,
                  minHeight: 52,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: pressed || busy ? 0.85 : 1,
                })}
              >
                <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: '#FFF9EB' }}>
                  Delete my account
                </Text>
              </Pressable>
              <Button secondary disabled={busy} onPress={() => setConfirmDelete(false)}>
                Keep my account
              </Button>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Delete account"
              onPress={() => setConfirmDelete(true)}
              style={({ pressed }) => ({ paddingVertical: 6, opacity: pressed ? 0.6 : 1 })}
            >
              <Text style={{ fontFamily: fonts.body, fontSize: 13, color: '#8C3A2B' }}>
                Delete account…
              </Text>
            </Pressable>
          )}
        </View>
      ) : (
        <View style={{ gap: 14 }}>
          {register ? (
            <Input
              accessibilityLabel="Your name"
              placeholder="Your name"
              value={name}
              onChangeText={setName}
              autoComplete="name"
            />
          ) : null}
          <Input
            accessibilityLabel="Email address"
            placeholder="Email address"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
          />
          <View style={{ justifyContent: 'center' }}>
            <Input
              accessibilityLabel="Password"
              placeholder={register ? 'Password · at least 10 characters' : 'Password'}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!passwordVisible}
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              autoComplete={register ? 'new-password' : 'current-password'}
              style={{ paddingRight: 60 }}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={passwordVisible ? 'Hide password' : 'Show password'}
              onPress={() => setPasswordVisible((visible) => !visible)}
              style={({ pressed }) => ({
                position: 'absolute',
                right: 6,
                width: 44,
                height: 44,
                borderRadius: 22,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Icon
                name={passwordVisible ? 'eye-off-outline' : 'eye-outline'}
                color={colors.muted}
              />
            </Pressable>
          </View>
          <Button busy={busy} onPress={() => void submit()}>
            {register ? 'Create account' : 'Sign in'}
          </Button>
          <Button
            secondary
            disabled={busy}
            onPress={() => {
              setRegister(!register);
              setPasswordVisible(false);
              setError('');
            }}
          >
            {register ? 'I already have an account' : 'Create a free account'}
          </Button>
        </View>
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {__DEV__ ? (
        <View style={styles.card}>
          <Label>DEVELOPMENT CONNECTION CHECK</Label>
          <Button secondary busy={testingConnection} onPress={() => void testConnection()}>
            Test API connection
          </Button>
          {connection ? <Body muted>{connection}</Body> : null}
        </View>
      ) : null}
    </Screen>
  );
}
