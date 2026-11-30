import React, { createContext, useContext, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import Animated, { Easing, SharedValue, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { colors, fonts } from '../theme';

/**
 * The introduction's four illustrations: the objects of the job (the paper register, the
 * phone, the entry form, the monthly report) drawn flat from the app's own tokens. No people
 * and no shading, and no words except the register's column numbers.
 *
 * Each picture is complete at rest. The first time its page is on screen it plays one short
 * moment that shows the page's point (a row is added, a column maps to a field, a question is
 * skipped, an entry is counted) and then stays still. With Reduce Motion it shows the finished
 * picture straight away.
 *
 * Every illustration is a stack of layers sharing one 320 x 240 drawing space. Motion moves or
 * fades whole layers (transform and opacity only), so it runs the same on Android, iOS and web.
 */

export const ART_W = 320;
export const ART_H = 240;
export const ART_RATIO = ART_W / ART_H;

export interface ArtProps {
  /** Rendered width in points; the height follows from the 4:3 drawing space */
  width: number;
  /** True while the illustration's page is on screen: its moment plays the first time */
  active: boolean;
  reduced: boolean;
}

/* Colours: the theme's own, named for what they draw here */
const ink = colors.text;
const inkSoft = colors.textStrong;
const paper = colors.surface;
const canvas = colors.bg;
const subtle = colors.surfaceSubtle;
const grey = colors.fill;
const line = colors.border;
const lineStrong = colors.borderStrong;
const rule = colors.divider;
const muted = colors.textMuted;
const blue = colors.primary;
const blueDeep = colors.primaryDark;
const blueText = colors.primaryText;
const blueWash = colors.primaryLight;
const blueTint = colors.heat1;
const blueSoft = colors.heat2;
const green = colors.success;
const yellow = colors.todayRevisit;

const VIEW_BOX = `0 0 ${ART_W} ${ART_H}`;

/* -------------------------------------------------------------------- timing helpers */

/** 0 to 1 over `ms`, started the first time `active` is true. Reduce Motion jumps to 1. */
function useTimeline(active: boolean, reduced: boolean, ms: number, delay: number): SharedValue<number> {
  const t = useSharedValue(reduced ? 1 : 0);
  const started = useRef(false);
  useEffect(() => {
    if (reduced) {
      t.value = 1;
      return;
    }
    if (!active || started.current) return;
    started.current = true;
    t.value = withDelay(delay, withTiming(1, { duration: ms, easing: Easing.linear }));
  }, [active, reduced]);
  return t;
}

/** Where `t` is between `from` and `to`, as 0 to 1 */
function part(t: number, from: number, to: number): number {
  'worklet';
  return Math.min(1, Math.max(0, (t - from) / (to - from)));
}

/** Exponential ease-out: arrives quickly, settles long */
function out(x: number): number {
  'worklet';
  return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

/** One small overshoot, for the few things that land: a tick, a chip */
function land(x: number): number {
  'worklet';
  const c1 = 1.4;
  return 1 + (c1 + 1) * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/* ------------------------------------------------------------------- frame and layers */

const FrameContext = createContext({ u: 1, width: ART_W, height: ART_H });

/** A point of the drawing space as a transform origin */
const origin = (x: number, y: number) => `${(x / ART_W) * 100}% ${(y / ART_H) * 100}%`;

/** The illustration's box. It is decoration: the page's title and text say the same thing. */
function Frame({ width, children }: { width: number; children: React.ReactNode }) {
  const height = width / ART_RATIO;
  return (
    <View
      style={{ width, height }}
      pointerEvents="none"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <FrameContext.Provider value={{ u: width / ART_W, width, height }}>{children}</FrameContext.Provider>
    </View>
  );
}

type LayerStyle = React.ComponentProps<typeof Animated.View>['style'];

/** One layer over the whole drawing space; `at` is the point it scales about. */
function Layer({ style, at, children }: { style?: LayerStyle; at?: [number, number]; children: React.ReactNode }) {
  return (
    <Animated.View style={[StyleSheet.absoluteFill, at ? { transformOrigin: origin(at[0], at[1]) } : null, style]}>
      <Svg width="100%" height="100%" viewBox={VIEW_BOX}>
        {children}
      </Svg>
    </Animated.View>
  );
}

/**
 * A layer drawn on as it is uncovered: the box [x, y, w, h] opens from its left edge
 * (or from its top with `down`) while `t` runs from `from` to `to`. The box starts slid out of
 * the way while its drawing is slid back by the same amount, so the reveal is transforms only.
 */
function Wipe({
  box: [x, y, w, h],
  t,
  from,
  to,
  down,
  children,
}: {
  box: [number, number, number, number];
  t: SharedValue<number>;
  from: number;
  to: number;
  down?: boolean;
  children: React.ReactNode;
}) {
  const { u, width, height } = useContext(FrameContext);
  const reach = (down ? h : w) * u;
  const box = useAnimatedStyle(() => {
    const hidden = reach * (1 - out(part(t.value, from, to)));
    return { transform: down ? [{ translateY: -hidden }] : [{ translateX: -hidden }] };
  });
  const drawing = useAnimatedStyle(() => {
    const hidden = reach * (1 - out(part(t.value, from, to)));
    return { transform: down ? [{ translateY: hidden }] : [{ translateX: hidden }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: x * u, top: y * u, width: w * u, height: h * u, overflow: 'hidden' }, box]}>
      <Animated.View style={[{ position: 'absolute', left: -x * u, top: -y * u, width, height }, drawing]}>
        <Svg width={width} height={height} viewBox={VIEW_BOX}>
          {children}
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

/* --------------------------------------------------------------------- shared shapes */

/** A phone: dark body, screen, camera. The screen's contents are drawn over it. */
function Phone({ x, y, w, h, screen = paper }: { x: number; y: number; w: number; h: number; screen?: string }) {
  return (
    <G>
      <Rect x={x} y={y} width={w} height={h} rx={17} fill={ink} />
      <Rect x={x + 5} y={y + 5} width={w - 10} height={h - 10} rx={12} fill={screen} />
      <Rect x={x + w / 2 - 12} y={y + 10} width={24} height={6} rx={3} fill={ink} />
    </G>
  );
}

/** A tick, centred on (cx, cy) */
function Tick({ cx, cy, size = 1, color = paper, width = 1.9 }: { cx: number; cy: number; size?: number; color?: string; width?: number }) {
  const s = size;
  return (
    <Path
      d={`M${cx - 4.4 * s} ${cy + 0.2 * s} l${3 * s} ${3 * s} l${5.8 * s} ${-6 * s}`}
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  );
}

/* ======================================================== 0. Welcome: the register on a phone */

const ROW_X = 123;
const ROW_W = 74;
const ROWS_Y = [62, 84, 106, 128];
const ROW_BARS = [34, 26, 38, 30];
const NEW_ROW_Y = 150;
const BUTTON_Y = 178;

function RegisterRow({ y, bar, fresh }: { y: number; bar: number; fresh?: boolean }) {
  return (
    <G>
      <Rect
        x={ROW_X}
        y={y}
        width={ROW_W}
        height={18}
        rx={5}
        fill={fresh ? blueWash : canvas}
        stroke={fresh ? blue : 'none'}
        strokeWidth={fresh ? 1.2 : 0}
      />
      <Rect x={ROW_X + 5} y={y + 5} width={16} height={8} rx={4} fill={fresh ? blue : blueTint} />
      <Rect x={ROW_X + 26} y={y + 6} width={bar} height={6} rx={3} fill={fresh ? blueSoft : lineStrong} />
    </G>
  );
}

/** A pill pack: the first pills taken, the last row the inactive week */
function PillPack() {
  const pills = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      const i = r * 4 + c;
      const taken = i < 5;
      pills.push(
        <Circle
          key={i}
          cx={37 + 16 * c}
          cy={112 + 17 * r}
          r={5.5}
          fill={taken ? subtle : r === 2 ? yellow : blueSoft}
          stroke={taken ? lineStrong : 'none'}
          strokeWidth={taken ? 1 : 0}
        />,
      );
    }
  }
  return (
    <G transform="rotate(-10 61 129)">
      <Rect x={22} y={96} width={78} height={66} rx={10} fill={paper} stroke={line} strokeWidth={1} />
      {pills}
    </G>
  );
}

/** A calendar page with the visit date ticked */
function VisitCalendar() {
  const days = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      if (r === 1 && c === 2) continue;
      days.push(<Circle key={`${r}${c}`} cx={228 + 15 * c} cy={128 + 13 * r} r={3} fill={grey} />);
    }
  }
  return (
    <G transform="rotate(8 250 131)">
      <Rect x={214} y={94} width={72} height={74} rx={10} fill={paper} stroke={line} strokeWidth={1} />
      <Rect x={214} y={94} width={72} height={22} rx={10} fill={blue} />
      <Rect x={214} y={106} width={72} height={10} fill={blue} />
      <Rect x={230} y={88} width={5} height={13} rx={2.5} fill={inkSoft} />
      <Rect x={265} y={88} width={5} height={13} rx={2.5} fill={inkSoft} />
      {days}
      <Circle cx={258} cy={141} r={7.5} fill={blue} />
      <Tick cx={258} cy={141} size={0.9} width={1.8} />
    </G>
  );
}

export function WelcomeArt({ width, active, reduced }: ArtProps) {
  const t = useTimeline(active, reduced, 1300, 450);
  const u = width / ART_W;

  // The add button gives under an unseen finger...
  const press = useAnimatedStyle(() => {
    const p = part(t.value, 0, 0.28);
    return { transform: [{ scale: 1 - 0.08 * Math.sin(Math.PI * p) }] };
  });
  // ...and the new row rises out of it into the next line of the register
  const row = useAnimatedStyle(() => {
    const p = out(part(t.value, 0.16, 0.8));
    return {
      opacity: Math.min(1, p * 1.6),
      transform: [{ translateY: (1 - p) * 24 * u }, { scale: 0.9 + 0.1 * p }],
    };
  });

  return (
    <Frame width={width}>
      <Layer>
        <Ellipse cx={160} cy={217} rx={66} ry={5} fill={ink} opacity={0.07} />
        <PillPack />
        <VisitCalendar />
        <Phone x={112} y={22} w={96} h={190} />
        <Circle cx={129} cy={48} r={5} fill={blue} />
        <Rect x={138} y={45} width={36} height={6} rx={3} fill={inkSoft} />
        {ROWS_Y.map((y, i) => (
          <RegisterRow key={y} y={y} bar={ROW_BARS[i]} />
        ))}
      </Layer>
      <Layer style={row} at={[160, NEW_ROW_Y + 9]}>
        <RegisterRow y={NEW_ROW_Y} bar={30} fresh />
      </Layer>
      <Layer style={press} at={[160, BUTTON_Y + 9]}>
        <Rect x={ROW_X} y={BUTTON_Y} width={ROW_W} height={18} rx={9} fill={blue} />
        <Path d={`M155 ${BUTTON_Y + 9} h10 M160 ${BUTTON_Y + 4} v10`} stroke={paper} strokeWidth={2} strokeLinecap="round" />
      </Layer>
    </Frame>
  );
}

/* =============================================== 1. The paper register, column for column */

/** Each page of the open register: 8 columns of 10, 4 in from the page edge */
const PAGES_X = [12, 102];
const PAGE_Y = 54;
const PAGE_H = 136;
const HEAD_H = 14;
const COL_W = 10;
/** Columns 8 to 11 of the register, drawn as the 2nd to 5th columns of the right-hand page */
const BAND_X = PAGES_X[1] + 4 + COL_W;
const BAND_W = COL_W * 4;
/** The "Visit type" section on the phone, and the height the two are joined at */
const CARD_X = 216;
const CARD_W = 72;
const CARD_B = { y: 92, h: 52 };
const JOIN_Y = CARD_B.y + CARD_B.h / 2;

/** The register's ruling and a few filled cells, as on a page already in use */
function RegisterPages() {
  const marks: React.ReactNode[] = [];
  PAGES_X.forEach((px, p) => {
    for (let c = 0; c <= 8; c++) {
      const x = px + 4 + COL_W * c;
      marks.push(<Line key={`v${p}${c}`} x1={x} y1={PAGE_Y} x2={x} y2={PAGE_Y + PAGE_H} stroke={line} strokeWidth={0.8} />);
    }
    for (let r = 0; r <= 11; r++) {
      const y = PAGE_Y + HEAD_H + 10 + 10 * r;
      marks.push(<Line key={`h${p}${r}`} x1={px + 4} y1={y} x2={px + 84} y2={y} stroke={rule} strokeWidth={0.8} />);
    }
    // Entries written in the first five rows; one cell in five left blank, as on a real page
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 8; c++) {
        if ((r * 3 + c + p) % 5 === 4) continue;
        marks.push(
          <Rect
            key={`e${p}${r}${c}`}
            x={px + 4 + COL_W * c + 2}
            y={PAGE_Y + HEAD_H + 3.5 + 10 * r}
            width={(r + c) % 3 === 0 ? 4 : 6}
            height={3}
            rx={1.5}
            fill={lineStrong}
          />,
        );
      }
    }
  });
  return (
    <G>
      <Rect x={8} y={PAGE_Y - 4} width={186} height={PAGE_H + 8} rx={7} fill={blueDeep} />
      {PAGES_X.map((px) => (
        <G key={px}>
          <Rect x={px} y={PAGE_Y} width={88} height={PAGE_H} rx={3} fill={paper} />
          <Rect x={px} y={PAGE_Y} width={88} height={HEAD_H} rx={3} fill={grey} />
          <Rect x={px} y={PAGE_Y + HEAD_H - 4} width={88} height={4} fill={grey} />
        </G>
      ))}
      {marks}
    </G>
  );
}

