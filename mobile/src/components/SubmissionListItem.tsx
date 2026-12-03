import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { PressableScale } from './PressableScale';
import { colors, duration, fonts, radii, spacing, springs, typography, shadows, numeric } from '../theme';
import { formatDate, fullName } from '../utils/format';
import type { FPRegistration } from '../types';

interface Props {
  item: FPRegistration;
  onPress: () => void;
  /** Show which facility owns the row (multi-facility roles). */
  showFacility?: boolean;
  /** A row inside a shared card (divider below) instead of a card of its own. */
  grouped?: boolean;
  /** With `grouped`: the last row has no divider. */
  last?: boolean;
  /** Leave the visit date out, where the list is already about one day (the dashboard's Today). */
  hideDate?: boolean;
}

type Tone = { bg: string; ink: string; label: string | null; spoken: string | null };

const tones: Record<'new' | 'revisit' | 'none', Tone> = {
  new: { bg: colors.successLight, ink: colors.successText, label: 'New', spoken: 'New user' },
  revisit: { bg: colors.warningLight, ink: colors.warningText, label: 'Revisit', spoken: 'Revisit' },
  none: { bg: colors.fill, ink: colors.textStrong, label: null, spoken: null },
};

/** What the client left with, in the register's own words. Quantities are shown when above one. */
export function methodsGiven(r: FPRegistration): string[] {
  const out: string[] = [];
  const qty = (n: number | undefined, label: string) => {
    if (n && n > 0) out.push(n > 1 ? `${label} ×${n}` : label);
  };
  const yes = (v: boolean | undefined, label: string) => {
    if (v) out.push(label);
  };
  qty(r.pills_coc_cycles, 'CoC');
  qty(r.pills_pop_cycles, 'POP');
  qty(r.pills_ecp_pieces, 'ECP');
  qty(r.condoms_male_units, 'Male condoms');
  qty(r.condoms_female_units, 'Female condoms');
  qty(r.injectable_dmpa_im_doses, 'DMPA-IM');
  qty(r.injectable_dmpa_sc_pa_doses, 'DMPA-SC PA');
  qty(r.injectable_dmpa_sc_si_doses, 'DMPA-SC SI');
  yes(r.implant_3_years, 'Implant 3 years');
  yes(r.implant_5_years, 'Implant 5 years');
  yes(r.iud_copper_t, 'IUD Copper-T');
  yes(r.iud_hormonal_3_years, 'IUD hormonal 3 years');
  yes(r.iud_hormonal_5_years, 'IUD hormonal 5 years');
  yes(r.tubal_ligation, 'Tubal ligation');
  yes(r.vasectomy, 'Vasectomy');
  yes(r.fam_standard_days, 'Standard Days');
  yes(r.fam_lam, 'LAM');
  yes(r.fam_two_day, 'Two Day');
  return out;
}

/**
 * One register entry, drawn as a line from the register page.
 *
 * The left margin is the register's own first column: the serial number, on a tint that says
 * at a glance whether this is a new user (green) or a revisit (amber), with the word under it
 * so colour never carries the meaning alone. In a list the margins stack into one numbered,
 * colour-coded column, the way the paper page reads.
 *
 * The body gives the client's name, the client number as a tag (it is read aloud and copied,
 * so it gets lining digits and room), the method given, and the visit facts.
 */
