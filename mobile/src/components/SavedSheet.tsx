import React, { useEffect } from 'react';
import { AccessibilityInfo, Modal, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, {
  ZoomIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { AppButton } from './AppButton';
import { Reveal } from './Reveal';
import { colors, duration, easing, fonts, haptic, numeric, radii, shadows, spacing, springs, typography } from '../theme';

interface Props {
  visible: boolean;
  title: string;
  /** The number the register has just assigned. Empty for a visitor. */
  clientNumber?: string;
  /** Shown instead of a client number, or under the "given when sent" note when `pending` */
  message?: string;
  /** Saved on this phone, not on the server yet: the number comes when it is sent */
  pending?: boolean;
  /** With `pending`: a visitor, who gets no client number at all */
  visitor?: boolean;
  onDone: () => void;
  /** Stay on the blank form for the next client */
  onAnother?: () => void;
}

/**
 * Confirms a saved entry. The register assigning a client number is the moment the app
 * exists for, so the number is set down one character at a time, large and in lining
 * digits, where it can be read out or copied onto the client's card.
 */
export function SavedSheet({ visible, title, clientNumber, message, pending, visitor, onDone, onAnother }: Props) {
  const reduced = useReducedMotion();
  const shown = useSharedValue(0);
  const ring = useSharedValue(0);

  useEffect(() => {
    if (!visible) {
      shown.value = 0;
      ring.value = 0;
      return;
    }
    haptic('success');
    // Spoken as well as shown: the number is read out digit by digit
    AccessibilityInfo.announceForAccessibility(
      clientNumber
        ? `${title}. Client number ${clientNumber.split('').join(' ')}`
        : pending && !visitor
          ? `${title}. The client number is given when it is sent. ${message ?? ''}`
          : `${title}. ${message ?? ''}`,
    );
    shown.value = reduced ? withTiming(1, { duration: duration.fast }) : withSpring(1, springs.settle);
    ring.value = withDelay(180, withTiming(1, { duration: 720, easing: easing.out }));
  }, [visible, reduced]);

  const scrim = useAnimatedStyle(() => ({ opacity: Math.min(1, shown.value) }));
  const card = useAnimatedStyle(() => ({
    opacity: Math.min(1, shown.value * 1.6),
    transform: reduced ? [] : [{ translateY: (1 - shown.value) * 28 }, { scale: 0.94 + 0.06 * shown.value }],
  }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: reduced ? 0 : 0.55 * (1 - ring.value),
    transform: [{ scale: 1 + 0.9 * ring.value }],
  }));

  const chars = (clientNumber || '').split('');

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onDone}>
      <View style={styles.overlay}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, scrim]} />
        <Animated.View style={[styles.card, card]} accessibilityViewIsModal>
          <View style={styles.mark} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Animated.View style={[styles.ring, pending && styles.ringPending, ringStyle]} />
            {/* Blue and an upload mark while it is on this phone; green and a tick once the server has it */}
            <View style={[styles.disc, pending && styles.discPending]}>
              {visible && (
                <Animated.View entering={ZoomIn.delay(120).springify(380).dampingRatio(0.6)}>
                  <Ionicons name={pending ? 'cloud-upload-outline' : 'checkmark'} size={pending ? 32 : 34} color={colors.textInverse} />
                </Animated.View>
              )}
            </View>
          </View>

          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>

          {chars.length > 0 ? (
            <View style={styles.numberBlock} accessible accessibilityLabel={`Client number ${chars.join(' ')}`}>
              <Text style={styles.numberLabel}>Client number</Text>
              <View style={styles.number}>
                {chars.map((ch, i) => (
                  <Reveal key={`${i}-${ch}`} delay={260 + i * 30} rise={14}>
                    <Text style={styles.numberChar} maxFontSizeMultiplier={1.3}>
                      {ch}
                    </Text>
                  </Reveal>
                ))}
              </View>
            </View>
          ) : pending && !visitor ? (
            <>
              <View style={styles.numberBlock} accessible accessibilityLabel="Client number: given when it is sent">
                <Text style={styles.numberLabel}>Client number</Text>
                <Text style={styles.numberPending}>Given when it is sent</Text>
              </View>
              {!!message && <Text style={styles.message}>{message}</Text>}
            </>
          ) : (
            !!message && <Text style={styles.message}>{pending ? `Recorded as a visitor. ${message}` : message}</Text>
          )}

          <View style={styles.actions}>
            <AppButton title="Done" size="lg" onPress={onDone} />
            {onAnother && <AppButton title="Record another" variant="secondary" icon="add" onPress={onAnother} />}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  scrim: { backgroundColor: colors.scrim },
  card: {
    width: '100%',
    maxWidth: 380,
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.sheet,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xxxl,
    paddingBottom: spacing.xl,
    ...shadows.overlay,
  },
  mark: { width: 72, height: 72, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.lg },
  ring: { position: 'absolute', width: 72, height: 72, borderRadius: radii.full, backgroundColor: colors.success },
  ringPending: { backgroundColor: colors.primary },
  disc: {
    width: 72,
    height: 72,
    borderRadius: radii.full,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  discPending: { backgroundColor: colors.primary },
  title: { ...typography.h2, color: colors.text, textAlign: 'center' },
  numberBlock: {
    alignSelf: 'stretch',
    alignItems: 'center',
    marginTop: spacing.lg,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceSubtle,
  },
  numberLabel: { ...typography.bodySmallMedium, color: colors.textMuted },
  number: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginTop: spacing.xs },
  numberChar: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 34, letterSpacing: 0.6, ...numeric, color: colors.text },
  numberPending: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 26, color: colors.textSecondary, marginTop: spacing.xs },
  message: { ...typography.body, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.sm, maxWidth: 300 },
  actions: { alignSelf: 'stretch', gap: spacing.md, marginTop: spacing.xl },
});
