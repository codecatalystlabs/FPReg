import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { PressableScale } from './PressableScale';
import { Reveal } from './Reveal';
import { navigateToMainStack } from '../navigation/navigationHelpers';
import { countWords, useSyncSummary } from '../offline/useSync';
import { colors, radii, shadows, sizes, spacing, typography } from '../theme';

type Tone = 'neutral' | 'accent' | 'warning' | 'danger' | 'success';

const tones: Record<Tone, { bg: string; pressed: string; ink: string; sub: string; disc: string }> = {
  neutral: { bg: colors.card, pressed: colors.surfaceSubtle, ink: colors.text, sub: colors.textSecondary, disc: colors.fill },
  accent: { bg: colors.primaryLight, pressed: colors.primaryLightPressed, ink: colors.primaryText, sub: colors.primaryText, disc: colors.surface },
  warning: { bg: colors.warningLight, pressed: colors.warningLightPressed, ink: colors.warningText, sub: colors.warningText, disc: colors.surface },
  danger: { bg: colors.dangerLight, pressed: colors.dangerLightPressed, ink: colors.dangerText, sub: colors.dangerText, disc: colors.surface },
  success: { bg: colors.successLight, pressed: colors.successLightPressed, ink: colors.successText, sub: colors.successText, disc: colors.surface },
};

interface View_ {
  tone: Tone;
  icon?: keyof typeof Ionicons.glyphMap;
  busy?: boolean;
  title: string;
  detail?: string;
}

/** How long "sent" stays up after a run that sent something. */
const SENT_NOTE_MS = 4000;

/**
 * The banner is on several tab screens at once (they stay mounted), and it remounts when its
 * state changes, so a live region alone would announce a change several times or not at all.
 * Changes are spoken once, here.
 */
let lastSpoken = { text: '', at: 0 };
function announceOnce(text: string) {
  if (!text || (text === lastSpoken.text && Date.now() - lastSpoken.at < 3000)) return;
  lastSpoken = { text, at: Date.now() };
  AccessibilityInfo.announceForAccessibility(text);
}

/**
 * One line on Home, Submissions and the forms that says where offline mode stands: offline,
 * entries waiting, sending, something that needs attention, or (briefly) all sent. Hidden
 * when online with nothing waiting. Tapping it opens the Sync screen.
 */
export function SyncBanner({ style }: { style?: StyleProp<ViewStyle> }) {
  const nav = useNavigation();
  const s = useSyncSummary();

  // "Sent" shows for a few seconds after a run that sent something, then goes
  const [sentNote, setSentNote] = useState(false);
  const sentAt = s.lastSent?.at;
  useEffect(() => {
    if (!sentAt || Date.now() - Date.parse(sentAt) > SENT_NOTE_MS) return;
    setSentNote(true);
    const t = setTimeout(() => setSentNote(false), SENT_NOTE_MS);
    return () => clearTimeout(t);
  }, [sentAt]);

  const view = describe(s, sentNote);
  const spoken = view ? [view.title, view.detail].filter(Boolean).join('. ') : '';
  // Only a change of state is spoken (offline, sent, needs attention), not every count update
  useEffect(() => {
    if (view) announceOnce(spoken);
  }, [view?.tone]);
  if (!view) return null;
  const t = tones[view.tone];

  return (
    <Reveal key={view.tone} rise={4} style={style}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={spoken}
        accessibilityHint="Opens the list of entries waiting to send"
        onPress={() => navigateToMainStack(nav, 'Sync')}
        scaleTo={0.99}
        tint={{ rest: t.bg, pressed: t.pressed }}
        style={[styles.banner, view.tone === 'neutral' && shadows.card]}
      >
        <View style={[styles.disc, { backgroundColor: t.disc }]}>
          {view.busy ? (
            <ActivityIndicator size="small" color={t.ink} />
          ) : (
            view.icon && <Ionicons name={view.icon} size={18} color={t.ink} />
          )}
        </View>
        <View style={styles.text}>
          <Text style={[styles.title, { color: t.ink }]} numberOfLines={2}>
            {view.title}
          </Text>
          {!!view.detail && (
            <Text style={[styles.detail, { color: t.sub }]} numberOfLines={2}>
              {view.detail}
            </Text>
          )}
        </View>
        <Ionicons name="chevron-forward" size={18} color={t.sub} />
      </PressableScale>
    </Reveal>
  );
}

function describe(s: ReturnType<typeof useSyncSummary>, sentNote: boolean): View_ | null {
  const waiting = countWords(s.pending);
  if (s.needsSignIn && s.items.length > 0) {
    return {
      tone: 'warning',
      icon: 'key-outline',
      title: `Sign in again to send ${countWords(s.items)}`,
      detail: 'Your session ended. Everything stays on this phone until you do.',
    };
  }
  if (s.attention.length > 0) {
    const n = s.attention.length;
    const clashes = s.attention.filter((i) => i.status === 'conflict').length;
    const why =
      clashes === n
        ? 'Someone else changed the same fields. Choose which values to keep.'
        : clashes === 0
          ? n === 1
            ? 'The server did not accept it as it is.'
            : 'The server did not accept them as they are.'
          : 'Tap to see what each one needs.';
    return {
      tone: 'danger',
      icon: 'alert-circle-outline',
      title: `${n} ${n === 1 ? 'item needs' : 'items need'} your attention`,
      detail: s.pending.length ? `${why} ${waiting} also waiting to send.` : why,
    };
  }
  if (s.syncing && s.pending.length > 0) {
    return { tone: 'accent', busy: true, title: `Sending ${waiting}…` };
  }
  if (!s.online) {
    return {
      tone: 'neutral',
      icon: 'cloud-offline-outline',
      title: s.deviceOnline ? 'Can’t reach the server' : 'You’re offline',
      detail: s.pending.length
        ? `${waiting} saved on this phone, waiting to send.`
        : 'You can keep working. New entries and changes are saved on this phone.',
    };
  }
  if (s.pending.length > 0) {
    return s.serverTrouble
      ? { tone: 'warning', icon: 'time-outline', title: `${waiting} waiting to send`, detail: 'The server had a problem. The app tries again shortly.' }
      : { tone: 'accent', icon: 'cloud-upload-outline', title: `${waiting} waiting to send`, detail: 'Sending shortly. Tap to send now.' };
  }
  if (sentNote && s.lastSent) {
    const n = s.lastSent.count;
    return { tone: 'success', icon: 'checkmark-circle', title: `${n} ${n === 1 ? 'item' : 'items'} sent`, detail: 'Everything on this phone has reached the server.' };
  }
  return null;
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingVertical: spacing.md,
    paddingLeft: spacing.md,
    paddingRight: spacing.md,
    borderRadius: radii.lg,
  },
  disc: {
    width: sizes.iconDisc,
    height: sizes.iconDisc,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, minWidth: 0 },
  title: { ...typography.h4 },
  detail: { ...typography.bodySmall, marginTop: 1 },
});
