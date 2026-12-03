import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { PressableScale } from './PressableScale';
import { Collapsible } from './Reveal';
import { StatusBadge } from './StatusBadge';
import { colors, duration, easing, fonts, haptic, numeric, radii, shadows, spacing, typography } from '../theme';
import { initials, roleLabel } from '../utils/format';
import type { Role, User } from '../types';

/** What each role may do, in a line. Matches utils/permissions.ts and the server's route guards. */
const ROLE_SUMMARY: Record<Role, string> = {
  facility_user: 'Records and corrects entries for this facility.',
  reviewer: "Reads this facility's entries. Cannot add or change them.",
  facility_admin: 'Records, corrects and deletes entries, and creates accounts for this facility.',
  district_biostatistician: 'Sees every facility in the district, creates accounts for them and follows up monthly reports.',
  superadmin: 'Full access to every facility, account and audit log.',
};

/** Where the account works: its facility, its district, or everywhere. */
export function userScope(u: User): string {
  if (u.role === 'district_biostatistician') return u.district ? `${u.district} District` : 'District not assigned';
  if (u.facility) return u.facility.name;
  return u.role === 'superadmin' ? 'All facilities' : 'Facility not assigned';
}

interface Props {
  user: User;
  /** The signed-in person's own account */
  isSelf?: boolean;
  expanded: boolean;
  onToggle: () => void;
}

/**
 * One account in the Users list. At rest it answers "who, signing in as what, doing what,
 * where"; tapped, it grows open in place with the rest of the record (the full email address
 * to read out or copy, the facility's code, level and district, and what the role may do).
 */
export function UserListItem({ user: u, isSelf, expanded, onToggle }: Props) {
  const reduced = useReducedMotion();
  const turn = useSharedValue(expanded ? 1 : 0);

  useEffect(() => {
    turn.value = withTiming(expanded ? 1 : 0, { duration: reduced ? 0 : duration.base, easing: easing.out });
  }, [expanded, reduced]);

  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 180}deg` }] }));

  const name = u.full_name?.trim() || 'Name not recorded';
  const scope = userScope(u);
  const role = roleLabel(u.role);

  const facts: { label: string; value: string; code?: boolean }[] = [];
  if (u.role === 'district_biostatistician') {
    facts.push({ label: 'District', value: u.district || 'Not assigned' });
  } else if (u.facility) {
    facts.push({ label: 'Facility code', value: u.facility.code || '–', code: true });
    if (u.facility.level) facts.push({ label: 'Level', value: u.facility.level });
    if (u.facility.district) facts.push({ label: 'District', value: u.facility.district });
  }

  return (
    <View style={styles.card}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${name}${isSelf ? ', your account' : ''}, ${role}, ${scope}${u.is_active ? '' : ', inactive'}`}
        accessibilityHint={expanded ? 'Hides the account details' : 'Shows the account details'}
        accessibilityState={{ expanded }}
        onPress={() => {
          haptic('select');
          onToggle();
        }}
        scaleTo={1}
        tint={{ rest: colors.card, pressed: colors.surfaceSubtle }}
        style={styles.head}
      >
        <View style={[styles.avatar, isSelf && styles.avatarSelf, !u.is_active && styles.avatarInactive]}>
          <Text
            style={[styles.avatarText, isSelf && styles.avatarTextSelf, !u.is_active && styles.avatarTextInactive]}
            maxFontSizeMultiplier={1.2}
          >
            {initials(u.full_name)}
          </Text>
        </View>

        <View style={styles.main}>
          <View style={styles.nameRow}>
            {/* A long name is cut at two lines at rest and shown whole once the card is open */}
            <Text style={[styles.name, !u.is_active && styles.nameInactive]} numberOfLines={expanded ? undefined : 2}>
              {name}
            </Text>
            {isSelf && <StatusBadge label="You" variant="accent" />}
            {!u.is_active && <StatusBadge label="Inactive" variant="danger" />}
          </View>
          <Text style={styles.email} numberOfLines={1} ellipsizeMode="middle">
            {u.email}
          </Text>
          <Text style={styles.meta} numberOfLines={expanded ? undefined : 2}>
            <Text style={styles.role}>{role}</Text>
            {'  ·  '}
            {scope}
          </Text>
        </View>

        <Animated.View style={[styles.chevron, chevron]}>
          <Ionicons name="chevron-down" size={16} color={colors.textStrong} />
        </Animated.View>
      </PressableScale>

      <Collapsible open={expanded}>
        <View style={styles.details}>
          <View>
            <Text style={styles.label}>Signs in with</Text>
            <Text style={styles.value} selectable>
              {u.email}
            </Text>
          </View>

          <View>
            <Text style={styles.label}>{role}</Text>
            <Text style={styles.summary}>{ROLE_SUMMARY[u.role] ?? ''}</Text>
          </View>

          {u.facility && u.role !== 'district_biostatistician' && (
            <View>
              <Text style={styles.label}>Facility</Text>
              <Text style={styles.value}>{u.facility.name}</Text>
            </View>
          )}

          {facts.length > 0 && (
            <View style={styles.facts}>
              {facts.map((f) => (
                <View key={f.label} style={styles.fact}>
                  <Text style={styles.label}>{f.label}</Text>
                  <Text style={[styles.value, f.code && styles.code]} selectable={f.code}>
                    {f.value}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {!u.is_active && (
            <View style={styles.inactive}>
              <Ionicons name="lock-closed" size={16} color={colors.dangerText} style={styles.inactiveIcon} />
              <Text style={styles.inactiveText}>This account is inactive and cannot sign in.</Text>
            </View>
          )}
        </View>
      </Collapsible>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    marginBottom: spacing.sm,
    overflow: 'hidden',
    ...shadows.card,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 86,
    paddingVertical: spacing.md + 2,
    paddingHorizontal: spacing.lg,
  },
  // Tinted for everyone, solid for the signed-in person (as on Profile), grey when the account is off
  avatar: {
    width: 44,
    height: 44,
    borderRadius: radii.full,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarSelf: { backgroundColor: colors.primary },
  avatarInactive: { backgroundColor: colors.fill },
  avatarText: { fontFamily: fonts.bold, fontSize: 15, color: colors.primaryText },
  avatarTextSelf: { color: colors.textInverse },
  avatarTextInactive: { color: colors.textSecondary },

  main: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: spacing.sm, rowGap: 2 },
  name: { ...typography.h4, color: colors.text, flexShrink: 1 },
  nameInactive: { color: colors.textSecondary },
  email: { ...typography.bodySmall, color: colors.textSecondary },
  meta: { ...typography.bodySmall, color: colors.textMuted, marginTop: 1 },
  role: { fontFamily: fonts.medium, color: colors.textStrong },
  chevron: {
    width: 28,
    height: 28,
    borderRadius: radii.full,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },

  details: {
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    backgroundColor: colors.surfaceSubtle,
  },
  label: { ...typography.caption, color: colors.textMuted },
  value: { ...typography.bodyMedium, color: colors.text },
  summary: { ...typography.body, color: colors.textSecondary },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.xxl, rowGap: spacing.md },
  fact: { minWidth: 88, flexShrink: 1 },
  code: { ...numeric, letterSpacing: 0.4 },
  inactive: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.dangerLight,
  },
  inactiveIcon: { marginTop: 2 },
  inactiveText: { ...typography.bodySmall, color: colors.dangerText, flex: 1 },
});
