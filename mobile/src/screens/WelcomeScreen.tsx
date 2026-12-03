import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { AppButton } from '../components/AppButton';
import { AppCard } from '../components/AppCard';
import { Reveal } from '../components/Reveal';
import { useAuthStore } from '../store/authStore';
import { Landing, useOnboardingStore } from '../store/onboardingStore';
import { initials, roleLabel } from '../utils/format';
import { colors, contentColumn, fonts, haptic, radii, shadows, sizes, spacing, typography } from '../theme';
import type { Role, User } from '../types';

type Icon = keyof typeof Ionicons.glyphMap;

interface RolePlan {
  /** What this role can do in the mobile app. Each line matches utils/permissions.ts and the server's route guards. */
  can: { icon: Icon; text: string }[];
  /** The one thing worth doing first, and the tab it opens */
  action: { title: string; icon: Icon; landing: Landing };
}

function planFor(user: User): RolePlan {
  const district = user.district ? `${user.district} District` : 'your district';
  const plans: Record<Role, RolePlan> = {
    facility_user: {
      can: [
        { icon: 'add-circle-outline', text: 'Record a register entry for each family planning visit' },
        { icon: 'create-outline', text: 'Find and correct entries recorded at your facility' },
        { icon: 'book-outline', text: "Check any column's rules in the Guide tab" },
      ],
      action: { title: 'Record your first entry', icon: 'add', landing: 'NewEntry' },
    },
    facility_admin: {
      can: [
        { icon: 'add-circle-outline', text: 'Record, correct and delete entries for your facility' },
        { icon: 'people-outline', text: 'Create accounts for facility users and reviewers' },
        { icon: 'book-outline', text: "Check any column's rules in the Guide tab" },
      ],
      action: { title: 'Record your first entry', icon: 'add', landing: 'NewEntry' },
    },
    reviewer: {
      can: [
        { icon: 'list-outline', text: 'Read every entry recorded at your facility' },
        { icon: 'search-outline', text: 'Search by name, NIN or client number' },
        { icon: 'lock-closed-outline', text: 'Your account is read-only: it cannot add or change entries' },
      ],
      action: { title: 'Open submissions', icon: 'list', landing: 'Submissions' },
    },
    district_biostatistician: {
      can: [
        { icon: 'list-outline', text: `See entries from every facility in ${district}` },
        { icon: 'notifications-outline', text: "Be reminded when a facility's monthly report has not reached DHIS2" },
        { icon: 'people-outline', text: 'Create accounts for staff at those facilities' },
      ],
      action: { title: 'Open submissions', icon: 'list', landing: 'Submissions' },
    },
    superadmin: {
      can: [
        { icon: 'list-outline', text: 'See entries from every facility' },
        { icon: 'people-outline', text: 'Create accounts for any facility or district' },
        { icon: 'desktop-outline', text: 'Facilities, audit logs and DHIS2 sync are managed in the web app' },
      ],
      action: { title: 'Open the dashboard', icon: 'home-outline', landing: null },
    },
  };
  return plans[user.role] ?? plans.facility_user;
}

/**
 * Shown once per account, straight after its first sign-in on a device. It answers the two
 * questions a new account raises (am I attached to the right facility, and what am I allowed
 * to do here) and then offers the one action that gets this role to its first result.
 */
