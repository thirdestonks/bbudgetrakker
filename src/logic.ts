// Money, date and loan maths. No imports, so the tests run in plain Node.
// Money is whole centavos. Months are '2027-01', dates are '2027-01-15', both in the phone's local time.

export type LineType = 'income' | 'expense';
/** `view` is how the sheet is laid out, `qr_view` how the QR Bank is; `remind` is 0 when she turned loan reminders off. */
export type Settings = { name: string; starting_balance: number; first_month: string; view: 'side' | 'long'; remind: number; qr_view: 'wallet' | 'swipe' };
export type Line = { id: string; name: string; type: LineType; position: number; hidden: number };
/** `repeats` is set on amounts that come from an earlier month and were not typed in this one. */
export type Entry = { id: string; line_id: string; month: string; amount: number; repeats?: true };
/** What a line gets from `month` on, until the next one of the same line. `null` means nothing any more. */
export type Repeat = { line_id: string; month: string; amounts: number[] | null };
export type Note = { line_id: string; month: string; text: string };
/** One payment already made: which due date it was for, the month it was paid in, and the amount it put in the sheet. */
export type Payment = { due: string; month: string; entry: string };
export type Loan = {
  id: string;
  line_id: string;
  amount: number;
  due_day: number;
  next_due: string;
  payments_left: number;
  paid: Payment[];
};
/** A saved QR. `picture` is the name of its file, or null after a restore: backups don't hold pictures. `used` is when it was last opened. */
export type Qr = { id: string; name: string; position: number; picture?: string | null; used?: string };
export type Data = {
  settings: Settings | null;
  lines: Line[];
  entries: Entry[];
  notes: Note[];
  loans: Loan[];
  /** by line, then by month */
  repeats: Repeat[];
  qrs: Qr[];
};

// ---------- dates ----------

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const two = (n: number) => String(n).padStart(2, '0');
const parts = (s: string) => s.split('-').map(Number);

export const dateOf = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const monthOf = (date: string) => date.slice(0, 7);
export const monthName = (date: string) => MONTHS[parts(date)[1] - 1];
export const monthTitle = (month: string) => `${monthName(month)} ${month.slice(0, 4)}`;
export const shortMonth = (date: string) => monthName(date).slice(0, 3);
export const dayOf = (date: string) => parts(date)[2];
/** 15 Jan */
export const shortDate = (date: string) => `${dayOf(date)} ${shortMonth(date)}`;
const otherYear = (date: string, today: string) => (date.slice(0, 4) === today.slice(0, 4) ? '' : ` ${date.slice(0, 4)}`);
/** 15 January, with the year only when it isn't this year */
export const longDate = (date: string, today: string) => `${dayOf(date)} ${monthName(date)}${otherYear(date, today)}`;
export const longMonth = (date: string, today: string) => `${monthName(date)}${otherYear(date, today)}`;

/** today, 9:05 AM */
export function when(saved: string, now = new Date()) {
  const d = new Date(saved);
  const day = dateOf(d) === dateOf(now) ? 'today' : longDate(dateOf(d), dateOf(now));
  return `${day}, ${d.getHours() % 12 || 12}:${two(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
}

export function addMonths(month: string, n: number) {
  const [y, m] = parts(month);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${two((t % 12) + 1)}`;
}

export function monthsBetween(from: string, to: string) {
  const [y1, m1] = parts(from);
  const [y2, m2] = parts(to);
  return (y2 - y1) * 12 + (m2 - m1);
}

