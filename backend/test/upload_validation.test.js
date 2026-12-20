import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const validateUpload = (filename, mimetype) => {
  const ext = path.extname(filename).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return { valid: false, error: 'Invalid file extension' };
  }
  if (!ALLOWED_MIMES.has(mimetype)) {
    return { valid: false, error: 'Invalid MIME type' };
  }
  return { valid: true };
};

test('Upload Filter: Accepts legitimate image files', () => {
  assert.deepStrictEqual(validateUpload('bride_portrait.jpg', 'image/jpeg'), { valid: true });
  assert.deepStrictEqual(validateUpload('ceremony_moment.PNG', 'image/png'), { valid: true });
  assert.deepStrictEqual(validateUpload('venue_overview.webp', 'image/webp'), { valid: true });
});

test('Upload Filter: Rejects dangerous executable, script, or document payloads', () => {
  assert.strictEqual(validateUpload('payload.exe', 'application/x-msdownload').valid, false);
  assert.strictEqual(validateUpload('script.php', 'text/php').valid, false);
  assert.strictEqual(validateUpload('document.pdf', 'application/pdf').valid, false);
  assert.strictEqual(validateUpload('exploit.sh', 'application/x-sh').valid, false);
});

test('Upload Filter: Rejects MIME spoofing (e.g. PHP script with image MIME header)', () => {
  const result = validateUpload('webshell.php', 'image/jpeg');
  assert.strictEqual(result.valid, false, 'Should reject file with disallowed extension even if MIME is spoofed');
});

test('Upload Filter: Rejects extension spoofing (e.g. JPG extension with executable MIME)', () => {
  const result = validateUpload('exploit.jpg', 'application/x-executable');
  assert.strictEqual(result.valid, false, 'Should reject file with executable MIME even if extension is .jpg');
});
