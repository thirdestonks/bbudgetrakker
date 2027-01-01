// Adding or changing one loan. Any name works.
import { memo, useEffect, useRef, useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { asTyped, centavos, dayOf, dueOn, firstDue, longDate, monthOf, nthDue, sameName, withCommas } from './logic.ts';
import type { Line, Loan } from './logic.ts';
import { HER_LINES } from './store.ts';
import { useStable } from './motion.ts';
import type { LoanInput } from './store.ts';
import { Bar, Button, C, Input, Link, Press, T, useSize } from './ui.tsx';

type Props = {
  /** it is built before it is opened, and stays after it is closed */
  open: boolean;
  /** another number every time it opens, so it starts again */
  n: number;
  loan?: Loan;
  loans: Loan[];
  lines: Line[];
  today: string;
  onSave: (input: LoanInput, old?: Loan) => void;
  onRemove: (loan: Loan) => void;
  onClose: () => void;
};

/** Keeps digits and one point: "1,500.505" is 1500.50 */
const money = (t: string) => {
  const [whole, ...rest] = t.replace(/[^\d.]/g, '').split('.');
  const pesos = whole.replace(/^0+(?=\d)/, '').slice(0, 7);
  return rest.length ? `${pesos || '0'}.${rest.join('').slice(0, 2)}` : pesos;
};

export const LoanForm = memo(function LoanForm({ open, n, loan, loans, lines, today, onSave, onRemove, onClose }: Props) {
  const { width } = useSize();
  const nameOf = (l: Loan) => lines.find((x) => x.id === l.line_id)?.name ?? '';
  const start = () => ({ n, name: loan ? nameOf(loan) : '', amount: loan ? asTyped(loan.amount) : '', day: loan?.due_day ?? 0, left: loan ? String(loan.payments_left) : '' });
  const [typed, setTyped] = useState(start);
  if (typed.n !== n) setTyped(start());
  const { name, amount, day, left } = typed;
  const set = (now: Partial<typeof typed>) => setTyped((old) => ({ ...old, ...now }));
  const pickDay = useStable((d: number) => set({ day: d }));
  const page = useRef<ScrollViewInstance>(null);
  useEffect(() => { page.current?.scrollTo({ y: 0, animated: false }); }, [n]);
  useEffect(() => { if (!open) Keyboard.dismiss(); }, [open]);

  const payments = Number(left);
  const ok = name.trim() !== '' && centavos(amount) > 0 && day > 0 && payments >= (loan?.paid.length ? 0 : 1);
  // Changing the day of a loan keeps it in the month it is already waiting for.
  const next = day ? (loan ? dueOn(monthOf(loan.next_due), day) : firstDue(day, today)) : '';

  // What is still missing, so it is clear why Save can't be pressed yet.
  let say = 'Set how many payments are left.';
  if (!name.trim()) say = 'Any name works, like SLOAN.';
  else if (!centavos(amount)) say = 'Type how much one payment is.';
  else if (!day) say = 'Pick the day it’s due.';
  else if (ok && payments === 0) say = 'No payments left, so this loan is finished.';
  else if (ok) {
    const last = nthDue({ due_day: day, next_due: next } as Loan, payments - 1);
    say = `Next payment ${longDate(next, today)}${payments > 1 ? `, last one ${longDate(last, today)}` : ', and that’s the last one'}.`;
    if (day > 28 && dayOf(dueOn('2027-02', day)) !== day) say += ' Shorter months use their last day.';
  }

  // The loans of her sheet that aren't filled in yet, one tap away.
  const usual = loan ? [] : HER_LINES.filter((l) => l.loan && !loans.some((x) => x.payments_left > 0 && sameName(nameOf(x), l.name)));
  const cell = (width - 32 - 6 * 4) / 7;
  const step = (by: number) => set({ left: String(Math.min(120, Math.max(1, payments + by))) });

  return (
    <View style={{ flex: 1 }}>
      <Bar title={loan ? 'Change loan' : 'Add a loan'} onBack={onClose} />
      <ScrollView ref={page} keyboardShouldPersistTaps="handled" overScrollMode="never" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 14 }}>
        <T bold style={s.label}>Loan name</T>
        <Input value={name} onChangeText={(t) => set({ name: t })} placeholder="SLOAN" accessibilityLabel="Loan name" maxLength={20} autoCapitalize="words" returnKeyType="next" />
        {usual.length > 0 && (
          <View style={s.usual}>
            {usual.map((l) => (
              <Press key={l.name} onPress={() => set({ name: l.name })} accessibilityLabel={`Use the name ${l.name}`} hitSlop={{ top: 4, bottom: 4 }} style={[s.chip, sameName(name, l.name) && { backgroundColor: C.peach }]}>
                <T size={16} color={sameName(name, l.name) ? C.onPeach : '#fff'}>{l.name}</T>
              </Press>
            ))}
          </View>
        )}

        <T bold style={s.label}>Amount each month</T>
        <Input value={withCommas(amount)} onChangeText={(t) => set({ amount: money(t) })} placeholder="1,500" accessibilityLabel="Amount each month" keyboardType="decimal-pad" maxLength={13} />

        <T bold style={s.label}>Due every</T>
        <View style={s.days} accessibilityRole="radiogroup" accessibilityLabel="Due day">
          {DAYS.map((d) => <Day key={d} d={d} on={d === day} width={cell} onPick={pickDay} />)}
        </View>

        <View style={s.steps}>
          <T bold style={{ flex: 1 }}>Payments left</T>
          <Press onPress={() => step(-1)} accessibilityLabel="One less" style={s.step}><T bold size={26}>−</T></Press>
          <Input value={left} onChangeText={(t) => set({ left: t.replace(/\D/g, '').replace(/^0+(?=\d)/, '') })} accessibilityLabel="Payments left" keyboardType="number-pad" maxLength={3} style={s.left} />
          <Press onPress={() => step(1)} accessibilityLabel="One more" style={s.step}><T bold size={26}>+</T></Press>
        </View>
      </ScrollView>
      <View style={s.end}>
        {/* Above Save, so it stays in view while the phone's keyboard is up. */}
        <T color={C.soft} style={{ minHeight: 28, paddingBottom: 8 }} accessibilityLiveRegion="polite">{say}</T>
        <Button label="Save" disabled={!ok} onPress={() => onSave({ name: name.trim(), amount: centavos(amount), due_day: day, next_due: next, payments_left: payments }, loan)} />
        {loan && <Link center color={C.lateSoft} label="Remove this loan" onPress={() => onRemove(loan)} />}
      </View>
    </View>
  );
});

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
/** On its own, so typing a name doesn't draw all 31 again. */
const Day = memo(function Day({ d, on, width, onPick }: { d: number; on: boolean; width: number; onPick: (d: number) => void }) {
  return (
    <Press
      onPress={() => onPick(d)}
      accessibilityRole="radio"
      accessibilityLabel={`Day ${d}`}
      accessibilityState={{ checked: on }}
      to={0.9}
      style={[s.day, { width }, on && { backgroundColor: C.peach }]}
    >
      <T size={18} bold={on} color={on ? C.onPeach : '#fff'}>{d}</T>
    </Press>
  );
});

const s = StyleSheet.create({
  label: { marginTop: 14, marginBottom: 6 },
  usual: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: { height: 38, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 19, backgroundColor: '#421111' },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  day: { height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: C.maroon },
  steps: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 16 },
  step: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#421111' },
  left: { width: 64, paddingHorizontal: 0, textAlign: 'center' },
  end: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 },
});
