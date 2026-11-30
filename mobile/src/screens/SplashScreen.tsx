import React, { useEffect } from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  ZoomIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { colors, duration, radii, spacing, typography } from '../theme';

const TRACK = 120;
const RUNNER = 44;

/** Shown while a saved session is restored. */
export function SplashScreen() {
  const reduced = useReducedMotion();
  const run = useSharedValue(0);

  useEffect(() => {
    if (reduced) return;
    run.value = withRepeat(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.cubic) }), -1, false);
  }, [reduced]);

  // A short blue runner crosses a grey track: progress without a spinner
  const runner = useAnimatedStyle(() => ({
    transform: [{ translateX: reduced ? (TRACK - RUNNER) / 2 : -RUNNER + (TRACK + RUNNER) * run.value }],
  }));

  return (
    <View style={styles.container}>
      <View style={styles.brand}>
        <Animated.View entering={ZoomIn.springify(520).dampingRatio(0.72)}>
          <Image
            source={require('../../assets/branding/moh-logo.png')}
            style={styles.seal}
            accessibilityLabel="Ministry of Health, Republic of Uganda"
          />
        </Animated.View>
        <Animated.View entering={FadeIn.delay(120).duration(duration.slow)} style={styles.names}>
          <Text style={styles.title}>FP Register</Text>
          <Text style={styles.subtitle}>HMIS MCH 007 Integrated Family Planning Register</Text>
        </Animated.View>
        <View style={styles.track} accessibilityRole="progressbar" accessibilityLabel="Loading">
          <Animated.View style={[styles.runner, runner]} />
        </View>
      </View>
      <Text style={styles.footer}>Ministry of Health · Uganda</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    padding: spacing.xxl,
  },
  brand: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  seal: { width: 104, height: 104, marginBottom: spacing.lg },
  names: { alignItems: 'center' },
  title: { ...typography.h1, color: colors.text },
  subtitle: { ...typography.body, color: colors.textSecondary, textAlign: 'center', maxWidth: 260, marginTop: spacing.xs },
  track: {
    width: TRACK,
    height: 4,
    marginTop: spacing.xxl,
    borderRadius: radii.full,
    backgroundColor: colors.fill,
    overflow: 'hidden',
  },
  runner: { width: RUNNER, height: 4, borderRadius: radii.full, backgroundColor: colors.primary },
  footer: { ...typography.bodySmall, color: colors.textMuted, marginBottom: spacing.lg },
});
