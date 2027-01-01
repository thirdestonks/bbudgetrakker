import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addMonths, afterPaid, amountsOf, asTyped, beforePaid, centavos, currentMonth, dateOf, daysBetween, dueOn, endBalance,
  finishedBefore, firstDue, linesIn, loanCard, loanCards, longDate, monthMarks, paymentsDue, peso, pickPart, planReminders,
  pressKey, sheet, startBalance, startTyping, stillToPay, when, withCommas,
} from './logic.ts';
import type { Data, Loan, Typing } from './logic.ts';

const loan = (x: Partial<Loan> = {}): Loan => ({
  id: 'g', line_id: 'gloan', amount: 120000, due_day: 15, next_due: '2027-01-15', payments_left: 5, paid: [], ...x,
});
const line = (id: string, type: 'income' | 'expense', hidden = 0) => ({ id, name: id, type, position: 0, hidden });
const data = (x: Partial<Data> = {}): Data => ({
  settings: { name: 'Mayline', starting_balance: 500000, first_month: '2027-01', view: 'side', remind: 1, qr_view: 'wallet' },
  lines: [line('job', 'income'), line('family', 'expense'), line('gloan', 'expense')],
  entries: [], notes: [], loans: [], repeats: [], qrs: [], ...x,
});
let n = 0;
const entry = (line_id: string, month: string, amount: number) => ({ id: String(n++), line_id, month, amount });
const type = (t: Typing, keys: string) => [...keys].reduce((s, k) => pressKey(s, k === '<' ? 'erase' : k), t);

test('money is read and written without floats', () => {
  assert.equal(centavos('850'), 85000);
  assert.equal(centavos('1,234.5'), 123450);
  assert.equal(centavos('₱ 0.07'), 7);
  assert.equal(centavos('19.999'), 1999);
  assert.equal(centavos(''), 0);
  assert.equal(centavos('.'), 0);
  assert.equal(peso(123456789), '1,234,567.89');
  assert.equal(peso(5), '0.05');
  assert.equal(peso(-120000), '-1,200.00');
  assert.equal(asTyped(15050), '150.50');
  assert.equal(asTyped(150000), '1500');
  assert.equal(withCommas('1234567.8'), '1,234,567.8');
  for (let c = 0; c < 200_000; c += 37) assert.equal(centavos(peso(c)), c);
});

test('dates use the local day', () => {
  const now = new Date(2027, 0, 15, 20, 0);
  assert.equal(when(new Date(2027, 0, 15, 0, 5).toISOString(), now), 'today, 12:05 AM');
  assert.equal(when(new Date(2027, 0, 14, 12, 30).toISOString(), now), '14 January, 12:30 PM');
  assert.equal(when(new Date(2026, 11, 31, 23, 59).toISOString(), now), '31 December 2026, 11:59 PM');
  assert.equal(dateOf(new Date(2027, 0, 1, 0, 5)), '2027-01-01');
  assert.equal(dateOf(new Date(2027, 11, 31, 23, 59)), '2027-12-31');
  assert.equal(addMonths('2027-12', 1), '2028-01');
  assert.equal(addMonths('2027-01', -1), '2026-12');
  assert.equal(addMonths('2027-06', 18), '2028-12');
  assert.equal(daysBetween('2027-02-28', '2027-03-01'), 1);
  assert.equal(longDate('2027-01-05', '2027-01-01'), '5 January');
  assert.equal(longDate('2028-01-05', '2027-01-01'), '5 January 2028');
});

test('plan: January ends at 13,700 and February starts there', () => {
  const d = data({
    entries: [entry('job', '2027-01', 2000000), ...[400000, 500000, 150000, 80000].map((a) => entry('family', '2027-01', a))],
  });
  assert.equal(endBalance(d, '2027-01'), 1370000);
  assert.equal(startBalance(d, '2027-02'), 1370000);
  assert.equal(startBalance(d, '2027-01'), 500000);
  assert.equal(startBalance(d, '2028-01'), 1370000);
  d.entries[1].amount = 450000;
  assert.equal(startBalance(d, '2027-02'), 1320000);
});

