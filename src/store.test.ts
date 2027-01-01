// Runs the real SQL on Node's built-in SQLite, in memory.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { endBalance, entriesIn, isRepeating, lineTotal, linesIn, noteIn, sheet, startBalance, withRepeats } from './logic.ts';
import type { Data, Loan } from './logic.ts';
import { DAMAGED, NOT_OURS, TOO_NEW, printOf, readBackup, writeBackup } from './backupFile.ts';
import type { Backup } from './backupFile.ts';
import { createStore, HER_LINES } from './store.ts';
import type { Db } from './store.ts';

function openDb() {
  const raw = new DatabaseSync(':memory:');
  const db: Db = {
    execSync: (sql) => raw.exec(sql),
    runSync: (sql, params) => raw.prepare(sql).run(...params),
    getAllSync: <T,>(sql: string, params: (string | number | null)[]) =>
      raw.prepare(sql).all(...params).map((r) => ({ ...r })) as T[],
    withTransactionSync(task) {
      raw.exec('BEGIN');
      try {
        task();
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return db;
}

/** Setup done, 5,000 to start with, and two loans: Gloan with 5 payments left, Lazpaylater with 1. */
function fresh() {
  const db = openDb();
  const store = createStore(db, randomUUID);
  store.finishSetup('Mayline', '2027-01', 0);
  store.setStartingBalance(500000);
  const g = store.saveLoan({ name: 'Gloan', amount: 120000, due_day: 15, next_due: '2027-01-15', payments_left: 5 });
  const l = store.saveLoan({ name: 'Lazpaylater', amount: 85000, due_day: 31, next_due: '2027-01-31', payments_left: 1 });
  const id = (name: string) => store.load().lines.find((x) => x.name === name)!.id;
  const loan = (x: string) => store.load().loans.find((y) => y.id === x)!;
  return { db, store, id, g, l, loan };
}
const names = (store: ReturnType<typeof fresh>['store'], type = 'expense') => store.load().lines.filter((x) => x.type === type && !x.hidden).map((x) => x.name);

test('a new phone has no settings, so setup shows', () => {
  assert.equal(createStore(openDb(), randomUUID).load().settings, null);
});

test('setup saves her lines in the order of her sheet', () => {
  const { store } = fresh();
  assert.deepEqual(store.load().lines.map((l) => l.name), HER_LINES.map((l) => l.name));
});

test('opening the app again keeps the data', () => {
  const { db, store, id } = fresh();
  store.saveAmounts(id('Job'), '2027-01', [2000000]);
  assert.equal(endBalance(createStore(db, randomUUID).load(), '2027-01'), 2500000);
});

test('the plan’s January, then a change that February follows', () => {
  const { store, id } = fresh();
  store.saveAmounts(id('Job'), '2027-01', [2000000]);
  store.saveAmounts(id('Family Expense'), '2027-01', [400000]);
  store.saveAmounts(id('Office Expense'), '2027-01', [500000]);
  store.saveAmounts(id('Internet'), '2027-01', [150000]);
  store.saveAmounts(id('Beep Load'), '2027-01', [50000, 30000]);
  assert.equal(endBalance(store.load(), '2027-01'), 1370000);
  assert.equal(startBalance(store.load(), '2027-02'), 1370000);
  store.saveAmounts(id('Family Expense'), '2027-01', [450000]);
  assert.equal(startBalance(store.load(), '2027-02'), 1320000);
  store.setStartingBalance(600000);
  assert.equal(startBalance(store.load(), '2027-02'), 1420000);
});

test('editing one payment leaves the others alone', () => {
  const { store, id } = fresh();
  const beep = id('Beep Load');
  store.saveAmounts(beep, '2027-01', [50000, 30000]);
  const [a, b] = entriesIn(store.load(), beep, '2027-01');
  store.saveAmounts(beep, '2027-01', [50000, 25000, 10000]);
  const after = entriesIn(store.load(), beep, '2027-01');
  assert.deepEqual(after.map((e) => e.amount), [50000, 25000, 10000]);
  assert.deepEqual([after[0].id, after[1].id], [a.id, b.id]);
  store.saveAmounts(beep, '2027-01', []);
  assert.equal(store.load().entries.length, 0);
});

test('setup: the salary is the first amount in Job, and nothing else is filled in', () => {
  const store = createStore(openDb(), randomUUID);
  store.finishSetup('Mayline', '2027-01', 2000000);
  const d = store.load();
  assert.deepEqual(d.settings, { name: 'Mayline', starting_balance: 0, first_month: '2027-01', view: 'side', remind: 1, qr_view: 'wallet' });
  assert.deepEqual(d.repeats, [{ line_id: d.lines[0].id, month: '2027-02', amounts: [2000000] }]);
  assert.equal(lineTotal(d, d.lines.find((l) => l.name === 'Job')!.id, '2027-01'), 2000000);
  assert.deepEqual([d.entries.length, d.loans.length, endBalance(d, '2027-02')], [1, 0, 2000000]);
});

test('updating from 1.0.0 keeps everything typed there', () => {
  const db = openDb();
  db.execSync(`
    CREATE TABLE settings (id INTEGER PRIMARY KEY CHECK (id = 1), name TEXT NOT NULL, starting_balance INTEGER NOT NULL DEFAULT 0, first_month TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE lines (id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL CHECK (type IN ('income', 'expense')), position INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL);
    CREATE TABLE entries (id TEXT PRIMARY KEY, line_id TEXT NOT NULL REFERENCES lines(id), month TEXT NOT NULL, amount INTEGER NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE notes (line_id TEXT NOT NULL REFERENCES lines(id), month TEXT NOT NULL, text TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (line_id, month));
    CREATE TABLE loans (id TEXT PRIMARY KEY, line_id TEXT NOT NULL REFERENCES lines(id), amount INTEGER NOT NULL, due_day INTEGER NOT NULL, next_due TEXT NOT NULL, payments_left INTEGER NOT NULL, updated_at TEXT NOT NULL);
    INSERT INTO settings VALUES (1, 'Mayline', 500000, '2027-01', '');
    INSERT INTO lines VALUES ('job', 'Job', 'income', 0, 0, ''), ('gloan', 'Gloan', 'expense', 1, 0, '');
    INSERT INTO entries VALUES ('e', 'job', '2027-01', 2000000, '');
    INSERT INTO notes VALUES ('job', '2027-01', 'late pay', '');
    INSERT INTO loans VALUES ('g', 'gloan', 120000, 15, '2027-02-15', 4, '');
    PRAGMA user_version = 1;`);
  const store = createStore(db, randomUUID);
  const d = store.load();
  assert.deepEqual(d.settings, { name: 'Mayline', starting_balance: 500000, first_month: '2027-01', view: 'side', remind: 1, qr_view: 'wallet' });
  assert.deepEqual([endBalance(d, '2027-01'), noteIn(d, 'job', '2027-01'), d.lines.length], [2500000, 'late pay', 2]);
  assert.deepEqual(d.loans, [{ id: 'g', line_id: 'gloan', amount: 120000, due_day: 15, next_due: '2027-02-15', payments_left: 4, paid: [] }]);
  assert.deepEqual(createStore(db, randomUUID).load(), d); // and the upgrade runs only once
});

// ---------- amounts that repeat every month ----------

/** Job in January to June, as the sheet shows it. */
function job(amounts: number[] = [2500000]) {
  const f = fresh();
  const line = f.id('Job');
  const seen = (count = 6) => sheet(withRepeats(f.store.load(), '2027-12'), count, '2027-01-01').map((m) => m.cells[line].amount / 100);
  f.store.saveAmounts(line, '2027-01', amounts);
  f.store.repeat(line, '2027-01', amounts);
  return { ...f, line, seen };
}

test('repeat: 25,000 every month, 22,000 in February and 18,000 in April only change those two', () => {
  const { store, line, seen } = job();
  assert.deepEqual(seen(), [25000, 25000, 25000, 25000, 25000, 25000]);
  store.saveAmounts(line, '2027-02', [2200000]);
  store.saveAmounts(line, '2027-04', [1800000]);
  assert.deepEqual(seen(), [25000, 22000, 25000, 18000, 25000, 25000]);
  // changing the month it started in leaves the others alone too
  store.saveAmounts(line, '2027-01', [2000000]);
  assert.deepEqual(seen(), [20000, 22000, 25000, 18000, 25000, 25000]);
});

test('repeat: a raise goes on from its month, and earlier months stay as they were', () => {
  const { store, line, seen } = job();
  store.saveAmounts(line, '2027-04', [3000000]);
  store.repeat(line, '2027-04', [3000000]);
  assert.deepEqual(seen(), [25000, 25000, 25000, 30000, 30000, 30000]);
});

test('repeat: switching it off keeps that month and empties the ones after it', () => {
  const { store, line, seen } = job();
  store.saveAmounts(line, '2027-05', [2200000]);
  store.stopRepeat(line, '2027-03');
  assert.deepEqual(seen(), [25000, 25000, 25000, 0, 22000, 0]);
  store.repeat(line, '2027-03', [2500000]);
  assert.deepEqual(seen(), [25000, 25000, 25000, 25000, 22000, 25000]);
});

test('repeat: a month she empties stays empty, and can be filled again', () => {
  const { db, store, line, seen } = job();
  store.saveAmounts(line, '2027-03', []);
  assert.deepEqual(seen(), [25000, 25000, 0, 25000, 25000, 25000]);
  const d = withRepeats(createStore(db, randomUUID).load(), '2027-12');
  assert.deepEqual(entriesIn(d, line, '2027-03'), []);
  store.saveAmounts(line, '2027-03', [1900000]);
  assert.deepEqual(seen(), [25000, 25000, 19000, 25000, 25000, 25000]);
  store.saveAmounts(line, '2027-03', [2500000]); // the same as what repeats: back to following it
  store.repeat(line, '2027-01', [2600000]);
  assert.deepEqual(seen(), [25000, 26000, 26000, 26000, 26000, 26000]);
});

test('repeat: 500 + 300 stays two payments, balances count it, and the button knows when it is on', () => {
  const { store, line } = job([50000, 30000]);
  const d = withRepeats(store.load(), '2027-12');
  assert.deepEqual(entriesIn(d, line, '2027-02').map((e) => e.amount), [50000, 30000]);
  const months = sheet(d, 3, '2027-01-01');
  assert.deepEqual(months.map((m) => m.end), [580000, 660000, 740000]);
  assert.equal(endBalance(d, '2027-03'), 740000);
  assert.deepEqual([months[0].cells[line].under, months[1].cells[line].under], ['500 + 300', 'repeats']);
  assert.deepEqual([isRepeating(d, line, '2027-01', [50000, 30000]), isRepeating(d, line, '2027-02', [50000, 30000]), isRepeating(d, line, '2027-02', [80000]), isRepeating(d, line, '2027-02', [])], [true, true, false, false]);
});

test('repeat: a hidden line stops after this month', () => {
  const { store, line } = job();
  store.setHidden(line, true, '2027-02');
  const d = withRepeats(store.load(), '2027-12');
  assert.deepEqual(['2027-01', '2027-02', '2027-03'].map((m) => linesIn(d, 'income', m).some((l) => l.id === line)), [true, true, false]);
});

test('updating from 1.1.0 adds repeating without touching anything', () => {
  const { db, store, line } = job();
  db.execSync('DROP TABLE repeats; DROP TABLE qrs; DROP TABLE backup; ALTER TABLE settings DROP COLUMN qr_view; PRAGMA user_version = 2;');
  const d = createStore(db, randomUUID).load();
  assert.deepEqual([d.repeats, entriesIn(d, line, '2027-01').map((e) => e.amount), d.loans.length], [[], [2500000], 2]);
  createStore(db, randomUUID).repeat(line, '2027-01', [2500000]);
  assert.equal(store.load().repeats.length, 1);
});

test('the sheet layout and the reminders switch are remembered', () => {
  const { db, store } = fresh();
  store.setView('long');
  store.setRemind(false);
  const s = createStore(db, randomUUID).load().settings!;
  assert.deepEqual([s.view, s.remind], ['long', 0]);
});

test('a loan can have any name: SLOAN becomes a line above Miscellaneous', () => {
  const { store, id, loan } = fresh();
  const s = store.saveLoan({ name: ' SLOAN ', amount: 150000, due_day: 20, next_due: '2027-01-20', payments_left: 8 });
  assert.deepEqual(names(store).slice(-3), ['Lazpaylater', 'SLOAN', 'Miscellaneous']);
  assert.equal(loan(s).line_id, id('SLOAN'));
  const positions = store.load().lines.map((x) => x.position);
  assert.equal(new Set(positions).size, positions.length);
});

test('a loan named like one of her lines uses that line, whatever the capitals', () => {
  const { store, id, loan } = fresh();
  const f = store.saveLoan({ name: 'fastcash', amount: 200000, due_day: 5, next_due: '2027-01-05', payments_left: 1 });
  assert.equal(loan(f).line_id, id('FastCash'));
  assert.equal(names(store).length, 9);
  store.setHidden(id('Internet'), true, '2027-01');
  store.saveLoan({ name: 'Internet', amount: 100, due_day: 1, next_due: '2027-02-01', payments_left: 1 });
  assert.ok(names(store).includes('Internet'));
});

test('renaming a loan renames its line, and its old amounts come along', () => {
  const { store, id, g, loan } = fresh();
  store.pay(g, '2027-01');
  const old = loan(g);
  store.saveLoan({ name: 'GLoan 2', amount: 130000, due_day: 20, next_due: '2027-02-20', payments_left: 4 }, old);
  assert.equal(lineTotal(store.load(), id('GLoan 2'), '2027-01'), 120000);
  assert.deepEqual([loan(g).amount, loan(g).paid.length, names(store).length], [130000, 1, 9]);
});

test('Paid adds the amount and moves the loan on, and taking it back reverses exactly that', () => {
  const { store, id, g, loan } = fresh();
  const before = store.load();
  store.pay(g, '2027-01');
  assert.equal(lineTotal(store.load(), id('Gloan'), '2027-01'), 120000);
  assert.deepEqual([loan(g).payments_left, loan(g).next_due, loan(g).paid[0].due, loan(g).paid[0].month], [4, '2027-02-15', '2027-01-15', '2027-01']);
  store.unpay(g);
  assert.deepEqual(store.load(), before);
  store.unpay(g); // nothing left to take back
  assert.deepEqual(store.load(), before);
});

test('taking a payment back leaves amounts typed by hand alone', () => {
  const { store, id, g } = fresh();
  store.saveAmounts(id('Gloan'), '2027-01', [5000]);
  store.pay(g, '2027-01');
  store.unpay(g);
  assert.deepEqual(entriesIn(store.load(), id('Gloan'), '2027-01').map((e) => e.amount), [5000]);
});

test('a finished loan cannot be paid again', () => {
  const { store, l, loan } = fresh();
  assert.ok(store.pay(l, '2027-01'));
  assert.equal(store.pay(l, '2027-01'), null);
  assert.equal(store.load().entries.length, 1);
  assert.equal(loan(l).payments_left, 0);
});

test('if one part of Paid fails, nothing is saved', () => {
  const { db, store, g } = fresh();
  const before = store.load();
  const run = db.runSync;
  db.runSync = (sql, params) => {
    if (sql.startsWith('UPDATE loans')) throw new Error('disk full');
    return run(sql, params);
  };
  assert.throws(() => store.pay(g, '2027-01'), /disk full/);
  db.runSync = run;
  assert.deepEqual(store.load(), before);
});

test('removing a loan keeps what was already paid, and Undo brings it all back', () => {
  const { store, id, g, loan } = fresh();
  store.pay(g, '2027-01');
  const old: Loan = loan(g);
  store.removeLoan(old);
  assert.equal(store.load().loans.length, 1);
  assert.equal(lineTotal(store.load(), id('Gloan'), '2027-01'), 120000);
  assert.ok(names(store).includes('Gloan'));
  store.restoreLoan(old);
  assert.deepEqual(loan(g), old);
});

test('a loan added by mistake takes its empty line with it', () => {
  const { store, loan } = fresh();
  const before = names(store);
  const s = store.saveLoan({ name: 'SLOAN', amount: 150000, due_day: 20, next_due: '2027-01-20', payments_left: 8 });
  const old = loan(s);
  store.removeLoan(old);
  assert.deepEqual(names(store), before);
  store.restoreLoan(old);
  assert.ok(names(store).includes('SLOAN'));
  // her own lines stay even when empty
  store.removeLoan(store.load().loans.find((x) => x.amount === 85000)!);
  assert.ok(names(store).includes('Lazpaylater'));
});

test('lines: add, rename, move, hide', () => {
  const { store, id } = fresh();
  store.addLine('Bonus', 'income');
  store.renameLine(id('Beep Load'), 'Beep card');
  const l = store.load().lines;
  store.swapLines(l.find((x) => x.name === 'Family Expense')!, l.find((x) => x.name === 'Office Expense')!);
  store.setHidden(id('Internet'), true, '2027-01');
  const after = store.load().lines;
  assert.deepEqual(after.filter((x) => x.type === 'expense').slice(0, 4).map((x) => x.name), ['Office Expense', 'Family Expense', 'Internet', 'Beep card']);
  assert.equal(after.at(-1)!.name, 'Bonus');
  assert.equal(after.find((x) => x.name === 'Internet')!.hidden, 1);
});

test('notes: one per line per month, and clearing one removes it', () => {
  const { store, id } = fresh();
  store.saveNote(id('Job'), '2027-01', ' with allowance ');
  store.saveNote(id('Job'), '2027-01', 'late pay');
  assert.equal(noteIn(store.load(), id('Job'), '2027-01'), 'late pay');
  assert.equal(noteIn(store.load(), id('Job'), '2027-02'), '');
  store.saveNote(id('Job'), '2027-01', '  ');
  assert.equal(store.load().notes.length, 0);
});

test('the database refuses an amount on a line that does not exist', () => {
  const { store } = fresh();
  assert.throws(() => store.saveAmounts('nope', '2027-01', [100]), /FOREIGN KEY/);
});

test('QR Bank: add, rename, a new picture, remove and put back', () => {
  const { store } = fresh();
  const a = store.saveQr('Landbank', 'a.png');
  const b = store.saveQr('GCash', 'b.png');
  store.saveQr('MariBank', 'c.png', store.load().qrs[0]);
  assert.deepEqual(store.load().qrs.map((q) => [q.id, q.name, q.picture]), [[a, 'MariBank', 'c.png'], [b, 'GCash', 'b.png']]);
  const [gone] = store.load().qrs;
  store.removeQr(a);
  store.saveQr('Maya', 'd.png');
  store.putQrBack(gone);
  assert.deepEqual(store.load().qrs.map((q) => q.name), ['MariBank', 'GCash', 'Maya']);
  store.useQr(b);
  assert.ok(store.load().qrs[1].used! > store.load().qrs[0].used!);
});

/** Everything the app can hold, so a backup that forgets something is noticed. */
function full() {
  const f = fresh();
  const { store, id, g } = f;
  store.saveAmounts(id('Job'), '2027-01', [2000000]);
  store.repeat(id('Job'), '2027-01', [2000000]);
  store.stopRepeat(id('Job'), '2027-05');
  store.saveAmounts(id('Beep Load'), '2027-01', [50000, 30000]);
  store.saveNote(id('Beep Load'), '2027-01', 'two “loads” ₱');
  store.setHidden(id('Mobile Load'), true, '2027-01');
  store.pay(g, '2027-01');
  store.setView('long');
  store.setRemind(false);
  store.setQrView('swipe');
  store.saveQr('Landbank', 'a.png');
  return f;
}
const noPictures = (d: Data) => ({ ...d, qrs: d.qrs.map(({ id, name, position }) => ({ id, name, position })) });

test('a backup brings everything back on another phone, except the QR pictures', () => {
  const { store } = full();
  const before = store.load();
  const read = readBackup(writeBackup(before, 12, '2027-01-15T01:41:00.000Z')) as Backup;
  assert.equal(read.number, 12);
  const other = createStore(openDb(), randomUUID);
  other.restore(read.data);
  assert.deepEqual(noPictures(other.load()), noPictures(before));
  assert.equal(other.load().qrs[0].picture, null);
  assert.equal(endBalance(withRepeats(other.load(), '2027-06'), '2027-06'), endBalance(withRepeats(before, '2027-06'), '2027-06'));
  assert.equal(printOf(other.load()), printOf(before)); // so it isn't taken for a change
  other.unpay(other.load().loans[0].id); // a payment can still be taken back
});

test('a backup put back on the same phone replaces what is there and keeps the QR pictures', () => {
  const { store, id } = full();
  const before = store.load();
  const file = writeBackup(before, 3, '2027-01-15T01:41:00.000Z');
  store.saveAmounts(id('Job'), '2027-01', [100]);
  store.addLine('Bonus', 'income');
  store.saveQr('GCash', 'b.png');
  store.removeLoan(store.load().loans[0]);
  assert.notEqual(printOf(store.load()), printOf(before));
  store.restore((readBackup(file) as Backup).data);
  assert.deepEqual(store.load(), before);
});

test('a broken backup changes nothing', () => {
  const { store } = full();
  const before = store.load();
  const file = writeBackup(before, 3, '2027-01-15T01:41:00.000Z');
  const broken = (change: (d: any) => void) => {
    const b = JSON.parse(file);
    change(b);
    return readBackup(JSON.stringify(b));
  };
  assert.equal(readBackup(''), NOT_OURS);
  assert.equal(readBackup('null'), NOT_OURS);
  assert.equal(readBackup('{"app":"Other"}'), NOT_OURS);
  assert.equal(readBackup(file.slice(0, 900)), DAMAGED);
  assert.equal(broken((b) => { b.format = 2; }), TOO_NEW);
  assert.equal(broken((b) => { b.data.settings = null; }), DAMAGED);
  assert.equal(broken((b) => { b.data.entries[0].amount = '5'; }), DAMAGED);
  assert.equal(broken((b) => { b.data.entries[0].month = 'January'; }), DAMAGED);
  assert.equal(broken((b) => { b.data.loans[0].next_due = '2027-13-01'; }), DAMAGED);
  assert.equal(broken((b) => { delete b.data.qrs; }), DAMAGED);
  // it looks right, but an amount belongs to a line that isn't there
  const odd = broken((b) => { b.data.entries[0].line_id = 'nope'; }) as Backup;
  assert.throws(() => store.restore(odd.data), /FOREIGN KEY/);
  assert.deepEqual(store.load(), before);
});

test('the number of the last backup is kept', () => {
  const { db, store } = fresh();
  assert.equal(store.made(), null);
  store.setMade({ number: 1, day: '2027-01-01', saved: 'x', print: 'a', auto: 1 });
  store.setMade({ number: 2, day: '2027-01-02', saved: 'y', print: 'b', auto: 0 });
  assert.deepEqual(createStore(db, randomUUID).made(), { number: 2, day: '2027-01-02', saved: 'y', print: 'b', auto: 0 });
});
