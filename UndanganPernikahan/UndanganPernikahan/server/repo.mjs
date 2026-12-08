import crypto from 'node:crypto'
import { withConnection } from './db.mjs'

export const TABLES = {
  guests: 'wd_guests',
  wishes: 'wd_wishes',
  moments: 'wd_moments',
  visits: 'wd_visits',
  site_content: 'wd_site_content',
}

const UNIQUE_VIOLATION = 1062 // ER_DUP_ENTRY

export const validId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id)

function parse(payload) {
  try {
    return JSON.parse(payload)
  } catch {
    return null
  }
}

/* --------------------------------- tabel --------------------------------- */

export async function selectRows(table, { order = 'asc', limit = 0 } = {}) {
  const T = TABLES[table]
  const dir = order === 'desc' ? 'DESC' : 'ASC'
  const max = Math.min(Math.max(Math.floor(limit) || 0, 0), 5000)
  const cols = table === 'guests' ? 'id, code, payload' : 'id, payload'
  const sql = `SELECT ${cols} FROM ${T} ORDER BY created_at ${dir}, id ${dir}${max ? ` LIMIT ${max}` : ''}`
  return withConnection(async (conn) => {
    const [res] = await conn.query(sql)
    const rows = []
    for (const r of res) {
      const data = parse(r.payload)
      if (data === null) continue
      rows.push(table === 'guests' ? { id: r.id, code: r.code ?? undefined, data } : { id: r.id, data })
    }
    return rows
  })
}

async function upsertOne(conn, table, row) {
  const T = TABLES[table]
  const isGuests = table === 'guests'
  const payload = JSON.stringify(row.data)
  const code = isGuests ? (row.code ? String(row.code).slice(0, 64) : null) : undefined
  const update = () =>
    conn.execute(
      `UPDATE ${T} SET payload = ?${isGuests ? ', code = ?' : ''} WHERE id = ?`,
      isGuests ? [payload, code, row.id] : [payload, row.id],
    )
  let [r] = await update()
  if (r.affectedRows) return
  try {
    await conn.execute(
      `INSERT INTO ${T} (id, ${isGuests ? 'code, ' : ''}payload) VALUES (?, ${isGuests ? '?, ' : ''}?)`,
      isGuests ? [row.id, code, payload] : [row.id, payload],
    )
  } catch (err) {
    if (err.errno !== UNIQUE_VIOLATION) throw err
    // Baris dibuat bersamaan oleh request lain: coba update sekali lagi.
    ;[r] = await update()
    if (!r.affectedRows) throw err
  }
}

/** Insert atau update (admin). */
export async function upsertRows(table, rows) {
  await withConnection(async (conn) => {
    for (const row of rows) await upsertOne(conn, table, row)
    await conn.commit()
  })
}

/** Insert saja; baris yang sudah ada dibiarkan (tamu). */
export async function insertRows(table, rows) {
  const T = TABLES[table]
  await withConnection(async (conn) => {
    for (const row of rows) {
      try {
        await conn.execute(`INSERT INTO ${T} (id, payload) VALUES (?, ?)`, [row.id, JSON.stringify(row.data)])
      } catch (err) {
        if (err.errno !== UNIQUE_VIOLATION) throw err
      }
    }
    await conn.commit()
  })
}

export async function deleteRows(table, ids) {
  const T = TABLES[table]
  await withConnection(async (conn) => {
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500)
      const list = chunk.map(() => '?').join(',')
      await conn.execute(`DELETE FROM ${T} WHERE id IN (${list})`, chunk)
    }
    await conn.commit()
  })
}

/* ------------------------- fungsi khusus tamu (RPC) ------------------------ */

const clamp = (n, min, max) => Math.min(Math.max(n, min), max)
const text = (v, max) => String(v ?? '').trim().slice(0, max)

async function lockGuestByCode(conn, code) {
  const [rows] = await conn.execute(`SELECT id, payload FROM wd_guests WHERE code = ? FOR UPDATE`, [code])
  const row = rows[0]
  return row ? { id: row.id, data: parse(row.payload) } : null
}

async function saveGuest(conn, id, data) {
  await conn.execute(`UPDATE wd_guests SET payload = ? WHERE id = ?`, [JSON.stringify(data), id])
}

export async function getGuest({ p_code }) {
  const code = text(p_code, 64)
  if (!code) return null
  return withConnection(async (conn) => {
    const [rows] = await conn.execute(`SELECT payload FROM wd_guests WHERE code = ?`, [code])
    const data = rows[0] ? parse(rows[0].payload) : null
    if (!data) return null
    delete data.phone // nomor telepon tidak pernah dikirim ke tamu
    return data
  })
}

