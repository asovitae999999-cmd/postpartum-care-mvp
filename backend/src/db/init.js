const fs = require('fs');
const path = require('path');
const { exec, get, run, closeDb } = require('./connection');

async function ensureMigrationsTable() {
  await exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename   TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);
}

async function runMigrations() {
  await ensureMigrationsTable();

  const migrationsDir = path.join(__dirname, 'migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const alreadyApplied = await get(
      'SELECT filename FROM schema_migrations WHERE filename = ?',
      [file]
    );
    if (alreadyApplied) {
      continue;
    }

    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    await exec(sql);
    await run(
      'INSERT INTO schema_migrations (filename, applied_at) VALUES (?, ?)',
      [file, new Date().toISOString()]
    );
    console.log(`[db:init] Applied migration: ${file}`);
  }
}

if (require.main === module) {
  runMigrations()
    .then(async () => {
      console.log('[db:init] Database initialization completed.');
      await closeDb();
    })
    .catch(async (err) => {
      console.error('[db:init] Migration failed:', err);
      await closeDb();
      process.exit(1);
    });
}

module.exports = { runMigrations };
