// The sheet laid out the way her Google Sheet is: income on the left, expenses on the right, months below each other.
import { memo, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { Animated, FlatList, Pressable, StyleSheet, View, useAnimatedValue } from 'react-native';
import type { FlatListInstance } from 'react-native';
import { monthName, monthTitle, peso } from './logic.ts';
import type { SheetMonth } from './logic.ts';
import { SOFT, between, move, useSame, useSwitch } from './motion.ts';
import { Shine, TONE, cellOf, fit, px, rowsOf, shown, spoken, useFocus, useReveal } from './Sheet.tsx';
import type { Glow, Row, SheetProps } from './Sheet.tsx';
import { C, Dashes, Roll, T, useSize } from './ui.tsx';

// These two are exactly the green and maroon of her sheet.
const GREEN = '#365728';
const MAROON = '#330b0b';

/** Widths of name, income, expense and note, the heights, and how big the letters are. */
type Sizes = { cols: number[]; row: number; head: number; balance: number; text: number; letters: number };
type Block = { left: Row[]; right: Row[]; rows: number };
type Item = { m: SheetMonth; i: number; isHead: boolean };

export const LongSheet = memo(function LongSheet({ ref, data, months, index, typing, covered, glow, onIndex, onOpen }: SheetProps) {
  const { width, text: letters, box, wide } = useSize();
  const sizes = useMemo((): Sizes => {
    const [name, income, expense] = [95, 78, 79].map((c) => px((c * width) / 360));
    return { cols: [name, income, expense, width - name - income - expense], row: px(44 * box), head: px(38 * box), balance: px(54 * box) + 2, text: 15.4 * Math.min(1.12, wide), letters };
  }, [width, box, wide, letters]);

  const blocks = useSame(months.map((m): Block => {
    const left = rowsOf(data, 'income', m.month);
    const right = rowsOf(data, 'expense', m.month);
    return { left, right, rows: Math.max(left.length, right.length) };
  }));
  // Where each month starts. A hidden line still shows in months where it has an amount, so months can differ in height.
  const tops = useMemo(() => {
    let y = 0;
    return blocks.map((b) => (y += sizes.head + b.rows * sizes.row + sizes.balance) - (sizes.head + b.rows * sizes.row + sizes.balance));
  }, [blocks, sizes]);
  const items = useMemo(() => months.flatMap((m, i): Item[] => [{ m, i, isHead: true }, { m, i, isHead: false }]), [months]);
  const heads = useMemo(() => months.map((_, i) => i * 2), [months.length]);

  const list = useRef<FlatListInstance>(null);
  const focus = useFocus(index, (y) => Math.max(0, tops.findLastIndex((t) => t <= y + 60)), onIndex);
  useImperativeHandle(ref, () => ({
    go: (i, animated) => {
      focus.fly(i, tops[i]);
      list.current?.scrollToOffset({ offset: tops[i], animated });
    },
  }));

  const at = typing ? months.findIndex((m) => m.month === typing.month) : -1;
  const lineAt = typing && at >= 0 ? Math.max(blocks[at].left.findIndex((r) => r.id === typing.line), blocks[at].right.findIndex((r) => r.id === typing.line)) : -1;
  const line = lineAt < 0 ? null : { y: tops[at] + sizes.head + lineAt * sizes.row, h: sizes.row };
  const { room, look, view } = useReveal(covered, line, sizes.head + 8, 50, (offset) => list.current?.scrollToOffset({ offset, animated: true }));

  const title = (text: string, i: number, more: object) => (
    <View style={[s.title, { width: sizes.cols[i] }, more]}><T bold size={14.6 * Math.min(1.1, wide)} numberOfLines={1} adjustsFontSizeToFit={letters > 1}>{text}</T></View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: C.cell }}>
      <View style={s.titles}>
        {title('Income Source', 0, {})}
        {title('Income', 1, { backgroundColor: GREEN, borderLeftWidth: 1 })}
        {title('Expenses', 2, { backgroundColor: MAROON, borderLeftWidth: 2 })}
        {title('Notes', 3, { backgroundColor: MAROON, borderLeftWidth: 1 })}
      </View>
      <FlatList
        ref={list}
        data={items}
        keyExtractor={(x) => `${x.m.month}${x.isHead ? '' : 'b'}`}
        renderItem={({ item: { m, i, isHead } }) =>
          isHead ? (
            <MonthHead m={m} sizes={sizes} />
          ) : (
            <MonthBody m={m} first={i === 0} i={i} block={blocks[i]} sizes={sizes} pick={at === i ? typing!.line : null} glow={glow?.month === m.month ? glow : null} onOpen={onOpen} />
          )
        }
        getItemLayout={(_, n) => {
          const i = n >> 1;
          const isHead = n % 2 === 0;
          return { index: n, offset: tops[i] + (isHead ? 0 : sizes.head), length: isHead ? sizes.head : blocks[i].rows * sizes.row + sizes.balance };
        }}
        stickyHeaderIndices={heads}
        initialScrollIndex={index * 2}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={5}
        removeClippedSubviews={false}
        extraData={[typing?.line, at, glow, sizes, blocks]}
        showsVerticalScrollIndicator={false}
        overScrollMode="never"
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={(e) => {
          view.current.y = e.nativeEvent.contentOffset.y;
          focus.report(view.current.y);
        }}
        onScrollBeginDrag={focus.land}
        onLayout={(e) => { view.current.h = e.nativeEvent.layout.height; look(); }}
        onContentSizeChange={(_, h) => { view.current.all = h; look(); }}
        ListFooterComponent={<View style={{ height: room }} />}
      />
    </View>
  );
});

