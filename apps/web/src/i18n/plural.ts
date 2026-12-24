import { t, type MessageKey } from './index.ts';
import de from './de.json';

/**
 * Message with a singular form: for the count 1 it takes the key `<key>One` when the catalog has
 * one, otherwise `<key>`. The count is passed to the message as `{count}` unless `params` has it.
 * Only the German catalog is looked up; en.json must hold the same keys (checked by a test).
 */
export function tn(
  key: MessageKey,
  count: number,
  params: Record<string, string | number> = {},
): string {
  const one = `${key}One`;
  const chosen = count === 1 && one in de ? (one as MessageKey) : key;
  return t(chosen, { count, ...params });
}
