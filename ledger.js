export const categories = Object.freeze(['餐饮', '交通', '购物', '居家', '娱乐', '医疗', '学习', '其他'])

export function today() {
  const now = new Date()
  const pad = n => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

function iso(date) {
  if (!Number.isFinite(+date) || date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999)
    throw new Error('日期超出范围')
  return date.toISOString().slice(0, 10)
}

function calendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new Error('日期格式不正确')
  const date = new Date(value + 'T00:00:00Z')
  if (iso(date) !== value) throw new Error('日期不存在')
  return date
}

// 起点取本地日期，日历运算统一用 UTC，避免夏令时导致一天重复或遗漏。
export function period(kind, offset = 0, anchor = today()) {
  if (!Number.isSafeInteger(offset) || offset > 0 || !['week', 'month', 'year'].includes(kind))
    throw new Error('统计区间无效')
  const pivot = calendarDate(anchor)
  const count = kind === 'year' ? 12 : kind === 'week' ? 7 : 30
  const buckets = Array.from({ length: count }, (_, i) => {
    const shift = offset * count - count + 1 + i
    const date = new Date(pivot)
    if (kind !== 'year') {
      date.setUTCDate(date.getUTCDate() + shift)
      const day = iso(date)
      return { start: day, end: day }
    }
    date.setUTCMonth(date.getUTCMonth() + shift, 1)
    const start = iso(date)
    date.setUTCMonth(date.getUTCMonth() + 1, 0)
    return { start, end: shift === 0 ? anchor : iso(date) }
  })
  return { start: buckets[0].start, end: buckets[count - 1].end, buckets }
}

function validId(id) {
  return typeof id === 'string' && id.trim().length > 0
}

function validate(record) {
  const { id, cents, scene, category, date, time, createdAt } = record ?? {}
  if (!validId(id)) throw new Error('账目编号无效')
  if (!Number.isSafeInteger(cents) || cents < 1 || cents > 99999999999)
    throw new Error('金额应在 0.01 到 999,999,999.99 元之间')
  if (typeof scene !== 'string' || !scene.trim() || [...scene.trim()].length > 60)
    throw new Error('请填写 1 到 60 个字的消费场景')
  if (!categories.includes(category)) throw new Error('请选择消费分类')
  calendarDate(date)
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    throw new Error('消费时间无效')
  if (!Number.isSafeInteger(createdAt) || createdAt < 0 || createdAt > 8640000000000000)
    throw new Error('账目创建时间无效')
  return { id, cents, scene: scene.trim(), category, date, time, createdAt }
}

function backupRecords(records) {
  if (!Array.isArray(records)) throw new Error('备份缺少账目列表')
  const clean = records.map(validate)
  if (new Set(clean.map(row => row.id)).size !== clean.length)
    throw new Error('备份中存在重复的账目编号')
  return clean
}

export function makeBackup(records) {
  return JSON.stringify({
    app: 'qingji', version: 1, exportedAt: new Date().toISOString(), records: backupRecords(records)
  }, null, 2)
}

export function readBackup(text) {
  let data
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')) }
  catch { throw new Error('无法读取备份，请选择导出的 JSON 文件') }
  if (data?.app !== 'qingji' || data.version !== 1) throw new Error('不支持此备份格式或版本')
  return backupRecords(data.records)
}

// 每次操作使用独立连接，等事务提交后才通知界面已保存。
async function access(mode, run) {
  let db
  try {
    db = await new Promise((resolve, reject) => {
      const open = indexedDB.open('qingji', 1)
      open.onupgradeneeded = () => open.result.createObjectStore('expenses', { keyPath: 'id' })
      open.onsuccess = () => resolve(open.result)
      open.onerror = reject
    })
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('expenses', mode)
      tx.onabort = reject
      const request = run(tx.objectStore('expenses'))
      tx.oncomplete = () => resolve(request?.result)
    })
  } catch {
    throw new Error('无法读写本机账本，请检查设备的可用空间和浏览器存储权限')
  } finally {
    db?.close()
  }
}

export function getAll() {
  return access('readonly', store => store.getAll())
}

export async function upsert(record) {
  const row = validate(record)
  await access('readwrite', store => store.put(row))
}

export async function remove(id) {
  if (!validId(id)) throw new Error('账目编号无效')
  await access('readwrite', store => store.delete(id))
}

export async function merge(records) {
  const rows = backupRecords(records)
  let inserted = 0
  await access('readwrite', store => {
    const keys = store.getAllKeys()
    keys.onsuccess = () => {
      const existing = new Set(keys.result)
      for (const row of rows) {
        if (existing.has(row.id)) continue
        store.add(row)
        inserted++
      }
    }
  })
  return inserted
}
