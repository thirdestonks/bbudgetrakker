// The first time the app opens: her name and her salary, or a backup instead. Nothing is saved until Start.
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Animated, BackHandler, Keyboard, StyleSheet, View, useAnimatedValue } from 'react-native';
import { pickBackup, restoreBackup } from './backup.ts';
import type { Backup } from './backupFile.ts';
import { START, centavos, monthName, pressKey, withCommas } from './logic.ts';
import type { Typing } from './logic.ts';
import { Caret, Keys } from './Keypad.tsx';
import { IN, OUT, between, useSwitch } from './motion.ts';
import { once } from './phone.ts';
import { fit } from './Sheet.tsx';
import type { Store } from './store.ts';
import { Button, C, Input, Link, T, useSize } from './ui.tsx';

const EMPTY: Typing = { line: START, was: [], parts: [''], at: 0, fresh: false };

export function Setup({ today, bottom, keyboard, failed, store, onFinish, onRestored }: {
  today: string; bottom: number; keyboard: number; failed: boolean; store: Store; onFinish: (name: string, salary: number) => void; onRestored: (b: Backup) => void;
}) {
  const { width, text } = useSize();
  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [pay, setPay] = useState(EMPTY);
  const green = useAnimatedValue(1);
  const typed = withCommas(pay.parts[0]);
  const salary = centavos(typed);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step === 1) return false;
      setStep(1);
      return true;
    });
    return () => sub.remove();
  }, [step]);
  const ask = () => {
    if (!name.trim()) return;
    Keyboard.dismiss();
    setStep(2);
  };

  // There is nothing here yet that it could replace, so it goes in without asking.
  const [problem, setProblem] = useState('');
  const restore = once(async () => {
    Keyboard.dismiss();
    const b = await pickBackup();
    if (!b) return;
    const why = typeof b === 'string' ? b : await restoreBackup(store, b);
    setProblem(why ?? '');
    if (!why) onRestored(b as Backup);
  });

  return (
    <View style={{ flex: 1 }}>
      <Question on={step === 1} from={-40} bottom={bottom + keyboard}>
        <T bold size={39} accessibilityRole="header" style={s.title}>What’s your name?</T>
        <Input value={name} onChangeText={setName} accessibilityLabel="Your name" maxLength={24} autoCapitalize="words" returnKeyType="next" onSubmitEditing={ask} placeholder="Your name" style={s.name} />
        <View style={{ flex: 1 }} />
        {problem !== '' && <T size={18} color={C.lateSoft} accessibilityLiveRegion="polite" style={s.problem}>{problem}</T>}
        <Link center label="I have a backup" onPress={restore} />
        <Button label="Next" disabled={!name.trim()} onPress={ask} style={{ marginHorizontal: 6 }} />
      </Question>
      <Question on={step === 2} from={40} bottom={bottom}>
        <T bold size={39} accessibilityRole="header" style={s.title}>What’s your current salary?</T>
        <View style={s.pay} accessible accessibilityLabel={`Salary: ${typed || 'empty'}`}>
          <T bold size={44}>₱</T>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' }}>
            <T bold size={fit(typed, 44, (width - 120) / text, true)}>{typed}</T>
            <Caret high={42} />
          </View>
        </View>
        <T size={18} color={failed ? C.lateSoft : C.soft} style={{ marginTop: 12, paddingHorizontal: 6 }}>
          {failed ? 'That didn’t save. Check that the phone has free space, then try again.' : `It goes into Job for ${monthName(today)} and every month after. You can change any month later.`}
        </T>
        <View style={{ flex: 1 }} />
        <Keys green={green} go="Start" goOff={salary === 0} plus={false} onKey={(k) => setPay((p) => pressKey(p, k))} onGo={() => onFinish(name.trim(), salary)} />
      </Question>
    </View>
  );
}

/** Both questions are always there, one of them hidden: putting one in place while it moves makes it flicker. */
function Question({ on, from, bottom, children }: { on: boolean; from: number; bottom: number; children: ReactNode }) {
  const value = useSwitch(on, [500, OUT, 40], [180, IN]);
  return (
    <Animated.View pointerEvents={on ? 'auto' : 'none'} importantForAccessibility={on ? 'auto' : 'no-hide-descendants'} style={[StyleSheet.absoluteFill, s.question, { paddingBottom: bottom + 18, opacity: value, transform: [{ translateX: between(value, from, 0) }] }]}>
      {children}
    </Animated.View>
  );
}

const s = StyleSheet.create({
  question: { paddingTop: 52, paddingHorizontal: 10 },
  title: { paddingHorizontal: 6, lineHeight: 42 },
  name: { minHeight: 60, marginTop: 26, marginHorizontal: 6, fontSize: 25, borderRadius: 14 },
  problem: { paddingHorizontal: 6, textAlign: 'center', lineHeight: 24 },
  pay: { minHeight: 84, flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 26, marginHorizontal: 6, paddingHorizontal: 14, borderWidth: 3, borderColor: C.peach, borderRadius: 14, backgroundColor: C.greenLit },
});
