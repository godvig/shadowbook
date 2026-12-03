// The "Today" box, on the Library and on Home. Imports nothing of the Library but the counting, so Home stays light.
import { todayLine, type Today } from './model/today';
/** One calm line about today, and one button. No streaks, no badges, no nagging. */
export function TodayBox({ today, onStart }: { today: Today; onStart(): void }) {
  return (
    <div className="card today-box">
      <p className="eyebrow">Today</p>
      <p>{todayLine(today)}</p>
      {(today.review > 0 || today.learn > 0) && (
        <button className="btn primary" onClick={onStart}>
          {today.review ? 'Start' : `Learn ${today.learn} new move${today.learn === 1 ? '' : 's'}`}
        </button>
      )}
    </div>
  );
}