const MonthHead = memo(function MonthHead({ m, sizes: { cols, head, text, letters } }: { m: SheetMonth; sizes: Sizes }) {
  const total = (name: string, amount: number, width: number, more: object) => (
    <View accessible accessibilityLabel={spoken(name, m, amount)} style={[s.total, { width }, more]}>
      <Roll text={shown(amount)} size={fit(shown(amount), text, (width - 9) / letters, true)} />
    </View>
  );
  return (
    <View style={[s.head, { height: head }]}>
      <View style={{ width: cols[0], paddingLeft: 7 }}><T bold size={19} accessibilityRole="header" accessibilityLabel={monthTitle(m.month)} numberOfLines={1} adjustsFontSizeToFit>{monthName(m.month)}</T></View>
      {total('Income', m.begin + m.income, cols[1], { backgroundColor: '#2b4720', borderLeftWidth: 1 })}
      {total('Expenses', m.spent, cols[2], { backgroundColor: '#290808', borderLeftWidth: 2, borderLeftColor: '#fff' })}
      <View style={[s.note, { width: cols[3], height: head, backgroundColor: '#290808' }]}><T size={text} color="#e2cbc8">Total</T></View>
    </View>
  );
});

const MonthBody = memo(function MonthBody({ m, i, first, block, sizes, pick, glow, onOpen }: {
  m: SheetMonth; i: number; first: boolean; block: Block; sizes: Sizes; pick: string | null; glow: Glow | null; onOpen: (line: string, index: number) => void;
}) {
  const { cols, row, text, letters } = sizes;
  const room = (width: number) => (width - 9) / letters;

  const name = (r: Row, out: boolean) => {
    const c = cellOf(m, r.id, first);
    const width = out ? cols[3] : cols[0];
    return (
      <View style={[out ? s.note : s.source, { width, height: row }, r.id === pick && { backgroundColor: out ? '#5a1a1a' : '#2a2a2a' }]}>
        {glow?.line === r.id && <Shine key={glow.n} />}
        {/* The columns can't get wider with bigger letters, so long names give way a little. */}
        <T size={text} numberOfLines={1} adjustsFontSizeToFit={letters > 1}>{r.name}</T>
        {c.under !== '' && <T size={12.8} bold={c.tone === 'late'} color={c.tone ? TONE[c.tone] : C.soft} numberOfLines={1}>{c.under}</T>}
      </View>
    );
  };
  const amount = (r: Row, out: boolean) => {
    const c = cellOf(m, r.id, first);
    const width = out ? cols[2] : cols[1];
    return (
      <View style={[out ? s.expense : s.income, { width, height: row, paddingRight: c.amount ? 6 : 14 }]}>
        {glow?.line === r.id && <Shine key={glow.n} />}
        <T size={fit(shown(c.amount), text, room(width))} color={c.amount ? '#fff' : out ? '#d6bcb9' : '#c9cfc4'} numberOfLines={1}>{shown(c.amount)}</T>
      </View>
    );
  };
  const line = (r: Row, out: boolean) => {
    const c = cellOf(m, r.id, first);
    return (
      <Pressable onPress={() => onOpen(r.id, i)} accessibilityRole="button" accessibilityLabel={spoken(r.name, m, c.amount, c.under)} style={{ flexDirection: 'row' }}>
        {out ? amount(r, out) : name(r, out)}
        {out ? name(r, out) : amount(r, out)}
      </Pressable>
    );
  };
  // Where one side has fewer lines than the other, its colour still goes all the way down, like in her sheet.
  const emptyLeft = <><View style={{ width: cols[0], height: row }} /><View style={[s.income, { width: cols[1], height: row }]} /></>;
  const emptyRight = <><View style={[s.expense, { width: cols[2], height: row }]} /><View style={[s.note, { width: cols[3], height: row }]} /></>;

  const inLeft = block.left.findIndex((r) => r.id === pick);
  const inRight = block.right.findIndex((r) => r.id === pick);
  return (
    <View>
      {Array.from({ length: block.rows }, (_, n) => (
        <View key={n} style={{ flexDirection: 'row' }}>
          {block.left[n] ? line(block.left[n], false) : emptyLeft}
          {block.right[n] ? line(block.right[n], true) : emptyRight}
        </View>
      ))}
      <View style={[s.balance, { height: sizes.balance - 2 }]} accessible accessibilityLabel={`Balance, ${monthTitle(m.month)}: ${peso(m.end)} pesos`}>
        <T bold>Balance</T>
        <Roll sign text={shown(m.end)} size={26} color={m.end < 0 ? C.late : '#fff'} />
      </View>
      <Dashes />
      <Ring on={pick !== null} x={inRight >= 0 ? cols[0] + cols[1] : cols[0]} y={Math.max(0, inLeft, inRight) * row} width={cols[inRight >= 0 ? 2 : 1]} height={row} />
    </View>
  );
});

