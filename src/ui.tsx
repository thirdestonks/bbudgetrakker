// Colours, letters and the small pieces every screen shares.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Animated, Image, PixelRatio, Pressable, StyleSheet, Text, TextInput, View, useAnimatedValue, useWindowDimensions } from 'react-native';
import type { PressableProps, StyleProp, TextInputProps, TextProps, TextStyle, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IN, SOFT, between, move, useKept, usePage, useReplay, useStable, useSwitch } from './motion.ts';

// Green, maroon and peach come from her sheet. The lit ones are for the month in front and for what still needs paying.
export const C = {
  back: '#0c0c0c',
  cell: '#101010',
  green: '#29421e',
  greenLit: '#406b2e',
  greenPick: '#37592a',
  maroon: '#2b0909',
  maroonLit: '#5d1818',
  maroonPick: '#481212',
  peach: '#ffb884',
  onPeach: '#2b1300',
  soft: '#d9d2c7',
  rose: '#f3e2df',
  late: '#ff9c86',
  lateSoft: '#ffc0b2',
};

const face = (fontFamily: string): TextStyle => ({ fontFamily, fontVariant: ['tabular-nums'], includeFontPadding: false });
export const FONT = { medium: face('BarlowSemiCondensed_500Medium'), bold: face('BarlowSemiCondensed_700Bold') };

/** Bigger letters set on the phone still work, but not so big that a month stops fitting. */
export const MOST = 1.2;

/** `text` is how much bigger letters are drawn, `box` the room they then need, `wide` how the screen compares to a 360 wide one. */
export function useSize() {
  const { width, height, fontScale } = useWindowDimensions();
  const text = Math.min(fontScale, MOST);
  return { width, height, text, box: Math.max(1, text), wide: Math.min(1.25, Math.max(1, width / 360)) };
}

type TProps = TextProps & { bold?: boolean; size?: number; color?: string };

export function T({ bold, size = 17, color = '#fff', style, ...rest }: TProps) {
  return <Text maxFontSizeMultiplier={MOST} {...rest} style={[bold ? FONT.bold : FONT.medium, { fontSize: size, color }, style]} />;
}

const ICONS = {
  gear: require('../assets/gear.png'),
  back: require('../assets/back.png'),
  forward: require('../assets/forward.png'),
  up: require('../assets/up.png'),
  down: require('../assets/down.png'),
  erase: require('../assets/erase.png'),
  tick: require('../assets/tick.png'),
  refresh: require('../assets/refresh.png'),
  share: require('../assets/share.png'),
  pen: require('../assets/pen.png'),
  plus: require('../assets/plus.png'),
};

export const Icon = ({ name, size = 24, color = '#fff' }: { name: keyof typeof ICONS; size?: number; color?: string }) => (
  <Image source={ICONS[name]} fadeDuration={0} style={{ width: size, height: size, tintColor: color }} />
);

type TapProps = Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; children?: ReactNode };

/** Something to press that dims while it is held. */
export function Tap({ style, children, disabled, ...rest }: TapProps) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      accessibilityState={{ disabled: !!disabled }}
      {...rest}
      style={({ pressed }) => [style, pressed && { opacity: 0.6 }, disabled && { opacity: 0.35 }]}
    >
      {children}
    </Pressable>
  );
}

