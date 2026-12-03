import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, Modal, FlatList, TextInput, StyleSheet, ActivityIndicator, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { FieldLabel, FieldMessage } from './AppInput';
import { Skeleton, SkeletonGroup } from './Skeleton';
import { colors, duration, easing, fonts, haptic, radii, sizes, spacing, typography, shadows } from '../theme';

interface Option {
  value: string;
  label: string;
}

interface Props {
  label: string;
  options: Option[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  /** The options are still being fetched: the field says so, and the open sheet shows rows arriving */
  loading?: boolean;
  /** The options could not be fetched. Tapping the field calls `onRetry`. */
  loadFailed?: boolean;
  onRetry?: () => void;
  /** What is being loaded, lower case and plural: "facilities". Defaults to "options". */
  noun?: string;
}

const LOADING_ROWS = ['62%', '48%', '70%', '54%', '66%', '44%', '58%'] as const;

/** Lists longer than this (facilities, districts) get a search box in the sheet. */
const SEARCH_THRESHOLD = 8;

export function AppSelect({
  label,
  options,
  value,
  onChange,
  placeholder = 'Select',
  error,
  required,
  disabled,
  loading,
  loadFailed,
  onRetry,
  noun = 'options',
}: Props) {
  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState(false);
  const [query, setQuery] = useState('');
  const selected = options.find((o) => o.value === value);
  const searchable = options.length > SEARCH_THRESHOLD;
  const failed = !!loadFailed && !loading;
  /** Still waiting with nothing to show; a reload that already has options keeps them usable */
  const waiting = !!loading && options.length === 0;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  }, [options, query]);

  // The scrim fades while the sheet rises; closing reverses it, faster. The Modal itself does
  // not animate: its own "slide" would drag the scrim up with the sheet.
  const reduced = useReducedMotion();
  const { height: windowHeight } = useWindowDimensions();
  const rise = useSharedValue(0);
  const closing = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (closing.current) clearTimeout(closing.current);
  }, []);

  const open = () => {
    if (closing.current) clearTimeout(closing.current);
    setVisible(true);
    rise.value = withTiming(1, { duration: duration.slow, easing: easing.out });
  };
  const close = () => {
    rise.value = withTiming(0, { duration: duration.fast, easing: easing.in });
    closing.current = setTimeout(() => {
      setVisible(false);
      setQuery('');
    }, duration.fast);
  };
  const choose = (v: string) => {
    if (v !== value) haptic('select');
    onChange(v);
    close();
  };

  const scrimStyle = useAnimatedStyle(() => ({ opacity: rise.value }));
  const sheetStyle = useAnimatedStyle(
    () => ({
      opacity: reduced ? rise.value : 1,
      transform: [{ translateY: reduced ? 0 : (1 - rise.value) * windowHeight * 0.6 }],
    }),
    [reduced, windowHeight],
  );

  return (
    <View style={styles.container}>
      <FieldLabel label={label} required={required} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}${required ? ', required' : ''}: ${
          selected ? selected.label : waiting ? `loading ${noun}` : failed ? `${noun} could not be loaded` : 'not selected'
        }`}
        accessibilityHint={failed ? 'Tries to load the list again' : error || 'Opens the list of options'}
        accessibilityState={{ disabled: !!disabled, expanded: visible, busy: waiting }}
        disabled={!!disabled}
        onPress={failed && options.length === 0 ? onRetry : open}
        style={({ pressed }) => [
          styles.trigger,
          pressed && styles.triggerPressed,
          (!!error || (failed && options.length === 0)) && styles.triggerError,
          disabled && styles.triggerDisabled,
        ]}
      >
        <Text
          numberOfLines={1}
          style={[styles.triggerText, !selected && styles.placeholder, disabled && styles.textDisabled]}
        >
          {selected ? selected.label : waiting ? `Loading ${noun}\u2026` : failed && options.length === 0 ? `Couldn't load ${noun}` : placeholder}
        </Text>
        {waiting ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : failed && options.length === 0 ? (
          <View style={styles.retry}>
            <Ionicons name="refresh" size={16} color={colors.primaryText} />
            <Text style={styles.retryText}>Try again</Text>
          </View>
        ) : (
          <Ionicons name="chevron-down" size={18} color={disabled ? colors.textDisabled : colors.textStrong} />
        )}
      </Pressable>
      <FieldMessage error={error || (failed && options.length === 0 ? 'Check your connection, then tap the field to try again.' : undefined)} />

      <Modal
        visible={visible}
        animationType="none"
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={close}
      >
        <View style={styles.overlay}>
          <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, scrimStyle]} />
          <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" accessibilityRole="button" />
          <Animated.View
            style={[
              styles.sheet,
              (searchable || waiting) && styles.sheetTall,
              { paddingBottom: Math.max(insets.bottom, spacing.md) },
              sheetStyle,
            ]}
            accessibilityViewIsModal
          >
            <View style={styles.grabber} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle} accessibilityRole="header" numberOfLines={2}>
                {label}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close"
                onPress={close}
                hitSlop={6}
                style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
              >
                <Ionicons name="close" size={20} color={colors.textStrong} />
              </Pressable>
            </View>

            {searchable && (
              <View style={styles.search}>
                <Ionicons name="search" size={18} color={colors.textMuted} />
                <TextInput
                  accessibilityLabel={`Search ${label}`}
                  style={styles.searchInput}
                  placeholder="Type to filter"
                  placeholderTextColor={colors.textMuted}
                  selectionColor={colors.primary}
                  cursorColor={colors.primary}
                  value={query}
                  onChangeText={setQuery}
                  autoCorrect={false}
                  returnKeyType="search"
                />
              </View>
            )}

            <FlatList
              data={shown}
              keyExtractor={(item, index) => `${item.value ?? ''}-${index}`}
              style={searchable ? styles.listFill : styles.list}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              initialNumToRender={16}
              ListEmptyComponent={
                waiting ? (
                  // The rows are on their way: the sheet keeps its shape and fills in when they land
                  <SkeletonGroup label={`Loading ${noun}`}>
                    <View style={styles.loadingHead}>
                      <ActivityIndicator size="small" color={colors.primary} />
                      <Text style={styles.loadingText}>Loading {noun}…</Text>
                    </View>
                    {LOADING_ROWS.map((w, i) => (
                      <View key={i} style={styles.loadingRow}>
                        <Skeleton width={w} height={14} />
                      </View>
                    ))}
                  </SkeletonGroup>
                ) : (
                  <Text style={styles.empty}>
                    {options.length === 0 ? `No ${noun} are available yet.` : `Nothing matches "${query.trim()}".`}
                  </Text>
                )
              }
              ListFooterComponent={
                !required && !!value ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => choose('')}
                    style={({ pressed }) => [styles.option, styles.clear, pressed && styles.optionPressed]}
                  >
                    <Ionicons name="close-circle-outline" size={20} color={colors.textSecondary} />
                    <Text style={styles.clearText}>Clear selection</Text>
                  </Pressable>
                ) : undefined
              }
              renderItem={({ item }) => {
                const active = item.value === value;
                return (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ selected: active }}
                    onPress={() => choose(item.value)}
                    style={({ pressed }) => [styles.option, active && styles.optionActive, pressed && styles.optionPressed]}
                  >
                    <Text style={[styles.optionText, active && styles.optionTextActive]}>{item.label}</Text>
                    {active && <Ionicons name="checkmark" size={20} color={colors.primaryText} />}
                  </Pressable>
                );
              }}
            />
          </Animated.View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  // No outer margin: the parent's gap spaces fields
  container: {},
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: sizes.control,
    backgroundColor: colors.inputBg,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md + 1,
  },
  triggerPressed: { backgroundColor: colors.surfaceSubtle },
  triggerError: { borderColor: colors.danger },
  triggerDisabled: { backgroundColor: colors.inputDisabledBg, borderColor: colors.border },
  triggerText: { flex: 1, fontFamily: fonts.regular, fontSize: 16, color: colors.text },
  placeholder: { color: colors.textMuted },
  textDisabled: { color: colors.textDisabled },

  overlay: { flex: 1, justifyContent: 'flex-end' },
  scrim: { backgroundColor: colors.scrim },
  sheet: {
    maxHeight: '82%',
    width: '100%',
    maxWidth: sizes.contentMax,
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    ...shadows.overlay,
  },
  // A sheet with a search box keeps a fixed height: the box stays above the on-screen keyboard
  // and the sheet does not jump as the matches change
  sheetTall: { height: '82%' },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: radii.full,
    backgroundColor: colors.borderStrong,
    marginTop: spacing.sm,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingLeft: spacing.xl,
    paddingRight: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
  },
  sheetTitle: { ...typography.h3, color: colors.text, flex: 1 },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: radii.full,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnPressed: { backgroundColor: colors.fillPressed },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    height: 44,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.full,
    backgroundColor: colors.bg,
  },
  searchInput: { flex: 1, minWidth: 0, padding: 0, fontFamily: fonts.regular, fontSize: 16, color: colors.text },
  list: { flexGrow: 0 },
  listFill: { flex: 1 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 52,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
  optionPressed: { backgroundColor: colors.surfaceSubtle },
  optionActive: { backgroundColor: colors.primaryLight },
  optionText: { ...typography.bodyLarge, color: colors.text, flex: 1 },
  optionTextActive: { fontFamily: fonts.semibold, color: colors.primaryText },
  clear: { borderTopWidth: 1, borderTopColor: colors.divider },
  clearText: { ...typography.bodyLarge, color: colors.textSecondary, flex: 1 },
  empty: { ...typography.body, color: colors.textMuted, paddingHorizontal: spacing.xl, paddingVertical: spacing.xxl },
  retry: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  retryText: { ...typography.bodySmallMedium, color: colors.primaryText },
  loadingHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xl, paddingVertical: spacing.md },
  loadingText: { ...typography.body, color: colors.textSecondary },
  loadingRow: { minHeight: 52, justifyContent: 'center', paddingHorizontal: spacing.xl },
});
