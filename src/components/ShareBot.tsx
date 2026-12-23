import { useState } from 'react';
import type { Opponent } from '../lib/opponent';
import { botShare } from '../lib/shareBot';
import { useIdentity } from '../lib/storage';

/** "Share this bot": the device's own share sheet where there is one, else the link is copied. */
export function ShareBot({ opponent }: { opponent: Opponent }) {
  const you = useIdentity();
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const bot = botShare(opponent, you, location.origin + import.meta.env.BASE_URL);
  if (!bot) return null;

  const share = async () => {
    setCopied(null);
    if (navigator.share) {
      const answer = await navigator.share(bot).then(
        () => 'shared',
        (e: Error) => e.name,
      );
      if (answer === 'shared' || answer === 'AbortError') return; // Closing the sheet is an answer too.
    }
    try {
      await navigator.clipboard.writeText(bot.url);
      setCopied('yes');
    } catch {
      setCopied('no');
    }
  };

  return (
    <>
      <div className="row mt-3">
        <button className="btn small" onClick={share}>
          Share this bot
        </button>
        <span className="small" role="status">
          {copied === 'yes' && 'Link copied'}
        </span>
      </div>
      {copied === 'no' && (
        <p className="notice error mt-2 mb-0" role="alert">
          This browser did not allow copying. Copy the address of this page instead: it is the link to the bot.
        </p>
      )}
    </>
  );
}
