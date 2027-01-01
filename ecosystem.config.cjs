/**
 * PM2 Process Configuration — Production (Local & Production only; no staging environment)
 *
 * NOTE: Memory limits, worker counts, and inference thread counts below are conservative
 * placeholders PENDING owner-provided updated VPS specifications.
 * All services bind to loopback (127.0.0.1) only; Nginx terminates HTTPS on port 443.
 *
 * Usage on VPS:
 *   pm2 start ecosystem.config.cjs --env production
 *   pm2 save
 *   pm2 startup
 */
module.exports = {
  apps: [
    {
      name: 'sidana-ai-engine',
      cwd: './ai-engine',
      script: '.venv/bin/uvicorn',
      args: 'app.main:app --host 127.0.0.1 --port 8001 --workers 1',
      interpreter: 'none',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      kill_timeout: 20000,
      max_memory_restart: '1536M', // Adjust after updated VPS RAM specs are confirmed
      env_production: {
        AI_ENV: 'production',
        AI_HOST: '127.0.0.1',
        AI_PORT: '8001',
      },
    },
    {
      name: 'sidana-frontend',
      cwd: './frontend',
      script: 'npm',
      args: 'run start -- -H 127.0.0.1 -p 3000',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_memory_restart: '512M', // Adjust after updated VPS RAM specs are confirmed
      env_production: {
        NODE_ENV: 'production',
        HOSTNAME: '127.0.0.1',
        PORT: '3000',
      },
    },
    {
      name: 'sidana-backend',
      cwd: './backend',
      script: 'src/index.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      kill_timeout: 15000,
      max_memory_restart: '768M', // Adjust after updated VPS RAM specs are confirmed
      env_production: {
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: '5000',
        WORKER_MODE: 'external',
        TRUST_PROXY_HOPS: '1',
      },
    },
    {
      name: 'sidana-worker',
      cwd: './backend',
      script: 'src/worker.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      kill_timeout: 30000,
      max_memory_restart: '1024M', // Adjust after updated VPS RAM specs are confirmed
      env_production: {
        NODE_ENV: 'production',
        QUEUE_CONCURRENCY: '1',
      },
    },
  ],
};
