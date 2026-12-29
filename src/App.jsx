import { useEffect, useMemo, useState } from 'react'
import { BrowserRouter, NavLink, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { collection, getDocs } from 'firebase/firestore'
import {
  BarChart3, Calculator, History, Users, Trees, FileText, DatabaseBackup,
  Settings as SettingsIcon, LogOut, Menu, X, Plus, Search,
  Wifi, WifiOff, RefreshCw, Save, Pencil, Download, Upload, RotateCcw,
  AlertTriangle, CheckCircle2, Cloud,
} from 'lucide-react'
import { AppProvider, useApp } from './context/AppContext'
import { db, makeId } from './data/db'
import { firestore } from './firebase'
import { calculateLog, normalizeLogRows, normalizeTotal, formatOutput } from './utils/calculation'
import { exportIndividualPdf, exportDailyPdf } from './services/pdfService'
import { createBackup, validateBackup } from './services/backupService'

const navItems = [
  ['/', 'Dashboard', BarChart3],
  ['/calculation', 'New Calculation', Calculator],
  ['/history', 'Calculation History', History],
  ['/dealers', 'Dealers', Users],
  ['/tree-types', 'Tree Types', Trees],
  ['/pdf', 'PDF Reports', FileText],
  ['/backup', 'Backup & Restore', DatabaseBackup],
  ['/settings', 'Settings', SettingsIcon],
]

function AppShell() {
  const { user, loading, online, pendingCount, logout, isFirebaseConfigured } = useApp()
  const [open, setOpen] = useState(false)

  if (loading) return <div className="loading-screen"><div className="spinner" />Loading Log Calculator...</div>
  if (!isFirebaseConfigured) return <SetupScreen />
  if (!user) return <AuthScreen />

  return (
    <div className="app-shell">
      <aside className={open ? 'sidebar open' : 'sidebar'}>
        <div className="brand"><div className="brand-mark">LC</div><div><strong>Log Calculator</strong><small>Wood Measurement</small></div></div>
        <button className="sidebar-close" onClick={() => setOpen(false)} aria-label="Close navigation"><X /></button>
        <nav>
          {navItems.map(([path, label, Icon]) => (
            <NavLink key={path} to={path} end={path === '/'} onClick={() => setOpen(false)}>
              <Icon size={18} /><span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <button className="logout-button" onClick={logout}><LogOut size={18} /> Logout</button>
      </aside>
      {open && <button className="overlay" aria-label="Close menu" onClick={() => setOpen(false)} />}
      <main>
        <header className="topbar">
          <button className="menu-button" onClick={() => setOpen(true)} aria-label="Open navigation"><Menu /></button>
          <div className="status-cluster">
            <span className={online ? 'status online' : 'status offline'}>{online ? <Wifi /> : <WifiOff />}{online ? 'Online' : 'Offline'}</span>
            {pendingCount > 0 && <span className="status sync"><RefreshCw />{pendingCount} pending</span>}
          </div>
        </header>
        <div className="page-content">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/calculation" element={<CalculationPage />} />
            <Route path="/calculation/:id" element={<CalculationPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/dealers" element={<DealersPage />} />
            <Route path="/tree-types" element={<TreeTypesPage />} />
            <Route path="/pdf" element={<PdfPage />} />
            <Route path="/backup" element={<BackupPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </main>
    </div>
  )
}

function SetupScreen() {
  return (
    <div className="auth-layout">
      <div className="auth-card setup-card">
        <div className="brand-mark large">LC</div>
        <h1>Firebase setup required</h1>
        <p>Create a Firebase Web app, enable Email/Password authentication and Firestore, then copy <code>.env.example</code> to <code>.env</code> and add the project values.</p>
      </div>
    </div>
  )
}

function AuthScreen() {
  const { login, register, resetPassword } = useApp()
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setError(''); setMessage(''); setBusy(true)
    try {
      if (mode === 'register') await register(email, password, name)
      else if (mode === 'reset') {
        await resetPassword(email)
        setMessage('Password reset email sent.')
      } else await login(email, password)
    } catch (err) {
      setError(err.message)
    } finally { setBusy(false) }
  }

  return (
    <div className="auth-layout">
      <form className="auth-card" onSubmit={submit}>
        <div className="brand-mark large">LC</div>
        <h1>{mode === 'register' ? 'Create account' : mode === 'reset' ? 'Reset password' : 'Welcome back'}</h1>
        {mode === 'register' && <label>Display name<input value={name} onChange={(e) => setName(e.target.value)} required /></label>}
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        {mode !== 'reset' && <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} /></label>}
        {error && <div className="alert error"><AlertTriangle />{error}</div>}
        {message && <div className="alert success"><CheckCircle2 />{message}</div>}
        <button className="primary full" disabled={busy}>{busy ? 'Please wait...' : mode === 'register' ? 'Register' : mode === 'reset' ? 'Send reset email' : 'Login'}</button>
        <div className="auth-links">
          {mode !== 'login' && <button type="button" onClick={() => setMode('login')}>Back to login</button>}
          {mode === 'login' && <><button type="button" onClick={() => setMode('register')}>Create account</button><button type="button" onClick={() => setMode('reset')}>Forgot password?</button></>}
        </div>
      </form>
    </div>
  )
}

function PageHeader({ title, subtitle, action }) {
  return <div className="page-header"><div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{action}</div>
}

function Dashboard() {
  const { dealers, records, online, pendingCount } = useApp()
  const navigate = useNavigate()
  const today = new Date().toISOString().slice(0, 10)
  const todayRecord = records.filter((record) => record.date === today)
  const stats = useMemo(() => {
    const logs = records.reduce((sum, record) => sum + (record.grandTotal?.totalLogs || 0), 0)
    const todayLogs = todayRecord.reduce((sum, record) => sum + (record.grandTotal?.totalLogs || 0), 0)
    return { logs, todayLogs }
  }, [records, todayRecord])
  return (
    <>
      <PageHeader title="Dashboard" subtitle="Your wood measurement overview" action={<button className="primary" onClick={() => navigate('/calculation')}><Plus /> New Calculation</button>} />
      <div className="stats-grid">
        <StatCard label="Total calculations" value={records.length} icon={Calculator} />
        <StatCard label="Total dealers" value={dealers.length} icon={Users} />
        <StatCard label="Total logs" value={stats.logs} icon={Trees} />
        <StatCard label="Today's logs" value={stats.todayLogs} icon={BarChart3} />
      </div>
      <div className="dashboard-grid">
        <section className="card">
          <div className="card-heading"><h2>Recent calculations</h2><button className="text-button" onClick={() => navigate('/history')}>View all</button></div>
          {records.length ? <div className="recent-list">{records.slice(0, 5).map((record) => (
            <button key={record.id} onClick={() => navigate(`/calculation/${record.id}`)}>
              <div><strong>{record.dealerName}</strong><small>{record.date} · {record.sheets.length} sheet(s)</small></div>
              <span>{record.grandTotal.totalLogs} logs · {formatOutput(record.grandTotal.totalFeet, record.grandTotal.totalInches)}</span>
            </button>
          ))}</div> : <EmptyState title="No calculations yet" text="Create your first log calculation sheet." />}
        </section>
        <section className="card">
          <div className="card-heading"><h2>Sync status</h2></div>
          <div className="sync-state">
            <div className={online ? 'sync-icon online' : 'sync-icon offline'}>{online ? <Cloud /> : <WifiOff />}</div>
            <div><strong>{online ? 'Connected' : 'Working offline'}</strong><p>{pendingCount ? `${pendingCount} change(s) waiting to sync` : 'All local changes are synchronized'}</p></div>
          </div>
        </section>
      </div>
    </>
  )
}

function StatCard({ label, value, icon: Icon }) {
  return <div className="stat-card"><div className="stat-icon"><Icon /></div><div><p>{label}</p><strong>{value}</strong></div></div>
}

function EmptyState({ title, text }) {
  return <div className="empty-state"><Calculator /><strong>{title}</strong><p>{text}</p></div>
}

function createEmptyRow() {
  return { logId: makeId('log'), length: '', girth: '', rawOutput: 0, feet: 0, inches: 0, isEdited: false, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), editHistory: [] }
}

function CalculationPage() {
  const { id } = useParams()
  const { user, dealers, treeTypes, records, saveLocal } = useApp()
  const navigate = useNavigate()
  const existing = records.find((record) => record.id === id)
  const [dealerId, setDealerId] = useState(existing?.dealerId || '')
  const [newDealerName, setNewDealerName] = useState('')
  const [newDealerPhone, setNewDealerPhone] = useState('')
  const [date, setDate] = useState(existing?.date || new Date().toISOString().slice(0, 10))
  const [sheets, setSheets] = useState(existing ? structuredClone(existing.sheets) : [])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [originalRows] = useState(existing ? Object.fromEntries(existing.sheets.flatMap((sheet) => sheet.logs.map((row) => [row.logId, structuredClone(row)]))) : {})

  useEffect(() => {
    if (!existing && !sheets.length && treeTypes.length) {
      setSheets([{ sheetId: makeId('sheet'), treeTypeId: treeTypes[0].id, treeTypeName: treeTypes[0].name, logs: [createEmptyRow()] }])
    }
  }, [existing, treeTypes])

  function addSheet() {
    const type = treeTypes[0]
    if (!type) return
    setSheets((current) => [...current, { sheetId: makeId('sheet'), treeTypeId: type.id, treeTypeName: type.name, logs: [createEmptyRow()] }])
  }

  function updateSheetType(sheetIndex, treeTypeId) {
    const type = treeTypes.find((item) => item.id === treeTypeId)
    setSheets((current) => current.map((sheet, index) => index === sheetIndex ? { ...sheet, treeTypeId, treeTypeName: type?.name || '' } : sheet))
  }

  function updateRow(sheetIndex, rowIndex, field, value) {
    setSheets((current) => current.map((sheet, si) => {
      if (si !== sheetIndex) return sheet
      const next = sheet.logs.map((row, ri) => ri === rowIndex ? { ...row, [field]: value } : row)
      next[rowIndex] = recalculateRow(next[rowIndex])
      const last = next.length - 1
      if (rowIndex === last && (next[last].length || next[last].girth)) next.push(createEmptyRow())
      return { ...sheet, logs: next }
    }))
  }

  function recalculateRow(row) {
    const calculated = calculateLog(row.length, row.girth)
    return { ...row, ...calculated, updatedAt: new Date().toISOString() }
  }

  const sheetTotals = sheets.map((sheet) => ({ ...sheet, ...normalizeLogRows(sheet.logs.filter((row) => Number(row.girth) > 0)) }))
  const grandTotal = sheetTotals.reduce((total, sheet) => {
    total.logs += sheet.totalLogs
    total.feet += sheet.totalFeet
    total.inches += sheet.totalInches
    return total
  }, { logs: 0, feet: 0, inches: 0 })
  const normalizedGrand = normalizeTotal(grandTotal.feet, grandTotal.inches)

  async function save() {
    if (sheetTotals.every((sheet) => sheet.totalLogs === 0)) { setMessage('Enter at least one valid log row.'); return }
    setBusy(true); setMessage('')
    try {
      const now = new Date().toISOString()
      let activeDealerId = dealerId
      let activeDealerName = dealers.find((item) => item.id === dealerId)?.name || ''

      if (newDealerName.trim()) {
        const existingMatch = dealers.find((item) => item.name.trim().toLowerCase() === newDealerName.trim().toLowerCase())
        if (existingMatch) {
          activeDealerId = existingMatch.id
          activeDealerName = existingMatch.name
        } else {
          activeDealerId = makeId('dealer')
          activeDealerName = newDealerName.trim()
          await saveLocal('dealers', {
            id: activeDealerId,
            userId: user.uid,
            name: activeDealerName,
            phone: newDealerPhone.trim(),
            createdAt: now,
            updatedAt: now,
          })
        }
      }

      if (!activeDealerId) { setMessage('Please select or add a dealer name.'); setBusy(false); return }

      const processedSheets = sheetTotals.map((sheet) => ({
        ...sheet,
        logs: sheet.logs.filter((row) => Number(row.girth) > 0 && Number(row.length) > 0).map((row) => {
          if (!existing) return row
          const original = originalRows[row.logId]
          if (original && (Number(original.length) !== Number(row.length) || Number(original.girth) !== Number(row.girth))) {
            return {
              ...row,
              isEdited: true,
              editHistory: [
                ...(row.editHistory || []),
                { timestamp: now, previous: { length: original.length, girth: original.girth, feet: original.feet, inches: original.inches }, updated: { length: row.length, girth: row.girth, feet: row.feet, inches: row.inches } },
              ],
            }
          }
          return row
        }),
        totalLogs: normalizeLogRows(sheet.logs.filter((row) => Number(row.girth) > 0 && Number(row.length) > 0)).totalLogs,
        totalFeet: normalizeLogRows(sheet.logs.filter((row) => Number(row.girth) > 0 && Number(row.length) > 0)).totalFeet,
        totalInches: normalizeLogRows(sheet.logs.filter((row) => Number(row.girth) > 0 && Number(row.length) > 0)).totalInches,
      }))
      const grand = normalizeTotal(
        processedSheets.reduce((sum, sheet) => sum + sheet.totalFeet, 0),
        processedSheets.reduce((sum, sheet) => sum + sheet.totalInches, 0),
      )
      const record = {
        id: existing?.id || makeId('record'),
        userId: user.uid,
        dealerId: activeDealerId,
        dealerName: activeDealerName,
        date,
        sheets: processedSheets,
        grandTotal: { totalLogs: processedSheets.reduce((sum, sheet) => sum + sheet.totalLogs, 0), totalFeet: grand.feet, totalInches: grand.inches },
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      }
      await saveLocal('records', record)
      setMessage(existing ? 'Changes saved successfully.' : 'Calculation saved successfully.')
      navigate('/history')
    } catch (err) {
      setMessage(err.message)
    } finally { setBusy(false) }
  }

  return (
    <>
      <PageHeader title={existing ? 'Edit Calculation' : 'New Calculation'} subtitle="Enter measurements in the calculation sheet" action={<button className="primary" onClick={save} disabled={busy}><Save />{busy ? 'Saving...' : existing ? 'Save Changes' : 'Save Calculation'}</button>} />
      {message && <div className="inline-alert">{message}</div>}
      <section className="card calculation-meta">
        <div className="dealer-selector">
          <label>Existing Dealer
            <select value={dealerId} onChange={(e) => { setDealerId(e.target.value); if (e.target.value) setNewDealerName(''); }}>
              <option value="">Select dealer</option>
              {dealers.map((dealer) => <option key={dealer.id} value={dealer.id}>{dealer.name}</option>)}
            </select>
          </label>
          <span className="or-label">or add new</span>
          <label>New Dealer Name
            <input value={newDealerName} onChange={(e) => { setNewDealerName(e.target.value); if (e.target.value) setDealerId(''); }} placeholder="Type dealer name" />
          </label>
          {newDealerName && <label>Phone (optional)<input value={newDealerPhone} onChange={(e) => setNewDealerPhone(e.target.value)} placeholder="Phone number" /></label>}
        </div>
        <label>Date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <div className="grand-summary"><span>Grand Total</span><strong>{grandTotal.logs} Logs · {normalizedGrand.feet} Feet {normalizedGrand.inches} Inches</strong></div>
      </section>
      {sheets.map((sheet, sheetIndex) => {
        const total = sheetTotals[sheetIndex]
        return (
          <section className="card sheet-card" key={sheet.sheetId}>
            <div className="sheet-heading">
              <label>Tree Type<select value={sheet.treeTypeId} onChange={(e) => updateSheetType(sheetIndex, e.target.value)}>{treeTypes.map((type) => <option key={type.id} value={type.id}>{type.name} {type.bangla ? `(${type.bangla})` : ''}</option>)}</select></label>
              <div className="sheet-total"><span>Sheet Total</span><strong>{total.totalLogs} Logs · {formatOutput(total.totalFeet, total.totalInches)}</strong></div>
            </div>
            <div className="table-scroll">
              <table className="sheet-table">
                <thead><tr><th>Length (লম্বা)</th><th>Girth (গোল)</th><th>Feet (ফুট)</th><th>Inches (ইঞ্চি)</th><th>Status</th></tr></thead>
                <tbody>
                  {sheet.logs.map((row, rowIndex) => (
                    <tr key={row.logId}>
                      <td><select value={row.length} onChange={(e) => updateRow(sheetIndex, rowIndex, 'length', e.target.value)}><option value="">-</option>{Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}</select></td>
                      <td><input type="number" min="0" step="0.01" value={row.girth} onChange={(e) => updateRow(sheetIndex, rowIndex, 'girth', e.target.value)} placeholder="Girth" /></td>
                      <td><input readOnly value={row.feet || ''} /></td>
                      <td><input readOnly value={row.inches || ''} /></td>
                      <td>{row.isEdited && <span className="edited-badge">EDITED</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )
      })}
      <button className="secondary add-sheet" onClick={addSheet}><Plus /> Add Tree Sheet</button>
    </>
  )
}

function HistoryPage() {
  const { records, treeTypes } = useApp()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [date, setDate] = useState('')
  const [tree, setTree] = useState('')
  const filtered = records.filter((record) =>
    (!date || record.date === date) &&
    (!tree || record.sheets.some((sheet) => sheet.treeTypeId === tree)) &&
    (!search || record.dealerName.toLowerCase().includes(search.toLowerCase()))
  )
  return (
    <>
      <PageHeader title="Calculation History" subtitle={`${filtered.length} calculation(s)`} action={<button className="primary" onClick={() => navigate('/calculation')}><Plus /> New Calculation</button>} />
      <section className="card filter-bar">
        <label className="search-field"><Search /><input placeholder="Search dealer" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        <label><span>Date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label><span>Tree type</span><select value={tree} onChange={(e) => setTree(e.target.value)}><option value="">All types</option>{treeTypes.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}</select></label>
      </section>
      {filtered.length ? <div className="history-list">{filtered.map((record) => (
        <article className="card history-item" key={record.id}>
          <button className="history-main" onClick={() => navigate(`/calculation/${record.id}`)}>
            <div className="history-avatar">{record.dealerName?.charAt(0)?.toUpperCase() || '?'}</div>
            <div><strong>{record.dealerName}</strong><span>{record.date}</span></div>
            <div className="history-meta"><span>{record.grandTotal.totalLogs} Logs</span><strong>{formatOutput(record.grandTotal.totalFeet, record.grandTotal.totalInches)}</strong></div>
            <div className="sheet-tags">{record.sheets.map((sheet) => <span key={sheet.sheetId}>{sheet.treeTypeName}</span>)}</div>
          </button>
        </article>
      ))}</div> : <div className="card"><EmptyState title="No calculations found" text="Try changing the filters." /></div>}
    </>
  )
}

function DealersPage() {
  const { user, dealers, records, saveLocal } = useApp()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [search, setSearch] = useState('')
  const [message, setMessage] = useState('')
  const [selectedDealer, setSelectedDealer] = useState(null)
  async function addDealer(event) {
    event.preventDefault()
    if (!name.trim()) return
    const now = new Date().toISOString()
    await saveLocal('dealers', { id: makeId('dealer'), userId: user.uid, name: name.trim(), phone: phone.trim(), createdAt: now, updatedAt: now })
    setName(''); setPhone(''); setMessage('Dealer saved.')
  }
  const visible = dealers.filter((dealer) => dealer.name.toLowerCase().includes(search.toLowerCase()) || dealer.phone?.includes(search))
  return (
    <>
      <PageHeader title="Dealer Management" subtitle="Add and find your dealers" />
      <div className="management-grid">
        <section className="card">
          <h2>Add dealer</h2>
          <form className="stack-form" onSubmit={addDealer}>
            <label>Dealer name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter dealer name" required /></label>
            <label>Phone (optional)<input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone number" /></label>
            {message && <div className="success-text"><CheckCircle2 />{message}</div>}
            <button className="primary"><Plus /> Add Dealer</button>
          </form>
        </section>
        <section className="card">
          <div className="card-heading"><h2>All dealers</h2><span className="count-chip">{visible.length}</span></div>
          <label className="search-field full-search"><Search /><input placeholder="Search dealers" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
          <div className="dealer-list">{visible.map((dealer) => (
            <button className="dealer-row" key={dealer.id} onClick={() => setSelectedDealer(selectedDealer?.id === dealer.id ? null : dealer)}>
              <div className="history-avatar">{dealer.name.charAt(0).toUpperCase()}</div>
              <div><strong>{dealer.name}</strong><small>{dealer.phone || 'No phone number'}</small></div>
            </button>
          ))}</div>
          {selectedDealer && <div className="dealer-calculations">
            <strong>Calculations for {selectedDealer.name}</strong>
            {records.filter((record) => record.dealerId === selectedDealer.id).map((record) => (
              <button key={record.id} onClick={() => navigate(`/calculation/${record.id}`)}>
                <span>{record.date}</span>
                <b>{record.grandTotal.totalLogs} logs · {formatOutput(record.grandTotal.totalFeet, record.grandTotal.totalInches)}</b>
              </button>
            ))}
            {!records.some((record) => record.dealerId === selectedDealer.id) && <small>No calculations saved for this dealer.</small>}
          </div>}
        </section>
      </div>
    </>
  )
}

function TreeTypesPage() {
  const { user, treeTypes, saveLocal } = useApp()
  const [name, setName] = useState('')
  const [bangla, setBangla] = useState('')
  const [editing, setEditing] = useState(null)
  function edit(type) {
    setEditing(type)
    setName(type.name)
    setBangla(type.bangla || '')
  }
  async function saveType(event) {
    event.preventDefault()
    if (!name.trim()) return
    const now = new Date().toISOString()
    await saveLocal('treeTypes', {
      id: editing?.id || makeId('type'),
      userId: user.uid,
      name: name.trim(),
      bangla: bangla.trim(),
      isDefault: editing?.isDefault || false,
      createdAt: editing?.createdAt || now,
      updatedAt: now,
    })
    setEditing(null); setName(''); setBangla('')
  }
  return (
    <>
      <PageHeader title="Tree Types" subtitle="Manage types used in calculation sheets" />
      <div className="management-grid">
        <section className="card">
          <h2>{editing ? 'Edit tree type' : 'Add tree type'}</h2>
          <form className="stack-form" onSubmit={saveType}>
            <label>English name<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
            <label>Bengali name (optional)<input value={bangla} onChange={(e) => setBangla(e.target.value)} /></label>
            <button className="primary">{editing ? <><Save /> Save Changes</> : <><Plus /> Add Tree Type</>}</button>
            {editing && <button type="button" className="secondary" onClick={() => { setEditing(null); setName(''); setBangla('') }}>Cancel</button>}
          </form>
        </section>
        <section className="card">
          <div className="card-heading"><h2>All tree types</h2><span className="count-chip">{treeTypes.length}</span></div>
          <div className="type-list">{treeTypes.map((type) => <div key={type.id}><div className="type-icon"><Trees /></div><div><strong>{type.name}</strong><small>{type.bangla || 'Custom type'}</small></div><button onClick={() => edit(type)} aria-label={`Edit ${type.name}`}><Pencil /></button></div>)}</div>
        </section>
      </div>
    </>
  )
}

function PdfPage() {
  const { records } = useApp()
  const visible = records
  return (
    <>
      <PageHeader title="PDF Reports" subtitle="Generate printable calculation reports" />
      {visible.length ? <div className="pdf-list">{visible.map((record) => <section className="card pdf-item" key={record.id}>
        <div className="history-avatar"><FileText /></div>
        <div className="pdf-details"><strong>{record.dealerName}</strong><span>{record.date}</span><small>{record.sheets.length} sheet(s) · {record.grandTotal.totalLogs} logs</small></div>
        <div className="pdf-actions">
          {record.sheets.map((sheet) => <button className="secondary" key={sheet.sheetId} onClick={() => exportIndividualPdf(record, sheet)}><Download /> {sheet.treeTypeName}</button>)}
          <button className="primary" onClick={() => exportDailyPdf(record)}><Download /> Daily report</button>
        </div>
      </section>)}</div> : <div className="card"><EmptyState title="No reports available" text="Save a calculation to generate PDF reports." /></div>}
    </>
  )
}

function BackupPage() {
  const { user, syncPending, isFirebaseConfigured } = useApp()
  const [upload, setUpload] = useState(null)
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState('')
  const [mode, setMode] = useState('merge')
  const [history, setHistory] = useState(null)

  useEffect(() => {
    db.settings.get('backupHistory').then((item) => setHistory(item?.value || null))
  }, [])

  async function createFullBackup() {
    setError(''); setProgress('Preparing backup...')
    try {
      const backup = await createBackup(user.uid)
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `log-calculator-backup-${new Date().toISOString().slice(0, 10)}.json`
      link.click()
      URL.revokeObjectURL(url)
      const value = { lastBackup: backup.backupDate, fileName: link.download, status: 'Success' }
      await db.settings.put({ key: 'backupHistory', value })
      setHistory(value)
      setProgress('Backup downloaded successfully.')
    } catch (err) {
      setError(err.message)
      setProgress('')
    }
  }

  async function selectFile(file) {
    setError(''); setPreview(null); setProgress('')
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.json')) {
      setError('Please select a JSON backup file.')
      return
    }
    try {
      const parsed = JSON.parse(await file.text())
      const counts = validateBackup(parsed)
      setUpload(parsed)
      setPreview({ ...counts, backupDate: parsed.backupDate, dealers: parsed.data.dealers.length, treeTypes: parsed.data.treeTypes.length, records: parsed.data.records.length })
    } catch (err) {
      setUpload(null)
      setError(err.message)
    }
  }

  async function restore() {
    if (!upload) return
    setError(''); setProgress('Validating and restoring...')
    try {
      const counts = validateBackup(upload)
      if (mode === 'replace' && !window.confirm('Replace all current dealers, tree types, and calculation records? This cannot be undone.')) return
      const normalized = upload.data
      if (mode === 'replace') {
        await db.transaction('rw', db.profile, db.dealers, db.treeTypes, db.records, db.pending, async () => {
          await Promise.all([
            db.dealers.where('userId').equals(user.uid).delete(),
            db.treeTypes.where('userId').equals(user.uid).delete(),
            db.records.where('userId').equals(user.uid).delete(),
            db.pending.where('userId').equals(user.uid).delete(),
          ])
          await db.profile.put({ id: user.uid, uid: user.uid, email: user.email, displayName: normalized.profile?.displayName || '' })
          await db.dealers.bulkPut(normalized.dealers.map((item) => ({ ...item, userId: user.uid })))
          await db.treeTypes.bulkPut(normalized.treeTypes.map((item) => ({ ...item, userId: user.uid })))
          await db.records.bulkPut(normalized.records.map((item) => ({ ...item, userId: user.uid })))
        })

        if (isFirebaseConfigured) {
          const remoteCollections = [
            ['dealers', normalized.dealers],
            ['treeTypes', normalized.treeTypes],
            ['records', normalized.records],
          ]
          for (const [collectionName, backupItems] of remoteCollections) {
            const snapshot = await getDocs(collection(firestore, `users/${user.uid}/${collectionName}`))
            const retainedIds = new Set(backupItems.map((item) => item.id))
            for (const remoteDoc of snapshot.docs) {
              if (!retainedIds.has(remoteDoc.id)) {
                await db.pending.add({
                  userId: user.uid,
                  collection: collectionName,
                  docId: remoteDoc.id,
                  operation: 'delete',
                  data: null,
                  updatedAt: new Date().toISOString(),
                })
              }
            }
          }
        }
      } else {
        const existingDealers = await db.dealers.where('userId').equals(user.uid).toArray()
        const existingTypes = await db.treeTypes.where('userId').equals(user.uid).toArray()
        const existingRecords = await db.records.where('userId').equals(user.uid).toArray()
        const conflicts = normalized.dealers.some((item) => existingDealers.some((old) => old.id === item.id)) ||
          normalized.treeTypes.some((item) => existingTypes.some((old) => old.id === item.id)) ||
          normalized.records.some((item) => existingRecords.some((old) => old.id === item.id))
        if (conflicts && !window.confirm('Some records already exist with the same IDs. Merge will keep current records and add only unrelated IDs. Continue?')) return
        await db.dealers.bulkPut(normalized.dealers.filter((item) => !existingDealers.some((old) => old.id === item.id)).map((item) => ({ ...item, userId: user.uid })))
        await db.treeTypes.bulkPut(normalized.treeTypes.filter((item) => !existingTypes.some((old) => old.id === item.id)).map((item) => ({ ...item, userId: user.uid })))
        await db.records.bulkPut(normalized.records.filter((item) => !existingRecords.some((old) => old.id === item.id)).map((item) => ({ ...item, userId: user.uid })))
      }
      if (isFirebaseConfigured) {
        const collections = [
          ['dealers', await db.dealers.where('userId').equals(user.uid).toArray()],
          ['treeTypes', await db.treeTypes.where('userId').equals(user.uid).toArray()],
          ['records', await db.records.where('userId').equals(user.uid).toArray()],
        ]
        for (const [collectionName, items] of collections) {
          for (const item of items) await db.pending.add({ userId: user.uid, collection: collectionName, docId: item.id, operation: 'set', data: item, updatedAt: new Date().toISOString() })
        }
        await syncPending()
      }
      const value = { lastRestore: new Date().toISOString(), fileName: 'Uploaded backup', status: 'Success', mode }
      await db.settings.put({ key: 'backupHistory', value: { ...(history || {}), ...value } })
      setHistory((current) => ({ ...(current || {}), ...value }))
      setProgress(`Restore complete: ${counts.sheetCount} sheets and ${counts.logCount} logs restored.`)
      setUpload(null); setPreview(null)
    } catch (err) {
      setError(err.message)
      setProgress('')
    }
  }

  function dropFile(event) {
    event.preventDefault()
    selectFile(event.dataTransfer.files[0])
  }

  return (
    <>
      <PageHeader title="Backup & Restore" subtitle="Safely export or restore all application data" />
      <div className="backup-grid">
        <section className="card">
          <div className="backup-icon"><DatabaseBackup /></div>
          <h2>Backup Data</h2>
          <p>Download a complete JSON backup containing all your local user-owned records.</p>
          <button className="primary full" onClick={createFullBackup}><Download /> Create Full Backup</button>
          {history?.lastBackup && <div className="backup-history"><strong>Last backup</strong><span>{new Date(history.lastBackup).toLocaleString()}</span><small>{history.fileName} · {history.status}</small></div>}
        </section>
        <section className="card">
          <h2>Restore Data</h2>
          <div className="drop-zone" onDragOver={(event) => event.preventDefault()} onDrop={dropFile} onClick={() => document.getElementById('backup-file').click()}>
            <Upload />
            <strong>Drop JSON backup here</strong>
            <span>or click to browse</span>
            <input id="backup-file" type="file" accept=".json,application/json" onChange={(event) => selectFile(event.target.files[0])} />
          </div>
          {preview && <div className="restore-preview">
            <strong>Backup preview</strong>
            <div><span>Dealers</span><b>{preview.dealers}</b></div><div><span>Tree types</span><b>{preview.treeTypes}</b></div><div><span>Calculation records</span><b>{preview.records}</b></div><div><span>Tree sheets</span><b>{preview.sheetCount}</b></div><div><span>Total logs</span><b>{preview.logCount}</b></div><small>Created {new Date(preview.backupDate).toLocaleString()}</small>
          </div>}
          {preview && <div className="restore-options">
            <label><input type="radio" name="restore-mode" checked={mode === 'merge'} onChange={() => setMode('merge')} /> Merge backup</label>
            <label><input type="radio" name="restore-mode" checked={mode === 'replace'} onChange={() => setMode('replace')} /> Replace existing data</label>
          </div>}
          {error && <div className="alert error"><AlertTriangle />{error}</div>}
          {progress && <div className="alert success"><CheckCircle2 />{progress}</div>}
          {preview && <button className="danger full" onClick={restore}><RotateCcw /> Restore Backup</button>}
          {history?.lastRestore && <div className="backup-history"><strong>Last restore</strong><span>{new Date(history.lastRestore).toLocaleString()}</span><small>{history.mode} · {history.status}</small></div>}
        </section>
      </div>
    </>
  )
}

function SettingsPage() {
  const { user, logout, dealers, treeTypes, syncPending, pendingCount } = useApp()
  const [theme, setTheme] = useState(localStorage.getItem('theme') || 'light')
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('theme', theme)
  }, [theme])
  return (
    <>
      <PageHeader title="Settings" subtitle="Account and application preferences" />
      <div className="settings-grid">
        <section className="card">
          <h2>User profile</h2>
          <div className="profile-row"><div className="history-avatar">{user.email?.charAt(0).toUpperCase()}</div><div><strong>{user.displayName || 'Log Calculator User'}</strong><span>{user.email}</span></div></div>
          <dl className="settings-details"><div><dt>Dealers</dt><dd>{dealers.length}</dd></div><div><dt>Tree types</dt><dd>{treeTypes.length}</dd></div><div><dt>Pending changes</dt><dd>{pendingCount}</dd></div></dl>
        </section>
        <section className="card">
          <h2>Preferences</h2>
          <label className="theme-setting"><span>Theme</span><select value={theme} onChange={(e) => setTheme(e.target.value)}><option value="light">Light</option><option value="dark">Dark</option></select></label>
          <button className="secondary full" onClick={syncPending}><RefreshCw /> Synchronize now</button>
          <button className="danger full" onClick={logout}><LogOut /> Logout</button>
        </section>
      </div>
    </>
  )
}

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <AppShell />
      </BrowserRouter>
    </AppProvider>
  )
}



