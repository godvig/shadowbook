// Types for supabase-ping.mjs, so the TypeScript tests can import it.
export function readConfig(env?: Record<string, string | undefined>): { url: string; apikey: string };
export function ping(options: {
  url: string;
  apikey: string;
  timeoutMs?: number;
  retryDelayMs?: number;
  log?: (line: string) => void;
}): Promise<boolean>;
