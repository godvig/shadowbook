// "Today": how many of your moves wait, and roughly how long they take. Kept free of the Library's other code so the
// Home page can use it on a tiny summary the Library leaves in localStorage (see lib/storage.ts), without loading the
// Library or opening its database.

/** What the Library writes after every change, and the Home page reads. */
export interface TodaySummary {
  v: 1;
  /** When each learned move in a training range comes back, in whole minutes since 1970, sorted. One per move. */
  due: number[];
  /** Moves never trained, in a training range. */
  fresh: number;
  newPerDay: number;
  /** New moves already taught on `newDay`: a UTC yyyy-mm-dd, the day the Library's budget counts by. */
  newDay: string;
  newToday: number;
  secondsPerMove: number;
}

/**
 * With fewer than MIN_REVIEWS reviews of your own, a move is assumed to take 20 seconds: find it, play it on the
 * board and read the feedback, with the opponent's moves in between. 12 moves are then about 4 minutes.
 */
export const DEFAULT_SECONDS_PER_MOVE = 20;
export const MIN_REVIEWS = 20;
/** Two reviews further apart than this are not one session, so the gap says nothing about your pace. */
const SESSION_GAP_S = 120;

/** Your own pace: the median gap between reviews in the same session, once there are enough of them. */
export function secondsPerMove(reviewTimes: string[]): number {
  if (reviewTimes.length < MIN_REVIEWS) return DEFAULT_SECONDS_PER_MOVE;
  const t = reviewTimes.map((at) => Date.parse(at)).sort((a, b) => a - b);
  const gaps: number[] = [];
  for (let i = 1; i < t.length; i++) {
    const s = (t[i] - t[i - 1]) / 1000;
    if (s > 0 && s <= SESSION_GAP_S) gaps.push(s);
  }
  if (gaps.length < MIN_REVIEWS / 2) return DEFAULT_SECONDS_PER_MOVE;
  gaps.sort((a, b) => a - b);
  return Math.round(Math.min(SESSION_GAP_S, Math.max(3, gaps[Math.floor(gaps.length / 2)])));
}

export const utcDay = (d: Date) => d.toISOString().slice(0, 10);
export const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export interface Today {
  /** Learned moves that are due now. */
  review: number;
  /** Never-trained moves that today's budget still lets in. */
  learn: number;
  /** All never-trained moves, the number the openings' cards add up to. */
  fresh: number;
  /** Whole minutes for review + learn, at least 1 when there is anything. */
  minutes: number;
  /** When nothing is due: the next learned moves to come back, on one day. */
  next?: { count: number; when: string };
}

export function today(s: TodaySummary, now: Date): Today {
  const nowMin = Math.floor(now.getTime() / 60000);
  let review = 0;
  while (review < s.due.length && s.due[review] <= nowMin) review++;
  const left = Math.max(0, s.newPerDay - (s.newDay === utcDay(now) ? s.newToday : 0));
  const learn = Math.min(s.fresh, left);
  const moves = review + learn;
  const out: Today = { review, learn, fresh: s.fresh, minutes: moves ? Math.max(1, Math.round((moves * s.secondsPerMove) / 60)) : 0 };
  if (!review && review < s.due.length) {
    const first = new Date(s.due[review] * 60000);
    const day = localDay(first);
    const count = s.due.filter((m) => localDay(new Date(m * 60000)) === day).length;
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const when =
      day === localDay(now)
        ? 'later today'
        : day === localDay(tomorrow)
          ? 'tomorrow'
          : first.getTime() - now.getTime() < 6 * 86_400_000
            ? `on ${first.toLocaleDateString('en-GB', { weekday: 'long' })}`
            : `on ${first.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`;
    out.next = { count, when };
  }
  return out;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** The one calm line, e.g. "12 moves to review, about 4 minutes." */
export function todayLine(t: Today): string {
  const learn = t.fresh > t.learn ? `${t.fresh} to learn (${t.learn} today)` : `${t.learn} to learn`;
  if (t.review) return `${plural(t.review, 'move')} to review${t.learn ? ` and ${learn}` : ''}, about ${plural(t.minutes, 'minute')}.`;
  const next = t.next ? ` Next: ${plural(t.next.count, 'move')} ${t.next.when}.` : '';
  return `Nothing to review today.${next}`;
}
