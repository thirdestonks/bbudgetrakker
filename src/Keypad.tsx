// The amount being typed and its number keys. Green for money in, maroon for money out.
// It is always drawn and only slides, so it opens at once.
import { memo, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, TextInput, View, useAnimatedValue } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { START, amountsOf, asTyped, centavos, isRepeating, monthName, noteIn, paymentsDue, peso, withCommas } from './logic.ts';
import type { Data, Loan } from './logic.ts';
import { between, move, repeat, useKept, useSwitch } from './motion.ts';
import { fit } from './Sheet.tsx';
import type { Typed } from './Sheet.tsx';
import { C, FONT, Icon, MOST, Press, T, Tap, useSize } from './ui.tsx';

const KEY = 46;
const GAP = 6;
export const KEYS_HIGH = KEY * 4 + GAP * 3;
/** Name, amount, note and keys, with a little space below. */
export const PAD_HIGH = 44 + 48 + 42 + KEYS_HIGH + 18;
/** What is left of the pad below the note. The phone's own keyboard may cover that much. */
export const BELOW_NOTE = PAD_HIGH - 44 - 48 - 42;

type Props = {
  data: Data;
  /** height of the phone's own bar at the bottom, which the pad's colour fills too */
  bottom: number;
  typing: Typed | null;
  /** this month, where loans can be paid */
  current: string;
  last: boolean;
  onKey: (key: string) => void;
  onPick: (index: number) => void;
  onPutBack: () => void;
  onPaid: (loan: Loan) => void;
  onRepeat: () => void;
  onNext: () => void;
  onDone: () => void;
  onNote: (text: string) => void;
};

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
const short = (c: number) => withCommas(asTyped(c));

/** While it is down nothing in it shows, so then it isn't drawn again. */
const still = (a: Props, b: Props) => (!a.typing && !b.typing && a.bottom === b.bottom) || (Object.keys(b) as (keyof Props)[]).every((k) => a[k] === b[k]);

