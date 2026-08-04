import { describe, expect, it } from 'vitest';
import { MAX_CHAT_LENGTH } from './constants.js';
import { generateParticipantId, generateRoomId, normalizeRoomId } from './ids.js';
import { encodeClientMessage, parseClientMessage, parseServerMessage } from './protocol.js';

/**
 * These tests exist to pin down the *boundary*, not the happy path.
 *
 * The happy path is exercised constantly by simply running the app. What is
 * never exercised in development — and always exercised in production — is the
 * malformed frame, the oversized payload, and the field a client made up.
 */

describe('parseClientMessage', () => {
  it('accepts a well-formed message', () => {
    const raw = encodeClientMessage({ type: 'chat', text: 'hello' });
    const result = parseClientMessage(raw);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual({ type: 'chat', text: 'hello' });
    }
  });

  it('rejects malformed JSON without throwing', () => {
    const result = parseClientMessage('}{');

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('valid JSON');
    }
  });

  it('rejects an unknown message type', () => {
    const result = parseClientMessage(JSON.stringify({ type: 'drop-database' }));
    expect(result.ok).toBe(false);
  });

  it('rejects a chat message over the length limit', () => {
    const raw = JSON.stringify({ type: 'chat', text: 'x'.repeat(MAX_CHAT_LENGTH + 1) });
    expect(parseClientMessage(raw).ok).toBe(false);
  });

  it('rejects an empty chat message once trimmed', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'chat', text: '   ' })).ok).toBe(false);
  });

  it('rejects a reaction outside the fixed palette', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'reaction', emoji: '🔥' })).ok).toBe(false);
  });

  it('rejects a relayed message whose recipient is not a uuid', () => {
    const raw = JSON.stringify({
      type: 'ice-candidate',
      to: 'not-a-uuid',
      candidate: { candidate: '' },
    });
    expect(parseClientMessage(raw).ok).toBe(false);
  });

  it('accepts the end-of-candidates signal (empty candidate string)', () => {
    const raw = JSON.stringify({
      type: 'ice-candidate',
      to: generateParticipantId(),
      candidate: { candidate: '', sdpMid: null, sdpMLineIndex: null },
    });
    expect(parseClientMessage(raw).ok).toBe(true);
  });
});

describe('parseServerMessage', () => {
  it('rejects a welcome frame missing required fields', () => {
    expect(parseServerMessage(JSON.stringify({ type: 'welcome' })).ok).toBe(false);
  });
});

describe('room ids', () => {
  it('generates ids in the abc-defg-hij shape', () => {
    for (let i = 0; i < 50; i += 1) {
      expect(generateRoomId()).toMatch(/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/);
    }
  });

  it('never generates vowels, so codes cannot spell words', () => {
    for (let i = 0; i < 50; i += 1) {
      expect(generateRoomId()).not.toMatch(/[aeiou]/);
    }
  });

  it('normalises a code pasted without separators', () => {
    expect(normalizeRoomId('BCDFGHJKLM')).toBe('bcd-fghj-klm');
  });

  it('normalises a code spoken with spaces', () => {
    expect(normalizeRoomId('  bcd fghj klm ')).toBe('bcd-fghj-klm');
  });
});
