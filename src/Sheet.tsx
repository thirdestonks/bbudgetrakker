// The sheet with months side by side: her lines on the left, months sliding under a lit column.
// What both ways of showing the sheet need is at the top.
import { memo, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { Ref } from 'react';
import { Animated, PixelRatio, Pressable, ScrollView, StyleSheet, View, useAnimatedValue } from 'react-native';
import type { FlatListInstance, ScrollViewInstance } from 'react-native';
import { START, addMonths, linesIn, monthName, monthTitle, peso } from './logic.ts';
import type { Cell, Data, SheetMonth, Typing } from './logic.ts';
import { SOFT, between, move, useReplay, useSame, useStable, useSwitch } from './motion.ts';
import { C, Roll, T, useSize } from './ui.tsx';

export type Typed = Typing & { month: string };
/** An amount that was just filled in from somewhere else, so it lights up for a moment. */
export type Glow = { month: string; line: string; n: number };
export type SheetHandle = { go: (index: number, animated: boolean) => void };
export type SheetProps = {
  ref: Ref<SheetHandle>;
  data: Data;
  months: SheetMonth[];
  /** the month in front */
  index: number;
  typing: Typed | null;
  /** how much of the bottom the keypad covers, 0 while it is down */
  covered: number;
  glow: Glow | null;
  onIndex: (index: number) => void;
  onOpen: (line: string, index: number) => void;
};
export type Row = { id: string; name: string };

export const px = PixelRatio.roundToNearestPixel;
export const shown = (c: number) => (c ? peso(c) : '-');
export const rowsOf = (d: Data, type: 'income' | 'expense', month: string): Row[] => [
  ...(type === 'income' ? [{ id: START, name: 'Balance, Beg.' }] : []),
  ...linesIn(d, type, month).map(({ id, name }) => ({ id, name })),
];
export const cellOf = (m: SheetMonth, id: string, first: boolean): Cell =>
  id === START
    ? { amount: m.begin, under: first ? '' : `from ${monthName(addMonths(m.month, -1))}`, tone: '' }
    : (m.cells[id] ?? { amount: 0, under: '', tone: '' });
export const spoken = (name: string, m: SheetMonth, amount: number, under = '') =>
  `${name}, ${monthTitle(m.month)}: ${amount ? `${peso(amount)} pesos` : 'empty'}${under && `, ${under}`}`;
/** Letter size for an amount, smaller when it is too long for `room`. The widths are measured from the font: every digit is as wide as the others. */
export const fit = (text: string, size: number, room: number, bold = false) =>
  Math.min(size, room / [...text].reduce((w, c) => w + (c >= '0' && c <= '9' ? (bold ? 0.565 : 0.5) : 0.25), 0));
export const TONE = { '': '#e6e2dc', due: C.peach, late: C.late };

export function Shine({ color = '#ff8c42' }: { color?: string }) {
  const { value } = useReplay('once', [1500, SOFT, 380], true);
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity: between(value, 0.62, 0) }]} />;
}

/**
 * Keeps the line being typed in view above the keypad. `room` is the extra space the sheet needs below its last line for that.
 * It goes away after the keypad has closed and the sheet has slid back.
 */
export function useReveal(covered: number, line: { y: number; h: number } | null, above: number, below: number, scrollTo: (y: number) => void) {
  const view = useRef({ y: 0, h: 0, all: 0 });
  const [room, setRoom] = useState(0);
  if (covered > room) setRoom(covered);
  const look = useStable(() => {
    const { y: top, h } = view.current;
    if (!covered || !line || !h) return;
    const open = h - covered;
    const spare = Math.max(0, (open - line.h) / 2);
    if (line.y < top + Math.min(above, spare)) scrollTo(Math.max(0, line.y - Math.min(above, spare)));
    else if (line.y + line.h > top + open - Math.min(below, spare)) scrollTo(line.y + line.h + Math.min(below, spare) - open);
  });
  useEffect(look, [covered, line?.y]);
  useEffect(() => {
    if (covered || !room) return;
    const most = Math.max(0, view.current.all - room - view.current.h);
    if (view.current.y > most) scrollTo(most);
    const t = setTimeout(() => setRoom(0), 340);
    return () => clearTimeout(t);
  }, [covered, room]);
  return { room, look, view };
}

