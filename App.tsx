import * as Crypto from 'expo-crypto';
import { openDatabaseSync } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Animated, AppState, BackHandler, Easing, Keyboard, Linking, StyleSheet, View, useAnimatedValue, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { backUpToday } from './src/backup.ts';
import type { Backup } from './src/backupFile.ts';
import { BackupPage } from './src/BackupPage.tsx';
import { BELOW_NOTE, Keypad, PAD_HIGH } from './src/Keypad.tsx';
import { Lines } from './src/Lines.tsx';
import { LoanForm } from './src/LoanForm.tsx';
import { Loans } from './src/Loans.tsx';
import {
  START, addMonths, amountsOf, currentMonth, dateOf, entriesIn, isRepeating, monthName, monthOf, monthTitle, monthsBetween, needsAttention, peso,
  pickPart, planReminders, pressKey, sheet, startTyping, when, withRepeats,
} from './src/logic.ts';
import type { Data, Line, LineType, Loan, Qr, Settings as Saved, SheetMonth, Typing } from './src/logic.ts';
import { LongSheet } from './src/LongSheet.tsx';
import { IN, SOFT, between, move, same, useKept, useLater, usePage, useSame, useStable, useSwitch } from './src/motion.ts';
import { phone } from './src/phone.ts';
import { tidyPictures } from './src/qr.ts';
import { QrBank, QrFull, QrViewSwitch } from './src/QrBank.tsx';
import { QrForm } from './src/QrForm.tsx';
import type { QrEdit } from './src/QrForm.tsx';
import { askForReminders, clearShown, reminderAccess, scheduleReminders, useTappedReminder } from './src/reminders.ts';
import type { ReminderAccess } from './src/reminders.ts';
import { Settings } from './src/Settings.tsx';
import { ShareApp } from './src/ShareApp.tsx';
import { Setup } from './src/Setup.tsx';
import { Sheet, rowsOf, shown } from './src/Sheet.tsx';
import type { Glow, SheetHandle, Typed } from './src/Sheet.tsx';
import { createStore } from './src/store.ts';
import type { LoanInput, Store } from './src/store.ts';
import { C, Dashes, Drawer, Icon, Roll, T, Tap, closeTop } from './src/ui.tsx';

const TAB = ['months', 'loans', 'qrs'] as const;
type Tab = (typeof TAB)[number];
type Toast = { text: string; undo?: () => void };

const AWAY = 5 * 60_000;
const TABS = 60;
const FOOT = 64;
/** How many months can be filled in ahead of this one */
const AHEAD = 24;

function open(): Store | string {
  try {
    return createStore(openDatabaseSync('bbudgets.db'), Crypto.randomUUID);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
const opened = open();

export default function App() {
  return (
    <SafeAreaProvider style={{ backgroundColor: C.back }}>
      <StatusBar style="light" />
      {typeof opened === 'string' ? <CannotOpen why={opened} /> : <Budget store={opened} />}
    </SafeAreaProvider>
  );
}

function CannotOpen({ why }: { why: string }) {
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 28, gap: 12, backgroundColor: C.back }}>
      <T bold size={26}>The app can’t open your budget</T>
      <T color={C.soft}>Close it and open it again. If this keeps showing, don’t uninstall the app: your data is still on this phone.</T>
      <T size={14} color={C.soft}>{why}</T>
    </View>
  );
}

/** How much of the screen the phone's keyboard covers, without the navigation bar. */
function useKeyboard() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}