/** Something to press that gives a little under the finger. `style` is for the part that moves. */
export function Press({ style, children, outer, to = 0.95, ...rest }: TapProps & { outer?: StyleProp<ViewStyle>; to?: number }) {
  const held = useAnimatedValue(0);
  return (
    <Pressable accessibilityRole="button" onPressIn={() => move(held, 1, [60])} onPressOut={() => move(held, 0, [300])} {...rest} style={outer}>
      <Animated.View style={[style, { transform: [{ scale: between(held, 1, to) }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

export function Button({ label, onPress, disabled, style }: { label: string; onPress: () => void; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <Press onPress={onPress} disabled={disabled} accessibilityState={{ disabled: !!disabled }} to={0.97} style={[s.button, disabled && { backgroundColor: '#4d463b' }, style]}>
      <T bold size={19} color={disabled ? '#e6dfd3' : C.onPeach}>{label}</T>
    </Press>
  );
}

export const Link = ({ label, onPress, center, color = C.peach }: { label: string; onPress: () => void; center?: boolean; color?: string }) => (
  <Tap onPress={onPress} style={[s.link, center && { alignItems: 'center' }]}>
    <T size={18} color={color}>{label}</T>
  </Tap>
);

/** A box to type in. It lights up while she types. */
export function Input({ style, ...rest }: TextInputProps) {
  const [on, setOn] = useState(false);
  return (
    <TextInput
      autoCorrect={false}
      selectionColor={C.peach}
      cursorColor={C.peach}
      placeholderTextColor="#d3b0ac"
      maxFontSizeMultiplier={MOST}
      {...rest}
      onFocus={() => setOn(true)}
      onBlur={() => setOn(false)}
      style={[s.input, on && { borderColor: C.peach, backgroundColor: C.maroonLit }, style]}
    />
  );
}

/** The top of a page that slid over the sheet. */
export const Bar = ({ title, onBack }: { title: string; onBack: () => void }) => (
  <View style={s.bar}>
    <Tap onPress={onBack} accessibilityLabel="Back" style={s.barBack}><Icon name="back" size={26} /></Tap>
    <T bold size={25} accessibilityRole="header">{title}</T>
  </View>
);

const closers: (() => void)[] = [];
/** What the phone's Back button closes first: whatever lies on top of the pages and was opened last. False if there is nothing. */
export function closeTop() {
  closers.at(-1)?.();
  return closers.length > 0;
}
export function useBack(on: boolean, onClose: () => void) {
  const close = useStable(onClose);
  useEffect(() => {
    if (!on) return;
    closers.push(close);
    return () => void closers.splice(closers.indexOf(close), 1);
  }, [on]);
}

/** Something to answer or fill in, that rises from the bottom over a darker page. The page around it has room for the phone's own bars. */
export function Drawer({ on, onClose, children }: { on: boolean; onClose: () => void; children: ReactNode }) {
  const { height } = useSize();
  const insets = useSafeAreaInsets();
  const { value, shown } = usePage(on, [460], [280, IN]);
  const inside = useKept(on ? children : null);
  useBack(on, onClose);
  if (!shown) return null;
  return (
    <View accessibilityViewIsModal pointerEvents={on ? 'auto' : 'none'} style={{ position: 'absolute', left: 0, right: 0, top: -insets.top, bottom: -insets.bottom, justifyContent: 'flex-end' }}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: between(value, 0, 0.66) }]}>
        <Pressable onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" style={{ flex: 1 }} />
      </Animated.View>
      <Animated.View style={[s.drawer, { paddingBottom: insets.bottom + 12, transform: [{ translateY: between(value, height * 0.7, 0) }] }]}>{inside}</Animated.View>
    </View>
  );
}

// Android draws dashes only when all four sides match, so this is a box of which only the top edge shows.
export const Dashes = () => <View style={s.dashes}><View style={s.dashBox} /></View>;

const DIGITS = '0\n1\n2\n3\n4\n5\n6\n7\n8\n9';

function Digit({ n, h, place, style, isNew }: { n: number; h: number; place: number; style: StyleProp<TextStyle>; isNew: boolean }) {
  const y = useAnimatedValue(-n * h);
  const seen = useAnimatedValue(isNew ? 0 : 1);
  const at = useRef(-n * h);
  useEffect(() => {
    if (at.current !== -n * h) move(y, (at.current = -n * h), [420 + place * 45]);
  }, [n, h]);
  useEffect(() => {
    if (isNew) move(seen, 1, [260]);
  }, []);
  // The height is set because the row around it is one digit high, and would cut the other nine off.
  return <Animated.Text allowFontScaling={false} style={[style, { height: h * 10, opacity: seen, transform: [{ translateY: y }] }]}>{DIGITS}</Animated.Text>;
}

/** A number whose digits turn like a counter. Screen readers read the label of the view around it instead. */
export function Roll({ text, size, color = '#fff', sign }: { text: string; size: number; color?: string; sign?: boolean }) {
  const zoom = useSize().text;
  const drawn = useRef(false);
  useEffect(() => { drawn.current = true; }, []);
  const fontSize = size * zoom;
  const h = PixelRatio.roundToNearestPixel(fontSize * 1.2); // whole pixels, or the tenth digit would sit too low
  // Android rounds a line's height up, and h can be a millionth over a whole pixel: every line would be one pixel
  // too high then, and a 9 would sit nine pixels too low.
  const style = [FONT.bold, { fontSize, lineHeight: h - 0.02, color }];
  return (
    <View style={[s.roll, { height: h }]} importantForAccessibility="no-hide-descendants">
      {sign && <Text allowFontScaling={false} style={[style, { marginRight: size * 0.2 }]}>₱</Text>}
      {[...text].map((c, i) => {
        const place = text.length - i;
        return c >= '0' && c <= '9'
          ? <Digit key={place} n={Number(c)} h={h} place={place} style={style} isNew={drawn.current} />
          : <Text key={`${place}${c}`} allowFontScaling={false} style={style}>{c}</Text>;
      })}
    </View>
  );
}

/** A line of text that fades in whenever it says something else. */
export function Say({ children, ...rest }: TProps & { children: string }) {
  const { value } = useReplay(children, [340]);
  return (
    <Animated.View style={{ opacity: value, transform: [{ translateY: between(value, 5, 0) }] }}>
      <T {...rest}>{children}</T>
    </Animated.View>
  );
}

/** A tick that is drawn from left to right. `delay` lets the box around it land first. */
export function Tick({ on, size, color = C.onPeach, delay = 0 }: { on: boolean; size: number; color?: string; delay?: number }) {
  const drawn = useSwitch(on, [340, SOFT, delay], [120]);
  return (
    <Animated.View style={{ width: size, height: size, overflow: 'hidden', transform: [{ translateX: between(drawn, -size, 0) }] }}>
      <Animated.View style={{ transform: [{ translateX: between(drawn, size, 0) }] }}><Icon name="tick" size={size} color={color} /></Animated.View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  button: { minHeight: 50, borderRadius: 25, paddingHorizontal: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: C.peach },
  link: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 16 },
  input: { minHeight: 50, paddingHorizontal: 12, paddingVertical: 0, borderWidth: 3, borderColor: 'transparent', borderRadius: 12, backgroundColor: C.maroon, color: '#fff', fontSize: 21, ...FONT.medium },
  bar: { height: 56, flexDirection: 'row', alignItems: 'center' },
  barBack: { width: 52, height: 56, alignItems: 'center', justifyContent: 'center' },
  drawer: { paddingHorizontal: 16, paddingTop: 22, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: '#1b1713' },
  dashes: { height: 2, overflow: 'hidden' },
  dashBox: { height: 12, marginHorizontal: -2, borderWidth: 2, borderStyle: 'dashed', borderColor: '#fff' },
  roll: { flexDirection: 'row', alignItems: 'flex-start', overflow: 'hidden' },
});