export const Keypad = memo(function Keypad(p: Props) {
  const { data } = p;
  const { width, text } = useSize();
  const t = useKept(p.typing);
  const line = data.lines.find((l) => l.id === t?.line);
  const start = t?.line === START;
  const green = useSwitch(start || line?.type === 'income', [300]);
  const parts = useRef<ScrollViewInstance>(null);
  if (!t) return <View style={[s.pad, { height: PAD_HIGH + p.bottom }]} />;

  const name = start ? 'Balance, Beg.' : (line?.name ?? '');
  const total = t.parts.length > 1 ? `= ${peso(sum(t.parts.map(centavos)))}` : '';
  // Several payments get smaller letters, down to a size that still reads well. After that they slide sideways.
  const size = Math.max(16, fit(t.parts.map(withCommas).join(' + '), 25, (width - 90 - total.length * 8.5) / text, true));
  const changed = t.was.length > 0 && t.was.join() !== amountsOf(t).join();
  // A loan payment typed by hand would leave the loan unpaid, so Paid is offered right where she types.
  const loan = t.month === p.current ? data.loans.find((l) => l.line_id === t.line && paymentsDue(l, t.month) > 0) : undefined;
  const amounts = amountsOf(t);
  const repeating = isRepeating(data, t.line, t.month, amounts);
  // A loan already comes back every month by itself.
  const canRepeat = !start && (repeating || !data.loans.some((l) => l.line_id === t.line && l.payments_left > 0));

  return (
    <View style={[s.pad, { height: PAD_HIGH + p.bottom }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#111c0c', opacity: green }]} />
      <View style={s.who}>
        <T bold size={18} numberOfLines={1} style={{ flexShrink: 1 }}>{name}</T>
        <T size={18} color={C.soft} numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>{changed && name.length > 13 ? '' : monthName(t.month)}</T>
        {changed && (
          <Tap onPress={p.onPutBack} style={s.link}>
            <T size={16} color={C.soft} style={{ textDecorationLine: 'underline' }}>Put back {short(sum(t.was))}</T>
          </Tap>
        )}
        {!changed && loan && (
          <Tap onPress={() => p.onPaid(loan)} hitSlop={6} accessibilityLabel={`Mark ${name} as paid`} style={s.chip}>
            <T bold color={C.onPeach}>Paid {short(loan.amount)}</T>
          </Tap>
        )}
        <Tap onPress={p.onDone} style={s.link}><T bold size={18} color={C.peach}>Done</T></Tap>
      </View>

      <View style={s.field}>
        <T bold size={25}>₱</T>
        <ScrollView
          ref={parts}
          horizontal
          showsHorizontalScrollIndicator={false}
          overScrollMode="never"
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => { if (t.at === t.parts.length - 1) parts.current?.scrollToEnd({ animated: false }); }}
          contentContainerStyle={{ alignItems: 'center' }}
        >
          {t.parts.map((part, i) => (
            <View key={i} style={s.part}>
              {i > 0 && <T bold size={size} color={C.soft}> + </T>}
              {i === t.at ? (
                <>
                  <T bold size={size} style={t.fresh && s.fresh}>{withCommas(part)}</T>
                  {!t.fresh && p.typing && <Caret />}
                </>
              ) : (
                <Tap onPress={() => p.onPick(i)} hitSlop={8} accessibilityLabel={`Change ${part}`}>
                  <T bold size={size}>{withCommas(part)}</T>
                </Tap>
              )}
            </View>
          ))}
        </ScrollView>
        {total !== '' && <T color={C.soft}>{total}</T>}
      </View>

      <View style={{ height: 42, flexDirection: 'row', alignItems: 'center' }}>
        {!start && (
          <TextInput
            key={`${t.line}|${t.month}`}
            defaultValue={noteIn(data, t.line, t.month)}
            onChangeText={p.onNote}
            placeholder="Add a note"
            placeholderTextColor="#c4bcaf"
            accessibilityLabel="Note"
            maxLength={60}
            maxFontSizeMultiplier={MOST}
            returnKeyType="done"
            selectionColor={C.peach}
            cursorColor={C.peach}
            style={s.note}
          />
        )}
        {canRepeat && <Repeat on={repeating} off={amounts.length === 0} onPress={p.onRepeat} />}
      </View>
      <Keys green={green} go={p.last ? 'Done' : 'Next'} plus={!start} onKey={p.onKey} onGo={p.onNext} />
    </View>
  );
}, still);

/** Gives every month after this one the same amount. Lit while they have it. */
function Repeat({ on, off, onPress }: { on: boolean; off: boolean; onPress: () => void }) {
  const lit = useSwitch(on, [260], [160]);
  return (
    <Press
      onPress={onPress}
      disabled={off}
      hitSlop={{ top: 5, bottom: 5, left: 4, right: 4 }}
      accessibilityRole="switch"
      accessibilityLabel="Repeat every month"
      accessibilityState={{ checked: on, disabled: off }}
      style={[s.repeat, off && { opacity: 0.4 }]}
    >
      <Animated.View style={[s.repeatLit, { opacity: lit }]} />
      <Icon name="refresh" size={16} color={on ? C.onPeach : C.peach} />
      <T bold size={16} color={on ? C.onPeach : C.peach}>{on ? 'Every month' : 'Repeat'}</T>
    </Press>
  );
}

/** The four rows of number keys. `green` is 1 for money in and 0 for money out. */
export function Keys({ green, go, goOff, plus, onKey, onGo }: {
  green: Animated.Value; go: string; goOff?: boolean; plus: boolean; onKey: (key: string) => void; onGo: () => void;
}) {
  const wide = (useSize().width - 20 - GAP * 3) / 4;
  const key = (k: string, col: number, row: number, label = k, face?: ReactNode) => (
    <Key key={k} at={{ left: col * (wide + GAP), top: row * (KEY + GAP), width: wide, height: KEY }} green={green} label={label} off={k === '+' && !plus} onDown={() => onKey(k)}>
      {face ?? <T size={26}>{k}</T>}
    </Key>
  );
  return (
    <View style={{ height: KEYS_HIGH }}>
      {key('1', 0, 0)}{key('2', 1, 0)}{key('3', 2, 0)}{key('erase', 3, 0, 'Erase', <Icon name="erase" size={27} />)}
      {key('4', 0, 1)}{key('5', 1, 1)}{key('6', 2, 1)}{key('+', 3, 1, 'Add another payment')}
      {key('7', 0, 2)}{key('8', 1, 2)}{key('9', 2, 2)}
      {key('.', 0, 3, 'Point')}{key('0', 1, 3)}{key('00', 2, 3, 'Double zero')}
      <Key at={{ left: 3 * (wide + GAP), top: 2 * (KEY + GAP), width: wide, height: KEY * 2 + GAP }} label={go} off={goOff} onPress={onGo}>
        <T bold size={20} color={C.onPeach}>{go}</T>
      </Key>
    </View>
  );
}

function Key({ at, green, label, off, onDown, onPress, children }: {
  at: { left: number; top: number; width: number; height: number };
  green?: Animated.Value;
  label: string;
  off?: boolean;
  onDown?: () => void;
  onPress?: () => void;
  children: ReactNode;
}) {
  const held = useAnimatedValue(0);
  const touched = useRef(false);
  return (
    <Pressable
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off }}
      // A number counts as soon as the finger is down, so fast typing never loses one. Screen readers only send the press.
      onPressIn={() => {
        touched.current = true;
        move(held, 1, [40]);
        onDown?.();
      }}
      onPressOut={() => move(held, 0, [280])}
      onPress={() => {
        if (onPress) onPress();
        else if (!touched.current) onDown?.();
        touched.current = false;
      }}
      style={[{ position: 'absolute' }, at]}
    >
      <Animated.View style={[s.key, off && { opacity: 0.35 }, { backgroundColor: green ? '#421111' : C.peach, transform: [{ scale: between(held, 1, 0.93) }] }]}>
        {green && <Animated.View style={[s.face, { backgroundColor: '#2c4a20', opacity: green }]} />}
        <Animated.View style={[s.face, { backgroundColor: 'rgba(255,220,190,0.24)', opacity: held }]} />
        {children}
      </Animated.View>
    </Pressable>
  );
}

