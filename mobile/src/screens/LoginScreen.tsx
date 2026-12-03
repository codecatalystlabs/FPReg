import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Image,
  ImageBackground,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  FadeIn,
  ZoomIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { AppInput } from '../components/AppInput';
import { AppButton } from '../components/AppButton';
import { Reveal } from '../components/Reveal';
import { useAuthStore } from '../store/authStore';
import { colors, duration, fonts, haptic, spacing, typography, radii, shadows } from '../theme';
import { AxiosError } from 'axios';

export function LoginScreen() {
  const insets = useSafeAreaInsets();
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const { login, isLoading } = useAuthStore();
  const reduced = useReducedMotion();

  // The sign-in screen is the one entrance the app stages: seal, name, then the form.
  // A refused sign-in shakes the card once, the way a head shakes "no"
  const shake = useSharedValue(0);
  const cardShake = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));
  useEffect(() => {
    if (!error) return;
    haptic('error');
    if (reduced) return;
    const step = { duration: 60 };
    shake.value = withSequence(
      withTiming(-8, step),
      withTiming(8, step),
      withTiming(-5, step),
      withTiming(5, step),
      withTiming(0, step),
    );
  }, [error, reduced]);

  const handleLogin = async () => {
    setError('');
    if (!email.trim() || !password) {
      setError('Enter your email address and password.');
      return;
    }
    try {
      await login(email.trim(), password);
    } catch (e) {
      if (e instanceof AxiosError && e.response?.data?.message) {
        setError(e.response.data.message);
      } else if (e instanceof AxiosError && !e.response) {
        setError("Can't reach the server. Check your connection and try again.");
      } else {
        setError('Unable to sign in. Check your email address and password.');
      }
    }
  };

  return (
    // The photograph sits under a deep-blue scrim so white text holds 4.5:1 wherever the photo
    // is bright; the colour underneath keeps the screen readable before the photo decodes.
    <ImageBackground
      source={require('../../assets/branding/login-bg.jpg')}
      resizeMode="cover"
      style={styles.bg}
      accessible={false}
    >
      <StatusBar style="light" />
      <View style={styles.scrim}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
          <ScrollView
            contentContainerStyle={[
              styles.scroll,
              { paddingTop: insets.top + spacing.xxl, paddingBottom: insets.bottom + spacing.lg },
            ]}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.column}>
              <View style={styles.head}>
                <Animated.View entering={ZoomIn.springify(520).dampingRatio(0.72)} style={styles.mark}>
                  <Image
                    source={require('../../assets/branding/moh-logo.png')}
                    style={styles.seal}
                    accessibilityLabel="Ministry of Health, Republic of Uganda"
                  />
                </Animated.View>
                <Reveal delay={120} rise={16} ms={duration.focal}>
                  <Text style={styles.title} accessibilityRole="header">
                    HMIS MCH 007
                  </Text>
                </Reveal>
                <Reveal delay={180} rise={16} ms={duration.focal}>
                  <Text style={styles.subtitle}>Integrated Family Planning Register</Text>
                </Reveal>
              </View>

              <Reveal delay={240} rise={28} ms={duration.focal}>
                <Animated.View style={[styles.card, cardShake]}>
                <View style={styles.form}>
                  {!!error && (
                    <Animated.View
                      entering={FadeIn.duration(duration.fast)}
                      style={styles.errorBox}
                      accessibilityRole="alert"
                      accessibilityLiveRegion="assertive"
                    >
                      <Ionicons name="alert-circle" size={18} color={colors.danger} style={styles.errorIcon} />
                      <Text style={styles.errorText}>{error}</Text>
                    </Animated.View>
                  )}

                  <AppInput
                    label="Email address"
                    placeholder="user@moh.go.ug"
                    value={email}
                    onChangeText={setEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="email"
                    textContentType="username"
                    returnKeyType="next"
                    submitBehavior="submit"
                    onSubmitEditing={() => passwordRef.current?.focus()}
                  />

                  <AppInput
                    ref={passwordRef}
                    label="Password"
                    placeholder="Enter password"
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="current-password"
                    textContentType="password"
                    returnKeyType="go"
                    onSubmitEditing={handleLogin}
                    rightElement={
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                        onPress={() => setShowPassword((v) => !v)}
                        hitSlop={10}
                        style={({ pressed }) => [styles.eye, pressed && styles.eyePressed]}
                      >
                        <Ionicons
                          name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                          size={20}
                          color={colors.textSecondary}
                        />
                      </Pressable>
                    }
                  />

                  <AppButton title="Sign in" onPress={handleLogin} loading={isLoading} size="lg" />

                  <Text style={styles.hint}>
                    Accounts are issued by your facility admin, district biostatistician or system administrator. You
                    cannot register yourself in this app.
                  </Text>
                </View>
                <Text style={styles.foot}>Ministry of Health · Uganda</Text>
                </Animated.View>
              </Reveal>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: colors.signInBase },
  scrim: { flex: 1, backgroundColor: colors.signInScrim },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: spacing.xl },
  column: { width: '100%', maxWidth: 420, alignSelf: 'center' },

  head: { alignItems: 'center', marginBottom: spacing.xxl },
  mark: {
    width: 88,
    height: 88,
    padding: 4,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    marginBottom: spacing.md,
    ...shadows.mark,
  },
  seal: { width: 80, height: 80 },
  title: { fontFamily: fonts.bold, fontSize: 34, lineHeight: 40, letterSpacing: -1, color: colors.textInverse, textAlign: 'center' },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.2,
    color: colors.onScrim,
    textAlign: 'center',
    marginTop: spacing.xs,
  },

  card: { backgroundColor: colors.surface, borderRadius: radii.lg, ...shadows.overlay },
  form: { padding: spacing.xl, gap: spacing.lg },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.dangerLight,
    padding: spacing.md,
    borderRadius: radii.md,
  },
  errorIcon: { marginTop: 1 },
  errorText: { ...typography.body, color: colors.dangerText, flex: 1 },
  eye: { width: 36, height: 36, marginRight: -6, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' },
  eyePressed: { backgroundColor: colors.fill },
  hint: { ...typography.bodySmall, color: colors.textMuted, textAlign: 'center' },
  foot: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },

});