export function daysBetween(from: string, to: string) {
  const [y1, m1, d1] = parts(from);
  const [y2, m2, d2] = parts(to);
  return (Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000;
}

/** The due date in a month. The 31st falls back to the last day of a shorter month. */
export function dueOn(month: string, dueDay: number) {
  const [y, m] = parts(month);
  return `${month}-${two(Math.min(dueDay, new Date(y, m, 0).getDate()))}`;
}

// ---------- money ----------

/** 123456 → "1,234.56" */
export function peso(c: number) {
  const n = Math.abs(c);
  const whole = String(Math.floor(n / 100)).replace(/\B(?=(\d{3})+$)/g, ',');
  return `${c < 0 ? '-' : ''}${whole}.${two(n % 100)}`;
}

/** "1,234.5" → 123450. Works on the digits, so no floats are involved. */
export function centavos(text: string) {
  const [whole, dec = ''] = text.replace(/[^\d.]/g, '').split('.');
  return Number(whole || 0) * 100 + Number(`${dec}00`.slice(0, 2));
}

/** 150000 → "1500", 15050 → "150.50": an amount as someone would type it */
export const asTyped = (c: number) => peso(c).replace(/,/g, '').replace(/\.00$/, '');

export function withCommas(typed: string) {
  const [whole, dec] = typed.split('.');
  const w = whole.replace(/\B(?=(\d{3})+$)/g, ',');
  return dec === undefined ? w : `${w}.${dec}`;
}

// ---------- balances ----------

const sum = (list: { amount: number }[]) => list.reduce((t, e) => t + e.amount, 0);

export const entriesIn = (d: Data, lineId: string, month: string) =>
  d.entries.filter((e) => e.line_id === lineId && e.month === month);

export const lineTotal = (d: Data, lineId: string, month: string) => sum(entriesIn(d, lineId, month));

export function typeTotal(d: Data, type: LineType, month: string) {
  const ids = new Set(d.lines.filter((l) => l.type === type).map((l) => l.id));
  return sum(d.entries.filter((e) => e.month === month && ids.has(e.line_id)));
}

/** Starting balance + all income − all expenses, up to and including the month. Never stored. */
export function endBalance(d: Data, month: string) {
  const income = new Set(d.lines.filter((l) => l.type === 'income').map((l) => l.id));
  return d.entries
    .filter((e) => e.month <= month)
    .reduce((t, e) => t + (income.has(e.line_id) ? e.amount : -e.amount), d.settings?.starting_balance ?? 0);
}

export const startBalance = (d: Data, month: string) =>
  d.settings && month > d.settings.first_month
    ? endBalance(d, addMonths(month, -1))
    : (d.settings?.starting_balance ?? 0);

// ---------- amounts that repeat every month ----------

/** What repeats into a month, or nothing. */
export const repeatIn = (repeats: Repeat[], lineId: string, month: string) =>
  repeats.filter((r) => r.line_id === lineId && r.month <= month).at(-1)?.amounts ?? [];

/** True when the months after this one get the same as what is in this one. */
export const isRepeating = (d: Data, lineId: string, month: string, amounts: number[]) =>
  amounts.length > 0 && repeatIn(d.repeats, lineId, addMonths(month, 1)).join() === amounts.join();

/**
 * Puts what repeats into every month up to `until`. A month she typed in herself keeps what she typed,
 * also when she emptied it: the database then has an amount of 0 there, which nothing after this ever sees.
 */
export function withRepeats(d: Data, until: string): Data {
  const typed = new Set(d.entries.map((e) => `${e.line_id}|${e.month}`));
  const entries = d.entries.filter((e) => e.amount !== 0);
  d.repeats.forEach(({ line_id, month, amounts }, i) => {
    const next = d.repeats[i + 1];
    const end = next?.line_id === line_id ? addMonths(next.month, -1) : until;
    for (let m = month; amounts && m <= end && m <= until; m = addMonths(m, 1))
      if (!typed.has(`${line_id}|${m}`)) for (const amount of amounts) entries.push({ id: '', line_id, month: m, amount, repeats: true });
  });
  return { ...d, entries };
}

// ---------- the sheet ----------

export type Cell = { amount: number; under: string; tone: '' | 'due' | 'late' };
export type SheetMonth = { month: string; begin: number; income: number; spent: number; end: number; cells: Record<string, Cell> };

/** Every month of the sheet in one go, from her first month on. `income` leaves out what was carried over. */
export function sheet(d: Data, count: number, today: string): SheetMonth[] {
  const amounts = new Map<string, number[]>();
  const repeated = new Set<string>();
  for (const e of d.entries) {
    const key = `${e.month}|${e.line_id}`;
    if (e.repeats) repeated.add(key);
    const list = amounts.get(key);
    if (list) list.push(e.amount);
    else amounts.set(key, [e.amount]);
  }
  const notes = new Map(d.notes.map((n) => [`${n.month}|${n.line_id}`, n.text]));
  const dues = new Map<string, string>();
  for (const l of d.loans)
    for (let n = 0; n < l.payments_left; n++) {
      const due = nthDue(l, n);
      const key = `${monthOf(due)}|${l.line_id}`;
      if (due < (dues.get(key) ?? '9')) dues.set(key, due);
    }

  let begin = d.settings?.starting_balance ?? 0;
  return Array.from({ length: count }, (_, i) => {
    const month = addMonths(d.settings?.first_month ?? monthOf(today), i);
    const m: SheetMonth = { month, begin, income: 0, spent: 0, end: begin, cells: {} };
    for (const l of d.lines) {
      const key = `${month}|${l.id}`;
      const list = amounts.get(key) ?? [];
      const amount = list.reduce((a, b) => a + b, 0);
      const due = dues.get(key);
      const late = due !== undefined && due < today;
      m[l.type === 'income' ? 'income' : 'spent'] += amount;
      m.cells[l.id] = {
        amount,
        under: [
          due && `${late ? 'late,' : 'due'} ${shortDate(due)}`,
          repeated.has(key) ? 'repeats' : list.length > 1 && list.map((c) => withCommas(asTyped(c))).join(' + '),
          notes.get(key),
        ].filter(Boolean).join(', '),
        tone: due ? (late ? 'late' : 'due') : '',
      };
    }
    begin = m.end = m.begin + m.income - m.spent;
    return m;
  });
}

/** A hidden line still shows in months where it has an amount, or the rows would not add up. */
export const linesIn = (d: Data, type: LineType, month: string) =>
  d.lines.filter((l) => l.type === type && (!l.hidden || entriesIn(d, l.id, month).length > 0));

export const noteIn = (d: Data, lineId: string, month: string) =>
  d.notes.find((n) => n.line_id === lineId && n.month === month)?.text ?? '';

/** Today's month, but never before the first month of the budget (a wrong phone clock could do that). */
export const currentMonth = (d: Data, today: string) => {
  const first = d.settings?.first_month ?? '';
  return monthOf(today) < first ? first : monthOf(today);
};

// ---------- loans ----------

/** First payment for a new loan: this month if the day has not passed yet, else next month. */
export function firstDue(dueDay: number, today: string) {
  const d = dueOn(monthOf(today), dueDay);
  return d >= today ? d : dueOn(addMonths(monthOf(today), 1), dueDay);
}

/** Due date of the payment that is n after the next one. Always worked out from due_day. */
export const nthDue = (loan: Loan, n: number) => dueOn(addMonths(monthOf(loan.next_due), n), loan.due_day);

export const afterPaid = (loan: Loan, month = monthOf(loan.next_due), entry = ''): Loan => ({
  ...loan,
  next_due: nthDue(loan, 1),
  payments_left: loan.payments_left - 1,
  paid: [...loan.paid, { due: loan.next_due, month, entry }],
});

/** Takes the last payment back. The due day may have been changed since, so the date is worked out again. */
export const beforePaid = (loan: Loan): Loan => ({
  ...loan,
  next_due: dueOn(monthOf(loan.paid[loan.paid.length - 1].due), loan.due_day),
  payments_left: loan.payments_left + 1,
  paid: loan.paid.slice(0, -1),
});

/** How many payments fall due up to the end of the month, past due ones included. */
export function paymentsDue(loan: Loan, month: string) {
  let n = 0;
  while (n < loan.payments_left && monthOf(nthDue(loan, n)) <= month) n++;
  return n;
}

export const stillToPay = (loans: Loan[], month: string) =>
  loans.reduce((t, l) => t + paymentsDue(l, month) * l.amount, 0);

export const needsAttention = (loan: Loan, today: string) =>
  loan.payments_left > 0 && daysBetween(today, loan.next_due) <= 3;

/** "SLOAN" and " sloan " are the same line. */
export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// ---------- a loan as a card ----------

const ROW = 6;
/** One payment on a card. `more` stands for that many payments that don't fit. */
export type Box = { index: number; date: string; paid: boolean; more: number };
/** due: something to pay this month. paid: this month is done. later: nothing due yet. done: no payments left. */
export type Card = { loan: Loan; state: 'due' | 'paid' | 'later' | 'done'; late: boolean; when: string; rest: string; boxes: Box[]; next: number };

export function loanCard(loan: Loan, month: string, today: string): Card {
  const due = paymentsDue(loan, month);
  const total = loan.paid.length + loan.payments_left;
  const state = loan.payments_left === 0 ? 'done' : due > 0 ? 'due' : loan.paid.some((p) => p.month === month) ? 'paid' : 'later';
  const days = daysBetween(today, loan.next_due);
  const date = longDate(loan.next_due, today);

  let when = `Due ${date}, ${days === 1 ? 'tomorrow' : `in ${days} days`}`;
  if (state === 'done') when = 'All paid. One less loan!';
  else if (state === 'paid') when = `Paid. Next is ${date}`;
  else if (days < 0) when = `Past due since ${date}`;
  else if (days === 0) when = 'Due today';
  if (due > 1) when += `. ${due} payments to pay`;

  let rest = `₱${peso(loan.payments_left * loan.amount)} left, done in ${longMonth(nthDue(loan, loan.payments_left - 1), today)}`;
  if (state === 'done') rest = `${total} of ${total} paid`;
  else if (loan.payments_left === 1) rest = 'This is the last one';

  // Two rows of boxes, starting at the row this month began in, so nothing jumps while she pays.
  const before = loan.paid.filter((p) => p.month < month).length;
  const from = Math.floor(Math.min(before, Math.max(0, total - 1)) / ROW) * ROW;
  const boxes = Array.from({ length: Math.min(ROW * 2, total - from) }, (_, i): Box => {
    const index = from + i;
    const paid = index < loan.paid.length;
    return { index, paid, date: paid ? loan.paid[index].due : nthDue(loan, index - loan.paid.length), more: 0 };
  });
  const hidden = total - from - boxes.length;
  if (hidden > 0) boxes[boxes.length - 1].more = hidden + 1;

  return { loan, state, late: due > 0 && days < 0, when, rest, boxes, next: state === 'done' ? -1 : Math.min(loan.paid.length - from, boxes.length - 1) };
}

/** What still needs paying comes first, by date. Loans finished in an earlier month are left out. */
export function loanCards(loans: Loan[], month: string, today: string) {
  const rank = { due: 0, paid: 1, later: 1, done: 2 };
  const key = (c: Card) => `${rank[c.state]}${c.state === 'due' ? c.loan.next_due : String(c.loan.due_day).padStart(2, '0')}`;
  return loans
    .filter((l) => !finishedBefore(l, month))
    .map((l) => loanCard(l, month, today))
    .sort((a, b) => key(a).localeCompare(key(b)));
}
export const finishedBefore = (loan: Loan, month: string) => loan.payments_left === 0 && !loan.paid.some((p) => p.month === month);

export type Mark = { date: string; x: number; paid: boolean; late: boolean };

/** The due dates of this month on a line `width` long. Close dates are pushed apart so none hides another. */
export function monthMarks(loans: Loan[], month: string, today: string, width: number, gap: number): Mark[] {
  const all = new Map<string, boolean>();
  const add = (date: string, paid: boolean) => all.set(date, paid && (all.get(date) ?? true));
  for (const l of loans) {
    l.paid.filter((p) => p.month === month).forEach((p) => add(p.due, true));
    for (let n = 0; n < paymentsDue(l, month); n++) add(nthDue(l, n), false);
  }
  const dates = [...all.keys()].sort();
  const room = Math.min(gap, width / Math.max(1, dates.length - 1));
  const x = dates.map((d) => dayX(d, month, width));
  for (let i = 1; i < x.length; i++) x[i] = Math.max(x[i], x[i - 1] + room);
  for (let i = x.length - 1; i >= 0; i--) x[i] = Math.min(x[i], width - (x.length - 1 - i) * room);
  return dates.map((date, i) => ({ date, x: x[i], paid: all.get(date)!, late: !all.get(date) && date < today }));
}
/** Where a day sits on that line. Anything before the month sits at its start. */
export const dayX = (date: string, month: string, width: number) =>
  monthOf(date) < month ? 0 : ((dayOf(date) - 1) / (dayOf(dueOn(month, 31)) - 1)) * width;

// ---------- reminders ----------

export const REMIND_HOUR = 9;
export type Reminder = { id: string; at: Date; title: string; body: string };

/** The ids of one payment's two reminders. Fixed, so a reminder can be replaced or cleared later. */
export const reminderIds = (loanId: string, due: string) => ({ soon: `loan-${loanId}-${due}-soon`, due: `loan-${loanId}-${due}-due` });

/** 3 days before and on the day, for the next 3 payments of each loan. Times already gone are left out. */
export function planReminders(d: Data, now: Date): Reminder[] {
  const list: Reminder[] = [];
  if (d.settings?.remind === 0) return list;
  for (const loan of d.loans) {
    const name = d.lines.find((l) => l.id === loan.line_id)?.name ?? 'Loan';
    for (let n = 0; n < Math.min(3, loan.payments_left); n++) {
      const due = nthDue(loan, n);
      const [y, m, day] = parts(due);
      const body = `₱${peso(loan.amount)} on ${longDate(due, dateOf(now))}`;
      const soon = new Date(y, m - 1, day - 3, REMIND_HOUR);
      const onDay = new Date(y, m - 1, day, REMIND_HOUR);
      const ids = reminderIds(loan.id, due);
      if (soon > now) list.push({ id: ids.soon, at: soon, title: `${name} is due in 3 days`, body });
      if (onDay > now) list.push({ id: ids.due, at: onDay, title: `${name} is due today`, body });
    }
  }
  return list;
}

// ---------- typing an amount ----------

/**
 * What is being typed into one line. Each part is one payment, so "500 + 300" is two.
 * `fresh` means the part at `at` is highlighted: the next digit replaces it, like typing over a cell.
 */
export type Typing = { line: string; was: number[]; parts: string[]; at: number; fresh: boolean };

/** The line id used while fixing the money she started with */
export const START = 'start';

export const startTyping = (line: string, was: number[]): Typing => ({
  line,
  was,
  parts: was.length ? was.map(asTyped) : [''],
  at: Math.max(0, was.length - 1),
  fresh: was.length > 0,
});

export const amountsOf = (t: Typing) => t.parts.map(centavos).filter((c) => c > 0);

export function pickPart(t: Typing, index: number): Typing {
  const kept = t.parts.filter((p, i) => p !== '' || i === index);
  return { ...t, parts: kept, at: kept.indexOf(t.parts[index]), fresh: true };
}

export function pressKey(t: Typing, key: string): Typing {
  const list = [...t.parts];
  let p = list[t.at];

  if (key === '+') {
    if (t.line === START || list.some((x) => centavos(x) === 0)) return t;
    return { ...t, parts: [...list, ''], at: list.length, fresh: false };
  }
  if (key === 'erase') {
    if (!t.fresh && p === '' && list.length > 1) {
      list.splice(t.at, 1);
      return { ...t, parts: list, at: Math.max(0, t.at - 1), fresh: false };
    }
    p = t.fresh ? '' : p.slice(0, -1);
  } else {
    if (t.fresh) p = '';
    if (key === '.') {
      if (!p.includes('.')) p = `${p || '0'}.`;
    } else {
      for (const digit of key) {
        const [whole, dec] = p.split('.');
        const room = dec === undefined ? whole.length < 7 : dec.length < 2;
        if (room) p = (p === '0' ? '' : p) + digit;
      }
    }
  }
  list[t.at] = p;
  return { ...t, parts: list, fresh: false };
}
