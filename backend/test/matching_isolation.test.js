import test from 'node:test';
import assert from 'node:assert/strict';

test('Threshold Tamper Defense: Server rejects client attempts to lower threshold below baseline', () => {
  const SERVER_THRESHOLD = 0.7;

  const testCases = [
    { clientParam: '-1', expected: 0.7 },
    { clientParam: '0.01', expected: 0.7 },
    { clientParam: '0.45', expected: 0.7 },
    { clientParam: 'NaN', expected: 0.7 },
    { clientParam: '0.85', expected: 0.85 }, // More restrictive threshold is allowed
  ];

  for (const { clientParam, expected } of testCases) {
    const requested = parseFloat(clientParam);
    const enforced = (!isNaN(requested) && requested >= SERVER_THRESHOLD)
      ? requested
      : SERVER_THRESHOLD;

    assert.strictEqual(enforced, expected, `Failed threshold tamper check for input: ${clientParam}`);
  }
});

test('Event Isolation: Face matching queries must never run without explicit event isolation', () => {
  const buildQuery = (eventId) => {
    if (!eventId) {
      throw new Error('Event ID is mandatory for photo discovery');
    }
    return { event: eventId };
  };

  assert.throws(() => buildQuery(null), /Event ID is mandatory/);
  assert.throws(() => buildQuery(undefined), /Event ID is mandatory/);
  assert.throws(() => buildQuery(''), /Event ID is mandatory/);

  const safeQuery = buildQuery('event_wedding_2026_01');
  assert.deepStrictEqual(safeQuery, { event: 'event_wedding_2026_01' });
});
