import { db } from '../data/db'

export async function createBackup(userId) {
  const [profile, dealers, treeTypes, records] = await Promise.all([
    db.profile.get(userId),
    db.dealers.where('userId').equals(userId).toArray(),
    db.treeTypes.where('userId').equals(userId).toArray(),
    db.records.where('userId').equals(userId).toArray(),
  ])
  return {
    appName: 'Log Calculator',
    backupVersion: 1,
    backupDate: new Date().toISOString(),
    userId,
    data: {
      profile: profile ? { id: profile.id, uid: profile.uid, email: profile.email, displayName: profile.displayName || '' } : {},
      dealers,
      treeTypes,
      records,
    },
  }
}

export function validateBackup(value) {
  if (!value || typeof value !== 'object') throw new Error('The selected file is not a valid JSON object.')
  if (value.appName !== 'Log Calculator') throw new Error('This is not a Log Calculator backup file.')
  if (value.backupVersion !== 1) throw new Error(`Unsupported backup version: ${value.backupVersion}`)
  if (!value.data || !Array.isArray(value.data.dealers) || !Array.isArray(value.data.treeTypes) || !Array.isArray(value.data.records)) {
    throw new Error('The backup structure is incomplete or malformed.')
  }
  if (value.data.profile && typeof value.data.profile !== 'object') throw new Error('The profile data is malformed.')
  const dealerIds = new Set(value.data.dealers.map((dealer) => dealer?.id))
  const treeTypeIds = new Set(value.data.treeTypes.map((type) => type?.id))
  if (value.data.dealers.some((dealer) => !dealer.id || typeof dealer.name !== 'string')) throw new Error('A dealer record is malformed.')
  if (value.data.treeTypes.some((type) => !type.id || typeof type.name !== 'string')) throw new Error('A tree type record is malformed.')
  if (dealerIds.size !== value.data.dealers.length || treeTypeIds.size !== value.data.treeTypes.length) throw new Error('The backup contains duplicate record IDs.')
  let logCount = 0
  let sheetCount = 0
  for (const record of value.data.records) {
    if (!record.id || !record.dealerId || !record.date || !Array.isArray(record.sheets) || !record.grandTotal) throw new Error('A calculation record is malformed.')
    if (!dealerIds.has(record.dealerId)) throw new Error(`Record ${record.id} references a missing dealer.`)
    for (const sheet of record.sheets) {
      sheetCount += 1
      if (!sheet.sheetId || !sheet.treeTypeId || typeof sheet.treeTypeName !== 'string' || !Array.isArray(sheet.logs)) throw new Error('A tree sheet is malformed.')
      if (!treeTypeIds.has(sheet.treeTypeId)) throw new Error(`Sheet ${sheet.sheetId} references a missing tree type.`)
      const sheetLogIds = new Set()
      for (const row of sheet.logs) {
        if (!row.logId || sheetLogIds.has(row.logId)) throw new Error('A log row ID is missing or duplicated.')
        sheetLogIds.add(row.logId)
        if (!Number.isFinite(Number(row.length)) || !Number.isFinite(Number(row.girth))) throw new Error('A log row contains invalid measurements.')
        if (typeof row.isEdited !== 'boolean' || !Array.isArray(row.editHistory)) throw new Error('A log row edit status is malformed.')
      }
      logCount += sheet.logs.filter((row) => Number(row.girth) > 0 && Number(row.length) > 0).length
    }
  }
  return { logCount, sheetCount }
}

