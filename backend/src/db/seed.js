const { runMigrations } = require('./init');
const { seedDemoData } = require('./seeds/demoSeed');
const { closeDb } = require('./connection');

async function main() {
  await runMigrations();
  await seedDemoData();
  console.log('[db:seed] Demo seed data applied successfully.');
}

if (require.main === module) {
  main()
    .then(async () => {
      await closeDb();
    })
    .catch(async (err) => {
      console.error('[db:seed] Failed:', err);
      await closeDb();
      process.exit(1);
    });
}
