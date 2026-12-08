import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import mysql from 'mysql2/promise'
import { config } from './config.mjs'

let pool = null

export function dbReady() {
  return pool !== null
}

export async function connectPool() {
  const { host, port, user, password, database, poolMax } = config.db
  pool = mysql.createPool({
    host,
    port,
    user,
    password,
    database,
    waitForConnections: true,
    connectionLimit: poolMax,
    queueLimit: 0,
    connectTimeout: 15000,
    charset: 'utf8mb4',
    // affectedRows = baris yang cocok (bukan hanya yang berubah)
    flags: ['+FOUND_ROWS'],
  })
  // Uji koneksi sekarang supaya error langsung terlihat.
  const conn = await pool.getConnection()
  conn.release()
}

export async function closePool() {
  if (pool) {
    const p = pool
    pool = null
    await p.end()
  }
}

/** Jalankan fn dalam satu transaksi. Panggil conn.commit() sendiri setelah menulis. */
export async function withConnection(fn) {
  if (!pool) {
    const err = new Error('Database belum tersambung')
    err.status = 503
    throw err
  }
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    return await fn(conn)
  } catch (err) {
    try {
      await conn.rollback()
    } catch {
      /* ignore */
    }
    throw err
  } finally {
    conn.release()
  }
}

const here = path.dirname(fileURLToPath(import.meta.url))

/** Membuat tabel kalau belum ada (aman dijalankan berulang). */
export async function ensureSchema(log = console.log) {
  const sql = fs
    .readFileSync(path.join(here, 'schema.sql'), 'utf8')
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
  const statements = sql
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
  await withConnection(async (conn) => {
    for (const stmt of statements) await conn.query(stmt)
  })
  log('Skema database siap.')
}