const BLINK = (t: number) => (t < 0.55 ? 1 : 0);
export function Caret({ high = 25 }: { high?: number }) {
  const on = useAnimatedValue(1);
  useEffect(() => repeat(on, 1100, BLINK), []);
  return <Animated.View style={{ width: 2, height: high, marginLeft: 2, backgroundColor: C.peach, opacity: on }} />;
}

const s = StyleSheet.create({
  pad: { paddingHorizontal: 10, backgroundColor: '#170505' },
  who: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 6 },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  chip: { height: 32, justifyContent: 'center', paddingHorizontal: 13, borderRadius: 16, backgroundColor: C.peach },
  field: { height: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderWidth: 2, borderColor: C.peach, borderRadius: 12, backgroundColor: C.cell },
  part: { flexDirection: 'row', alignItems: 'center' },
  fresh: { paddingHorizontal: 4, borderRadius: 3, backgroundColor: '#7a4a22' },
  repeat: { height: 32, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 16, overflow: 'hidden', backgroundColor: 'rgba(255,184,132,0.16)' },
  repeatLit: { ...StyleSheet.absoluteFill, backgroundColor: C.peach },
  note: { flex: 1, height: 42, paddingHorizontal: 14, paddingVertical: 0, color: '#fff', fontSize: 17, ...FONT.medium },
  key: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 13 },
  face: { ...StyleSheet.absoluteFill, borderRadius: 13 },
});
