import { createApp } from './app.js';
import { config } from './config.js';

// Until the complete PostgreSQL runtime is implemented and tested, never
// silently start the SQLite demo for a requested remote/staging deployment.
const appEnv = (process.env.APP_ENV || '').trim().toLowerCase();
if (process.env.DATABASE_URL || ['staging', 'production'].includes(appEnv)
    || process.env.RAILWAY_PROJECT_ID || process.env.RAILWAY_ENVIRONMENT_ID) {
  console.error('[afiati] Deployment blocked: PostgreSQL runtime migration is not complete. Use an isolated local demo only.');
  process.exit(1);
}

let app;

try {
  app = createApp();
} catch (error) {
  console.error('[afiati] failed to start', error);
  process.exitCode = 1;
  throw error;
}

app.server.on('error', (error) => {
  console.error('[afiati] server error', error);
  process.exitCode = 1;
});

app.server.listen(config.port, config.host, () => {
  console.log(JSON.stringify({
    at: new Date().toISOString(),
    service: 'afiati-platform',
    url: `http://${config.host}:${config.port}`,
    env: config.env,
    demoMode: config.demoMode,
    dbPath: config.dbPath,
  }));
  if (config.demoMode) {
    console.log('[afiati] demo mode is ON. Do not expose demo accounts publicly.');
  }
});

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(JSON.stringify({ at: new Date().toISOString(), event: 'shutdown', signal }));
  try {
    await app.close();
    process.exit(0);
  } catch (error) {
    console.error('[afiati] shutdown failed', error);
    process.exit(1);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  console.error('[afiati] unhandled rejection', reason);
});
