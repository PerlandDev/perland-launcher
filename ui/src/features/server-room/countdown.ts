import type { TFunction } from 'i18next';
import { useEffect, useState } from 'react';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Calendar days from `now` to `at` in the computer's time zone. */
function daysAhead(now: Date, at: Date): number {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((day(at) - day(now)) / DAY);
}

/** How long until `at`, in words: "in 2 h 14 min" under a day, "in 7 days" (calendar days, local zone) after,
 *  "now" once it's here. Countdowns are text, never a colour or a clock face. */
export function countdownWords(now: Date, at: Date, t: TFunction): string {
  const left = at.getTime() - now.getTime();
  if (left < MINUTE) return t('serverRoom.countdown.now');
  if (left < DAY) {
    const hours = Math.floor(left / HOUR);
    const minutes = Math.floor((left % HOUR) / MINUTE);
    if (hours === 0) return t('serverRoom.countdown.minutes', { minutes });
    if (minutes === 0) return t('serverRoom.countdown.hours', { hours });
    return t('serverRoom.countdown.hoursMinutes', { hours, minutes });
  }
  return t('serverRoom.countdown.days', { count: Math.max(1, daysAhead(now, at)) });
}

/** The time, read again once a minute: countdowns never tick faster than that. */
export function useMinuteNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), MINUTE);
    return () => window.clearInterval(id);
  }, []);
  return now;
}
