const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3');
const config = require('../config/env');

let dbInstance = null;
let pgPool = null;
let txQueue = Promise.resolve();

/**
 * SQLite 向け `?` プレースホルダを PostgreSQL 向け `$1, $2, ...` へ変換するユーティリティ。
 */
function convertPlaceholdersToPg(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => {
    index += 1;
    return `$${index}`;
  });
}

function getPgPool() {
  if (pgPool) return pgPool;
  let pg;
  try {
    // PostgreSQL 移行時に `npm install pg` で導入
    // eslint-disable-next-line global-require, import/no-unresolved
    pg = require('pg');
  } catch (_err) {
    throw new Error(
      '[DB] DB_CLIENT=postgres を利用するには `npm install pg` を実行してください。'
    );
  }
  pgPool = new pg.Pool({
    connectionString: config.databaseUrl,
    ssl: config.pgSsl ? { rejectUnauthorized: false } : false,
  });
  return pgPool;
}

function getDb() {
  if (dbInstance) {
    return dbInstance;
  }

  const dbDir = path.dirname(config.sqliteDbPath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  dbInstance = new sqlite3.Database(config.sqliteDbPath);
  dbInstance.serialize(() => {
    dbInstance.run('PRAGMA foreign_keys = ON;');
    dbInstance.run('PRAGMA busy_timeout = 5000;');
    dbInstance.run('PRAGMA journal_mode = WAL;');
  });

  return dbInstance;
}

async function run(sql, params = []) {
  if (config.dbClient === 'postgres') {
    const pool = getPgPool();
    const res = await pool.query(convertPlaceholdersToPg(sql), params);
    const firstRow = res.rows && res.rows[0] ? res.rows[0] : null;
    return { lastID: firstRow && firstRow.id ? Number(firstRow.id) : null, changes: res.rowCount };
  }

  const db = getDb();
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(err) {
      if (err) return reject(err);
      resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

async function get(sql, params = []) {
  if (config.dbClient === 'postgres') {
    const pool = getPgPool();
    const res = await pool.query(convertPlaceholdersToPg(sql), params);
    return res.rows[0] || null;
  }

  const db = getDb();
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row || null);
    });
  });
}

async function all(sql, params = []) {
  if (config.dbClient === 'postgres') {
    const pool = getPgPool();
    const res = await pool.query(convertPlaceholdersToPg(sql), params);
    return res.rows || [];
  }

  const db = getDb();
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows || []);
    });
  });
}

async function exec(sql) {
  if (config.dbClient === 'postgres') {
    const pool = getPgPool();
    await pool.query(sql);
    return;
  }

  const db = getDb();
  return new Promise((resolve, reject) => {
    db.exec(sql, (err) => {
      if (err) return reject(err);
      resolve();
    });
  });
}

/**
 * 排他制御トランザクション実行ラッパー。
 * - SQLite: 直列化キュー + BEGIN IMMEDIATE により同一施設・同一日付のダブルブッキングを防止。
 * - PostgreSQL: 専用コネクション上で BEGIN / COMMIT / ROLLBACK を実行（クエリ側で FOR UPDATE 行ロックを併用）。
 */
function withImmediateTransaction(workFn) {
  if (config.dbClient === 'postgres') {
    return (async () => {
      const client = await getPgPool().connect();
      const tx = {
        run: async (sql, params = []) => {
          const res = await client.query(convertPlaceholdersToPg(sql), params);
          const firstRow = res.rows && res.rows[0] ? res.rows[0] : null;
          return { lastID: firstRow && firstRow.id ? Number(firstRow.id) : null, changes: res.rowCount };
        },
        get: async (sql, params = []) => {
          const res = await client.query(convertPlaceholdersToPg(sql), params);
          return res.rows[0] || null;
        },
        all: async (sql, params = []) => {
          const res = await client.query(convertPlaceholdersToPg(sql), params);
          return res.rows || [];
        },
      };
      try {
        await client.query('BEGIN');
        const result = await workFn(tx);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        try {
          await client.query('ROLLBACK');
        } catch (_rollbackErr) {
          // ignore
        }
        throw err;
      } finally {
        client.release();
      }
    })();
  }

  const runTx = async () => {
    await run('BEGIN IMMEDIATE');
    try {
      const result = await workFn({ run, get, all });
      await run('COMMIT');
      return result;
    } catch (err) {
      try {
        await run('ROLLBACK');
      } catch (_rollbackErr) {
        // Ignore rollback failure if transaction was already closed
      }
      throw err;
    }
  };

  const next = txQueue.then(runTx, runTx);
  txQueue = next.catch(() => {});
  return next;
}

async function closeDb() {
  if (pgPool) {
    const pool = pgPool;
    pgPool = null;
    await pool.end();
  }
  if (!dbInstance) return;
  const db = dbInstance;
  dbInstance = null;
  await new Promise((resolve, reject) => {
    db.close((err) => {
      if (err) return reject(err);
      resolve();
    });
  });
}

module.exports = {
  getDb,
  run,
  get,
  all,
  exec,
  withImmediateTransaction,
  closeDb,
  convertPlaceholdersToPg,
};
