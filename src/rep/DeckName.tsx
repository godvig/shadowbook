// The name of a deck at the top of its page: an editable field, saved when it is left.
import { useEffect, useState } from 'react';

export function DeckName({ name, label, onRename }: { name: string; label: string; onRename(name: string): void }) {
  const [text, setText] = useState(name);
  useEffect(() => setText(name), [name]);
  return (
    <>
      {/* The page still needs its heading. */}
      <h1 className="sr-only">{name}</h1>
      <input
        className="deck-name"
        aria-label={label}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => (text.trim() && text.trim() !== name ? onRename(text.trim()) : setText(name))}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
    </>
  );
}
