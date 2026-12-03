import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  Image,
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  SharedValue,
  interpolate,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { AppButton } from '../components/AppButton';
import { PressableScale } from '../components/PressableScale';
import { ART_RATIO, ArtProps, CountArt, RegisterArt, SkipArt, WelcomeArt } from '../components/IntroArt';
import { colors, fonts, haptic, radii, sizes, spacing, typography } from '../theme';

interface IntroPage {
  title: string;
  body: string;
  Art: React.ComponentType<ArtProps>;
}

/** What the app is, then three things that are true of it and worth knowing before the first entry. */
const PAGES: IntroPage[] = [
  {
    title: 'The family planning register, on your phone',
    body: "FP Register is the Ministry of Health's HMIS MCH 007 Integrated Family Planning Register as an app. Here are three things to know before your first entry.",
    Art: WelcomeArt,
  },
  {
    title: 'The paper register, column for column',
    body: 'The form follows HMIS MCH 007 in the same order and with the same column numbers. If you know the paper register, you know this app.',
    Art: RegisterArt,
  },
  {
    title: 'It asks only what applies',
    body: "A question appears only when an earlier answer calls for it, so the register's skip rules are applied for you.",
    Art: SkipArt,
  },
  {
    title: 'Every entry is numbered and counted',
    body: "Saving assigns the client number and adds the visit to the facility's monthly report for DHIS2.",
    Art: CountArt,
  },
];

const DOT = 8;
const DOT_PITCH = 20;
/** Illustrations and text stop growing here, on tablets */
const PAGE_MAX = 520;
const ART_MAX = 520;
const STAGE_MAX = 500;
/** The illustrations have their own margins, so they may reach this far into the page's */
const ART_BLEED = spacing.md;

interface Props {
  /** Called when the reader finishes or skips */
  onFinish: () => void;
  /** The last page's button: "Sign in" before sign-in, "Done" when read again from the Guide */
  finishLabel?: string;
  /** The escape hatch's label: "Skip" on first run, "Close" when read again */
  skipLabel?: string;
}

/**
 * The introduction: four swipeable pages, each an illustration over two sentences
 * (components/IntroArt.tsx). Shown once, before the first sign-in on a device, and again on
 * request from the Guide tab. It can be left at any point.
 *
 * The pages follow the finger: each illustration and its text travel at their own rate, and the
 * progress bead stretches from one dot to the next the way the tab bar's bead does.
 */
