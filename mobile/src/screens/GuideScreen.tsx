import React, { useEffect, useState } from 'react';
import { ScrollView, View, Text, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { PressableScale } from '../components/PressableScale';
import { Collapsible } from '../components/Reveal';
import { useBottomSpace } from '../navigation/tabBarInset';
import { navigateToMainStack } from '../navigation/navigationHelpers';
import { colors, contentColumn, duration, easing, haptic, radii, shadows, sizes, spacing, typography } from '../theme';

interface AccordionItem {
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  content: string;
}

const sections: AccordionItem[] = [
  {
    title: 'About the Register',
    icon: 'information-circle',
    content:
      'The HMIS MCH 007 Integrated Family Planning Register (Version 3) is used by all health facilities ' +
      'offering family planning services in Uganda. It captures client demographics, visit type, counseling, ' +
      'contraceptive methods dispensed, side effects, cancer screening, STI screening, and referral details. ' +
      'This mobile app digitizes the register for faster data entry and better data quality.',
  },
  {
    title: 'Client Information (Columns 1–7)',
    icon: 'person',
    content:
      '• Serial Number: Auto-generated per month per facility.\n' +
      '• Client Number: Auto-generated from the facility prefix, the visit date and a sequence (e.g., MRRH260314001). Visitors do not get a client number.\n' +
      '• NIN: National Identification Number, optional.\n' +
      '• Name: Surname and given name are required.\n' +
      "• Phone: Client's contact number.\n" +
      '• Address: Village, Parish, Subcounty, District.\n' +
      '• Sex: M (Male) or F (Female).\n' +
      '• Age group: Under 15, 15\u201319, 20\u201324, 25\u201349 or 50 and above. For female clients the oldest group is 25\u201349.',
  },
  {
    title: 'Visit Type (Columns 8–11)',
    icon: 'clipboard',
    content:
      '• New User: First time receiving FP services. Cannot be selected with Revisit.\n' +
      '• Revisit: Returning for FP services. Must specify the previous method used.\n' +
      '• HTS Code: HIV Testing Services code from the HTS register. Optional.\n\n' +
      'Skip Logic: If "Revisit" is selected, the "Previous Method" field becomes required and visible.',
  },
  {
    title: 'FP Counseling (Columns 12–13)',
    icon: 'chatbubbles',
    content:
      '• Individual: Client was counseled individually.\n' +
      '• As Couple: Client was counseled as part of a couple.\n' +
      '• Counseling Topics: OM (Other Methods), SE (Side Effects), WD (When to Discontinue), MS (Method Switching).\n' +
      '• Switching Method: Check if client is switching from one method to another. Must provide a reason.\n\n' +
      'Skip Logic: "Switching Reason" only appears when "Switching Method" is checked.',
  },
  {
    title: 'Contraceptives Dispensed (Columns 14–20)',
    icon: 'medkit',
    content:
      '• Oral Pills: Record number of cycles for COCs, POPs, and pieces for ECPs.\n' +
      '• Condoms: Record units of male and female condoms.\n' +
      '• Injectables: DMPA-IM, DMPA-SC (Provider Administered), DMPA-SC (Self-Injected) in doses.\n' +
      '• Implants: 3-year and 5-year implant insertions.\n' +
      '• IUDs: Copper-T, Hormonal 3-year, Hormonal 5-year.\n' +
      '• Permanent: Tubal Ligation (females only), Vasectomy (males only).\n' +
      '• FAM: Standard Days Method, LAM, Two Day Method.\n\n' +
      'Skip Logic: Tubal Ligation is hidden for males; Vasectomy is hidden for females.',
  },
  {
    title: 'Post-Pregnancy & LARC Removal (Columns 21–22)',
    icon: 'heart',
    content:
      '• Postpartum FP Timing: When FP was started relative to delivery.\n' +
      '• Post-Abortion FP Timing: When FP was started relative to abortion care.\n' +
      '• Implant/IUD Removal: Record reason and timing if a LARC was removed.\n\n' +
      'Skip Logic: Removal timing only appears when a removal reason is selected.',
  },
  {
    title: 'Side Effects & Screening (Columns 23–25)',
    icon: 'alert-circle',
    content:
      '• Side Effects: Select all codes that apply from the option set.\n' +
      '• Cervical Cancer Screening: Method used, result status, and treatment if positive.\n' +
      '• Breast Cancer Screening: Method and result.\n' +
      '• STI Screening: Whether client was screened for STIs.\n\n' +
      'Skip Logic: Cervical cancer treatment only appears if the status is positive. ' +
      'Cancer screening fields only appear for female clients.',
  },
  {
    title: 'Referral & Remarks (Columns 26–27)',
    icon: 'share',
    content:
      '• Referral Number: If the client was referred, enter the referral slip number.\n' +
      '• Referral Reason: Description of why the client was referred.\n' +
      '• Remarks: Any additional notes for this visit.',
  },
  {
    title: 'User Roles & Data Access',
    icon: 'shield-checkmark',
    content:
      '• Superadmin: Full access to all facilities, users, and audit logs.\n' +
      '• Facility Admin: Manages users and views records for their facility.\n' +
      '• Facility User: Creates and views submissions for their assigned facility.\n' +
      '• Reviewer: Read-only access to submissions at their facility.\n\n' +
      'Data is always scoped by facility. Users can only see data from their assigned facility ' +
      'unless they have superadmin privileges.',
  },
  {
    title: 'Client Number Format',
    icon: 'barcode',
    content:
      'Client numbers are automatically generated with the format:\n' +
      'FACILITY_PREFIX + YYMMDD + SEQ, written without spaces or dashes\n\n' +
      'Example: MRRH260314001\n\n' +
      '• FACILITY_PREFIX: Abbreviation configured for each facility.\n' +
      '• YYMMDD: Date of visit.\n' +
      '• SEQ: Daily sequence number starting from 001, resets each day.\n' +
      '• Visitors do not receive a client number.',
  },
  {
    title: 'Common Validation Errors',
    icon: 'warning',
    content:
      '• "Must be either new user or revisit": You must check exactly one.\n' +
      '• "Previous method required for revisit": When revisit is checked, select the method.\n' +
      '• "Reason required when switching": If switching is checked, select a reason.\n' +
      '• "Visit date must be YYYY-MM-DD": Use the correct date format.\n' +
      '• "Sex must be M or F": Only valid values are M or F.\n' +
      '• "Age group is required": Choose the client\'s age group.',
  },
];

export function GuideScreen() {
  const [expanded, setExpanded] = useState<number | null>(0);
  const bottomSpace = useBottomSpace();
  const nav = useNavigation();

  return (
    <ScrollView style={styles.container} contentContainerStyle={[styles.content, { paddingBottom: bottomSpace }]}>
      <View style={contentColumn}>
        <Text style={styles.subtitle}>HMIS MCH 007 Integrated Family Planning Register</Text>

        {/* The first-run introduction stays available: skipping it loses nothing */}
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Show the introduction"
          accessibilityHint="Four short illustrated pages on how the app follows the paper register"
          onPress={() => navigateToMainStack(nav, 'Intro')}
          scaleTo={0.98}
          tint={{ rest: colors.primaryLight, pressed: colors.fill }}
          style={styles.intro}
        >
          <View style={styles.introDisc}>
            <Ionicons name="play" size={16} color={colors.textInverse} />
          </View>
          <View style={styles.introText}>
            <Text style={styles.introTitle}>Show the introduction</Text>
            <Text style={styles.introNote}>Four short illustrated pages on how the app follows the paper register</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.primaryText} />
        </PressableScale>

        {sections.map((section, index) => (
          <GuideSection
            key={index}
            section={section}
            open={expanded === index}
            onToggle={() => {
              haptic('select');
              setExpanded(expanded === index ? null : index);
            }}
          />
        ))}
      </View>
    </ScrollView>
  );
}

