// Loan reminders, scheduled on the phone itself, so they work offline and with the app closed.
import * as Notifications from 'expo-notifications';
import { reminderIds } from './logic.ts';
import type { Loan, Reminder } from './logic.ts';

const CHANNEL = 'loans';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const makeChannel = () =>
  Notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'Loan reminders',
    importance: Notifications.AndroidImportance.HIGH,
  });

export type ReminderAccess = { on: boolean; canAsk: boolean };

export async function reminderAccess(): Promise<ReminderAccess> {
  const p = await Notifications.getPermissionsAsync();
  return { on: p.granted, canAsk: p.canAskAgain };
}

export async function askForReminders(): Promise<ReminderAccess> {
  await makeChannel(); // Android only shows the question once the app has a channel
  const p = await Notifications.requestPermissionsAsync();
  return { on: p.granted, canAsk: p.canAskAgain };
}

let queue: Promise<void> = Promise.resolve();

/**
 * Replaces everything scheduled with this list. Runs one at a time, and each reminder has a fixed id,
 * so calling it twice never doubles a reminder and a paid loan's reminder goes away.
 */
export function scheduleReminders(list: Reminder[]): Promise<void> {
  const run = queue.then(async () => {
    await makeChannel();
    await Notifications.cancelAllScheduledNotificationsAsync();
    for (const r of list) {
      await Notifications.scheduleNotificationAsync({
        identifier: r.id,
        content: { title: r.title, body: r.body },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: CHANNEL },
      });
    }
  });
  queue = run.catch(() => {}); // one failure must not block the next refresh; the caller still sees it
  return run;
}

/** Takes a payment's reminder off the screen if it is already showing. Nothing is lost if this fails. */
export function clearShown(loan: Loan) {
  for (const id of Object.values(reminderIds(loan.id, loan.next_due))) Notifications.dismissNotificationAsync(id).catch(() => {});
}

export const useTappedReminder = Notifications.useLastNotificationResponse;
