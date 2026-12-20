import test from 'node:test';
import assert from 'node:assert/strict';
import { imageFileFilter } from '../src/middleware/uploadMiddleware.js';

function runFilter(originalname, mimetype) {
  return new Promise((resolve) => {
    imageFileFilter({}, { originalname, mimetype }, (err, accepted) => {
      if (err) return resolve({ valid: false, error: err.message });
      resolve({ valid: Boolean(accepted) });
    });
  });
}

test('Production imageFileFilter: Accepts legitimate image files', async () => {
  assert.deepEqual(await runFilter('bride_portrait.jpg', 'image/jpeg'), { valid: true });
  assert.deepEqual(await runFilter('ceremony_moment.PNG', 'image/png'), { valid: true });
  assert.deepEqual(await runFilter('venue_overview.webp', 'image/webp'), { valid: true });
});

test('Production imageFileFilter: Rejects dangerous executable, script, or document payloads', async () => {
  assert.equal((await runFilter('payload.exe', 'application/x-msdownload')).valid, false);
  assert.equal((await runFilter('script.php', 'text/php')).valid, false);
  assert.equal((await runFilter('document.pdf', 'application/pdf')).valid, false);
  assert.equal((await runFilter('exploit.sh', 'application/x-sh')).valid, false);
});

test('Production imageFileFilter: Rejects MIME spoofing and SVG payloads', async () => {
  assert.equal((await runFilter('webshell.php', 'image/jpeg')).valid, false);
  assert.equal((await runFilter('xss.svg', 'image/svg+xml')).valid, false);
  assert.equal((await runFilter('exploit.jpg', 'application/x-executable')).valid, false);
});
