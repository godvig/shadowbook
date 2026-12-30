// Privacy notice for Shadowbook and its match hub. Plain language; it describes what the code actually does.
import { CONTACT } from '../live/silence';

export function Privacy({ onBack }: { onBack: () => void }) {
  return (
    <article className="privacy">
      <button className="link" onClick={onBack}>
        ← Back
      </button>
      <h1>Privacy</h1>
      <p className="muted">Last updated 30 December 2026</p>

      <h2>The short version</h2>
      <p>
        Shadowbook stores as little as it can. The sparring tool keeps everything in your own browser. The match hub stores the Lichess
        username of those who logged in and what they posted or predicted during the match. You can download or delete all of yours yourself, at any
        time, from the account menu at the top right.
      </p>
      <p>
        The Library is stored only in this browser, and nothing from it is sent anywhere. A visit to it is counted as /library, never with an opening
        name. One exception you can switch off: while you train, and for your most repeated moves in Insights, Stockfish's view is looked up in
        Lichess's cloud evaluation, which sends Lichess the position and nothing else. Turn it off under "Training settings" beside the board.
        Insights and "Build openings from your games" fetch your public games straight from chess.com or Lichess into this browser and keep only
        their opening moves here. "Send to Lichess" sends the openings you tick to Lichess, as chapters in a study of yours, only when you press Send. It
        uses its own Lichess login, asked for at that moment, which may read and write your studies; its token stays in this browser until you
        disconnect. If you let it remember your chess.com or Lichess username, that name is kept in this browser (localStorage) only to fill in
        your own forms; remove it under Library → Settings → You.
      </p>

      <h2>Who runs this</h2>
      <p>
        Shadowbook is an open source project by Adam Englund. Questions and data requests:{' '}
        <a href={`mailto:${CONTACT}`}>{CONTACT}</a>, or{' '}
        <a href="https://github.com/godvig/shadowbook/issues">open an issue on GitHub</a>.
      </p>

      <h2>Sparring (no account)</h2>
      <ul>
        <li>When you scout a player, your browser downloads their public games straight from chess.com or Lichess. Shadowbook's servers are not involved.</li>
        <li>The rating you choose for yourself is remembered in this browser (localStorage).</li>
        <li>
          The games of the players you scout stay in your browser (IndexedDB) until you clear this site's data. After six hours they are fetched
          again the next time you scout that player. Nothing is sent to us.
        </li>
        <li>The game you are playing is kept in this tab (sessionStorage), so that a reload does not lose it, and is gone when you close the tab.</li>
      </ul>

      <h2>Match hub (Log in with Lichess)</h2>
      <p>
        The World Championship match ended on 10 December 2026. The hub is an archive now and takes no more predictions, messages or reactions. The
        login is still there for those who took part, to download or delete what they left, and for reporting a message.
      </p>
      <ul>
        <li>
          <strong>What we store:</strong> if you have logged in, your Lichess id and username, and what you left during the match: predictions, chat
          messages, reactions and reports, each with a timestamp. Nothing else: no e-mail address, no password, no rating.
        </li>
        <li>
          <strong>Your Lichess login:</strong> Lichess gives your browser a token that only proves who you are. The token and your Lichess name are kept
          in this browser (localStorage), so the menu at the top can show your name without asking anyone. Our server uses the token to check your
          username with Lichess and does not store it. Logging out revokes the token and removes both from this browser.
        </li>
        <li>
          <strong>When our server is contacted:</strong> only from the match hub, and when you choose "Download my data" or "Delete my account" in that
          menu. Sparring and the Library never contact it.
        </li>
        <li>
          <strong>What is public:</strong> your username, your messages and reactions, and your points on the leaderboard. Your individual predictions are
          not shown to others, only the totals.
        </li>
        <li>
          <strong>Why:</strong> to keep the chat and the leaderboard of the match readable (legitimate interest, GDPR article 6(1)(f)). Moderation: three
          reports from different players hide a message, and an admin can hide messages or block accounts that break the rules.
        </li>
        <li>
          <strong>How long:</strong> until you delete your account, or until it has not been used for three months, whichever comes first. Every visit
          to the match hub while logged in resets that clock. Nothing is removed for inactivity before 31 March 2027, so the match stays readable as
          an archive until then. Removing an account removes its predictions, messages, reactions and reports with it; only anonymous totals (such as how many
          people called a draw) are kept.
        </li>
      </ul>

      <h2>Evaluation bar and game review</h2>
      <ul>
        <li>
          <strong>Lichess cloud evaluation:</strong> to show who is better, your browser asks Lichess for its stored evaluation of the positions on the
          board, one at a time. Only the position (FEN) is sent, nothing about you. Answers are kept in your browser (IndexedDB) for 30 days.
        </li>
        <li>
          <strong>Stockfish in your browser:</strong> where Lichess has no evaluation, the review page runs the Stockfish engine on your own device (about
          2 MB, downloaded from this site). On the match hub's board it only starts when you press "Analyse in this browser". Nothing is sent anywhere.
        </li>
        <li>
          <strong>Turning it off:</strong> the Engine switch beside the board stops both. Your choice, and whether you want the best-move arrow, are kept
          in your browser (localStorage).
        </li>
      </ul>

      <h2>Visit counting</h2>
      <ul>
        <li>
          <strong>What is counted:</strong> page views, to see which parts of the site are used and where visitors come from. Each view sends the page
          address (never what comes after <code>?</code> or <code>#</code>), the page title, the site that linked you here, your screen width and, if the
          link had one, a campaign tag. Two events are counted too, each as a bare total: a click on the "buy me a coffee" link in the footer, and
          a part of the site that did not load. Neither the error nor the page it happened on is sent.
        </li>
        <li>
          <strong>Whose bot you spar is not counted:</strong> the player's name comes after <code>#</code> in the address, so a report is only counted as
          /report, a game as /game and a debrief as /debrief.
        </li>
        <li>
          <strong>Who counts:</strong> <a href="https://www.goatcounter.com/help/gdpr">GoatCounter</a>. It keeps totals (such as "40 visits from
          Telegram today"), not a log of individual visitors. Your IP address and browser type are used for up to eight hours, in memory only, to
          tell one visit from the next and to work out a country; they are not stored.
        </li>
        <li>
          <strong>What it is not:</strong> no cookies, nothing saved in your browser, no link to your Lichess account, and no following you to other
          sites. Nothing is counted if your browser sends Do Not Track or Global Privacy Control.
        </li>
      </ul>

      <h2>Your rights</h2>
      <ul>
        <li>
          <strong>Download your data:</strong> the account menu at the top right → "Download my data" gives you everything we store about you as a JSON file.
        </li>
        <li>
          <strong>Delete your account:</strong> the account menu at the top right → "Delete my account" removes your profile, predictions, messages, reactions and reports
          immediately and for good.
        </li>
        <li>You can also ask for correction or object to processing via the contact above, and complain to your data protection authority (in Sweden, IMY).</li>
      </ul>

      <h2>Services involved</h2>
      <ul>
        <li>
          <strong>GitHub Pages</strong> hosts the site. <strong>Supabase</strong> hosts the match hub database. <strong>Lichess</strong> handles login and
          provided the games of the match. The typefaces are served from this site, so loading a page does not contact Google.{' '}
          <strong>GoatCounter</strong> counts visits, as described above.
        </li>
        <li>No ads, no cookies of our own, no advertising or cross-site trackers.</li>
      </ul>
    </article>
  );
}
