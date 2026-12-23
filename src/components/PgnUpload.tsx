import { useRef } from 'react';
import { opponentFromPgn, type Opponent } from '../lib/opponent';

/** "Upload a PGN file": hands over the bot in the file, or says why there is none. */
export function PgnUpload({ className, wanted, onOpened, onError }: {
  className: string;
  /** The player to pick, when the file has games of theirs. */
  wanted?: string;
  onOpened: (o: Opponent) => void;
  onError: (text: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const read = async (file: File) => {
    const opponent = opponentFromPgn(await file.text().catch(() => ''), wanted);
    if (opponent) onOpened(opponent);
    else onError('No games found in that file. Choose a PGN file with at least one game in it.');
  };
  return (
    <>
      <button type="button" className={className} onClick={() => input.current?.click()}>
        Upload a PGN file
      </button>
      <input
        ref={input}
        type="file"
        accept=".pgn,text/plain"
        hidden
        onChange={(e) => {
          if (e.target.files?.[0]) void read(e.target.files[0]);
          e.target.value = ''; // So that the same file can be chosen again.
        }}
      />
    </>
  );
}
