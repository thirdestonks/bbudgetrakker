# BBudgeTrakker

<img src="docs/banner.png" alt="BBudgeTrakker: A Very Simple Sheets like Budget tracker. Two phones show the sheet and the loans.">

A monthly budget sheet for your phone, built around how one person already budgets in a spreadsheet: income on top, expenses below, and what's left moves to the next month.

### [Download for Android](https://github.com/thirdestonks/bbudgetrakker/releases/latest/download/BBudgeTrakker.apk)

Free, no account needed. Works on Android 7 or newer.

<p>
  <img src="docs/sheet.png" width="19%" alt="The sheet, with January and February side by side and the balance at the bottom">
  <img src="docs/typing.png" width="19%" alt="Typing 500 + 300 into one line">
  <img src="docs/loans.png" width="19%" alt="Loans as cards, each with its due dates and a Paid button">
  <img src="docs/qr-bank.png" width="19%" alt="The QR Bank, with each bank as a card and one QR open">
  <img src="docs/long-sheet.png" width="19%" alt="The Long sheet, with months below each other">
</p>

## Install it

<img src="docs/qr.png" width="180" align="right" alt="QR code that downloads the app">

1. Tap the download link above on your phone, or scan this QR code with its camera.
2. When it's downloaded, tap **Open**. The first time, Android asks you to allow installing apps from your browser.
3. Tap **Install**.

Android may warn you because the app isn't from the Play Store.

To get a newer version later, open the app and go to **Settings → Check for Updates**. Your budget stays as it is.

## What it does

- **Months side by side.** Change an amount and the balance follows, in every later month too. Prefer one long page? Switch to the Long sheet in Settings.
- **Several payments in one line.** Type 500 + 300 and the sheet shows 800 with both amounts under it.
- **Repeat.** Let an amount like your salary fill in every month after it. You can still change any month on its own.
- **Loans.** Each loan is a card with its due dates. Tap **Paid** and the payment goes into that month's expenses.
- **Loan reminders.** You get one 3 days before a due date and one on the day, at 9:00 AM.
- **QR Bank.** Save the QR of each bank or e-wallet once and open it here, instead of going from app to app. A screenshot is fine: the app finds the QR and cuts off the rest. See them as a wallet of cards or swipe through them, and tap one to fill the screen at full brightness.
- **Backups.** The app makes one every day you open it. Restore an older day from Settings, or bring your budget to a new phone.
- **Your own lines.** Add, rename, move or hide them, and put a note on any amount.

Amounts are in Philippine pesos (₱).

## Your data

- Your budget is saved on your phone. There are no ads and no tracking, and the app goes online only when you check for updates.
- Backups go to **Documents/BBudgeTrakker** on your phone, each with its date and number, and the newest 30 are kept. They hold everything except the QR pictures. They aren't locked, so anyone you send one to can read it.
- If Google backup is on, Android may keep a copy in your own Google account.
- Uninstalling the app deletes the budget, but not the backups. After installing it again, tap **I have a backup** on the first screen. On Android 9 and older the backups are deleted too, so send yourself a copy first.

## Made with

[Expo](https://expo.dev) and [React Native](https://reactnative.dev), TypeScript, and SQLite on the phone. There is no server.

## Build it yourself

You need Windows, Node 24, Java 17 and the Android SDK.

```bash
npm install
npm test
npm run apk
```

- `npm run apk` runs the tests, then builds and signs the app into `builds/`.
- It looks for Java in `.jdks/temurin-17` in your user folder. If yours is somewhere else, set `BBUDGETS_JAVA_HOME` to it.
- The first build makes your own signing key in `keys/`. Keep that folder private and keep a copy: without it, you can't update an app you already installed.
- Your build has a different key, so it can't be installed over the one from this page.
- The download link and the update addresses are in `updates.json`. Change them to your own.
