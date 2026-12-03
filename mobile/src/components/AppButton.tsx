import React from 'react';
import { Text, ActivityIndicator, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { PressableScale } from './PressableScale';
import { colors, radii, sizes, spacing, typography } from '../theme';

type Variant = 'primary' | 'secondary' | 'dangerQuiet' | 'onPrimary';

interface Props {
  title: string;
  onPress: () => void;
  /**
   * primary: the one main action on a screen. secondary: grey, everything else.
   * dangerQuiet: starts a destructive act that a dialog then confirms (sign out, delete).
   * onPrimary: white, for use on the blue Today card.
   */
  variant?: Variant;
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
}

const variantStyles: Record<Variant, { bg: string; pressed: string; text: string }> = {
  primary: { bg: colors.primary, pressed: colors.primaryPressed, text: colors.textInverse },
  secondary: { bg: colors.fill, pressed: colors.fillPressed, text: colors.text },
  dangerQuiet: { bg: colors.dangerLight, pressed: colors.dangerLightPressed, text: colors.dangerText },
  onPrimary: { bg: colors.surface, pressed: colors.primaryLight, text: colors.primaryText },
};

const heights = { sm: sizes.controlSm, md: sizes.control, lg: sizes.controlLg };

export function AppButton({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  loading,
  disabled,
  icon,
  style,
  accessibilityHint,
}: Props) {
  const v = variantStyles[variant];
  const inactive = !!disabled && !loading;
  const textColor = inactive ? colors.textDisabled : v.text;

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled || !!loading, busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      hitSlop={size === 'sm' ? 4 : 0}
      tint={{ rest: inactive ? colors.fill : v.bg, pressed: inactive ? colors.fill : v.pressed }}
      style={[styles.base, { height: heights[size] }, size === 'sm' && styles.small, style]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : (
        <>
          {icon && <Ionicons name={icon} size={size === 'sm' ? 18 : 20} color={textColor} />}
          <Text
            numberOfLines={1}
            style={[size === 'lg' ? typography.buttonLarge : typography.button, styles.text, { color: textColor }]}
          >
            {title}
          </Text>
        </>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    paddingHorizontal: spacing.xl,
    gap: spacing.sm,
  },
  small: { paddingHorizontal: spacing.lg },
  text: { flexShrink: 1 },
});
