import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet, TextInputProps } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, fonts, radii, sizes, spacing, typography } from '../theme';

interface Props extends TextInputProps {
  label: string;
  error?: string;
  helpText?: string;
  required?: boolean;
  disabled?: boolean;
  /** A control inside the field's right edge, such as show/hide password */
  rightElement?: React.ReactNode;
  ref?: React.Ref<React.ComponentRef<typeof TextInput>>;
}

export function AppInput({
  label,
  error,
  helpText,
  required,
  disabled,
  rightElement,
  style,
  editable,
  multiline,
  onFocus,
  onBlur,
  ref,
  ...props
}: Props) {
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.container}>
      <FieldLabel label={label} required={required} />
      <View
        style={[
          styles.field,
          multiline && styles.fieldMultiline,
          focused && styles.fieldFocused,
          !!error && styles.fieldError,
          disabled && styles.fieldDisabled,
        ]}
      >
        <TextInput
          ref={ref}
          accessibilityLabel={required ? `${label}, required` : label}
          accessibilityHint={error || helpText}
          style={[styles.input, multiline && styles.inputMultiline, disabled && styles.inputDisabled, style]}
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.primary}
          cursorColor={colors.primary}
          editable={editable ?? !disabled}
          multiline={multiline}
          textAlignVertical={multiline ? 'top' : 'center'}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...props}
        />
        {rightElement}
      </View>
      <FieldMessage error={error} helpText={helpText} />
    </View>
  );
}

/** Label above a control. The asterisk is read out as "required" by the control itself. */
export function FieldLabel({ label, required }: { label: string; required?: boolean }) {
  return (
    <Text style={styles.label} accessible={false} importantForAccessibility="no">
      {label}
      {required && <Text style={styles.required}> *</Text>}
    </Text>
  );
}

/** Error (with icon, announced) or help text under a control. */
export function FieldMessage({ error, helpText }: { error?: string; helpText?: string }) {
  if (error) {
    return (
      <View style={styles.messageRow} accessibilityLiveRegion="polite">
        <Ionicons name="alert-circle" size={14} color={colors.danger} style={styles.messageIcon} />
        <Text style={styles.error}>{error}</Text>
      </View>
    );
  }
  if (helpText) return <Text style={styles.help}>{helpText}</Text>;
  return null;
}

const styles = StyleSheet.create({
  // No outer margin: the parent's gap spaces fields
  container: {},
  label: { ...typography.label, color: colors.text, marginBottom: 6 },
  required: { color: colors.danger },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: sizes.control,
    backgroundColor: colors.inputBg,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radii.md,
    // 1px of padding is traded for border when the field takes focus, so nothing shifts
    paddingHorizontal: spacing.md + 1,
  },
  fieldMultiline: { alignItems: 'flex-start' },
  fieldFocused: { borderWidth: 2, borderColor: colors.inputFocus, paddingHorizontal: spacing.md },
  fieldError: { borderColor: colors.danger },
  fieldDisabled: { backgroundColor: colors.inputDisabledBg, borderColor: colors.border },
  input: {
    flex: 1,
    minWidth: 0,
    alignSelf: 'stretch',
    paddingVertical: spacing.md,
    paddingHorizontal: 0,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.text,
  },
  inputMultiline: { minHeight: 96, lineHeight: 22 },
  inputDisabled: { color: colors.textDisabled },
  messageRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs, marginTop: 6 },
  messageIcon: { marginTop: 2 },
  error: { ...typography.bodySmall, color: colors.dangerText, flex: 1 },
  help: { ...typography.bodySmall, color: colors.textMuted, marginTop: 6 },
});