export function IntroScreen({ onFinish, finishLabel = 'Sign in', skipLabel = 'Skip' }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const scroller = useAnimatedRef<Animated.ScrollView>();
  const scrollX = useSharedValue(0);
  const [page, setPage] = useState(0);
  const pageRef = useRef(0);
  pageRef.current = page;
  const last = PAGES.length - 1;

  const onScroll = useAnimatedScrollHandler((e) => {
    scrollX.value = e.contentOffset.x;
  });

  // Every page's words take the height of the tallest, so each title starts on the same line
  // and the illustrations above them do not jump from page to page. Measured again when the
  // window's width changes.
  const [words, setWords] = useState({ width: 0, h: 0 });
  const wordsMin = words.width === width ? words.h : 0;
  const onWords = useCallback(
    (h: number) => setWords((w) => (w.width !== width ? { width, h } : h > w.h + 0.5 ? { width, h } : w)),
    [width],
  );

  // The page under the finger, told to React only when it changes
  useAnimatedReaction(
    () => (width > 0 ? Math.min(last, Math.max(0, Math.round(scrollX.value / width))) : 0),
    (now, before) => {
      if (now !== before) scheduleOnRN(setPage, now);
    },
    [width, last],
  );

  const goTo = useCallback(
    (index: number) => {
      const target = Math.min(last, Math.max(0, index));
      scroller.current?.scrollTo({ x: target * width, animated: !reduced });
      AccessibilityInfo.announceForAccessibility(`${PAGES[target].title}. Page ${target + 1} of ${PAGES.length}.`);
    },
    [width, reduced, last],
  );

  // A rotation or a window resize keeps the reader on the same page
  useEffect(() => {
    scroller.current?.scrollTo({ x: pageRef.current * width, animated: false });
  }, [width]);

  // Android's back button turns one page back before it leaves the introduction
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (pageRef.current === 0) return false;
      goTo(pageRef.current - 1);
      return true;
    });
    return () => sub.remove();
  }, [goTo]);

  const next = () => {
    if (page === last) {
      haptic('light');
      onFinish();
      return;
    }
    haptic('select');
    goTo(page + 1);
  };

  // "Skip" has nothing left to skip on the last page; Back has nowhere to go on the first
  const skipStyle = useAnimatedStyle(() => ({
    opacity: width > 0 ? interpolate(scrollX.value, [(last - 1) * width, last * width], [1, 0], 'clamp') : 1,
  }));
  const backStyle = useAnimatedStyle(() => {
    const shown = width > 0 ? interpolate(scrollX.value, [0, width * 0.6], [0, 1], 'clamp') : 0;
    return { opacity: shown, width: shown * (sizes.controlLg + spacing.md), transform: [{ scale: 0.8 + 0.2 * shown }] };
  });

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />

      <View style={[styles.top, { paddingTop: insets.top + spacing.sm }]}>
        <View style={styles.brand} accessibilityRole="header" accessibilityLabel="FP Register" accessible>
          <Image source={require('../../assets/branding/moh-logo.png')} style={styles.seal} />
          <Text style={styles.brandName}>FP Register</Text>
        </View>
        <Animated.View style={skipStyle} pointerEvents={page === last ? 'none' : 'auto'}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${skipLabel} the introduction`}
            accessibilityElementsHidden={page === last}
            importantForAccessibility={page === last ? 'no-hide-descendants' : 'auto'}
            onPress={onFinish}
            hitSlop={8}
            style={({ pressed }) => [styles.skip, pressed && styles.skipPressed]}
          >
            <Text style={styles.skipText}>{skipLabel}</Text>
          </Pressable>
        </Animated.View>
      </View>

      <Animated.ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        bounces={false}
        overScrollMode="never"
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={onScroll}
        keyboardShouldPersistTaps="handled"
        style={styles.pager}
      >
        {PAGES.map((p, i) => (
          <PageView
            key={p.title}
            page={p}
            index={i}
            width={width}
            scrollX={scrollX}
            active={page === i}
            reduced={!!reduced}
            wordsMin={wordsMin}
            onWords={onWords}
          />
        ))}
      </Animated.ScrollView>

      <View style={[styles.foot, { paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.md }]}>
        <View style={styles.footInner}>
          <Progress scrollX={scrollX} width={width} page={page} />
          <View style={styles.actions}>
            <Animated.View style={[styles.backWrap, backStyle]} pointerEvents={page === 0 ? 'none' : 'auto'}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel="Previous page"
                accessibilityElementsHidden={page === 0}
                importantForAccessibility={page === 0 ? 'no-hide-descendants' : 'auto'}
                disabled={page === 0}
                onPress={() => {
                  haptic('select');
                  goTo(page - 1);
                }}
                tint={{ rest: colors.fill, pressed: colors.fillPressed }}
                style={styles.back}
              >
                <Ionicons name="arrow-back" size={22} color={colors.text} />
              </PressableScale>
            </Animated.View>
            <AppButton
              title={page === last ? finishLabel : 'Next'}
              size="lg"
              onPress={next}
              style={styles.next}
              accessibilityHint={page === last ? undefined : `Page ${page + 2} of ${PAGES.length}`}
            />
          </View>
        </View>
      </View>
    </View>
  );
}

/**
 * One page: the illustration over its words, the two kept together in the middle of the page.
 * The illustration is as wide as the page allows and shrinks to fit a short screen.
 */
function PageView({
  page,
  index,
  width,
  scrollX,
  active,
  reduced,
  wordsMin,
  onWords,
}: {
  page: IntroPage;
  index: number;
  width: number;
  scrollX: SharedValue<number>;
  active: boolean;
  reduced: boolean;
  wordsMin: number;
  onWords: (height: number) => void;
}) {
  const { Art } = page;
  // The space above the words. The illustration keeps its 4:3 shape and takes the most of it it can.
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const artWidth = Math.floor(Math.min(stage.w, stage.h * ART_RATIO, ART_MAX));
  // Never taller than the widest illustration needs, so a tall phone does not open a gap under it
  const widest = Math.min(Math.min(width - spacing.xxl * 2, PAGE_MAX) + ART_BLEED * 2, ART_MAX);
  const stageMax = Math.min(STAGE_MAX, widest / ART_RATIO + spacing.lg);

  // -1 when this page is one to the right of the screen, 0 when it is on it, 1 when one to the left
  const artStyle = useAnimatedStyle(() => {
    const away = width > 0 ? scrollX.value / width - index : 0;
    if (reduced) return { opacity: 1, transform: [{ translateX: 0 }, { scale: 1 }] };
    const far = Math.min(1, Math.abs(away));
    return {
      // Gone before its page has left: a neighbouring illustration never shows at the screen's edge
      opacity: Math.max(0, 1 - far / 0.7),
      // Held back as the page leaves, so the illustration trails the page it belongs to
      transform: [{ translateX: away * width * 0.22 }, { scale: 1 - far * 0.1 }],
    };
  }, [width, index, reduced]);

  const textStyle = useAnimatedStyle(() => {
    const away = width > 0 ? scrollX.value / width - index : 0;
    if (reduced) return { opacity: 1 };
    return {
      opacity: 1 - Math.min(1, Math.abs(away) * 1.6),
      // The words run ahead of the page: they clear the screen first and arrive last
      transform: [{ translateX: -away * width * 0.14 }],
    };
  }, [width, index, reduced]);

  return (
    <View
      style={[styles.page, { width }]}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
    >
      <View style={styles.pageInner}>
        <View
          style={[styles.stage, { maxHeight: stageMax }]}
          onLayout={(e: LayoutChangeEvent) => {
            const { width: w, height: h } = e.nativeEvent.layout;
            setStage((s) => (Math.abs(s.w - w) < 1 && Math.abs(s.h - h) < 1 ? s : { w, h }));
          }}
        >
          {artWidth > 0 && (
            <Animated.View style={artStyle}>
              <Art width={artWidth} active={active} reduced={reduced} />
            </Animated.View>
          )}
        </View>
        <Animated.View
          style={[styles.words, { minHeight: wordsMin }, textStyle]}
          onLayout={(e: LayoutChangeEvent) => onWords(e.nativeEvent.layout.height)}
        >
          <Text
            style={styles.title}
            accessibilityRole="header"
            maxFontSizeMultiplier={1.4}
            textBreakStrategy="balanced"
            lineBreakStrategyIOS="standard"
          >
            {page.title}
          </Text>
          <Text style={styles.body} maxFontSizeMultiplier={1.4}>
            {page.body}
          </Text>
        </Animated.View>
      </View>
    </View>
  );
}

/** Three dots and a bead that stretches from one to the next as the page is dragged. */
function Progress({ scrollX, width, page }: { scrollX: SharedValue<number>; width: number; page: number }) {
  const bead = useAnimatedStyle(() => {
    const at = width > 0 ? Math.min(PAGES.length - 1, Math.max(0, scrollX.value / width)) : 0;
    const from = Math.floor(at);
    const part = at - from;
    // The leading edge crosses in the first half of the drag, the trailing edge in the second
    const lead = from + Math.min(1, part * 2);
    const trail = from + Math.max(0, part * 2 - 1);
    return { left: trail * DOT_PITCH, width: (lead - trail) * DOT_PITCH + DOT };
  }, [width]);

  return (
    <View
      style={styles.progress}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Page ${page + 1} of ${PAGES.length}`}
      accessibilityValue={{ min: 1, max: PAGES.length, now: page + 1 }}
    >
      {PAGES.map((p, i) => (
        <View key={p.title} style={[styles.dot, { left: i * DOT_PITCH }]} />
      ))}
      <Animated.View style={[styles.bead, bead]} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },

  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 2, paddingLeft: spacing.xs },
  seal: { width: 32, height: 32 },
  brandName: { fontFamily: fonts.bold, fontSize: 20, letterSpacing: -0.3, color: colors.text },
  skip: {
    minWidth: sizes.control,
    height: sizes.control,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipPressed: { backgroundColor: colors.fill },
  skipText: { ...typography.button, color: colors.primaryText },

  pager: { flex: 1 },
  page: { flex: 1, paddingHorizontal: spacing.xxl },
  // On a tall screen the illustration and its words stay together in the middle instead of drifting apart
  pageInner: { flex: 1, width: '100%', maxWidth: PAGE_MAX, alignSelf: 'center', justifyContent: 'center' },
  stage: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minHeight: 120,
    marginHorizontal: -ART_BLEED,
    alignItems: 'center',
    justifyContent: 'center',
  },
  words: { paddingTop: spacing.xl, paddingBottom: spacing.lg },
  title: { ...typography.h1, color: colors.text },
  body: { ...typography.bodyLarge, color: colors.textSecondary, marginTop: spacing.sm },

  foot: { paddingHorizontal: spacing.xxl, paddingTop: spacing.sm },
  footInner: {
    width: '100%',
    maxWidth: PAGE_MAX,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.lg,
  },
  progress: { width: DOT_PITCH * (PAGES.length - 1) + DOT, height: sizes.control, justifyContent: 'center' },
  dot: { position: 'absolute', width: DOT, height: DOT, borderRadius: radii.full, backgroundColor: colors.borderStrong },
  bead: { position: 'absolute', height: DOT, borderRadius: radii.full, backgroundColor: colors.primary },
  actions: { flexDirection: 'row', alignItems: 'center' },
  backWrap: { height: sizes.controlLg, overflow: 'hidden' },
  back: {
    width: sizes.controlLg,
    height: sizes.controlLg,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  next: { minWidth: 148 },
});
