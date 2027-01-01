// Everything that reads or writes the phone's database.
// It only needs the few calls in `Db`, so the tests run the same SQL on Node's built-in SQLite.

import { addMonths, afterPaid, beforePaid, repeatIn, sameName } from './logic.ts';
import type { Data, Entry, Line, LineType, Loan, Note, Repeat, Settings } from './logic.ts';

type Value = string | number | null;
export type Db = {
  execSync(sql: string): void;
  runSync(sql: string, params: Value[]): unknown;
  getAllSync<T>(sql: string, params: Value[]): T[];
  withTransactionSync(task: () => void): void;
};

/** A loan as the form has it: with a name she typed, not a line. */
export type LoanInput = Pick<Loan, 'amount' | 'due_day' | 'next_due' | 'payments_left'> & { name: string };

/** Her lines, named and ordered exactly as in her sheet. */
export const HER_LINES: { name: string; type: LineType; loan?: boolean }[] = [
  { name: 'Job', type: 'income' },
  { name: 'Other', type: 'income' },
  { name: 'Family Expense', type: 'expense' },
  { name: 'Office Expense', type: 'expense' },
  { name: 'Internet', type: 'expense' },
  { name: 'Beep Load', type: 'expense' },
  { name: 'Mobile Load', type: 'expense' },
  { name: 'Gloan', type: 'expense', loan: true },
  { name: 'FastCash', type: 'expense', loan: true },
  { name: 'Lazpaylater', type: 'expense', loan: true },
  { name: 'Miscellaneous', type: 'expense' },
];

const TABLES = `
CREATE TABLE settings (
  id               INTEGER PRIMARY KEY CHECK (id = 1),
  name             TEXT    NOT NULL,
  starting_balance INTEGER NOT NULL DEFAULT 0,
  first_month      TEXT    NOT NULL,
  updated_at       TEXT    NOT NULL
);
CREATE TABLE lines (
  id         TEXT    PRIMARY KEY,
  name       TEXT    NOT NULL,
  type       TEXT    NOT NULL CHECK (type IN ('income', 'expense')),
  position   INTEGER NOT NULL,
  hidden     INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT    NOT NULL
);
CREATE TABLE entries (
  id         TEXT    PRIMARY KEY,
  line_id    TEXT    NOT NULL REFERENCES lines(id),
  month      TEXT    NOT NULL,
  amount     INTEGER NOT NULL,
  updated_at TEXT    NOT NULL
);
CREATE INDEX entries_month_line ON entries (month, line_id);
CREATE TABLE notes (
  line_id    TEXT NOT NULL REFERENCES lines(id),
  month      TEXT NOT NULL,
  text       TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (line_id, month)
);
CREATE TABLE loans (
  id            TEXT    PRIMARY KEY,
  line_id       TEXT    NOT NULL REFERENCES lines(id),
  amount        INTEGER NOT NULL,
  due_day       INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  next_due      TEXT    NOT NULL,
  payments_left INTEGER NOT NULL CHECK (payments_left >= 0),
  updated_at    TEXT    NOT NULL
);
PRAGMA user_version = 1;
`;

// Version 1.1.0: how she likes the sheet laid out, reminders on or off, and which payments each loan already had.
const UPGRADE_2 = `
ALTER TABLE settings ADD COLUMN view TEXT NOT NULL DEFAULT 'side';
ALTER TABLE settings ADD COLUMN remind INTEGER NOT NULL DEFAULT 1;
ALTER TABLE loans ADD COLUMN paid TEXT NOT NULL DEFAULT '[]';
PRAGMA user_version = 2;
`;

// Version 1.2.0: amounts that repeat every month. `amounts` is a list like [2500000], or NULL where it stops.
const UPGRADE_3 = `
CREATE TABLE repeats (
  line_id    TEXT NOT NULL REFERENCES lines(id),
  month      TEXT NOT NULL,
  amounts    TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (line_id, month)
);
PRAGMA user_version = 3;
`;