/** Holds the data, and shows the two questions until they are answered. */
function Budget({ store }: { store: Store }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const keyboard = useKeyboard();
  const [saved, setSaved] = useState(() => store.load());
  const [today, setToday] = useState(() => dateOf(new Date()));
  const until = addMonths(currentMonth(saved, today), AHEAD);
  const data = useMemo(() => withRepeats(saved, until), [saved, until]);
  const [failed, setFailed] = useState(false);
  const setup = usePage(!data.settings, [0], [620]);
  const isNew = useRef(!data.settings).current;
  /** After a restore everything starts over with what was in the backup. */
  const [start, setStart] = useState({ n: 0, hello: '' });
  const restored = useStable((b: Backup) => {
    setSaved(store.load());
    setStart(({ n }) => ({ n: n + 1, hello: `Backup number ${b.number} is restored, as it was ${when(b.saved)}.` }));
  });

  /** Every write goes through here: save, then show exactly what the database now holds. */
  const change = useStable((write: () => void) => {
    let worked = true;
    try {
      write();
    } catch {
      worked = false;
    }
    const now = store.load();
    setSaved((old) => ({ ...now, settings: same(old.settings, now.settings), lines: same(old.lines, now.lines), loans: same(old.loans, now.loans), qrs: same(old.qrs, now.qrs) }));
    return worked;
  });

  return (
    <View style={{ flex: 1, backgroundColor: C.back }}>
      {data.settings && (
        <Main
          key={start.n} hello={start.hello} isNew={isNew && !start.n}
          store={store} data={data} settings={data.settings} today={today} keyboard={keyboard} change={change} onToday={setToday} onRestored={restored}
        />
      )}
      {setup.shown && (
        <Animated.View style={[StyleSheet.absoluteFill, { paddingTop: insets.top, backgroundColor: C.back, transform: [{ translateY: between(setup.value, -height - 40, 0) }] }]}>
          <Setup
            today={today}
            bottom={insets.bottom}
            keyboard={keyboard}
            failed={failed}
            store={store}
            onRestored={restored}
            onFinish={(name, salary) => setFailed(!change(() => store.finishSetup(name, monthOf(today), salary)))}
          />
        </Animated.View>
      )}
    </View>
  );
}

type MainProps = {
  store: Store; data: Data; settings: Saved; today: string; keyboard: number; isNew: boolean; hello: string;
  change: (write: () => void) => boolean; onToday: (date: string) => void; onRestored: (b: Backup) => void;
};