/** One topic. The body grows open in place while the disc fills blue and the chevron turns over. */
function GuideSection({ section, open, onToggle }: { section: AccordionItem; open: boolean; onToggle: () => void }) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(open ? 1 : 0);

  useEffect(() => {
    progress.value = withTiming(open ? 1 : 0, { duration: reduced ? 0 : duration.base, easing: easing.out });
  }, [open, reduced]);

  const disc = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [colors.fill, colors.primary]),
  }));
  const iconRest = useAnimatedStyle(() => ({ opacity: 1 - progress.value }));
  const iconOpen = useAnimatedStyle(() => ({ opacity: progress.value }));
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${progress.value * 180}deg` }] }));

  return (
    <View style={styles.accordion}>
      <PressableScale
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        scaleTo={1}
        tint={{ rest: colors.surface, pressed: colors.surfaceSubtle }}
        style={styles.accordionHeader}
      >
        <Animated.View style={[styles.iconDisc, disc]}>
          <Animated.View style={[styles.iconLayer, iconRest]}>
            <Ionicons name={section.icon} size={18} color={colors.textStrong} />
          </Animated.View>
          <Animated.View style={[styles.iconLayer, iconOpen]}>
            <Ionicons name={section.icon} size={18} color={colors.textInverse} />
          </Animated.View>
        </Animated.View>
        <Text style={styles.headerText}>{section.title}</Text>
        <Animated.View style={chevron}>
          <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
        </Animated.View>
      </PressableScale>
      <Collapsible open={open}>
        <View style={styles.accordionBody}>
          <Text style={styles.bodyText}>{section.content}</Text>
        </View>
      </Collapsible>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingTop: 0 },
  subtitle: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.lg, paddingHorizontal: spacing.xs },
  intro: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 64,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    borderRadius: radii.lg,
  },
  introDisc: {
    width: sizes.iconDisc,
    height: sizes.iconDisc,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  introText: { flex: 1, minWidth: 0 },
  introTitle: { ...typography.h4, color: colors.primaryText },
  introNote: { ...typography.bodySmall, color: colors.textSecondary },
  accordion: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    marginBottom: spacing.sm,
    overflow: 'hidden',
    ...shadows.card,
  },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  iconDisc: {
    width: sizes.iconDisc,
    height: sizes.iconDisc,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconLayer: { position: 'absolute' },
  headerText: { ...typography.h4, color: colors.text, flex: 1 },
  accordionBody: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  bodyText: { ...typography.body, lineHeight: 24, color: colors.textSecondary },
});
