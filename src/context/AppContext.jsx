import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, sendPasswordResetEmail } from 'firebase/auth'
import { collection, doc, getDoc, setDoc, deleteDoc, onSnapshot } from 'firebase/firestore'
import { auth, firestore, isFirebaseConfigured } from '../firebase'
import { db, DEFAULT_TREE_TYPES } from '../data/db'

const AppContext = createContext(null)

export function AppProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [online, setOnline] = useState(navigator.onLine)
  const [pendingCount, setPendingCount] = useState(0)
  const [dealers, setDealers] = useState([])
  const [treeTypes, setTreeTypes] = useState([])
  const [records, setRecords] = useState([])

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLoading(false)
      return undefined
    }
    return onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser)
      setLoading(false)
      if (nextUser) {
        await db.profile.put({ id: nextUser.uid, uid: nextUser.uid, email: nextUser.email, displayName: nextUser.displayName || '' })
        await setDoc(doc(firestore, `users/${nextUser.uid}`), {
          uid: nextUser.uid,
          email: nextUser.email,
          displayName: nextUser.displayName || '',
          updatedAt: new Date().toISOString(),
        }, { merge: true })
        const existingTypes = await db.treeTypes.where('userId').equals(nextUser.uid).count()
        if (!existingTypes) {
          const defaults = DEFAULT_TREE_TYPES.map(([id, name, bangla]) => ({
            id: `${nextUser.uid}_${id}`,
            userId: nextUser.uid,
            name,
            bangla,
            isDefault: true,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }))
          await db.treeTypes.bulkPut(defaults)
          for (const item of defaults) {
            await db.pending.add({ userId: nextUser.uid, collection: 'treeTypes', docId: item.id, operation: 'set', data: item, updatedAt: item.updatedAt })
          }
        }
      }
    })
  }, [])

  useEffect(() => {
    if (!user) {
      setDealers([])
      setTreeTypes([])
      setRecords([])
      return undefined
    }
    let active = true
    Promise.all([
      db.dealers.where('userId').equals(user.uid).toArray(),
      db.treeTypes.where('userId').equals(user.uid).toArray(),
      db.records.where('userId').equals(user.uid).toArray(),
    ]).then(([d, t, r]) => {
      if (active) {
        setDealers(d.sort((a, b) => a.name.localeCompare(b.name)))
        setTreeTypes(t.sort((a, b) => a.name.localeCompare(b.name)))
        setRecords(r.sort((a, b) => b.date.localeCompare(a.date)))
      }
    })

    if (!isFirebaseConfigured) return () => { active = false }
    const base = `users/${user.uid}`
    const unsubscribers = [
      onSnapshot(collection(firestore, base, 'dealers'), async (snap) => {
        const items = snap.docs.map((d) => d.data())
        await db.dealers.bulkPut(items)
        setDealers(items.sort((a, b) => a.name.localeCompare(b.name)))
      }),
      onSnapshot(collection(firestore, base, 'treeTypes'), async (snap) => {
        const items = snap.docs.map((d) => d.data())
        await db.treeTypes.bulkPut(items)
        setTreeTypes(items.sort((a, b) => a.name.localeCompare(b.name)))
      }),
      onSnapshot(collection(firestore, base, 'records'), async (snap) => {
        const items = snap.docs.map((d) => d.data())
        await db.records.bulkPut(items)
        setRecords(items.sort((a, b) => b.date.localeCompare(a.date)))
      }),
    ]
    return () => {
      active = false
      unsubscribers.forEach((unsubscribe) => unsubscribe())
    }
  }, [user])

  useEffect(() => {
    if (!user) return
    db.pending.where('userId').equals(user.uid).count().then(setPendingCount)
  }, [user, dealers, treeTypes, records])

  useEffect(() => {
    if (!user || !online || !isFirebaseConfigured) return
    syncPending().catch(console.error)
  }, [user, online])

  async function syncPending() {
    if (!user) return
    const pending = await db.pending.where('userId').equals(user.uid).toArray()
    for (const item of pending) {
      const remoteRef = doc(firestore, `users/${user.uid}/${item.collection}/${item.docId}`)
      if (item.operation === 'delete') {
        await deleteDoc(remoteRef)
        await db.pending.delete(item.id)
        continue
      }
      const remote = await getDoc(remoteRef)
      const remoteUpdated = remote.exists() ? remote.data()?.updatedAt : null
      if (!remoteUpdated || new Date(item.updatedAt).getTime() >= new Date(remoteUpdated).getTime()) {
        await setDoc(remoteRef, item.data)
      }
      await db.pending.delete(item.id)
    }
    setPendingCount(await db.pending.where('userId').equals(user.uid).count())
  }

  async function login(email, password) {
    if (!isFirebaseConfigured) throw new Error('Firebase is not configured. Add the VITE_FIREBASE_* environment variables.')
    await signInWithEmailAndPassword(auth, email, password)
  }
  async function register(email, password, displayName) {
    if (!isFirebaseConfigured) throw new Error('Firebase is not configured. Add the VITE_FIREBASE_* environment variables.')
    const credential = await createUserWithEmailAndPassword(auth, email, password)
    await db.profile.put({ id: credential.user.uid, uid: credential.user.uid, email, displayName })
  }
  async function resetPassword(email) {
    if (!isFirebaseConfigured) throw new Error('Firebase is not configured.')
    await sendPasswordResetEmail(auth, email)
  }
  async function logout() {
    if (auth) await signOut(auth)
  }

  async function saveLocal(collectionName, data) {
    if (!user) throw new Error('Please sign in.')
    const table = collectionName === 'dealers' ? db.dealers : collectionName === 'treeTypes' ? db.treeTypes : db.records
    await table.put(data)
    if (collectionName === 'dealers') {
      setDealers((current) => [...current.filter((item) => item.id !== data.id), data].sort((a, b) => a.name.localeCompare(b.name)))
    } else if (collectionName === 'treeTypes') {
      setTreeTypes((current) => [...current.filter((item) => item.id !== data.id), data].sort((a, b) => a.name.localeCompare(b.name)))
    } else if (collectionName === 'records') {
      setRecords((current) => [...current.filter((item) => item.id !== data.id), data].sort((a, b) => b.date.localeCompare(a.date)))
    }
    await db.pending.add({
      userId: user.uid,
      collection: collectionName,
      docId: data.id,
      operation: 'set',
      data,
      updatedAt: new Date().toISOString(),
    })
    setPendingCount(await db.pending.where('userId').equals(user.uid).count())
    if (online) syncPending().catch(console.error)
  }

  const value = useMemo(() => ({
    user, loading, online, pendingCount, dealers, treeTypes, records,
    login, register, resetPassword, logout, saveLocal, syncPending, isFirebaseConfigured,
  }), [user, loading, online, pendingCount, dealers, treeTypes, records])

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  return useContext(AppContext)
}