export function createStore(db: Db, uuid: () => string) {
  const now = () => new Date().toISOString();

  db.execSync('PRAGMA journal_mode = WAL');
  db.execSync('PRAGMA foreign_keys = ON');
  // user_version says which tables this phone already has. A later app version adds its changes
  // under the next number, so her data stays when she installs an update.
  const [{ user_version }] = db.getAllSync<{ user_version: number }>('PRAGMA user_version', []);
  if (user_version < 1) db.withTransactionSync(() => db.execSync(TABLES));
  if (user_version < 2) db.withTransactionSync(() => db.execSync(UPGRADE_2));
  if (user_version < 3) db.withTransactionSync(() => db.execSync(UPGRADE_3));

  const insertLoan = (l: Loan) =>
    db.runSync(
      'INSERT INTO loans (id, line_id, amount, due_day, next_due, payments_left, paid, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [l.id, l.line_id, l.amount, l.due_day, l.next_due, l.payments_left, JSON.stringify(l.paid), now()],
    );
  const updateLoan = (l: Loan) =>
    db.runSync(
      'UPDATE loans SET line_id = ?, amount = ?, due_day = ?, next_due = ?, payments_left = ?, paid = ?, updated_at = ? WHERE id = ?',
      [l.line_id, l.amount, l.due_day, l.next_due, l.payments_left, JSON.stringify(l.paid), now(), l.id],
    );
  const insertEntry = (id: string, lineId: string, month: string, amount: number) =>
    db.runSync('INSERT INTO entries (id, line_id, month, amount, updated_at) VALUES (?, ?, ?, ?, ?)', [
      id, lineId, month, amount, now(),
    ]);

  const readRepeats = () =>
    db
      .getAllSync<Omit<Repeat, 'amounts'> & { amounts: string | null }>('SELECT line_id, month, amounts FROM repeats ORDER BY line_id, month', [])
      .map((r): Repeat => ({ ...r, amounts: r.amounts && JSON.parse(r.amounts) }));
  /** From the month after `month` on the line gets `amounts`. Anything set for later before this no longer counts. */
  const repeatAfter = (lineId: string, month: string, amounts: number[] | null) => {
    db.runSync('DELETE FROM repeats WHERE line_id = ? AND month > ?', [lineId, month]);
    if (amounts || repeatIn(readRepeats(), lineId, month).length)
      db.runSync('INSERT INTO repeats (line_id, month, amounts, updated_at) VALUES (?, ?, ?, ?)', [lineId, addMonths(month, 1), amounts && JSON.stringify(amounts), now()]);
  };

  const readLoans = (where = '', params: Value[] = []) =>
    db
      .getAllSync<Omit<Loan, 'paid'> & { paid: string }>(
        `SELECT id, line_id, amount, due_day, next_due, payments_left, paid FROM loans ${where} ORDER BY next_due, rowid`,
        params,
      )
      .map((l): Loan => ({ ...l, paid: JSON.parse(l.paid) }));
  const readLines = () => db.getAllSync<Line>('SELECT id, name, type, position, hidden FROM lines ORDER BY position', []);
  const insertLine = (id: string, name: string, type: LineType, position: number) =>
    db.runSync('INSERT INTO lines (id, name, type, position, hidden, updated_at) VALUES (?, ?, ?, ?, 0, ?)', [id, name, type, position, now()]);
  const setHidden = (id: string, hidden: boolean) =>
    db.runSync('UPDATE lines SET hidden = ?, updated_at = ? WHERE id = ?', [hidden ? 1 : 0, now(), id]);

  /** The expense line for a loan's name: the one already called that, else the loan's own line renamed, else a new one. */
  const lineFor = (name: string, own?: string) => {
    const lines = readLines().filter((l) => l.type === 'expense');
    const same = lines.find((l) => sameName(l.name, name));
    if (same) {
      if (same.hidden) setHidden(same.id, false);
      if (same.id === own && same.name !== name) db.runSync('UPDATE lines SET name = ?, updated_at = ? WHERE id = ?', [name, now(), own]);
      return same.id;
    }
    if (own) {
      db.runSync('UPDATE lines SET name = ?, updated_at = ? WHERE id = ?', [name, now(), own]);
      return own;
    }
    // Her last line, Miscellaneous, stays last.
    const id = uuid();
    const at = lines.length ? lines[lines.length - 1].position : 0;
    db.runSync('UPDATE lines SET position = position + 1 WHERE position >= ?', [at]);
    insertLine(id, name, 'expense', at);
    return id;
  };

  return {
    load(): Data {
      return {
        settings:
          db.getAllSync<Settings>('SELECT name, starting_balance, first_month, view, remind FROM settings WHERE id = 1', [])[0] ?? null,
        lines: readLines(),
        entries: db.getAllSync<Entry>('SELECT id, line_id, month, amount FROM entries ORDER BY rowid', []),
        notes: db.getAllSync<Note>('SELECT line_id, month, text FROM notes', []),
        loans: readLoans(),
        repeats: readRepeats(),
      };
    },

    /** Her lines as in her sheet, with the salary in Job, this month and every month after it. */
    finishSetup(name: string, month: string, salary: number) {
      db.withTransactionSync(() => {
        db.runSync('INSERT INTO settings (id, name, starting_balance, first_month, updated_at) VALUES (1, ?, 0, ?, ?)', [name, month, now()]);
        HER_LINES.forEach((l, i) => {
          const id = uuid();
          insertLine(id, l.name, l.type, i);
          if (i > 0 || salary <= 0) return;
          insertEntry(uuid(), id, month, salary);
          repeatAfter(id, month, [salary]);
        });
      });
    },

    setView(view: Settings['view']) {
      db.runSync('UPDATE settings SET view = ?, updated_at = ? WHERE id = 1', [view, now()]);
    },
    setRemind(on: boolean) {
      db.runSync('UPDATE settings SET remind = ?, updated_at = ? WHERE id = 1', [on ? 1 : 0, now()]);
    },

    setStartingBalance(amount: number) {
      db.runSync('UPDATE settings SET starting_balance = ?, updated_at = ? WHERE id = 1', [amount, now()]);
    },

    /** Makes a line hold exactly these payments in a month, and only in that month. Payments that did not change are left alone. */
    saveAmounts(lineId: string, month: string, typed: number[]) {
      db.withTransactionSync(() => {
        // The same as what repeats here needs no amounts of its own. Empty where something repeats is kept as 0, or that would come back.
        const repeated = repeatIn(readRepeats(), lineId, month);
        const amounts = typed.join() === repeated.join() ? [] : typed.length ? typed : [0];
        const old = db.getAllSync<Entry>(
          'SELECT id, amount FROM entries WHERE line_id = ? AND month = ? ORDER BY rowid',
          [lineId, month],
        );
        amounts.forEach((amount, i) => {
          if (!old[i]) insertEntry(uuid(), lineId, month, amount);
          else if (old[i].amount !== amount)
            db.runSync('UPDATE entries SET amount = ?, updated_at = ? WHERE id = ?', [amount, now(), old[i].id]);
        });
        old.slice(amounts.length).forEach((e) => db.runSync('DELETE FROM entries WHERE id = ?', [e.id]));
      });
    },

    /** The Repeat button: every month after this one gets these amounts too. Months she typed in herself keep theirs. */
    repeat(lineId: string, month: string, amounts: number[]) {
      db.withTransactionSync(() => repeatAfter(lineId, month, amounts));
    },
    stopRepeat(lineId: string, month: string) {
      db.withTransactionSync(() => repeatAfter(lineId, month, null));
    },

    saveNote(lineId: string, month: string, text: string) {
      const t = text.trim();
      if (t)
        db.runSync(
          `INSERT INTO notes (line_id, month, text, updated_at) VALUES (?, ?, ?, ?)
           ON CONFLICT (line_id, month) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at`,
          [lineId, month, t, now()],
        );
      else db.runSync('DELETE FROM notes WHERE line_id = ? AND month = ?', [lineId, month]);
    },

    addLine(name: string, type: LineType) {
      const id = uuid();
      db.runSync(
        `INSERT INTO lines (id, name, type, position, hidden, updated_at)
         VALUES (?, ?, ?, (SELECT COALESCE(MAX(position), -1) + 1 FROM lines), 0, ?)`,
        [id, name, type, now()],
      );
      return id;
    },

    renameLine(id: string, name: string) {
      db.runSync('UPDATE lines SET name = ?, updated_at = ? WHERE id = ?', [name, now(), id]);
    },

    /** A hidden line stops repeating after `month`, or it would keep showing up with its amount. */
    setHidden(id: string, hidden: boolean, month: string) {
      db.withTransactionSync(() => {
        setHidden(id, hidden);
        if (hidden) repeatAfter(id, month, null);
      });
    },

    swapLines(a: Line, b: Line) {
      db.withTransactionSync(() => {
        db.runSync('UPDATE lines SET position = ?, updated_at = ? WHERE id = ?', [b.position, now(), a.id]);
        db.runSync('UPDATE lines SET position = ?, updated_at = ? WHERE id = ?', [a.position, now(), b.id]);
      });
    },

    /** Adds a loan, or changes `old`. Any name works: it becomes a line in the sheet if there isn't one yet. */
    saveLoan({ name, ...input }: LoanInput, old?: Loan): string {
      let id = old?.id ?? '';
      db.withTransactionSync(() => {
        const line_id = lineFor(name.trim(), old?.line_id);
        if (old) updateLoan({ ...old, ...input, line_id });
        else insertLoan({ ...input, line_id, paid: [], id: (id = uuid()) });
      });
      return id;
    },

    /** Amounts already paid stay in their months. A line made just for this loan goes away with it if nothing is in it. */
    removeLoan(loan: Loan) {
      db.withTransactionSync(() => {
        db.runSync('DELETE FROM loans WHERE id = ?', [loan.id]);
        const line = readLines().find((l) => l.id === loan.line_id);
        const used = db.getAllSync('SELECT 1 FROM entries WHERE line_id = ? UNION SELECT 1 FROM notes WHERE line_id = ? UNION SELECT 1 FROM loans WHERE line_id = ? UNION SELECT 1 FROM repeats WHERE line_id = ?', [loan.line_id, loan.line_id, loan.line_id, loan.line_id]);
        if (line && !used.length && !HER_LINES.some((l) => sameName(l.name, line.name))) setHidden(line.id, true);
      });
    },
    restoreLoan(loan: Loan) {
      db.withTransactionSync(() => {
        insertLoan(loan);
        setHidden(loan.line_id, false);
      });
    },

    /** The Paid button: the amount goes into the sheet and the loan moves to its next date, together or not at all. */
    pay(loanId: string, month: string): Loan | null {
      let after: Loan | null = null;
      db.withTransactionSync(() => {
        const [loan] = readLoans('WHERE id = ?', [loanId]);
        if (!loan || loan.payments_left < 1) return;
        const entry = uuid();
        insertEntry(entry, loan.line_id, month, loan.amount);
        updateLoan((after = afterPaid(loan, month, entry)));
      });
      return after;
    },

    /** Takes back the last payment. */
    unpay(loanId: string) {
      db.withTransactionSync(() => {
        const [loan] = readLoans('WHERE id = ?', [loanId]);
        const last = loan?.paid.at(-1);
        if (!last) return;
        db.runSync('DELETE FROM entries WHERE id = ?', [last.entry]);
        updateLoan(beforePaid(loan));
      });
    },
  };
}

export type Store = ReturnType<typeof createStore>;