/** The box around the amount being typed, with the two round handles a sheet on the phone has. */
function Ring({ on, x, y, width, height }: { on: boolean; x: number; y: number; width: number; height: number }) {
  const left = useAnimatedValue(x);
  const top = useAnimatedValue(y);
  const seen = useSwitch(on, [300], [160, SOFT]);
  const was = useRef(false);
  useEffect(() => {
    if (on && was.current) {
      move(left, x, [340]);
      move(top, y, [340]);
    } else if (on) {
      left.setValue(x);
      top.setValue(y);
    }
    was.current = on;
  }, [on, x, y]);
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, top: -1, width: width + 1, height: height + 1, opacity: seen, transform: [{ translateX: left }, { translateY: top }] }}>
      <Animated.View style={{ flex: 1, borderWidth: 3, borderColor: C.peach, transform: [{ scale: between(seen, 1.12, 1) }] }}>
        <View style={[s.handle, { left: -7, top: -7 }]} />
        <View style={[s.handle, { right: -7, bottom: -7 }]} />
      </Animated.View>
    </Animated.View>
  );
}

const LINE = 'rgba(255,255,255,0.14)';
const s = StyleSheet.create({
  titles: { height: 35, flexDirection: 'row', borderTopWidth: 2, borderBottomWidth: 2, borderColor: '#fff' },
  title: { height: 31, alignItems: 'center', justifyContent: 'center', borderLeftColor: 'rgba(255,255,255,0.8)' },
  head: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0a0a0a', borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.5)' },
  total: { height: '100%', alignItems: 'flex-end', justifyContent: 'center', paddingRight: 6, borderLeftColor: 'rgba(255,255,255,0.55)' },
  source: { justifyContent: 'center', gap: 2, paddingLeft: 7, borderBottomWidth: 1, borderBottomColor: LINE },
  income: { alignItems: 'flex-end', justifyContent: 'center', paddingRight: 6, backgroundColor: GREEN, borderLeftWidth: 1, borderLeftColor: 'rgba(255,255,255,0.55)', borderBottomWidth: 1, borderBottomColor: LINE },
  expense: { alignItems: 'flex-end', justifyContent: 'center', paddingRight: 6, backgroundColor: MAROON, borderLeftWidth: 2, borderLeftColor: '#fff', borderBottomWidth: 1, borderBottomColor: LINE },
  note: { justifyContent: 'center', gap: 2, paddingLeft: 7, backgroundColor: MAROON, borderLeftWidth: 1, borderLeftColor: 'rgba(255,255,255,0.3)', borderBottomWidth: 1, borderBottomColor: LINE },
  balance: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.5)', backgroundColor: C.cell },
  handle: { position: 'absolute', width: 11, height: 11, borderWidth: 2, borderColor: C.onPeach, borderRadius: 6, backgroundColor: C.peach },
});
