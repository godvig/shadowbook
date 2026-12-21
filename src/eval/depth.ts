// The local engine's search depth, in its own module so that code which only needs the number (the cache key in
// analyse.ts) does not pull stockfish.ts into the main bundle. stockfish.ts is loaded with a dynamic import.
export const DEPTH = 18;