/** A section of the entry form on the phone: icon, title, then its fields */
function FormSection({ y, h, fields }: { y: number; h: number; fields: number[] }) {
  return (
    <G>
      <Rect x={CARD_X} y={y} width={CARD_W} height={h} rx={7} fill={paper} />
      <Circle cx={CARD_X + 9} cy={y + 10} r={4.5} fill={grey} />
      <Rect x={CARD_X + 17} y={y + 7.5} width={28} height={5} rx={2.5} fill={lineStrong} />
      {fields.map((fy) => (
        <Rect key={fy} x={CARD_X + 5} y={y + fy} width={CARD_W - 10} height={9} rx={3} fill={canvas} stroke={line} strokeWidth={0.8} />
      ))}
    </G>
  );
}

export function RegisterArt({ width, active, reduced }: ArtProps) {
  const t = useTimeline(active, reduced, 1500, 350);
  const u = width / ART_W;

  // Columns 8 to 11 light up on the paper...
  const band = useAnimatedStyle(() => ({ opacity: out(part(t.value, 0, 0.32)) }));
  const tag = useAnimatedStyle(() => {
    const p = out(part(t.value, 0.08, 0.4));
    return { opacity: p, transform: [{ translateY: (1 - p) * -6 * u }] };
  });
  // ...a line is drawn across to the phone (the Wipe below)...
  // ...and the form section that holds those columns lights up the same blue
  const section = useAnimatedStyle(() => ({ opacity: out(part(t.value, 0.62, 0.9)) }));

  return (
    <Frame width={width}>
      <Layer>
        <Ellipse cx={160} cy={214} rx={130} ry={6} fill={ink} opacity={0.07} />
        <RegisterPages />
        <Phone x={206} y={26} w={92} h={186} screen={canvas} />
        <FormSection y={50} h={34} fields={[20]} />
        <FormSection y={CARD_B.y} h={CARD_B.h} fields={[20, 35]} />
        <FormSection y={152} h={34} fields={[20]} />
        <Rect x={CARD_X + 50} y={CARD_B.y + 5.5} width={17} height={9} rx={4.5} fill={grey} />
      </Layer>

      <Layer style={band}>
        <Rect x={BAND_X} y={PAGE_Y} width={BAND_W} height={PAGE_H} fill={blue} opacity={0.12} />
        <Rect x={BAND_X} y={PAGE_Y} width={BAND_W} height={HEAD_H} fill={blue} />
        {[1, 2, 3].map((c) => (
          <Line
            key={c}
            x1={BAND_X + COL_W * c}
            y1={PAGE_Y}
            x2={BAND_X + COL_W * c}
            y2={PAGE_Y + HEAD_H}
            stroke={paper}
            strokeWidth={0.8}
            opacity={0.5}
          />
        ))}
      </Layer>
      <Layer style={tag}>
        <Rect x={BAND_X + 1} y={28} width={BAND_W - 2} height={17} rx={8.5} fill={blue} />
        <Path d={`M${BAND_X + 16} 45 L${BAND_X + 20} 49.5 L${BAND_X + 24} 45 Z`} fill={blue} />
        <SvgText
          x={BAND_X + BAND_W / 2}
          y={40.5}
          fill={paper}
          fontSize={10.5}
          fontFamily={fonts.bold}
          textAnchor="middle"
        >
          8–11
        </SvgText>
      </Layer>

      <Wipe box={[BAND_X + BAND_W - 3, JOIN_Y - 6, CARD_X - (BAND_X + BAND_W) + 9, 12]} t={t} from={0.32} to={0.68}>
        <Circle cx={BAND_X + BAND_W} cy={JOIN_Y} r={2.6} fill={blue} />
        <Line
          x1={BAND_X + BAND_W}
          y1={JOIN_Y}
          x2={CARD_X - 2}
          y2={JOIN_Y}
          stroke={blue}
          strokeWidth={1.8}
          strokeDasharray="4 3"
          strokeLinecap="round"
        />
        <Circle cx={CARD_X} cy={JOIN_Y} r={3.6} fill={blue} stroke={paper} strokeWidth={1.4} />
      </Wipe>

      <Layer style={section}>
        <Rect x={CARD_X} y={CARD_B.y} width={CARD_W} height={CARD_B.h} rx={7} fill="none" stroke={blue} strokeWidth={1.6} />
        <Circle cx={CARD_X + 9} cy={CARD_B.y + 10} r={4.5} fill={blue} />
        <Rect x={CARD_X + 50} y={CARD_B.y + 5.5} width={17} height={9} rx={4.5} fill={blue} />
      </Layer>
    </Frame>
  );
}

