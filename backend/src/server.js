const config = require('./config/env');
const { runMigrations } = require('./db/init');
const { get, closeDb } = require('./db/connection');
const { seedDemoData } = require('./db/seeds/demoSeed');
const { createApp } = require('./app');

async function seedIfEmpty() {
  if (String(process.env.AUTO_SEED_ON_EMPTY || '').toLowerCase() === 'false') {
    console.log('[server] AUTO_SEED_ON_EMPTY=false: skipping automatic demo seed.');
    return;
  }

  const userRow = await get('SELECT COUNT(*) AS cnt FROM users');
  const refRow = await get('SELECT COUNT(*) AS cnt FROM reference_numbers');
  const userCount = Number(userRow ? userRow.cnt : 0);
  const refCount = Number(refRow ? refRow.cnt : 0);

  if (userCount === 0 || refCount === 0) {
    console.log(
      `[server] Empty database detected (users=${userCount}, reference_numbers=${refCount}). Applying demo seed data...`
    );
    await seedDemoData();
    const afterUsers = await get('SELECT COUNT(*) AS cnt FROM users');
    const afterRefs = await get('SELECT COUNT(*) AS cnt FROM reference_numbers');
    console.log(
      `[server] Demo seed completed (users=${afterUsers ? afterUsers.cnt : 0}, reference_numbers=${afterRefs ? afterRefs.cnt : 0}).`
    );
  } else {
    console.log(
      `[server] Existing database detected (users=${userCount}, reference_numbers=${refCount}). Skipping demo seed.`
    );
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

module.exports = { startServer, seedIfEmpty };