test('plan: a loan due on the 31st goes January 31, February 28, March 31', () => {
  const jan = loan({ due_day: 31, next_due: '2027-01-31', payments_left: 4 });
  const feb = afterPaid(jan);
  const mar = afterPaid(feb);
  assert.deepEqual([feb.next_due, mar.next_due, afterPaid(mar).next_due], ['2027-02-28', '2027-03-31', '2027-04-30']);
  assert.equal(mar.payments_left, 2);
  assert.equal(dueOn('2028-02', 31), '2028-02-29');
});

test('a new loan starts this month unless the day has passed', () => {
  assert.equal(firstDue(15, '2027-01-01'), '2027-01-15');
  assert.equal(firstDue(15, '2027-01-15'), '2027-01-15');
  assert.equal(firstDue(15, '2027-01-16'), '2027-02-15');
  assert.equal(firstDue(31, '2027-02-28'), '2027-02-28');
  assert.equal(firstDue(5, '2027-12-20'), '2028-01-05');
});

test('still to pay counts past due payments but never more than are left', () => {
  assert.equal(paymentsDue(loan(), '2027-01'), 1);
  assert.equal(paymentsDue(loan(), '2027-03'), 3);
  assert.equal(paymentsDue(loan({ payments_left: 1 }), '2027-03'), 1);
  assert.equal(paymentsDue(loan({ next_due: '2027-02-15' }), '2027-01'), 0);
  assert.equal(stillToPay([loan(), loan({ amount: 85000 })], '2027-01'), 205000);
});

test('the sheet: every month in one go, and the same balances as one by one', () => {
  const d = data({
    entries: [entry('job', '2027-01', 2000000), entry('family', '2027-01', 50000), entry('family', '2027-01', 30000), entry('family', '2027-03', 12345)],
    notes: [{ line_id: 'family', month: '2027-01', text: 'groceries' }],
    loans: [loan({ payments_left: 2 })],
  });
  const all = sheet(d, 14, '2027-01-20');
  for (const m of all) {
    assert.equal(m.begin, startBalance(d, m.month));
    assert.equal(m.end, endBalance(d, m.month));
  }
  assert.deepEqual([all[0].income, all[0].spent, all[13].month], [2000000, 80000, '2028-02']);
  assert.deepEqual(all[0].cells.family, { amount: 80000, under: '500 + 300, groceries', tone: '' });
  // a due date shows only while its payment is open
  assert.deepEqual([0, 1, 2].map((i) => all[i].cells.gloan.under), ['late, 15 Jan', 'due 15 Feb', '']);
  assert.deepEqual([0, 1, 2].map((i) => all[i].cells.gloan.tone), ['late', 'due', '']);
});

test('paying and taking it back lands on the same loan, also after the due day changed', () => {
  const l = loan();
  assert.deepEqual(beforePaid(afterPaid(l, '2027-01', 'e')), l);
  assert.equal(beforePaid({ ...afterPaid(l), due_day: 20 }).next_due, '2027-01-20');
});