/* ================================================================ 2. It asks only what applies */

const SHEET = { x: 52, y: 14, w: 216, h: 178 };
const Q_X = 68;
const Q_W = 184;
/** The segmented control's track and its two halves */
const TRACK = { x: Q_X, y: 48, w: 120, h: 16 };
const KNOB_W = 58;
const KNOB_TRAVEL = TRACK.w - KNOB_W - 4;
const Q2_FIELD_Y = 102;
const Q3_FIELD_Y = 156;

function Field({ y, dashed }: { y: number; dashed?: boolean }) {
  return (
    <G>
      <Rect
        x={Q_X}
        y={y}
        width={Q_W}
        height={16}
        rx={5}
        fill={dashed ? 'none' : paper}
        stroke={lineStrong}
        strokeWidth={dashed ? 1.2 : 1}
        strokeDasharray={dashed ? '4 3' : undefined}
      />
      {!dashed && (
        <Path
          d={`M${Q_X + Q_W - 15} ${y + 6.5} l4 4 l4 -4`}
          stroke={muted}
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      )}
    </G>
  );
}

export function SkipArt({ width, active, reduced }: ArtProps) {
  const t = useTimeline(active, reduced, 1700, 450);
  const u = width / ART_W;

  // The answer changes from Revisit to New user...
  const knob = useAnimatedStyle(() => {
    const p = out(part(t.value, 0, 0.26));
    return { transform: [{ translateX: -KNOB_TRAVEL * p * u }] };
  });
  // ...so "Previous method" no longer applies: it fades to an outline...
  const q2 = useAnimatedStyle(() => ({ opacity: 1 - 0.72 * out(part(t.value, 0.2, 0.5)) }));
  const q2Ghost = useAnimatedStyle(() => ({ opacity: out(part(t.value, 0.25, 0.55)) }));
  // ...the form jumps over it (the Wipe below)...
  const chip = useAnimatedStyle(() => {
    const p = part(t.value, 0.6, 0.86);
    return { opacity: Math.min(1, p * 3), transform: [{ scale: 0.4 + 0.6 * land(p) }] };
  });
  // ...and the next question that applies is the one asked
  const focus = useAnimatedStyle(() => ({ opacity: out(part(t.value, 0.8, 1)) }));

  return (
    <Frame width={width}>
      <Layer>
        <Ellipse cx={160} cy={204} rx={100} ry={5} fill={ink} opacity={0.07} />
        <Rect x={SHEET.x} y={SHEET.y} width={SHEET.w} height={SHEET.h} rx={14} fill={paper} stroke={line} strokeWidth={1} />

        {/* Visit type: New user | Revisit */}
        <Rect x={Q_X} y={32} width={56} height={6} rx={3} fill={inkSoft} />
        <Rect x={TRACK.x} y={TRACK.y} width={TRACK.w} height={TRACK.h} rx={8} fill={grey} />
        <Rect x={TRACK.x + 15} y={TRACK.y + 6} width={30} height={4} rx={2} fill={muted} />
        <Rect x={TRACK.x + 75} y={TRACK.y + 6} width={30} height={4} rx={2} fill={muted} />
        <Line x1={Q_X} y1={76} x2={Q_X + Q_W} y2={76} stroke={rule} strokeWidth={1} />

        <Line x1={Q_X} y1={130} x2={Q_X + Q_W} y2={130} stroke={rule} strokeWidth={1} />

        {/* The question after it */}
        <Rect x={Q_X} y={140} width={48} height={6} rx={3} fill={inkSoft} />
        <Field y={Q3_FIELD_Y} />
      </Layer>

      <Layer style={knob}>
        <Rect x={TRACK.x + 2 + KNOB_TRAVEL} y={TRACK.y + 2} width={KNOB_W} height={TRACK.h - 4} rx={6} fill={blue} />
        <Rect x={TRACK.x + 2 + KNOB_TRAVEL + 14} y={TRACK.y + 6} width={30} height={4} rx={2} fill={paper} />
      </Layer>

      {/* Previous method: asked only at a revisit */}
      <Layer style={q2}>
        <Rect x={Q_X} y={86} width={78} height={6} rx={3} fill={inkSoft} />
        <Field y={Q2_FIELD_Y} />
      </Layer>
      <Layer style={q2Ghost}>
        <Field y={Q2_FIELD_Y} dashed />
      </Layer>

      <Wipe box={[196, 48, 104, 126]} t={t} from={0.38} to={0.8} down>
        <Path
          d={`M196 56 C300 56 300 ${Q3_FIELD_Y + 8} ${Q_X + Q_W + 6} ${Q3_FIELD_Y + 8}`}
          stroke={blue}
          strokeWidth={2.2}
          strokeLinecap="round"
          fill="none"
        />
        <Path
          d={`M${Q_X + Q_W + 13} ${Q3_FIELD_Y + 2} L${Q_X + Q_W + 6} ${Q3_FIELD_Y + 8} L${Q_X + Q_W + 13} ${Q3_FIELD_Y + 14}`}
          stroke={blue}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </Wipe>
      <Layer style={chip} at={[282, 110]}>
        <Rect x={268} y={98} width={28} height={24} rx={12} fill={paper} stroke={blue} strokeWidth={1.6} />
        <Path
          d="M276.5 104.5 l5.5 4.5 l5.5 -4.5 M276.5 111 l5.5 4.5 l5.5 -4.5"
          stroke={blue}
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </Layer>

      <Layer style={focus}>
        <Rect x={Q_X - 1.5} y={Q3_FIELD_Y - 1.5} width={Q_W + 3} height={19} rx={6.5} fill="none" stroke={blue} strokeWidth={2} />
      </Layer>
    </Frame>
  );
}

