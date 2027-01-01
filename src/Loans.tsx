// The loans page: every loan is a card with a box for each payment. Paid stamps the next box.
import { memo, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Animated, Easing, Image, ScrollView, StyleSheet, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { dayOf, dayX, finishedBefore, loanCards, longMonth, monthMarks, monthName, nthDue, peso, shortMonth, stillToPay } from './logic.ts';
import type { Box, Card, Line, Loan, Mark } from './logic.ts';
import { IN, OUT, SOFT, between, same, useReplay, useSame, useStable, useSwitch } from './motion.ts';
import { fit, px } from './Sheet.tsx';
import { C, Link, Press, Roll, Say, T, Tap, Tick, useSize } from './ui.tsx';

type Props = {
  loans: Loan[];
  lines: Line[];
  today: string;
  month: string;
  /** why no reminder would come, with what to do about it */
  warning: { text: string; label?: string } | null;
  onWarning: () => void;
  onToggle: (loan: Loan, paid: boolean) => void;
  onEdit: (loan: Loan) => void;
  onAdd: () => void;
};

const LAND = Easing.bezier(0.3, 0, 0.1, 1);
const SHEEN = Easing.bezier(0.3, 0.1, 0.3, 1);
const BOX_HIGH = 48;
const BOX_GAP = 5;

export const Loans = memo(function Loans({ loans, lines, today, month, warning, onWarning, onToggle, onEdit, onAdd }: Props) {
  const { width, box, text } = useSize();
  const nameOf = (l: Loan) => lines.find((x) => x.id === l.line_id)?.name ?? '';
  // A card that is still the same isn't drawn again when another one is paid.
  const before = useRef<Card[]>([]);
  const cards = loanCards(loans, month, today).map((now) => same(before.current.find((c) => c.loan.id === now.loan.id) ?? now, now));
  before.current = cards;
  const order = useOrder(cards);
  const old = loans.filter((l) => finishedBefore(l, month));
  const owed = stillToPay(loans, month);
  const line = Math.min(420, width - 60);
  const marks = useSame(monthMarks(loans, month, today, line, 31));
  const open = loans.filter((l) => l.payments_left > 0);
  const last = open.map((l) => nthDue(l, l.payments_left - 1)).sort().at(-1);

  let title = 'No loans yet';
  if (owed) title = `Still to pay in ${monthName(month)}`;
  else if (marks.length) title = `${monthName(month)} is all paid`;
  else if (loans.length) title = `Nothing to pay in ${monthName(month)}`;

  let y = 0;
  const placed = order.map((card) => {
    const at = y;
    const rows = Math.ceil(card.boxes.length / 6);
    const high = 13 + px(27 * box) + px(21 * box) + 11 + rows * BOX_HIGH + (rows - 1) * BOX_GAP + 9 + 46 + 13;
    y += high;
    return { card, at, high };
  });

  // Cards that come in later than the page itself slide in, and the page moves to them.
  const drawn = useRef(false);
  useEffect(() => { drawn.current = true; }, []);
  const scroll = useRef<ScrollViewInstance>(null);
  const known = useRef(loans.map((l) => l.id));
  useEffect(() => {
    const added = placed.find((p) => !known.current.includes(p.card.loan.id));
    known.current = loans.map((l) => l.id);
    if (added) scroll.current?.scrollTo({ y: Math.max(0, added.at - 28), animated: true });
  }, [loans]);

  return (
    <View style={{ flex: 1 }}>
      <View style={s.top}>
        <View accessible accessibilityLabel={`${title}: ${peso(owed)} pesos`}>
          <Say>{title}</Say>
          <View style={{ marginTop: 2 }}><Roll sign text={peso(owed)} size={fit(peso(owed), 44, (width - 70) / text, true)} /></View>
        </View>
        {loans.length > 0 && <MonthLine marks={marks} width={line} today={dayX(today, month, line)} />}
      </View>
      <ScrollView ref={scroll} overScrollMode="never" showsVerticalScrollIndicator={false}>
        <View style={{ height: y, backgroundColor: C.maroon }}>
          {/* Drawn in a fixed order, so a card that moves stays the same card. */}
          {[...placed].sort((a, b) => (a.card.loan.id < b.card.loan.id ? -1 : 1)).map(({ card, at, high }) => (
            <Moving key={card.loan.id} y={at} high={high} isNew={drawn.current}>
              <LoanCard card={card} name={nameOf(card.loan)} width={width} box={box} onToggle={onToggle} onEdit={onEdit} />
            </Moving>
          ))}
        </View>
        {loans.length === 0 && <T size={18} color={C.soft} style={s.note}>Add one and you’ll get a reminder before each due date.</T>}
        <Link label="+ Add a loan" onPress={onAdd} />
        {warning && (
          <View style={{ paddingBottom: 6 }}>
            <T color={C.lateSoft} style={s.note}>{warning.text}</T>
            {warning.label && <Link label={warning.label} onPress={onWarning} />}
          </View>
        )}
        {last && <T size={16} color={C.soft} style={s.note}>₱{peso(open.reduce((t, l) => t + l.payments_left * l.amount, 0))} left in all. Everything is paid by {longMonth(last, today)}.</T>}
        {old.map((l) => (
          <Tap key={l.id} onPress={() => onEdit(l)} accessibilityHint="Change this loan" style={s.old}>
            <T size={18} numberOfLines={1} style={{ flex: 1 }}>{nameOf(l)}</T>
            <T size={16} color={C.soft}>{l.paid.length ? `All ${l.paid.length} paid` : 'All paid'}</T>
          </Tap>
        ))}
        {/* Enough room to scroll the last card out from under the message with Undo. */}
        <View style={{ height: 76 }} />
      </ScrollView>
    </View>
  );
});

/** What still needs paying floats to the top, a moment after Paid, so the stamp is seen first. A finished loan waits a bit longer. */
function useOrder(cards: Card[]) {
  const wanted = cards.map((c) => c.loan.id);
  const [order, setOrder] = useState(wanted);
  const sameCards = order.length === wanted.length && wanted.every((id) => order.includes(id));
  const finished = cards.filter((c) => c.state === 'done').length;
  const before = useRef(finished);
  useEffect(() => {
    const wait = !sameCards ? 0 : finished > before.current ? 1300 : 800;
    before.current = finished;
    if (order.join() === wanted.join()) return;
    const t = setTimeout(() => setOrder(wanted), wait);
    return () => clearTimeout(t);
  }, [wanted.join()]);
  return (sameCards ? order : wanted).map((id) => cards.find((c) => c.loan.id === id)!);
}

/** Puts a card at its new place at once and then slides it there from the old one, so its buttons are always where they look. */
function Moving({ y, high, isNew, children }: { y: number; high: number; isNew: boolean; children: ReactNode }) {
  const { value, was } = useReplay(y, [680]);
  const { value: seen } = useReplay('once', [520, OUT, 220], isNew);
  return (
    <Animated.View
      style={{
        position: 'absolute', left: 0, right: 0, top: y, height: high, zIndex: was < y ? 2 : 1, opacity: seen,
        transform: [{ translateY: between(value, was - y, 0) }, { translateY: between(seen, 16, 0) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

/** The month from the 1st to the last day, with a marker on every due date. */
const MonthLine = memo(function MonthLine({ marks, width, today }: { marks: Mark[]; width: number; today: number }) {
  const all = useSwitch(marks.length > 0 && marks.every((m) => m.paid), [1000, SOFT, 300], [300, IN]);
  return (
    <View style={[s.line, { width }]} importantForAccessibility="no-hide-descendants">
      <View style={s.rail}><Animated.View style={{ height: 2, backgroundColor: C.peach, transform: [{ translateX: between(all, -width, 0) }] }} /></View>
      <View style={[s.today, { left: today - 30 }]}>
        <View style={s.todayLine} />
        <T size={14} color="#f0dcd9">today</T>
      </View>
      {marks.map((m) => <Dot key={m.date} mark={m} />)}
    </View>
  );
});

function Dot({ mark }: { mark: Mark }) {
  const on = useSwitch(mark.paid, [300, OUT, 120], [200]);
  return (
    <View style={[s.dot, { left: mark.x - 14 }, mark.late && { backgroundColor: '#c2453a' }]}>
      <T bold size={15.5} maxFontSizeMultiplier={1}>{dayOf(mark.date)}</T>
      <Animated.View style={[s.over, { borderRadius: 14, opacity: on }]}><Tick on={mark.paid} size={17} delay={160} /></Animated.View>
    </View>
  );
}

const LoanCard = memo(function LoanCard({ card, name, width, box, onToggle, onEdit }: {
  card: Card; name: string; width: number; box: number; onToggle: Props['onToggle']; onEdit: Props['onEdit'];
}) {
  const { loan, state, late } = card;
  const lit = useSwitch(state === 'due', [600, SOFT, 100]);
  const wide = px(Math.min(64, (width - 32 - BOX_GAP * 5) / 6 - 0.2));
  // Pressing it again takes back the payment made this month.
  const paid = state === 'paid' || state === 'done';
  const press = useStable(() => onToggle(loan, paid));

  return (
    <View style={s.card}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: C.maroonLit, opacity: lit }]} />
      <Tap onPress={() => onEdit(loan)} accessibilityLabel={`${name}, ${peso(loan.amount)} pesos. ${card.when}. ${card.rest}`} accessibilityHint="Change this loan" style={s.cardTop}>
        <View style={{ flexDirection: 'row', gap: 12, height: px(27 * box) }}>
          <T bold size={23} numberOfLines={1} style={{ flex: 1 }}>{name}</T>
          <T bold size={23}>₱{peso(loan.amount)}</T>
        </View>
        <View style={{ height: px(21 * box) }}>
          <Say size={16.5} bold={late} color={late ? C.lateSoft : C.rose} numberOfLines={1} adjustsFontSizeToFit>{card.when}</Say>
        </View>
      </Tap>

      <View style={s.boxes} accessible accessibilityLabel={`${loan.paid.length} paid, ${loan.payments_left} left`}>
        {card.boxes.map((b) => <PaymentBox key={b.index} box={b} wide={wide} />)}
        <Next at={card.next} wide={wide} late={late} />
      </View>

      <View style={s.foot}>
        <View style={{ flex: 1 }}><Say size={16.5} color={C.rose} numberOfLines={2}>{card.rest}</Say></View>
        {state !== 'later' && <PaidButton paid={paid} name={name} onPress={press} />}
      </View>
      {state === 'done' && <Sheen width={width} />}
    </View>
  );
});

const PaymentBox = memo(
  function PaymentBox({ box, wide }: { box: Box; wide: number }) {
    const on = useSwitch(box.paid, [300, LAND], [200, IN]);
    return (
      <View style={[s.box, { width: wide }]}>
        {box.more ? (
          <T bold size={17}>+{box.more}</T>
        ) : (
          <>
            <T size={13.5} color="#eed8d5" maxFontSizeMultiplier={1.1}>{shortMonth(box.date)}</T>
            <T bold size={18} maxFontSizeMultiplier={1.1}>{dayOf(box.date)}</T>
          </>
        )}
        <Animated.View
          style={[s.over, {
            borderRadius: 8,
            opacity: on.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 1, 1] }),
            transform: [{ scale: between(on, 1.9, 1) }, { rotate: between(on, '-14deg', '0deg') }],
          }]}
        >
          <Tick on={box.paid} size={25} delay={200} />
        </Animated.View>
      </View>
    );
  },
  (a, b) => a.wide === b.wide && JSON.stringify(a.box) === JSON.stringify(b.box),
);

/** The frame around the payment that is next. After Paid it moves on to the one after it. */
function Next({ at, wide, late }: { at: number; wide: number; late: boolean }) {
  const last = useRef(0);
  if (at >= 0) last.current = at;
  const x = (last.current % 6) * (wide + BOX_GAP);
  const y = Math.floor(last.current / 6) * (BOX_HIGH + BOX_GAP);
  const seen = useSwitch(at >= 0, [250]);
  const { value, was } = useReplay(useSame({ x, y }), [560, OUT, 260]);
  return (
    <Animated.View
      pointerEvents="none"
      style={[s.next, {
        left: x, top: y, width: wide, borderColor: late ? C.late : C.peach, opacity: seen,
        transform: [{ translateX: between(value, was.x - x, 0) }, { translateY: between(value, was.y - y, 0) }],
      }]}
    />
  );
}

/** One word in one place. Once paid, the pill behind it goes away and a tick comes in front of it. */
function PaidButton({ paid, name, onPress }: { paid: boolean; name: string; onPress: () => void }) {
  const on = useSwitch(paid, [400]);
  const off = between(on, 1, 0);
  return (
    <Press onPress={onPress} accessibilityLabel={paid ? `${name} is paid. Tap to undo` : `Mark ${name} as paid`} style={s.paid} to={0.94}>
      <Animated.View style={[s.pill, { opacity: off, transform: [{ scale: between(on, 1, 0.82) }] }]} />
      <View style={{ position: 'absolute', left: 13 }}><Tick on={paid} size={21} color={C.peach} delay={120} /></View>
      <Animated.View style={{ transform: [{ translateX: between(on, 0, 13) }] }}>
        <T bold size={19} color={C.peach}>Paid</T>
        <Animated.View style={{ position: 'absolute', opacity: off }}><T bold size={19} color={C.onPeach}>Paid</T></Animated.View>
      </Animated.View>
    </Press>
  );
}

/** Light that passes over a loan when its last payment is made. */
function Sheen({ width }: { width: number }) {
  const { value } = useReplay('once', [1000, SHEEN, 260], true);
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, {
        opacity: value.interpolate({ inputRange: [0, 0.01, 0.99, 1], outputRange: [0, 1, 1, 0] }),
        transform: [{ translateX: between(value, -width * 0.7, width * 1.05) }],
      }]}
    >
      <Image source={require('../assets/sheen.png')} fadeDuration={0} resizeMode="stretch" style={{ width: width * 0.7, height: '100%' }} />
    </Animated.View>
  );
}