test('a loan card says what to pay, when, and how far along it is', () => {
  const see = (l: Loan, today = '2027-01-01') => { const c = loanCard(l, today.slice(0, 7), today); return [c.state, c.late, c.when, c.rest, c.next]; };
  const l = loan();
  assert.deepEqual(see(l), ['due', false, 'Due 15 January, in 14 days', '₱6,000.00 left, done in May', 0]);
  assert.deepEqual(see(l, '2027-01-14')[2], 'Due 15 January, tomorrow');
  assert.deepEqual(see(l, '2027-01-15')[2], 'Due today');
  assert.deepEqual(see(l, '2027-01-16').slice(0, 3), ['due', true, 'Past due since 15 January']);
  assert.deepEqual(see(l, '2027-02-03')[2], 'Past due since 15 January. 2 payments to pay');
  const paid = afterPaid(l, '2027-01', 'e');
  assert.deepEqual(see(paid), ['paid', false, 'Paid. Next is 15 February', '₱4,800.00 left, done in May', 1]);
  assert.deepEqual(see(paid, '2027-02-01')[0], 'due');
  assert.deepEqual(see(loan({ next_due: '2027-02-05' })).slice(0, 3), ['later', false, 'Due 5 February, in 35 days']);
  const last = loan({ payments_left: 1 });
  assert.equal(see(last)[3], 'This is the last one');
  assert.deepEqual(see(afterPaid(last, '2027-01', 'e')), ['done', false, 'All paid. One less loan!', '1 of 1 paid', -1]);
  assert.equal(see(loan({ payments_left: 24 }))[3], '₱28,800.00 left, done in December 2028');
});

test('a card shows two rows of boxes that stay put while she pays', () => {
  let l = loan({ payments_left: 24 });
  let c = loanCard(l, '2027-01', '2027-01-01');
  assert.deepEqual([c.boxes.length, c.boxes[0].date, c.boxes[10].more, c.boxes[11].more], [12, '2027-01-15', 0, 13]);
  for (const m of ['2027-01', '2027-02', '2027-03', '2027-04', '2027-05']) l = afterPaid(l, m);
  c = loanCard(l, '2027-06', '2027-06-01');
  assert.deepEqual([c.boxes[0].index, c.next], [0, 5]);
  l = afterPaid(l, '2027-06'); // the end of the first row: still the same boxes this month
  c = loanCard(l, '2027-06', '2027-06-20');
  assert.deepEqual([c.boxes[0].index, c.boxes[5].paid, c.next], [0, true, 6]);
  c = loanCard(l, '2027-07', '2027-07-01');
  assert.deepEqual([c.boxes[0].index, c.boxes[0].paid, c.next, c.boxes.at(-1)!.more], [6, false, 0, 7]);
  const done = { ...l, payments_left: 0 };
  assert.equal(loanCard(done, '2027-06', '2027-06-20').boxes.length, 6);
});

test('cards: to pay first by date, then paid ones, then finished; old finished loans leave', () => {
  const a = loan({ id: 'a', due_day: 20, next_due: '2027-02-20' }), b = loan({ id: 'b', due_day: 31, next_due: '2027-01-31' });
  const c = afterPaid(loan({ id: 'c', due_day: 5, next_due: '2027-02-05' }), '2027-02'), d = afterPaid(loan({ id: 'd', payments_left: 1 }), '2027-02');
  const e = afterPaid(loan({ id: 'e', payments_left: 1 }), '2027-01');
  assert.deepEqual(loanCards([e, d, c, a, b], '2027-02', '2027-02-10').map((x) => x.loan.id), ['b', 'a', 'c', 'd']);
  assert.deepEqual([e, d].map((l) => finishedBefore(l, '2027-02')), [true, false]);
});

test('the month line: one mark per date, late and paid ones told apart, never on top of each other', () => {
  const l = [loan({ due_day: 5, next_due: '2027-01-05' }), afterPaid(loan(), '2027-01'), loan({ next_due: '2027-01-15' }), loan({ due_day: 31, next_due: '2027-01-31' })];
  const marks = monthMarks(l, '2027-01', '2027-01-10', 300, 31);
  assert.deepEqual(marks.map((m) => [m.date, m.x, m.paid, m.late]), [['2027-01-05', 40, false, true], ['2027-01-15', 140, false, false], ['2027-01-31', 300, false, false]]);
  assert.equal(monthMarks([l[1]], '2027-01', '2027-01-10', 300, 31)[0].paid, true);
  const close = monthMarks([28, 29, 30, 31].map((d) => loan({ due_day: d, next_due: `2027-01-${d}` })), '2027-01', '2027-01-01', 300, 31).map((m) => m.x);
  assert.deepEqual(close, [207, 238, 269, 300]);
  // a payment still open from last month sits at the start of this one
  assert.deepEqual(monthMarks([loan({ due_day: 31, next_due: '2027-01-31' })], '2027-02', '2027-02-03', 300, 31).map((m) => [m.date, m.x, m.late]), [['2027-01-31', 0, true], ['2027-02-28', 300, false]]);
});