/* ========================================================= 3. Every entry is numbered and counted */

const ENTRY = { x: 18, y: 46, w: 124, h: 128 };
const CHECK = { cx: 38, cy: 66 };
const NUMBER = { x: 54, y: 93, w: 66, h: 8 };
const REPORT = { x: 174, y: 30, w: 128, h: 160 };
const BASE_Y = 168;
const BAR_W = 12;
const BAR_X = [192, 212, 232, 252, 272];
/** Bars for the five age groups, before this entry is counted. Shape only: no scale is drawn. */
const BAR_H = [10, 34, 52, 64, 16];
const COUNTED = 2;
const STEP_H = 12;
const TOKEN_FROM = { x: ENTRY.x + ENTRY.w, y: NUMBER.y + 4 };
const TOKEN_TO = { x: BAR_X[COUNTED] + BAR_W / 2, y: BASE_Y - BAR_H[COUNTED] - STEP_H - 6 };

export function CountArt({ width, active, reduced }: ArtProps) {
  const t = useTimeline(active, reduced, 1900, 350);
  const u = width / ART_W;

  // The entry is saved...
  const tick = useAnimatedStyle(() => {
    const p = part(t.value, 0, 0.2);
    return { opacity: Math.min(1, p * 3), transform: [{ scale: 0.5 + 0.5 * land(p) }] };
  });
  // ...and given its number (the Wipe below)...
  // ...then it travels to the monthly report...
  const token = useAnimatedStyle(() => {
    const p = part(t.value, 0.45, 0.76);
    const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    const dx = (TOKEN_TO.x - TOKEN_FROM.x) * e;
    const dy = (TOKEN_TO.y - TOKEN_FROM.y) * e - Math.sin(Math.PI * e) * 30;
    const shown = p <= 0 || p >= 1 ? 0 : Math.min(1, p * 8, (1 - p) * 8);
    return { opacity: shown, transform: [{ translateX: dx * u }, { translateY: dy * u }] };
  });
  // ...where its age group's bar grows by one
  const step = useAnimatedStyle(() => ({ transform: [{ scaleY: out(part(t.value, 0.72, 0.96)) }] }));
  const plus = useAnimatedStyle(() => {
    const p = out(part(t.value, 0.8, 1));
    return { opacity: p, transform: [{ translateY: (1 - p) * 5 * u }] };
  });

  const countedTop = BASE_Y - BAR_H[COUNTED];

  return (
    <Frame width={width}>
      <Layer>
        <Ellipse cx={160} cy={204} rx={140} ry={6} fill={ink} opacity={0.07} />

        {/* The saved entry */}
        <Rect x={ENTRY.x} y={ENTRY.y} width={ENTRY.w} height={ENTRY.h} rx={12} fill={paper} stroke={line} strokeWidth={1} />
        <Circle cx={CHECK.cx} cy={CHECK.cy} r={9} fill="none" stroke={lineStrong} strokeWidth={1.2} strokeDasharray="3 2.5" />
        <Rect x={54} y={62.5} width={54} height={7} rx={3.5} fill={inkSoft} />
        <Rect x={30} y={84} width={100} height={26} rx={8} fill={blueWash} />
        <Path
          d="M42.5 90.5 l-2 13 M47.5 90.5 l-2 13 M37.5 94.5 h12 M36.5 99.5 h12"
          stroke={blueText}
          strokeWidth={1.7}
          strokeLinecap="round"
        />
        <Rect
          x={NUMBER.x}
          y={NUMBER.y}
          width={NUMBER.w}
          height={NUMBER.h}
          rx={4}
          fill="none"
          stroke={blueSoft}
          strokeWidth={1.2}
          strokeDasharray="3 2.5"
        />
        <Rect x={30} y={124} width={96} height={7} rx={3.5} fill={grey} />
        <Rect x={30} y={138} width={76} height={7} rx={3.5} fill={grey} />
        <Rect x={30} y={152} width={86} height={7} rx={3.5} fill={grey} />

        {/* The monthly report, with its DHIS2 upload mark */}
        <Rect x={REPORT.x} y={REPORT.y} width={REPORT.w} height={REPORT.h} rx={12} fill={paper} stroke={line} strokeWidth={1} />
        <Rect x={188} y={44} width={52} height={7} rx={3.5} fill={inkSoft} />
        <Rect x={188} y={57} width={34} height={5} rx={2.5} fill={lineStrong} />
        <Circle cx={282} cy={51} r={12} fill={blueWash} />
        <Circle cx={277.5} cy={53} r={3.6} fill={blue} />
        <Circle cx={283} cy={50} r={4.8} fill={blue} />
        <Circle cx={287.6} cy={53.4} r={3.2} fill={blue} />
        <Rect x={274} y={53} width={17} height={4} rx={2} fill={blue} />
        <Path d="M282.8 56.4 v-5.4 M280.6 53 l2.2 -2.2 l2.2 2.2" stroke={paper} strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        {[88, 108, 128, 148].map((y) => (
          <Line key={y} x1={188} y1={y} x2={290} y2={y} stroke={lineStrong} strokeWidth={0.9} strokeDasharray="1 3" strokeLinecap="round" />
        ))}
        {BAR_X.map((x, i) => (
          <G key={x}>
            <Rect x={x} y={BASE_Y - BAR_H[i]} width={BAR_W} height={BAR_H[i]} fill={blueSoft} />
            <Rect x={x + 2} y={BASE_Y + 6} width={BAR_W - 4} height={3} rx={1.5} fill={lineStrong} />
          </G>
        ))}
        <Line x1={188} y1={BASE_Y} x2={290} y2={BASE_Y} stroke={lineStrong} strokeWidth={1} />
      </Layer>

      <Layer style={tick} at={[CHECK.cx, CHECK.cy]}>
        <Circle cx={CHECK.cx} cy={CHECK.cy} r={9.6} fill={green} />
        <Tick cx={CHECK.cx} cy={CHECK.cy} />
      </Layer>

      <Wipe box={[NUMBER.x - 2, NUMBER.y - 2, NUMBER.w + 4, NUMBER.h + 4]} t={t} from={0.14} to={0.44}>
        <Rect x={NUMBER.x - 1} y={NUMBER.y - 1} width={NUMBER.w + 2} height={NUMBER.h + 2} rx={5} fill={blue} />
      </Wipe>

      <Layer style={token}>
        <Circle cx={TOKEN_FROM.x} cy={TOKEN_FROM.y} r={5} fill={blue} stroke={paper} strokeWidth={1.6} />
      </Layer>

      <Layer style={step} at={[BAR_X[COUNTED] + BAR_W / 2, countedTop]}>
        <Rect x={BAR_X[COUNTED]} y={countedTop - STEP_H} width={BAR_W} height={STEP_H} fill={blue} />
      </Layer>
      <Layer style={plus}>
        <SvgText
          x={BAR_X[COUNTED] + BAR_W / 2}
          y={countedTop - STEP_H - 5}
          fill={blueText}
          fontSize={11}
          fontFamily={fonts.bold}
          textAnchor="middle"
        >
          +1
        </SvgText>
      </Layer>
    </Frame>
  );
}