function Main({ store, data, settings, today, keyboard, isNew, hello, change, onToday, onRestored }: MainProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const first = settings.first_month;
  const current = currentMonth(data, today);
  const here = monthsBetween(first, current);
  const long = settings.view === 'long';

  const kept = useRef<SheetMonth[]>([]);
  const months = useMemo(
    () => (kept.current = sheet(data, here + 1 + AHEAD, today).map((m, i) => same(kept.current[i], m))),
    [data, here, today],
  );
  const [index, setIndex] = useState(here);
  const sheetRef = useRef<SheetHandle>(null);

  const [tab, setTab] = useState<Tab>('months');
  const [page, setPage] = useState<'settings' | 'lines' | 'backup' | 'share' | null>(null);
  const [form, setForm] = useState<{ loan?: Loan; n: number } | null>(null);
  const [edit, setEdit] = useState<QrEdit | null>(null);
  const [full, setFull] = useState<Qr | null>(null);
  const [toast, setToast] = useState<Toast | null>(hello ? { text: hello } : null);
  const [glow, setGlow] = useState<Glow | null>(() => (isNew ? { month: current, line: data.lines[0].id, n: 0 } : null));
  const [access, setAccess] = useState<ReminderAccess | null>(null);
  const [remindersFailed, setRemindersFailed] = useState(false);
  const [visits, setVisits] = useState(0);
  const count = useRef(0);

  // Fast taps can arrive before the screen redraws, so the keypad always works from the latest value.
  const [typing, showTyping] = useState<Typed | null>(null);
  const latest = useRef<Typed | null>(null);
  const setTyping = (t: Typed | null) => {
    latest.current = t;
    showTyping(t);
  };
  const closeKeypad = () => {
    if (latest.current) Keyboard.dismiss();
    setTyping(null);
  };

  const save = (write: () => void) => {
    const saved = change(write);
    if (!saved) setToast({ text: 'That didn’t save. Check that the phone has free space, then try again.' });
    return saved;
  };

  // ---------- going places ----------

  const goToMonth = (i: number, animated = true) => {
    if (i !== index || long) sheetRef.current?.go(i, animated);
    setIndex(i);
  };
  /** The amount a payment put in the sheet, to light up once she looks at the sheet. */
  const filled = useRef<Omit<Glow, 'n'> | null>(null);
  const shine = () => {
    if (filled.current) setGlow({ ...filled.current, n: ++count.current });
    filled.current = null;
  };
  const goTo = (t: Tab) => {
    closeKeypad();
    setPage(null);
    setForm(null);
    setEdit(null);
    setFull(null);
    setToast(null);
    setTab(t);
    if (t === 'months') shine();
  };
  const editLoan = useStable((loan?: Loan) => {
    setToast(null);
    setForm({ loan, n: ++count.current });
  });

  // ---------- when the app opens or comes back to the front ----------

  const leftAt = useRef(0);
  const reminderTappedAt = useRef(0);
  const comeBack = useStable(() => {
    const now = dateOf(new Date());
    const newMonth = monthOf(now) !== monthOf(today);
    const longAway = Date.now() - leftAt.current > AWAY;
    onToday(now);
    setVisits((n) => n + 1);
    // A quick look at another app, say to check an amount, keeps her place.
    if (leftAt.current && (newMonth || longAway) && !form && !page && !edit && !picking.current && Date.now() - reminderTappedAt.current > 2000) {
      goTo('months');
      goToMonth(monthsBetween(first, currentMonth(data, now)), false);
    }
  });
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        leftAt.current = Date.now();
        remindersWait.current?.();
        backUpToday(store);
      }
      if (state === 'active') comeBack();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    reminderAccess().then(setAccess, () => setRemindersFailed(true));
  }, [visits]);

  // Today's backup, once the app has settled. What changes after it is added when she leaves.
  useEffect(() => {
    const t = setTimeout(() => backUpToday(store), 4200);
    return () => clearTimeout(t);
  }, [visits]);

  // Setting all reminders again is a lot of work for the phone, so it waits until whatever is moving has stopped.
  // If she leaves the app before that, it happens right then.
  const remindersWait = useRef<(() => void) | null>(null);
  const loansKey = JSON.stringify([data.loans, data.lines.map((l) => l.name), settings.remind]);
  useEffect(() => {
    if (!access?.on) return;
    const plan = (remindersWait.current = () => {
      remindersWait.current = null;
      clearTimeout(t);
      scheduleReminders(planReminders(data, new Date())).then(
        () => setRemindersFailed(false),
        () => setRemindersFailed(true),
      );
    });
    const t = setTimeout(plan, 2600);
    return () => clearTimeout(t);
  }, [loansKey, access?.on, visits]);

  const tapped = useTappedReminder();
  useEffect(() => {
    if (!tapped) return;
    reminderTappedAt.current = Date.now();
    goTo('loans');
  }, [tapped]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.undo ? 8000 : 5000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (closeTop()) return true;
      if (page) setPage(page === 'settings' ? null : 'settings');
      else if (form) setForm(null);
      else if (typing) closeKeypad();
      else if (tab !== 'months') goTo('months');
      else if (index !== here) goToMonth(here);
      else return false;
      return true;
    });
    return () => sub.remove();
  });

  // ---------- typing ----------

  const openLine = useStable((line: string, i: number) => {
    const { month } = months[i];
    if (line === START && i > 0) {
      closeKeypad();
      return setToast({ text: `This is what was left from ${monthName(addMonths(month, -1))}. Change that month and this follows.` });
    }
    setToast(null);
    const was = line === START ? [settings.starting_balance].filter(Boolean) : entriesIn(data, line, month).map((e) => e.amount);
    setTyping({ ...startTyping(line, was), month });
    if (!long && i !== index) goToMonth(i);
  });
  /** Swiping to another month while typing goes on with the same line there. */
  const turned = useStable((i: number) => {
    setIndex(i);
    const t = latest.current;
    if (!t || long) return;
    const { month } = months[i];
    if (t.line === START || !order(month).includes(t.line)) closeKeypad();
    else setTyping({ ...startTyping(t.line, entriesIn(data, t.line, month).map((e) => e.amount)), month });
  });
  const type = (t: Typing) => {
    const month = latest.current!.month;
    setTyping({ ...t, month });
    const amounts = amountsOf(t);
    save(() => (t.line === START ? store.setStartingBalance(amounts[0] ?? 0) : store.saveAmounts(t.line, month, amounts)));
  };
  /** Lines in the order they are filled in. The starting money can only be typed in the first month. */
  const order = (month: string) =>
    [...rowsOf(data, 'income', month), ...rowsOf(data, 'expense', month)].map((r) => r.id).filter((id) => id !== START || month === first);
  const nextLine = () => {
    if (!typing) return;
    const list = order(typing.month);
    const next = list[list.indexOf(typing.line) + 1];
    if (next) openLine(next, monthsBetween(first, typing.month));
    else closeKeypad();
  };

  const typeKey = useStable((k: string) => { if (latest.current) type(pressKey(latest.current, k)); });
  const pick = useStable((i: number) => { if (latest.current) setTyping({ ...pickPart(latest.current, i), month: latest.current.month }); });
  const putBack = useStable(() => { if (latest.current) type(startTyping(latest.current.line, latest.current.was)); });
  const saveNote = useStable((text: string) => { if (typing) save(() => store.saveNote(typing.line, typing.month, text)); });
  /** Every month after the one being typed gets the same amount, or nothing any more. */
  const toggleRepeat = useStable(() => {
    const t = latest.current;
    if (!t) return;
    const amounts = amountsOf(t);
    const on = !isRepeating(data, t.line, t.month, amounts);
    if (!save(() => (on ? store.repeat(t.line, t.month, amounts) : store.stopRepeat(t.line, t.month)))) return;
    if (on) setGlow({ month: addMonths(t.month, 1), line: t.line, n: ++count.current }); // shows where it went
  });
  const next = useStable(nextLine);
  const done = useStable(closeKeypad);

  // ---------- loans ----------

  const nameOf = (loan: Loan) => data.lines.find((l) => l.id === loan.line_id)?.name ?? 'Loan';
  const pay = (loan: Loan) => {
    let after: Loan | null = null;
    if (!save(() => { after = store.pay(loan.id, current); }) || !after) return;
    clearShown(loan);
    filled.current = { month: current, line: loan.line_id };
    setToast({
      text: loan.payments_left > 1 ? `₱${peso(loan.amount)} added to ${nameOf(loan)} in ${monthName(current)}` : `${nameOf(loan)} is fully paid`,
      undo: () => unpay(loan),
    });
  };
  const unpay = (loan: Loan) => {
    if (!save(() => store.unpay(loan.id))) return;
    filled.current = null;
    setToast({ text: `${nameOf(loan)} is back to unpaid.` });
  };
  // A double tap on Paid would otherwise pay it and take it straight back.
  const lastPress = useRef({ id: '', time: 0 });
  const togglePaid = useStable((loan: Loan, paid: boolean) => {
    if (lastPress.current.id === loan.id && Date.now() - lastPress.current.time < 700) return;
    lastPress.current = { id: loan.id, time: Date.now() };
    if (paid) unpay(loan);
    else pay(loan);
  });

  const payTyped = useStable((loan: Loan) => {
    // Anything typed just now was this same payment. It goes back first, so it isn't counted twice.
    if (latest.current) type(startTyping(latest.current.line, latest.current.was));
    closeKeypad();
    pay(loan);
    shine();
  });

  const askReminders = async () => {
    try {
      setAccess(await askForReminders());
    } catch {
      setRemindersFailed(true);
    }
  };
  const setReminders = (on: boolean) => {
    save(() => store.setRemind(on));
    if (!on || access?.on) return;
    if (access?.canAsk === false) Linking.openSettings();
    else askReminders();
  };
  const reminders = !!access?.on && settings.remind === 1;
  const setView = useStable((v: Saved['view']) => { save(() => store.setView(v)); });
  const switchReminders = useStable(setReminders);
  const openLines = useStable(() => setPage('lines'));
  const openBackup = useStable(() => setPage('backup'));
  const openShare = useStable(() => setPage('share'));
  const openSettings = useStable(() => setPage('settings'));
  const closePage = useStable(() => setPage(null));
  const addLine = useStable((kind: LineType) => {
    let id = '';
    save(() => { id = store.addLine('New line', kind); });
    return id;
  });
  const renameLine = useStable((id: string, name: string) => { save(() => store.renameLine(id, name)); });
  const swapLines = useStable((a: Line, b: Line) => { save(() => store.swapLines(a, b)); });
  const hideLine = useStable((id: string, hidden: boolean) => { save(() => store.setHidden(id, hidden, current)); });
  const closeForm = useStable(() => setForm(null));
  const saveLoan = useStable((input: LoanInput, old?: Loan) => {
    if (!save(() => store.saveLoan(input, old))) return;
    if (old) clearShown(old);
    setForm(null);
    // Asked here and not at the start, because now it is clear what the reminders are for.
    if (!old && access && !access.on && access.canAsk && settings.remind) setTimeout(askReminders, 900);
  });
  const removeLoan = useStable((loan: Loan) => {
    const name = nameOf(loan);
    if (!save(() => store.removeLoan(loan))) return;
    clearShown(loan);
    setForm(null);
    setToast({ text: `${name} removed. Amounts already paid stay in their months.`, undo: () => save(() => store.restoreLoan(loan)) });
  });

  // ---------- QR Bank ----------

  const picking = useRef(false);
  /** Opens the gallery, then the form with what was picked. */
  const pickQr = useStable(async (qr?: Qr, name?: string) => {
    if (picking.current) return;
    setToast(null);
    picking.current = true;
    const from = await phone.pickPicture().catch(() => null);
    picking.current = false;
    if (from) setEdit({ n: ++count.current, qr, name, from });
  });
  const addQr = useStable(() => { pickQr(); });
  const pickAgain = useStable((qr: Qr) => { pickQr(qr); });
  const changeQr = useStable((qr: Qr) => {
    setToast(null);
    setEdit({ n: ++count.current, qr });
  });
  const closeEdit = useStable(() => {
    Keyboard.dismiss();
    setEdit(null);
  });
  const closeFull = useStable(() => setFull(null));
  // Once the card has stopped moving. If it can't be saved, the QR Bank only opens on another one the next time.
  const useQr = useStable((id: string) => {
    setTimeout(() => {
      try {
        store.useQr(id);
      } catch {}
    }, 700);
  });
  const setQrView = useStable((v: Saved['qr_view']) => { save(() => store.setQrView(v)); });
  const saveQr = (name: string, picture: string | null, old?: Qr) => {
    if (save(() => store.saveQr(name, picture, old))) closeEdit();
  };
  const removeQr = (qr: Qr) => {
    if (!save(() => store.removeQr(qr.id))) return;
    closeEdit();
    setToast({ text: `${qr.name} removed.`, undo: () => save(() => store.putQrBack(qr)) });
  };
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const gone = tidyPictures(store.load().qrs);
        if (gone.length) save(() => gone.forEach((q) => store.saveQr(q.name, null, q)));
      } catch {} // tried again the next time the app opens
    }, 5200);
    return () => clearTimeout(t);
  }, []);

  let warning: { text: string; label?: string } | null = null;
  if (remindersFailed) warning = { text: 'Your reminders could not be set. Close the app and open it again.' };
  else if (access && !reminders && data.loans.some((l) => l.payments_left > 0)) warning = { text: 'Reminders are off, so nothing will tell you before a due date.', label: 'Turn on reminders' };

  // ---------- drawing ----------

  // The loans lie under the other two, so going straight from the months to the QRs passes over them unseen.
  const side = useSwitch(tab !== 'months', [500]);
  const far = useSwitch(tab === 'qrs', [500]);
  const [qrsBuilt, setQrsBuilt] = useState(false);
  if (tab === 'qrs' && !qrsBuilt) setQrsBuilt(true);
  useEffect(() => {
    const t = setTimeout(() => setQrsBuilt(true), 650);
    return () => clearTimeout(t);
  }, []);
  const push = useSwitch(!!page || !!form, [440], [320, SOFT]);
  const rise = useSwitch(!!typing, [460], [240, IN]);
  // While a note is being written, the phone's keyboard covers the number keys, and the rest moves up if that's not enough.
  const lift = typing ? Math.max(0, keyboard - BELOW_NOTE) : 0;
  const lifted = useAnimatedValue(0);
  useEffect(() => { move(lifted, lift, [220]); }, [lift]);
  const rest = PAD_HIGH - TABS + (long ? FOOT + 2 : 0); // 2 more, or its dashed edge would show above the tabs

  const behind = useLater(useMemo(() => ({ data, months }), [data, months]), tab !== 'months', 1800);
  const inFront = (typing && months.find((m) => m.month === typing.month)) || behind.months[index];
  const attention = data.loans.filter((l) => needsAttention(l, today)).length;
  const SheetNow = long ? LongSheet : Sheet;
  const keptForm = useKept(form);

  return (
    <>
      <Animated.View
        importantForAccessibility={page || form || edit || full ? 'no-hide-descendants' : 'auto'}
        style={{ flex: 1, paddingTop: insets.top, paddingBottom: TABS + insets.bottom, transform: [{ translateX: between(push, 0, width * -0.22) }] }}
      >
        <View style={s.top}>
          <Title year={months[index].month.slice(0, 4)} tab={tab} view={settings.qr_view} onView={setQrView} />
          <BackTo on={tab === 'months' && index !== here && !typing} label={`Back to ${monthName(current)}`} onPress={() => goToMonth(here)} />
          <AddQr on={tab === 'qrs' && data.qrs.length > 0} onPress={addQr} />
          <Tap onPress={() => { closeKeypad(); setToast(null); setPage('settings'); }} accessibilityLabel="Settings" style={s.gear}>
            <Animated.View style={{ transform: [{ rotate: between(push, '0deg', '120deg') }] }}><Icon name="gear" size={25} /></Animated.View>
          </Tap>
        </View>

        <View style={{ flex: 1, overflow: 'hidden' }}>
          <Animated.View
            importantForAccessibility={tab === 'loans' ? 'auto' : 'no-hide-descendants'}
            style={[StyleSheet.absoluteFill, { transform: [{ translateX: between(side, width, 0) }, { translateX: between(far, 0, -width) }] }]}
          >
            <Loans
              loans={data.loans}
              lines={data.lines}
              today={today}
              month={current}
              warning={useSame(warning)}
              onWarning={useStable(() => setReminders(true))}
              onToggle={togglePaid}
              onEdit={editLoan}
              onAdd={useStable(() => editLoan())}
            />
          </Animated.View>
          <Animated.View
            importantForAccessibility={tab === 'months' ? 'auto' : 'no-hide-descendants'}
            style={[StyleSheet.absoluteFill, { paddingBottom: long ? 0 : FOOT, backgroundColor: C.back, transform: [{ translateX: between(side, 0, -width) }] }]}
          >
            <SheetNow
              ref={sheetRef}
              data={behind.data}
              months={behind.months}
              index={index}
              typing={typing}
              covered={typing ? rest + lift : 0}
              glow={glow}
              onIndex={turned}
              onOpen={openLine}
            />
          </Animated.View>
          <Animated.View
            importantForAccessibility={tab === 'qrs' ? 'auto' : 'no-hide-descendants'}
            style={[StyleSheet.absoluteFill, { backgroundColor: C.back, transform: [{ translateX: between(far, width, 0) }] }]}
          >
            {qrsBuilt && <QrBank qrs={data.qrs} view={settings.qr_view} onUse={useQr} onAdd={addQr} onPick={pickAgain} onShow={setFull} onChange={changeQr} />}
          </Animated.View>
        </View>

        {/* The balance and the keypad are one block. Only the balance shows until something is typed, or nothing in the long sheet. */}
        <Animated.View
          style={[s.panel, {
            height: FOOT + PAD_HIGH + insets.bottom,
            transform: [{ translateX: between(side, 0, -width) }, { translateY: between(rise, rest, 0) }, { translateY: between(lifted, 0, -1) }],
          }]}
        >
          <View
            accessible
            accessibilityLabel={`Balance, ${monthTitle(inFront.month)}: ${peso(inFront.end)} pesos`}
            importantForAccessibility={tab === 'months' && (typing || !long) ? 'yes' : 'no-hide-descendants'}
            style={{ height: FOOT, backgroundColor: C.back }}
          >
            <Dashes />
            <View style={s.foot}>
              <T bold size={19}>Balance</T>
              <Roll sign text={shown(inFront.end)} size={33} color={inFront.end < 0 ? C.late : '#fff'} />
            </View>
          </View>
          <View pointerEvents={typing ? 'auto' : 'none'} importantForAccessibility={typing ? 'auto' : 'no-hide-descendants'}>
            <Keypad
              data={data}
              bottom={insets.bottom}
              typing={typing}
              current={current}
              last={!!typing && order(typing.month).at(-1) === typing.line}
              onKey={typeKey}
              onPick={pick}
              onPutBack={putBack}
              onPaid={payTyped}
              onRepeat={toggleRepeat}
              onNext={next}
              onDone={done}
              onNote={saveNote}
            />
          </View>
        </Animated.View>

        <Tabs
          tab={tab}
          away={!!typing}
          bottom={insets.bottom}
          attention={attention}
          onTab={(t) => {
            if (t !== tab) goTo(t);
            else if (t === 'months') goToMonth(here);
          }}
        />
        <ToastBar toast={typing ? null : toast} bottom={TABS + insets.bottom + 14 + (tab === 'months' && !long ? FOOT : 0)} onClose={() => setToast(null)} />
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: between(push, 0, 0.6) }]} />
      </Animated.View>

      <Slide on={!!page} after={900} pushed={!!page && page !== 'settings'} keyboard={keyboard}>
        {() => <Settings store={store} open={!!page} settings={settings} reminders={reminders} onView={setView} onReminders={switchReminders} onLines={openLines} onBackup={openBackup} onShare={openShare} onClose={closePage} />}
      </Slide>
      <Slide on={page === 'lines'} after={1900} keyboard={keyboard}>
        {() => <Lines lines={data.lines} onAdd={addLine} onRename={renameLine} onSwap={swapLines} onHide={hideLine} onClose={openSettings} />}
      </Slide>
      <Slide on={page === 'backup'} after={2900} keyboard={keyboard}>
        {() => <BackupPage store={store} onRestored={onRestored} onClose={openSettings} />}
      </Slide>
      <Slide on={page === 'share'} after={2400} keyboard={keyboard}>
        {() => <ShareApp onClose={openSettings} />}
      </Slide>
      <Slide on={!!form} after={1400} keyboard={keyboard}>
        {() => <LoanForm open={!!form} n={keptForm?.n ?? 0} loan={keptForm?.loan} loans={data.loans} lines={data.lines} today={today} onClose={closeForm} onSave={saveLoan} onRemove={removeLoan} />}
      </Slide>
      <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { paddingTop: insets.top, paddingBottom: insets.bottom + (edit ? keyboard : 0) }]}>
        <View pointerEvents="box-none" style={{ flex: 1 }}>
          <Drawer on={!!edit} onClose={closeEdit}>{edit && <QrForm key={edit.n} edit={edit} qrs={data.qrs} keyboard={keyboard} onPick={pickQr} onSave={saveQr} onRemove={removeQr} />}</Drawer>
        </View>
      </View>
      <QrFull qr={full} onClose={closeFull} />
    </>
  );
}

