// "Choose a PGN file": reads the file for a panel that also takes pasted PGN. On a phone a whole file cannot be pasted.
export function PgnFile({ onRead, onError }: { onRead(text: string, fileName: string): void; onError(text: string): void }) {
  return (
    <label className="btn file-btn">
      Choose a PGN file
      <input
        type="file"
        accept=".pgn,application/x-chess-pgn,text/plain"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = ''; // So that the same file can be chosen again.
          if (!f) return;
          const text = await f.text().catch(() => null);
          if (text === null) onError('Could not read that file. Choose it again.');
          else onRead(text, f.name);
        }}
      />
    </label>
  );
}