const s = StyleSheet.create({
  top: { zIndex: 1, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 12, backgroundColor: C.maroon },
  line: { height: 48, marginTop: 12, marginHorizontal: 14 },
  rail: { position: 'absolute', left: 0, right: 0, top: 13, height: 2, borderRadius: 1, overflow: 'hidden', backgroundColor: '#8a4a44' },
  today: { position: 'absolute', top: 9, width: 60, alignItems: 'center' },
  todayLine: { width: 2, height: 23, borderRadius: 1, backgroundColor: '#fff' },
  dot: { position: 'absolute', top: 0, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#7a2622' },
  over: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: C.peach },
  card: { flex: 1, overflow: 'hidden', borderBottomWidth: 1, borderBottomColor: 'rgba(0,0,0,0.55)', backgroundColor: C.maroon },
  cardTop: { paddingTop: 13, paddingHorizontal: 16 },
  boxes: { flexDirection: 'row', flexWrap: 'wrap', gap: BOX_GAP, marginTop: 11, marginHorizontal: 16 },
  box: { height: BOX_HIGH, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.34)' },
  next: { position: 'absolute', height: BOX_HIGH, borderWidth: 3, borderRadius: 9 },
  foot: { height: 46, flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 9, paddingHorizontal: 16 },
  paid: { width: 96, height: 46, alignItems: 'center', justifyContent: 'center' },
  pill: { ...StyleSheet.absoluteFill, borderRadius: 23, backgroundColor: C.peach },
  note: { paddingHorizontal: 16, paddingTop: 6 },
  old: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10, paddingHorizontal: 16, backgroundColor: C.maroon },
});
