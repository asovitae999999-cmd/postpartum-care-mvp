const config = require('./config/env');
const { runMigrations } = require('./db/init');
const { closeDb } = require('./db/connection');
const { createApp } = require('./app');

async function startServer() {
  config.validateSecurityConfig();
  await runMigrations();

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
