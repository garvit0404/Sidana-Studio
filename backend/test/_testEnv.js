// Shared isolated test environment bootstrap (imported before app.js)
// Never contains production secrets.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.COOKIE_SECRET = process.env.COOKIE_SECRET || 'test_cookie_secret_0123456789abcdef0123456789abcdef0123456789ab';
process.env.CSRF_SECRET = process.env.CSRF_SECRET || 'test_csrf_secret_0123456789abcdef0123456789abcdef0123456789abcd';
process.env.DOWNLOAD_SECRET = process.env.DOWNLOAD_SECRET || 'test_download_secret_0123456789abcdef0123456789abcdef0123456789';
process.env.PIN_SECRET = process.env.PIN_SECRET || 'test_pin_secret_0123456789abcdef0123456789abcdef0123456789abcde';
process.env.ADMIN_SECRET_KEY = process.env.ADMIN_SECRET_KEY || 'test-admin-master-key-2026-secure';
process.env.FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';
process.env.MONGODB_URI = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27018/sidana-test';
process.env.RECOGNITION_ENGINE = process.env.RECOGNITION_ENGINE || 'face-api';
process.env.ONNX_MATCH_THRESHOLD = process.env.ONNX_MATCH_THRESHOLD || '0.50';
