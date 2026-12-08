import { createApp, createPostgresRuntimeApp } from './app.js';
import { stagingRuntimeOptions } from './runtime.js';
import { config } from './config.js';

// The remote/staging path never falls back to a SQLite demo.
// Production stays blocked until the staging release gates are complete.
const appEnv = (process.env.APP_ENV || '').trim().toLowerCase();
const deployment = Boolean(process.env.DATABASE_URL || ['staging','production'].includes(appEnv) ||
  process.env.NODE_ENV === 'production' || process.env.RAILWAY_PROJECT_ID || process.env.RAILWAY_ENVIRONMENT_ID);
let app;
try {
  app = deployment
    ? await createPostgresRuntimeApp(config, stagingRuntimeOptions())
    : createApp();
} catch (error) {
  // Database errors may contain connection or query details; never log them.
  console.error('[afiati] Deployment blocked or startup failed');
  process.exit(1);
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
    database: deployment ? 'postgresql' : 'sqlite',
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
  console.error('[afiati] unhandled rejection');
});