export function WelcomeScreen() {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);
  const completeWelcome = useOnboardingStore((s) => s.completeWelcome);

  if (!user) return null;

  const plan = planFor(user);
  const finish = (landing: Landing) => {
    haptic('light');
    completeWelcome(user.id, landing);
  };

  const scope: { label: string; value: string }[] = [{ label: 'Role', value: roleLabel(user.role) }];
  if (user.role === 'district_biostatistician') {
    scope.push({ label: 'District', value: user.district || 'Not assigned' });
  } else if (user.facility) {
    scope.push({ label: 'Facility', value: `${user.facility.name} (${user.facility.code})` });
    if (user.facility.district) scope.push({ label: 'District', value: user.facility.district });
  } else {
    scope.push({ label: 'Facility', value: 'All facilities' });
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.xxl }]}>
        <View style={styles.column}>
          <View>
            <Animated.View entering={ZoomIn.springify(420).dampingRatio(0.7)} style={styles.avatar}>
              <Text style={styles.avatarText} maxFontSizeMultiplier={1.3}>
                {initials(user.full_name || user.email)}
              </Text>
            </Animated.View>
            <Reveal delay={80}>
              <Text style={styles.title} accessibilityRole="header">
                Welcome, {user.full_name || user.email}
              </Text>
              <Text style={styles.lead}>Your account is ready. Check that it is set up the way you expect.</Text>
            </Reveal>
          </View>

          <Reveal delay={160}>
            <AppCard padded={false}>
              {scope.map((row, i) => (
                <View
                  key={row.label}
                  style={[styles.fact, i < scope.length - 1 && styles.factDivider]}
                  accessible
                  accessibilityLabel={`${row.label}: ${row.value}`}
                >
                  <Text style={styles.factLabel}>{row.label}</Text>
                  <Text style={styles.factValue}>{row.value}</Text>
                </View>
              ))}
            </AppCard>
            <Text style={styles.note}>
              Not right? Ask the person who created your account to correct it
              {plan.action.landing === 'NewEntry' ? ' before you record entries.' : '.'}
            </Text>
          </Reveal>

          <Reveal delay={240}>
            <Text style={styles.heading} accessibilityRole="header">
              With this account you can
            </Text>
            <View style={styles.list}>
              {plan.can.map((item) => (
                <View key={item.text} style={styles.item}>
                  <View style={styles.itemDisc} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                    <Ionicons name={item.icon} size={18} color={colors.primaryText} />
                  </View>
                  <Text style={styles.itemText}>{item.text}</Text>
                </View>
              ))}
            </View>
          </Reveal>
        </View>
      </ScrollView>

      <View style={[styles.foot, { paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.md }]}>
        <View style={styles.footInner}>
          <AppButton title={plan.action.title} icon={plan.action.icon} size="lg" onPress={() => finish(plan.action.landing)} />
          {plan.action.landing !== null && (
            <AppButton title="Look around first" variant="secondary" onPress={() => finish(null)} accessibilityHint="Opens the Home tab" />
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { flexGrow: 1, paddingHorizontal: spacing.xl, paddingBottom: spacing.xl },
  column: { ...contentColumn, gap: spacing.xxl },

  avatar: {
    width: 64,
    height: 64,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  avatarText: { fontFamily: fonts.bold, fontSize: 24, letterSpacing: -0.3, color: colors.textInverse },
  title: { ...typography.h1, color: colors.text },
  lead: { ...typography.bodyLarge, color: colors.textSecondary, marginTop: spacing.sm },

  fact: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    columnGap: spacing.lg,
    rowGap: 2,
    minHeight: sizes.control,
    marginHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  factDivider: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  factLabel: { ...typography.body, color: colors.textMuted },
  factValue: { ...typography.bodyMedium, color: colors.text, flexShrink: 1, textAlign: 'right' },
  note: { ...typography.bodySmall, color: colors.textMuted, marginTop: spacing.sm, paddingHorizontal: spacing.xs },

  heading: { ...typography.h3, color: colors.text, paddingHorizontal: spacing.xs },
  list: { gap: spacing.md, marginTop: spacing.md },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  itemDisc: {
    width: sizes.iconDisc,
    height: sizes.iconDisc,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.card,
  },
  itemText: { ...typography.body, color: colors.textStrong, flex: 1 },

  foot: { paddingHorizontal: spacing.xl, paddingTop: spacing.md, backgroundColor: colors.bg },
  footInner: { ...contentColumn, gap: spacing.md },
});