/** The year of the month in front, or the name of the page, and beside QR Bank the two ways to look at it. */
function Title({ year, tab, view, onView }: { year: string; tab: Tab; view: Saved['qr_view']; onView: (view: Saved['qr_view']) => void }) {
  const { width } = useWindowDimensions();
  const size = width < 345 ? 22 : 27;
  return (
    <View style={{ flex: 1, height: 48 }}>
      <Swap on={tab === 'months'} from={-18}>
        <View accessible accessibilityRole="header" accessibilityLabel={year}><Roll text={year} size={27} /></View>
      </Swap>
      <Swap on={tab === 'loans'} from={18}><T bold size={27} accessibilityRole="header">Loans</T></Swap>
      <Swap on={tab === 'qrs'} from={18}>
        <T bold size={size} accessibilityRole="header">QR Bank</T>
        <QrViewSwitch view={view} onView={onView} />
      </Swap>
    </View>
  );
}

function Swap({ on, from, children }: { on: boolean; from: number; children: ReactNode }) {
  const value = useSwitch(on, [500]);
  return (
    <Animated.View
      pointerEvents={on ? 'auto' : 'none'}
      importantForAccessibility={on ? 'auto' : 'no-hide-descendants'}
      style={[s.title, { opacity: value, transform: [{ translateY: between(value, from, 0) }] }]}
    >
      {children}
    </Animated.View>
  );
}

