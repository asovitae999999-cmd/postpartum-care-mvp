const config = require('./config/env');
const { runMigrations } = require('./db/init');
const { get, closeDb } = require('./db/connection');
const { seedDemoData } = require('./db/seeds/demoSeed');
const { createApp } = require('./app');

async function seedIfEmpty() {
  if (process.env.AUTO_SEED_ON_EMPTY === 'false') {
    return;
  }
  const row = await get('SELECT COUNT(*) AS cnt FROM users');
  if (!row || Number(row.cnt) === 0) {
    await seedDemoData();
    console.log('[server] Empty database detected (users=0). Applied demo seed data.');
  }
}

async function startServer() {
  config.validateSecurityConfig();
  await runMigrations();
  await seedIfEmpty();

  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`[server] Postpartum Care MVP API listening on http://localhost:${config.port}`);
  });

  const shutdown = async () => {
    console.log('\n[server] Shutting down...');
    server.close(async () => {
      await closeDb();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  return server;
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('[server] Failed to start:', err);
    process.exit(1);
  });
}

module.exports = { startServer };
