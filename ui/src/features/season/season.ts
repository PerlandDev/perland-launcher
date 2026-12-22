import { useEffect, useState } from 'react';

/** The times of year the launcher dresses up for. */
export type Season = 'christmas' | 'halloween';

/** How often a launcher left open looks at the calendar again. */
const CHECK_MS = 10 * 60_000;

/** The season a day falls in, by the computer's own clock: Halloween from 24 to 31 October, Christmas from 20 December
 *  to 6 January. */
export function seasonOn(day: Date): Season | null {
  const month = day.getMonth() + 1;
  const date = day.getDate();
  if (month === 10 && date >= 24) return 'halloween';
  if ((month === 12 && date >= 20) || (month === 1 && date <= 6)) return 'christmas';
  return null;
}

/** A season put on (or null, none) whatever the date: the mocked launcher's `?season=`, and the tests. */
let forced: Season | null | undefined;
export function forceSeason(season: Season | null | undefined) {
  forced = season;
}

const today = () => (forced === undefined ? seasonOn(new Date()) : forced);

/** Today's season, kept up while the launcher stays open past midnight. */
export function useSeason(): Season | null {
  const [season, setSeason] = useState(today);
  useEffect(() => {
    const timer = setInterval(() => setSeason(today()), CHECK_MS);
    return () => clearInterval(timer);
  }, []);
  return season;
}