export function SubmissionListItem({ item, onPress, showFacility, grouped, last, hideDate }: Props) {
  const reduced = useReducedMotion();
  const name = fullName(item.surname, item.given_name);
  const tone = tones[item.is_new_user ? 'new' : item.is_revisit ? 'revisit' : 'none'];
  const sex = item.sex === 'F' ? 'Female' : item.sex === 'M' ? 'Male' : item.sex;
  const age = item.age_group || (item.age ? `${item.age} yrs` : '');
  const date = hideDate ? '' : formatDate(item.visit_date);
  const methods = methodsGiven(item);
  const method = methods.length > 1 ? `${methods[0]} +${methods.length - 1}` : methods[0];
  // Entries waiting on this phone have no serial or client number until the server stores them
  const local = item._local;
  const unsent = local?.kind === 'create';
  const serial = !unsent && item.serial_number != null ? String(item.serial_number) : '';
  const syncTag = local ? localTag(local.kind, local.status) : null;

  // The arrow leans the way the tap will take you
  const lean = useSharedValue(0);
  const arrow = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(lean.value, [0, 1], [colors.fill, colors.primaryLight]),
    transform: [{ translateX: reduced ? 0 : lean.value * 3 }],
  }));

  const spoken = [
    serial && `Entry ${serial}`,
    name || 'Name not recorded',
    unsent ? (item.is_visitor ? 'Visitor' : 'no client number yet') : item.client_number ? `client number ${item.client_number.split('').join(' ')}` : 'Visitor',
    syncTag?.spoken,
    tone.spoken,
    methods.join(', '),
    date,
    sex,
    age,
    item.hts_code && `HTS ${item.hts_code}`,
    showFacility && item.facility?.name,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityHint="Opens the entry"
      onPress={onPress}
      onPressIn={() => {
        lean.value = withTiming(1, { duration: duration.instant });
      }}
      onPressOut={() => {
        lean.value = withSpring(0, springs.snappy);
      }}
      // A card gives under the finger; a row inside a shared card only tints
      scaleTo={grouped ? 1 : 0.98}
      tint={{ rest: colors.card, pressed: colors.surfaceSubtle }}
      style={[grouped ? styles.row : styles.card, grouped && !last && styles.rowDivider]}
    >
      {/* The register's first column */}
      <View style={[styles.margin, { backgroundColor: tone.bg }]}>
        <Text style={[styles.marginCaption, { color: tone.ink }]}>No.</Text>
        <Text
          style={[styles.serial, serial.length > 3 && styles.serialLong, { color: tone.ink }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1.2}
        >
          {serial || '–'}
        </Text>
        {tone.label && (
          <Text style={[styles.marginType, { color: tone.ink }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>
            {tone.label}
          </Text>
        )}
      </View>

      <View style={styles.main}>
        <Text style={[styles.name, !name && styles.nameMissing]} numberOfLines={2}>
          {name || 'Name not recorded'}
        </Text>

        <View style={styles.tags}>
          {syncTag && (
            <View style={[styles.syncTag, { backgroundColor: syncTag.bg }]}>
              <Ionicons name={syncTag.icon} size={12} color={syncTag.ink} />
              <Text style={[styles.syncText, { color: syncTag.ink }]} numberOfLines={1}>
                {syncTag.label}
              </Text>
            </View>
          )}
          {(!unsent || item.is_visitor) && (
            <View style={styles.idTag}>
              <Text style={styles.idText} numberOfLines={1}>
                {item.client_number || 'Visitor'}
              </Text>
            </View>
          )}
          {!!method && (
            <View style={styles.methodTag}>
              <Ionicons name="medkit" size={12} color={colors.primaryText} />
              <Text style={styles.methodText} numberOfLines={1}>
                {method}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.facts}>
          {!!date && <Fact icon="calendar-outline" text={date} />}
          {!!sex && <Fact icon={item.sex === 'M' ? 'male' : 'female'} text={sex} />}
          {!!age && <Fact text={age} />}
          {!!item.hts_code && <Fact text={`HTS ${item.hts_code}`} />}
        </View>

        {showFacility && item.facility && (
          <View style={styles.facility}>
            <Ionicons name="business-outline" size={13} color={colors.primaryText} />
            <Text style={styles.facilityText} numberOfLines={1}>
              {item.facility.name}
            </Text>
          </View>
        )}
      </View>

      <Animated.View style={[styles.arrow, arrow]}>
        <Ionicons name="chevron-forward" size={16} color={colors.textStrong} />
      </Animated.View>
    </PressableScale>
  );
}

/** The tag on an entry, or changes, waiting on this phone. Colour is backed by the words. */
function localTag(kind: 'create' | 'update', status: string) {
  if (status === 'pending') {
    return {
      label: kind === 'create' ? 'Not sent yet' : 'Changes not sent',
      spoken: kind === 'create' ? 'saved on this phone, not sent yet' : 'changes saved on this phone, not sent yet',
      icon: 'cloud-upload-outline' as const,
      bg: colors.warningLight,
      ink: colors.warningText,
    };
  }
  return {
    label: status === 'conflict' ? 'Choose values' : 'Needs attention',
    spoken: status === 'conflict' ? 'changed elsewhere too, choose which values to keep' : 'not accepted by the server, needs attention',
    icon: 'alert-circle-outline' as const,
    bg: colors.dangerLight,
    ink: colors.dangerText,
  };
}

function Fact({ icon, text }: { icon?: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={styles.fact}>
      {icon && <Ionicons name={icon} size={13} color={colors.textMuted} />}
      <Text style={styles.factText}>{text}</Text>
    </View>
  );
}

/** Width of the serial-number margin. The skeleton row uses the same value. */
export const ENTRY_MARGIN_WIDTH = 60;

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'stretch',
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    marginBottom: spacing.sm + 2,
    overflow: 'hidden',
    ...shadows.card,
  },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: colors.divider },

  margin: {
    width: ENTRY_MARGIN_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
  },
  marginCaption: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 14 },
  serial: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 28, letterSpacing: -0.4, ...numeric },
  serialLong: { fontSize: 17, lineHeight: 24, letterSpacing: 0 },
  marginType: { fontFamily: fonts.semibold, fontSize: 11, lineHeight: 14, marginTop: 1 },

  main: { flex: 1, minWidth: 0, paddingVertical: spacing.md, paddingLeft: spacing.md + 2, paddingRight: spacing.sm },
  name: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 22, letterSpacing: -0.2, color: colors.text },
  nameMissing: { fontFamily: fonts.semibold, color: colors.textSecondary },

  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 6 },
  idTag: { maxWidth: '100%', paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radii.sm, backgroundColor: colors.bg },
  idText: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, letterSpacing: 0.5, ...numeric, color: colors.textStrong },
  syncTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '100%',
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  syncText: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 18, flexShrink: 1 },
  methodTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '100%',
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.full,
    backgroundColor: colors.primaryLight,
  },
  methodText: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 18, ...numeric, color: colors.primaryText, flexShrink: 1 },

  facts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.md, rowGap: 2, marginTop: 6 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  factText: { ...typography.bodySmall, ...numeric, color: colors.textSecondary },

  facility: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  facilityText: { ...typography.bodySmallMedium, color: colors.primaryText, flexShrink: 1 },

  arrow: {
    alignSelf: 'center',
    width: 28,
    height: 28,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
});