/** Tells which month is in front while she swipes, but not for the months that only fly past on the way to another one. */
export function useFocus(index: number, indexAt: (at: number) => number, onIndex: (index: number) => void) {
  const now = useRef(index);
  const flight = useRef({ to: 0, until: 0 });
  const report = useStable((at: number) => {
    const { to, until } = flight.current;
    if (Date.now() < until && Math.abs(at - to) > 2) return;
    flight.current.until = 0;
    const i = indexAt(at);
    if (i !== now.current) onIndex((now.current = i));
  });
  return {
    report,
    fly: (i: number, to: number) => {
      now.current = i;
      flight.current = { to, until: Date.now() + 900 };
    },
    land: () => { flight.current.until = 0; },
  };
}

// ---------- months side by side ----------

type Place = Row & { head: boolean; out: boolean; y: number; h: number };

export const Sheet = memo(function Sheet({ ref, data, months, index, typing, covered, glow, onIndex, onOpen }: SheetProps) {
  const { width, height, text, box, wide } = useSize();
  const names = px(124 * wide * box);
  const col = px(108 * wide * box);
  const strip = px(42 * box);
  const head = px(36 * box);

  const month = months[index].month;
  const income = useSame(rowsOf(data, 'income', month));
  const expense = useSame(rowsOf(data, 'expense', month));
  const [high, setHigh] = useState(height - 290);
  // A whole month fits on most phones. Whole pixels, so all rows are exactly as high as the lines drawn between them.
  const row = Math.floor(Math.max(36.5 * box, (high - head * 2) / (income.length + expense.length)) * PixelRatio.get()) / PixelRatio.get();
  const places = useMemo(() => {
    let y = 0;
    const put = (r: Row, out: boolean, isHead: boolean): Place => {
      const h = isHead ? head : row;
      y += h;
      return { ...r, out, head: isHead, y: y - h, h };
    };
    return [put({ id: 'in', name: 'Income' }, false, true), ...income.map((r) => put(r, false, false)), put({ id: 'out', name: 'Expenses' }, true, true), ...expense.map((r) => put(r, true, false))];
  }, [income, expense, row, head]);
  const split = places.find((p) => p.id === 'out')!.y;
  const tall = places[places.length - 1].y + row;

  // ----- sideways -----
  const list = useRef<FlatListInstance>(null);
  const x = useAnimatedValue(index * col);
  const at = useRef(index * col);
  const focus = useFocus(index, (v) => Math.min(months.length - 1, Math.max(0, Math.round(v / col))), onIndex);
  const follow = useRef(Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: true })).current;
  useEffect(() => {
    const id = x.addListener(({ value }) => {
      at.current = value;
      focus.report(value);
    });
    return () => x.removeListener(id);
  }, []);
  const go = (i: number, animated: boolean) => {
    focus.fly(i, i * col);
    list.current?.scrollToOffset({ offset: i * col, animated });
  };
  useImperativeHandle(ref, () => ({ go }));
  const turnTo = useStable((i: number) => {
    if (i < 0 || i >= months.length || i === index) return;
    go(i, true);
    onIndex(i);
  });
  const stops = useMemo(() => months.map((_, i) => i * col), [months.length, col]);

  // ----- up and down -----
  const scroll = useRef<ScrollViewInstance>(null);
  const line = places.find((p) => p.id === typing?.line) ?? null;
  const { room, look, view } = useReveal(covered, line, 42, 44, (y) => scroll.current?.scrollTo({ y, animated: true }));

  return (
    <View style={{ flex: 1 }}>
      <Strip months={months} index={index} x={x} at={at} col={col} left={names} high={strip} onTurn={turnTo} />
      <ScrollView
        ref={scroll}
        style={{ flex: 1, backgroundColor: C.maroon }}
        showsVerticalScrollIndicator={false}
        overScrollMode="never"
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={(e) => { view.current.y = e.nativeEvent.contentOffset.y; }}
        onLayout={(e) => { setHigh((view.current.h = e.nativeEvent.layout.height)); look(); }}
        onContentSizeChange={(_, h) => { view.current.all = h; look(); }}
      >
        <View style={{ height: Math.max(tall, high) }}>
          <View style={[s.band, { height: split, backgroundColor: C.green }]} />
          <View style={[s.band, { left: names, width: col, height: split, backgroundColor: C.greenLit }]} />
          <View style={[s.band, { left: names, width: col, top: split, bottom: 0, backgroundColor: C.maroonLit }]} />
          {places.map((p) => (
            <View key={p.id} style={[s.peso, { top: p.y, height: p.h, left: names + 9 }]}><T size={15} color="rgba(255,255,255,0.75)">₱</T></View>
          ))}
          {places.map((p) => <View key={p.id} style={[s.groove, { top: p.y + p.h - 1 }]} />)}

          <View style={{ position: 'absolute', top: 0, left: 0, width: names }}>
            {places.map((p) =>
              p.head ? (
                <View key={p.id} style={[s.name, { height: p.h }]}><T bold>{p.name}</T></View>
              ) : (
                <Pressable key={p.id} onPress={() => onOpen(p.id, index)} importantForAccessibility="no-hide-descendants" style={[s.name, { height: p.h }]}>
                  <T numberOfLines={2} size={p.name.length > 15 ? 14.5 : 17}>{p.name}</T>
                </Pressable>
              ),
            )}
          </View>
          <View style={{ position: 'absolute', top: 0, left: names, right: 0, height: tall }}>
            <Animated.FlatList
              ref={list}
              horizontal
              data={months}
              keyExtractor={(m) => m.month}
              renderItem={({ item, index: i }) => (
                <MonthColumn m={item} i={i} x={x} width={col} room={(col - 34) / text} places={places} glow={glow?.month === item.month ? glow : null} onOpen={onOpen} />
              )}
              getItemLayout={(_, i) => ({ length: col, offset: col * i, index: i })}
              initialScrollIndex={index}
              initialNumToRender={3}
              maxToRenderPerBatch={4}
              windowSize={5}
              removeClippedSubviews={false}
              snapToOffsets={stops}
              decelerationRate={0.95}
              showsHorizontalScrollIndicator={false}
              overScrollMode="never"
              keyboardShouldPersistTaps="handled"
              scrollEventThrottle={16}
              onScroll={follow}
              onScrollBeginDrag={focus.land}
              contentContainerStyle={{ paddingRight: width - names - col }}
            />
          </View>
          <Ring on={!!line} y={line?.y ?? 0} h={row} left={names} width={col} />
        </View>
        <View style={{ height: room }} />
      </ScrollView>
    </View>
  );
});

