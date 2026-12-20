/**
 * PM2 Process Configuration — DreamHost VPS (Ubuntu 24.04 LTS, 2 vCPU, 4 GB RAM)
 *
 * Usage on VPS (DO NOT expose ports 3000 or 5000 publicly; Nginx proxies on 443):
 *   pm2 start ecosystem.config.cjs --env production
 *   pm2 save
 *   pm2 startup
 *
 * Memory budget target:
 *   sidana-frontend: <= 512M
 *   sidana-backend:  <= 768M
 *   sidana-worker:   <= 1536M (sole AI indexing process, concurrency=1)
 *   OS + Nginx + buffer: ~1.1 GB headroom
 */
module.exports = {
  apps: [
    {
      name: 'sidana-frontend',
      cwd: './frontend',
      script: 'npm',
      args: 'run start -- -H 127.0.0.1 -p 3000',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_memory_restart: '512M',
      env_production: {
        NODE_ENV: 'production',
        HOSTNAME: '127.0.0.1',
        PORT: '3000',
      },
      env_staging: {
        NODE_ENV: 'production',
        HOSTNAME: '127.0.0.1',
        PORT: '3001',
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
      max_memory_restart: '768M',
      env_production: {
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: '5000',
        WORKER_MODE: 'external',
        TRUST_PROXY_HOPS: '1',
      },
      env_staging: {
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: '5001',
        WORKER_MODE: 'external',
        TRUST_PROXY_HOPS: '1',
      },
    },
    {
      name: 'sidana-worker',
      cwd: './backend',
      script: 'src/worker.js',
      instances: 1, // MUST remain 1 on 2 vCPU / 4 GB VPS
      exec_mode: 'fork',
      autorestart: true,
      kill_timeout: 30000,
      max_memory_restart: '1536M',
      env_production: {
        NODE_ENV: 'production',
        QUEUE_CONCURRENCY: '1',
      },
      env_staging: {
        NODE_ENV: 'production',
        QUEUE_CONCURRENCY: '1',
      },
    },
  ],
};
