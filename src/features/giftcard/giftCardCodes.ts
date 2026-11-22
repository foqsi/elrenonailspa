/** Gift card code utilities. Import this module from server-side code only. */
import 'server-only';
import { randomInt } from 'node:crypto';

// No 0/O, 1/I/L, or other ambiguous characters.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const PREFIX = 'ERNS';
const GROUP_LENGTH = 4;
const GROUP_COUNT = 4;

/** 16 random characters (~80 bits), displayed as ERNS-XXXX-XXXX-XXXX-XXXX. */
export function generateGiftCardCode(): string {
  const groups = Array.from({ length: GROUP_COUNT }, () =>
    Array.from({ length: GROUP_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')
  );
  return [PREFIX, ...groups].join('-');
}

/** Normalize manually typed codes, accepting spaces and missing hyphens. */
export function normalizeGiftCardCode(input: string): string | null {
  const compact = input.toUpperCase().replace(/[\s-]/g, '');
  if (!compact.startsWith(PREFIX)) return null;
  const value = compact.slice(PREFIX.length);
  if (value.length !== GROUP_LENGTH * GROUP_COUNT) return null;
  if (![...value].every((character) => ALPHABET.includes(character))) return null;
  return [PREFIX, ...value.match(/.{4}/g)!].join('-');
}

/**
 * When storing codes in Supabase, add a UNIQUE constraint to the code column.
 * If an insert hits that constraint, generate another code and retry.
 * Only persist/activate a card after a verified payment webhook.
 */