function AddQr({ on, onPress }: { on: boolean; onPress: () => void }) {
  const seen = useSwitch(on, [400], [200]);
  return (
    <Animated.View pointerEvents={on ? 'auto' : 'none'} importantForAccessibility={on ? 'auto' : 'no-hide-descendants'} style={[s.add, { opacity: seen, transform: [{ scale: between(seen, 0.6, 1) }] }]}>
      <Tap onPress={onPress} accessibilityLabel="Add a QR" style={s.gear}><Icon name="plus" size={28} color={C.peach} /></Tap>
    </Animated.View>
  );
}

function BackTo({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  const seen = useSwitch(on, [400], [200]);
  return (
    <Animated.View pointerEvents={on ? 'auto' : 'none'} importantForAccessibility={on ? 'auto' : 'no-hide-descendants'} style={{ opacity: seen, transform: [{ translateX: between(seen, 10, 0) }] }}>
      <Tap onPress={onPress} style={s.back}><T size={16} color={C.peach}>{label}</T></Tap>
    </Animated.View>
  );
}

function Tabs({ tab, away, bottom, attention, onTab }: { tab: Tab; away: boolean; bottom: number; attention: number; onTab: (tab: Tab) => void }) {
  const { width } = useWindowDimensions();
  const third = (width - 20) / 3;
  const to = TAB.indexOf(tab);
  const at = useAnimatedValue(to);
  const was = useRef(to);
  useEffect(() => {
    if (was.current !== to) move(at, (was.current = to), [460]);
  }, [to]);
  const gone = useSwitch(away, [120, Easing.linear], [160, Easing.linear, 90]);
  const badge = useSwitch(attention > 0, [300], [200]);
  const number = useKept(attention || null);
  const button = (id: Tab, name: string) => {
    const i = TAB.indexOf(id);
    const lit = (here: number, away: number) => at.interpolate({ inputRange: [i - 1, i, i + 1], outputRange: [away, here, away], extrapolate: 'clamp' });
    return (
      <Tap
        onPress={() => onTab(id)}
        accessibilityRole="tab"
        accessibilityState={{ selected: tab === id }}
        accessibilityLabel={id === 'loans' && attention ? `Loans, ${attention} due soon or past due` : name}
        style={[s.tab, { width: third }]}
      >
        {id === 'loans' && <View style={{ width: 20 }} /> /* as wide as the number on the other side, so the name stays in the middle */}
        <View style={{ alignItems: 'center' }}>
          <Animated.View style={{ opacity: lit(0, 1) }}><T size={18} color={C.soft}>{name}</T></Animated.View>
          <Animated.View style={[s.over, { opacity: lit(1, 0) }]}><T bold size={18} color={C.onPeach}>{name}</T></Animated.View>
        </View>
        {id === 'loans' && (
          <Animated.View style={[s.badge, { opacity: badge, transform: [{ scale: badge }] }]}><T bold size={13} color="#330b0b" maxFontSizeMultiplier={1}>{number ?? ''}</T></Animated.View>
        )}
      </Tap>
    );
  };
  return (
    <Animated.View
      pointerEvents={away ? 'none' : 'auto'}
      importantForAccessibility={away ? 'no-hide-descendants' : 'auto'}
      accessibilityRole="tablist"
      style={[s.tabs, { height: TABS + bottom, opacity: between(gone, 1, 0) }]}
    >
      <Animated.View style={[s.pill, { width: third, transform: [{ translateX: between(at, 0, third) }] }]} />
      {button('months', 'Months')}
      {button('loans', 'Loans')}
      {button('qrs', 'QRs')}
    </Animated.View>
  );
}

/**
 * A page that slides in from the right. When another page comes over it, it moves aside a little and gets darker.
 * It is built out of sight, `after` so many ms, and stays, so that opening it is only a slide.
 */
function Slide({ on, after, pushed = false, keyboard, children }: { on: boolean; after: number; pushed?: boolean; keyboard: number; children: () => ReactNode }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const value = useSwitch(on, [460], [280, IN]);
  const aside = useSwitch(pushed, [440], [320, SOFT]);
  const [built, setBuilt] = useState(on);
  if (on && !built) setBuilt(true);
  useEffect(() => {
    const t = setTimeout(() => setBuilt(true), after);
    return () => clearTimeout(t);
  }, []);
  if (!built) return null;
  return (
    <Animated.View
      pointerEvents={on ? 'auto' : 'none'}
      importantForAccessibility={on && !pushed ? 'auto' : 'no-hide-descendants'}
      style={[StyleSheet.absoluteFill, {
        paddingTop: insets.top, paddingBottom: insets.bottom + (on ? keyboard : 0), backgroundColor: C.back,
        transform: [{ translateX: between(value, width, 0) }, { translateX: between(aside, 0, width * -0.22) }],
      }]}
    >
      {children()}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: between(aside, 0, 0.6) }]} />
    </Animated.View>
  );
}