/** The month names. They change colour exactly where the peach pill covers them, because the pill has its own set of names inside. */
const Strip = memo(function Strip({ months, index, x, at, col, left, high, onTurn }: {
  months: SheetMonth[]; index: number; x: Animated.Value; at: { current: number }; col: number; left: number; high: number; onTurn: (index: number) => void;
}) {
  const back = useMemo(() => ({ transform: [{ translateX: between(x, 0, -1) }] }), [x]);
  const labels = (color: string, place: object) => (
    <Animated.View style={[s.labels, { height: high }, place, back]}>
      {months.map((m) => <T key={m.month} bold size={18} color={color} style={{ width: col, textAlign: 'center' }}>{monthName(m.month)}</T>)}
    </Animated.View>
  );
  return (
    <Pressable
      onPress={(e) => onTurn(Math.floor((e.nativeEvent.locationX + at.current) / col))}
      accessibilityRole="adjustable"
      accessibilityLabel="Month"
      accessibilityValue={{ text: monthTitle(months[index].month) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => onTurn(index + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}
      style={{ height: high, marginLeft: left, overflow: 'hidden' }}
    >
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {labels('#c8ccc5', { left: 0, top: 0 })}
        <View style={[s.lens, { width: col - 10, height: high - 7 }]}>{labels(C.onPeach, { left: -5, top: -3 })}</View>
      </View>
    </Pressable>
  );
});

/** `room` is how wide an amount can be before it would touch the ₱. */
const MonthColumn = memo(function MonthColumn({ m, i, x, width, room, places, glow, onOpen }: {
  m: SheetMonth; i: number; x: Animated.Value; width: number; room: number; places: Place[]; glow: Glow | null; onOpen: (line: string, index: number) => void;
}) {
  const lit = useMemo(
    () => ({ width, opacity: x.interpolate({ inputRange: [(i - 1) * width, i * width, (i + 1) * width], outputRange: [0.62, 1, 0.62], extrapolate: 'clamp' }) }),
    [x, i, width],
  );
  return (
    <Animated.View style={[s.month, lit]}>
      {places.map((p) => {
        if (p.head) {
          const total = p.out ? m.spent : m.begin + m.income;
          return (
            <View key={p.id} accessible accessibilityLabel={spoken(p.name, m, total)} style={[s.cell, { height: p.h }]}>
              <Roll text={shown(total)} size={fit(shown(total), 17, room, true)} />
            </View>
          );
        }
        const c = cellOf(m, p.id, i === 0);
        const text = shown(c.amount);
        const waiting = !c.amount && c.tone !== ''; // a loan that isn't paid yet: the date says it all
        return (
          <Pressable key={p.id} onPress={() => onOpen(p.id, i)} accessibilityRole="button" accessibilityLabel={spoken(p.name, m, c.amount, c.under)} style={[s.cell, { height: p.h }]}>
            {glow?.line === p.id && <Shine key={glow.n} />}
            {/* Two lines sit close together, so the box around them has room when this is the line being typed. */}
            {!waiting && <T size={fit(text, 17, room)} color={c.amount ? '#fff' : '#ddd8d2'} numberOfLines={1} style={c.under !== '' && { lineHeight: 18.5 }}>{text}</T>}
            {c.under !== '' && <T size={waiting ? 14.5 : 12.5} bold={c.tone === 'late'} color={TONE[c.tone]} numberOfLines={1} style={{ maxWidth: width - 12, lineHeight: waiting ? 18 : 14 }}>{c.under}</T>}
          </Pressable>
        );
      })}
    </Animated.View>
  );
});

/** The box around the amount being typed. It travels from line to line, and its line on the left lights up with it. */
function Ring({ on, y, h, left, width }: { on: boolean; y: number; h: number; left: number; width: number }) {
  const top = useAnimatedValue(y);
  const seen = useSwitch(on, [300], [160, SOFT]);
  const was = useRef(false);
  useEffect(() => {
    if (on && was.current) move(top, y, [340]);
    else if (on) top.setValue(y);
    was.current = on;
  }, [on, y]);
  return (
    <Animated.View pointerEvents="none" style={[s.ring, { opacity: seen, transform: [{ translateY: top }] }]}>
      <View style={{ width: left, height: h, backgroundColor: 'rgba(255,184,132,0.13)' }} />
      <Animated.View style={{ width, height: h, borderWidth: 3, borderColor: C.peach, borderRadius: 5, transform: [{ scale: between(seen, 1.12, 1) }] }} />
    </Animated.View>
  );
}

const s = StyleSheet.create({
  band: { position: 'absolute', top: 0, left: 0, right: 0 },
  peso: { position: 'absolute', justifyContent: 'center' },
  groove: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: 'rgba(0,0,0,0.42)' },
  name: { justifyContent: 'center', paddingLeft: 14, paddingRight: 4 },
  month: { borderLeftWidth: 1, borderLeftColor: 'rgba(0,0,0,0.5)' },
  cell: { alignItems: 'flex-end', justifyContent: 'center', paddingRight: 11 },
  ring: { position: 'absolute', left: 0, top: 0, flexDirection: 'row' },
  labels: { position: 'absolute', flexDirection: 'row', alignItems: 'center' },
  lens: { position: 'absolute', left: 5, top: 3, borderRadius: 18, overflow: 'hidden', backgroundColor: C.peach },
});
