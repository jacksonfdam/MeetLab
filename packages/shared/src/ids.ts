import { ROOM_ID_PATTERN } from './domain.js';

/**
 * Room code generation.
 *
 * Lives in the shared package so tests on either side can generate valid codes,
 * but in production only the server calls it. Letting clients choose their own
 * room ids would let them squat on guessable names.
 */

/** No vowels: makes accidentally generating a real (possibly rude) word unlikely. */
const ALPHABET = 'bcdfghjklmnpqrstvwxyz';

/**
 * `crypto.getRandomValues` rather than `Math.random`.
 *
 * A room code is a bearer capability — anyone who can guess it can walk into
 * the meeting. `Math.random` is seeded predictably and is not designed to
 * resist an attacker who has seen previous outputs.
 */
function randomLetters(count: number): string {
  const bytes = new Uint8Array(count);
  crypto.getRandomValues(bytes);

  let out = '';
  for (const byte of bytes) {
    // Modulo bias here is negligible (256 % 21 = 4), and the alternative —
    // rejection sampling — is noise in a teaching codebase. Worth knowing the
    // tradeoff exists, though; for key material you would reject and re-draw.
    out += ALPHABET[byte % ALPHABET.length];
  }
  return out;
}

/** Produce a code in the `abc-defg-hij` shape. ~21^10 ≈ 1.7e13 possibilities. */
export function generateRoomId(): string {
  return `${randomLetters(3)}-${randomLetters(4)}-${randomLetters(3)}`;
}

export function isValidRoomId(value: string): boolean {
  return ROOM_ID_PATTERN.test(value);
}

/**
 * Participant ids.
 *
 * `crypto.randomUUID` is available in Node 19+ and every browser we target, so
 * there is no need for a `uuid` dependency. It requires a secure context in
 * the browser, which localhost satisfies.
 */
export function generateParticipantId(): string {
  return crypto.randomUUID();
}

/** Normalise user input like " ABC DEFG HIJ " into a canonical room code. */
export function normalizeRoomId(input: string): string {
  const compact = input
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-');
  // Accept a code pasted without separators, e.g. "abcdefghij".
  if (/^[a-z]{10}$/.test(compact)) {
    return `${compact.slice(0, 3)}-${compact.slice(3, 7)}-${compact.slice(7, 10)}`;
  }
  return compact;
}