test('a hidden line still shows where it has an amount', () => {
  const d = data({ lines: [line('job', 'income'), line('gloan', 'expense', 1)], entries: [entry('gloan', '2027-01', 100)] });
  assert.equal(linesIn(d, 'expense', '2027-01').length, 1);
  assert.equal(linesIn(d, 'expense', '2027-02').length, 0);
});

test('a phone clock set before the first month does not hide amounts', () => {
  assert.equal(currentMonth(data(), '2026-11-03'), '2027-01');
  assert.equal(currentMonth(data(), '2027-04-03'), '2027-04');
});

test('reminders: 3 days before and on the day at 9 AM, next 3 payments, stable ids', () => {
  const d = data({ loans: [loan()] });
  const list = planReminders(d, new Date(2027, 0, 1, 13));
  assert.equal(list.length, 6);
  assert.deepEqual(list[0], { id: 'loan-g-2027-01-15-soon', at: new Date(2027, 0, 12, 9), title: 'gloan is due in 3 days', body: '₱1,200.00 on 15 January' });
  assert.deepEqual(list[1], { id: 'loan-g-2027-01-15-due', at: new Date(2027, 0, 15, 9), title: 'gloan is due today', body: '₱1,200.00 on 15 January' });
  assert.deepEqual(planReminders(d, new Date(2027, 0, 1, 13)), list);
  // past times are dropped, later payments are kept
  assert.deepEqual(planReminders(d, new Date(2027, 0, 15, 10)).map((r) => r.id)[0], 'loan-g-2027-02-15-soon');
  // once paid, that reminder is gone; after the last payment there are none
  assert.ok(planReminders(data({ loans: [afterPaid(loan())] }), new Date(2027, 0, 1)).every((r) => !r.id.includes('2027-01-15')));
  assert.equal(planReminders(data({ loans: [afterPaid(loan({ payments_left: 1 }))] }), new Date(2027, 0, 1)).length, 0);
  // and none at all when she turned them off
  assert.equal(planReminders({ ...d, settings: { ...d.settings!, remind: 0 } }, new Date(2027, 0, 1)).length, 0);
});

test('typing replaces, + adds another payment, erase steps back', () => {
  const empty = startTyping('beep', []);
  assert.deepEqual(amountsOf(type(empty, '500+300')), [50000, 30000]);
  const two = startTyping('beep', [50000, 30000]);
  assert.deepEqual(amountsOf(type(two, '+200')), [50000, 30000, 20000]);
  assert.deepEqual(amountsOf(type(two, '250')), [50000, 25000]);
  assert.deepEqual(amountsOf(type(pickPart(two, 0), '450')), [45000, 30000]);
  assert.deepEqual(amountsOf(type(two, '<<')), [50000]);
  assert.deepEqual(amountsOf(type(two, '<<<<<<<<')), []);
  assert.deepEqual(type(empty, '++').parts, ['']);
  assert.deepEqual(type(empty, '100++5').parts, ['100', '5']);
});

test('typing copes with points, zeros and long numbers', () => {
  const t = startTyping('beep', []);
  assert.deepEqual(type(t, '.5').parts, ['0.5']);
  assert.deepEqual(type(t, '1.2.3456').parts, ['1.23']);
  assert.deepEqual(type(t, '007').parts, ['7']);
  assert.deepEqual(pressKey(t, '00').parts, ['0']);
  assert.deepEqual(amountsOf(type(t, '123456789')), [123456700]);
  assert.deepEqual(startTyping('start', [500000]), type(startTyping('start', [500000]), '+'));
});