export async function openGuest({ p_code }) {
  const code = text(p_code, 64)
  if (!code) return null
  await withConnection(async (conn) => {
    const g = await lockGuestByCode(conn, code)
    if (g?.data && !g.data.openedAt) await saveGuest(conn, g.id, { ...g.data, openedAt: Date.now() })
    await conn.commit()
  })
  return null
}

export async function heartWish({ p_id, p_delta }) {
  if (!validId(p_id)) return null
  const delta = clamp(Math.trunc(Number(p_delta) || 0), -1, 1)
  await withConnection(async (conn) => {
    const [rows] = await conn.execute(`SELECT payload FROM wd_wishes WHERE id = ? FOR UPDATE`, [p_id])
    const data = rows[0] ? parse(rows[0].payload) : null
    if (data) {
      data.hearts = Math.max(0, (Number(data.hearts) || 0) + delta)
      await conn.execute(`UPDATE wd_wishes SET payload = ? WHERE id = ?`, [JSON.stringify(data), p_id])
    }
    await conn.commit()
  })
  return null
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
function newCode() {
  const bytes = crypto.randomBytes(6)
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('')
}

export async function rsvpGuest({ p_code, p_name, p_attending, p_pax, p_message }) {
  const code = text(p_code, 64)
  const name = text(p_name, 120)
  const message = text(p_message, 1000)
  const now = Date.now()
  const patch = {
    status: p_attending ? 'Confirmed' : 'Declined',
    pax: clamp(Math.trunc(Number(p_pax) || 1), 1, 20),
    respondedAt: now,
  }
  if (message) patch.message = message

  await withConnection(async (conn) => {
    let found = code ? await lockGuestByCode(conn, code) : null
    if (!found && name) {
      // Cari berdasarkan nama (tanpa membedakan huruf besar/kecil).
      const [all] = await conn.execute(`SELECT id, payload FROM wd_guests`)
      const needle = name.toLowerCase()
      const hit = all.find((r) => String(parse(r.payload)?.name ?? '').trim().toLowerCase() === needle)
      if (hit) {
        const [rows] = await conn.execute(`SELECT id, payload FROM wd_guests WHERE id = ? FOR UPDATE`, [hit.id])
        if (rows[0]) found = { id: rows[0].id, data: parse(rows[0].payload) }
      }
    }

    if (found?.data) {
      await saveGuest(conn, found.id, { ...found.data, ...patch })
    } else if (name) {
      for (let attempt = 0; attempt < 5; attempt++) {
        const id = crypto.randomBytes(6).toString('hex')
        const newGuestCode = newCode()
        const data = {
          id,
          code: newGuestCode,
          name,
          phone: '',
          category: 'Other',
          checkedIn: false,
          createdAt: now,
          openedAt: now,
          ...patch,
        }
        try {
          await conn.execute(`INSERT INTO wd_guests (id, code, payload) VALUES (?, ?, ?)`, [
            id,
            newGuestCode,
            JSON.stringify(data),
          ])
          break
        } catch (err) {
          if (err.errno !== UNIQUE_VIOLATION || attempt === 4) throw err
        }
      }
    }
    await conn.commit()
  })
  return null
}

export const RPC = {
  get_guest: getGuest,
  open_guest: openGuest,
  heart_wish: heartWish,
  rsvp_guest: rsvpGuest,
}

/* -------------------------------- file media ------------------------------- */

export async function putMedia(id, contentType, buffer) {
  await withConnection(async (conn) => {
    const update = () =>
      conn.execute(`UPDATE wd_media SET content_type = ?, content = ?, updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`, [
        contentType,
        buffer,
        id,
      ])
    let [r] = await update()
    if (!r.affectedRows) {
      try {
        await conn.execute(`INSERT INTO wd_media (id, content_type, content) VALUES (?, ?, ?)`, [id, contentType, buffer])
      } catch (err) {
        if (err.errno !== UNIQUE_VIOLATION) throw err
        await update()
      }
    }
    await conn.commit()
  })
}

export async function getMedia(id) {
  return withConnection(async (conn) => {
    const [rows] = await conn.execute(`SELECT content_type, content FROM wd_media WHERE id = ?`, [id])
    const row = rows[0]
    return row ? { contentType: row.content_type || 'application/octet-stream', content: row.content } : null
  })
}

export async function deleteMedia(id) {
  await withConnection(async (conn) => {
    await conn.execute(`DELETE FROM wd_media WHERE id = ?`, [id])
    await conn.commit()
  })
}

export async function ping() {
  await withConnection((conn) => conn.query('SELECT 1'))
}