function ToastBar({ toast, bottom, onClose }: { toast: Toast | null; bottom: number; onClose: () => void }) {
  const { value, shown } = usePage(!!toast, [400], [200, IN]);
  const words = useKept(toast);
  if (!shown || !words) return null;
  return (
    <Animated.View
      pointerEvents={toast ? 'auto' : 'none'}
      accessibilityLiveRegion="polite"
      style={[s.toast, { bottom, opacity: value, transform: [{ translateY: between(value, 18, 0) }] }]}
    >
      <T size={16} color="#221208" style={{ flex: 1, lineHeight: 20, paddingVertical: 9 }}>{words.text}</T>
      <Tap
        onPress={() => {
          onClose();
          words.undo?.();
        }}
        style={s.toastButton}
      >
        <T bold color="#7c2a05" style={{ textDecorationLine: 'underline' }}>{words.undo ? 'Undo' : 'OK'}</T>
      </Tap>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  top: { height: 48, flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 14, paddingRight: 6 },
  title: { position: 'absolute', left: 0, top: 0, height: 48, flexDirection: 'row', alignItems: 'center', gap: 10 },
  add: { position: 'absolute', right: 52, top: 1 },
  gear: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  back: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 },
  panel: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  foot: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 14, paddingRight: 16 },
  tabs: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', paddingHorizontal: 10, paddingTop: 8, backgroundColor: C.back },
  tab: { height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  // The bold name is a little wider than the thin one it covers.
  over: { position: 'absolute', left: -20, right: -20, alignItems: 'center' },
  pill: { position: 'absolute', left: 10, top: 8, height: 44, borderRadius: 22, backgroundColor: C.peach },
  badge: { minWidth: 20, height: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5, borderRadius: 10, backgroundColor: '#fff' },
  toast: {
    position: 'absolute', left: 12, right: 12, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 6,
    borderRadius: 12, backgroundColor: '#f1efec',
  },
  toastButton: { minHeight: 48, minWidth: 52, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
});
