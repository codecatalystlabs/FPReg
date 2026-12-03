import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, Modal, StyleSheet, useWindowDimensions, KeyboardAvoidingView, Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { colors, duration, easing, radii, sizes, spacing, typography, shadows } from '../theme';

interface Props {
  visible: boolean;
  onClose: () => void;
  title: string;
  /** Shown under the title, e.g. a live count */
  subtitle?: string;
  /** Shows a back arrow before the title, for a page inside the sheet */
  onBack?: () => void;
  /** Fixed at the bottom, above the safe area: the sheet's actions */
  footer?: React.ReactNode;
  /** Takes most of the screen whatever its content (filters, long lists) */
  tall?: boolean;
  children: React.ReactNode;
}

/**
 * A sheet that rises from the bottom over a fading scrim, as the option lists of the entry
 * form do (AppSelect). Closing reverses it, faster. On tablets it stops at the content width.
 *
 * The Modal itself does not animate: its own "slide" would drag the scrim up with the sheet.
 * It stays mounted until the closing animation has finished.
 */
export function Sheet({ visible, onClose, title, subtitle, onBack, footer, tall, children }: Props) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { height: windowHeight } = useWindowDimensions();
  const rise = useSharedValue(0);
  const [mounted, setMounted] = useState(visible);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (visible) {
      setMounted(true);
      rise.value = withTiming(1, { duration: duration.slow, easing: easing.out });
    } else if (mounted) {
      rise.value = withTiming(0, { duration: duration.fast, easing: easing.in });
      timer.current = setTimeout(() => setMounted(false), duration.fast);
    }
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [visible]);

  const scrimStyle = useAnimatedStyle(() => ({ opacity: rise.value }));
  const sheetStyle = useAnimatedStyle(
    () => ({
      opacity: reduced ? rise.value : 1,
      transform: [{ translateY: reduced ? 0 : (1 - rise.value) * windowHeight * 0.6 }],
    }),
    [reduced, windowHeight],
  );

  return (
    <Modal visible={mounted} animationType="none" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={onBack ?? onClose}>
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, scrimStyle]} />
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" />
        <Animated.View
          style={[styles.sheet, { maxHeight: windowHeight - insets.top - spacing.xl }, tall && styles.tall, sheetStyle]}
          accessibilityViewIsModal
        >
          <View style={styles.grabber} />
          <View style={styles.header}>
            {onBack && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back"
                onPress={onBack}
                hitSlop={6}
                style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed]}
              >
                <Ionicons name="arrow-back" size={20} color={colors.textStrong} />
              </Pressable>
            )}
            <View style={styles.titles}>
              <Text style={styles.title} accessibilityRole="header" numberOfLines={2}>
                {title}
              </Text>
              {!!subtitle && (
                <Text style={styles.subtitle} numberOfLines={1} accessibilityLiveRegion="polite">
                  {subtitle}
                </Text>
              )}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={onClose}
              hitSlop={6}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed]}
            >
              <Ionicons name="close" size={20} color={colors.textStrong} />
            </Pressable>
          </View>

          <View style={tall ? styles.bodyFill : styles.body}>{children}</View>

          {footer ? (
            <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.xs }]}>{footer}</View>
          ) : (
            <View style={{ height: Math.max(insets.bottom, spacing.md) }} />
          )}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  scrim: { backgroundColor: colors.scrim },
  sheet: {
    width: '100%',
    maxWidth: sizes.contentMax,
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    ...shadows.overlay,
  },
  tall: { height: '88%' },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: radii.full,
    backgroundColor: colors.borderStrong,
    marginTop: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.xl,
    paddingRight: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  titles: { flex: 1, minWidth: 0 },
  title: { ...typography.h3, color: colors.text },
  subtitle: { ...typography.bodySmall, color: colors.textSecondary, fontVariant: ['tabular-nums'] },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: radii.full,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnPressed: { backgroundColor: colors.fillPressed },
  body: { flexShrink: 1 },
  bodyFill: { flex: 1 },
  footer: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    backgroundColor: colors.surface,
  },
});
