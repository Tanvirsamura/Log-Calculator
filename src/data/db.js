import Dexie from 'dexie'

export const db = new Dexie('logCalculatorDb')

db.version(1).stores({
  profile: '++id',
  dealers: 'id,userId,name,phone,updatedAt',
  treeTypes: 'id,userId,name,updatedAt',
  records: 'id,userId,dealerId,date,updatedAt',
  pending: '++id,userId,collection,docId,operation,updatedAt',
  settings: 'key',
})

export const DEFAULT_TREE_TYPES = [
  ['lambu', 'Lambu', 'লাম্বু'],
  ['tula', 'Tula', 'তুলা'],
  ['chhati', 'Chhati', 'ছাতি'],
  ['kadam', 'Kadam', 'কদম'],
  ['badam', 'Badam', 'বাদাম'],
  ['baksho-badam', 'Baksho Badam', 'বাক্স বাদাম'],
]

export function makeId(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

