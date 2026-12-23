import React, { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { StoreProvider, useStore, exportJSON } from './store.js'
import { captureScroll, restoreScroll } from './navMemory.js'
import { DashboardView } from './views/Dashboard.jsx'
import { MembersView, MemberDetailView } from './views/Members.jsx'
import { ProjectsView, ProjectDetailView } from './views/Projects.jsx'
import { MonthlyView } from './views/Monthly.jsx'
import { ResourcesView } from './views/Resources.jsx'
import { ScheduleView } from './views/Schedule.jsx'
import { MemberStatsView } from './views/MemberStats.jsx'
import { OvertimeView } from './views/Overtime.jsx'
import { SettingsView } from './views/Settings.jsx'
import { ConfirmDialog } from './components.jsx'

const NAV = [
  { key: 'dashboard', label: '首页', icon: '🏡', group: '总览' },
  { key: 'projects', label: '项目管理', icon: '📋', group: '业务管理' },
  { key: 'schedule', label: '项目排期', icon: '🗓️', group: '业务管理' },
  { key: 'memberStats', label: '成员统计', icon: '📊', group: '业务管理' },
  { key: 'overtime', label: '加班时长', icon: '⏰', group: '业务管理' },
  { key: 'members', label: '团队成员', icon: '👥', group: '业务管理', hidden: true },
  { key: 'monthly', label: '月度经营统计', icon: '📈', group: '业务管理', hidden: true },
  { key: 'resources', label: '团队资源调配', icon: '🧩', group: '业务管理', hidden: true },
  { key: 'settings', label: '数据管理', icon: '🗂️', group: '系统' },
]

function syncLabel(sync) {
  if (sync.status === 'connecting') return '正在加载…'
  if (sync.status === 'saving') return '正在保存…'
  if (sync.status === 'offline') return sync.message || '云端未连接 · 仅本机保存'
  return '已保存 · 本机使用'
}

function AppInner() {
  const { state, replaceState, resetAll, sync, syncNow } = useStore()
  const [page, setPage] = useState('dashboard')
  const [pageHistory, setPageHistory] = useState([])   // 应用内访问历史，供「返回」按钮使用
  const [memberId, setMemberId] = useState(null)
  const [projectId, setProjectId] = useState(null)
  const [editProjectId, setEditProjectId] = useState(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [toast, setToast] = useState('')
  const fileRef = useRef(null)
  const pendingRestore = useRef(null)

  const showToast = (msg) => {
    setToast(msg)
    window.setTimeout(() => setToast(''), 3200)
  }

  const handleImportFile = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result)
        if (!Array.isArray(parsed.projects) || !Array.isArray(parsed.members)) throw new Error('文件格式不正确')
        replaceState(parsed)
        const ot = parsed.overtime || {}
        const otCount = (Array.isArray(ot.records) ? ot.records.length : 0) + (Array.isArray(ot.comp) ? ot.comp.length : 0)
        showToast(`导入成功：${parsed.projects.length} 个项目、${parsed.members.length} 位成员、${Array.isArray(parsed.todos) ? parsed.todos.length : 0} 条待办、${otCount} 条加班/调休记录`)
      } catch (err) {
        showToast(`导入失败：${err.message}`)
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  const clearSubViews = () => {
    setMemberId(null)
    setProjectId(null)
    setEditProjectId(null)
    setSidebarOpen(false)
  }
  // 每次进入子页面/切换导航，先拍下「进入时的地方」：滚动位置 + 内部滚动容器 + 点击锚点
  const pushHistory = (from) => setPageHistory((h) => [...h, { page: from, snap: captureScroll() }].slice(-20))

  const navigate = (key) => {
    if (key !== page) pushHistory(page)
    setPage(key)
    clearSubViews()
  }

  // 视图标识：同一导航页内进出详情页也会变化，用于触发位置还原
  const viewKey = `${page}|${memberId || ''}|${projectId || ''}|${editProjectId || ''}`

  // 页面重渲染后原位还原；连续几帧兜底，避免内容异步撑开导致偏移
  useLayoutEffect(() => {
    const snap = pendingRestore.current
    if (!snap) return
    let frames = 0
    let raf = 0
    const run = () => {
      restoreScroll(snap)
      frames += 1
      if (frames < 4) raf = requestAnimationFrame(run)
      else pendingRestore.current = null
    }
    run()
    return () => cancelAnimationFrame(raf)
  }, [viewKey])

  // 返回上一个访问过的页面，并精确回到点击进入时的位置（返回本身不压栈）
  const goBack = () => {
    const last = pageHistory[pageHistory.length - 1]
    const prev = last ? last.page : 'dashboard'
    pendingRestore.current = last ? last.snap : { x: 0, y: 0, inner: [], anchor: null }
    if (last) setPageHistory((h) => h.slice(0, -1))
    setPage(prev)
    clearSubViews()
  }

  // 进入详情也压栈：即使在同一导航页内切换，返回也能回到进入前的列表
  const openMember = (id) => { pushHistory(page); setMemberId(id); setProjectId(null); setPage('members') }
  const openProject = (id) => { pushHistory(page); setProjectId(id); setMemberId(null); setPage('projects') }
  const editProject = (id) => { pushHistory(page); setEditProjectId(id); setMemberId(null); setProjectId(null); setPage('projects') }

  const backKey = pageHistory.length ? pageHistory[pageHistory.length - 1].page : null
  const backTo = backKey ? (NAV.find((n) => n.key === backKey)?.label || '上一页') : null
  const canBack = !!backTo || page !== 'dashboard'

  const groups = [...new Set(NAV.map((n) => n.group))]

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark"><img src="./avatar.jpg" alt="素来有调" /></div>
          <div>
            <h1>素来有调</h1>
            <span>SU LAI YOU DIAO</span>
          </div>
        </div>
        <nav>
          {groups.map((g) => (
            <div className="nav-group" key={g}>
              <div className="nav-group-label">{g}</div>
              {NAV.filter((n) => n.group === g && !n.hidden).map((n) => (
                <button key={n.key} className={`nav-item ${page === n.key ? 'active' : ''}`} onClick={() => navigate(n.key)}>
                  <span className="nav-icon">{n.icon}</span>
                  {n.label}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="side-status">
            <span className={`pulse ${sync.status === 'offline' ? 'offline' : ''}`} />
            {syncLabel(sync)}
          </div>
          <div className="side-meta">{state.projects.length} 个项目 · {state.members.length} 位成员</div>
        </div>
      </aside>

      {sidebarOpen && <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />}

      <main className="main">
        <header className="topbar">
          <button className="mobile-menu" onClick={() => setSidebarOpen(true)}>☰</button>
          <div className="topbar-title">{NAV.find((n) => n.key === page)?.label || '工作台'}</div>
          <div className="topbar-right">
            <span className="topbar-date">{new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })}</span>
            <button
              className={`sync-chip sync-${sync.status}`}
              title={sync.message || '数据仅保存在本机浏览器'}
              onClick={() => syncNow()}
            >
              {sync.status === 'connecting' ? '☁️ 连接中' : sync.status === 'saving' ? '☁️ 同步中' : sync.status === 'offline' ? '💾 本机保存' : '☁️ 已同步'}
            </button>
            <input ref={fileRef} type="file" accept="application/json,.json" onChange={handleImportFile} style={{ display: 'none' }} />
            <button className="btn btn-outline btn-sm" onClick={() => fileRef.current?.click()}>导入数据</button>
            <button className="btn btn-outline btn-sm" onClick={() => exportJSON(state, `素来有调数据备份_${new Date().toISOString().slice(0, 10)}.json`)}>导出数据</button>
          </div>
        </header>

        <div className="content">
          <div className="page-backbar">
            <button
              className="btn btn-back"
              onClick={goBack}
              disabled={!canBack}
              title={backTo ? `返回上一个访问的页面：${backTo}` : '已在工作台首页'}
            >
              返回
            </button>
            <span className="backbar-hint">{backTo ? '返回上一个访问的页面' : '已在工作台首页'}</span>
          </div>
          {page === 'dashboard' && <DashboardView onOpenProject={openProject} onOpenMember={openMember} onNavigate={navigate} />}
          {page === 'members' && (memberId
            ? <MemberDetailView memberId={memberId} onBack={goBack} />
            : <MembersView onOpenMember={openMember} />)}
          {page === 'projects' && (projectId
            ? <ProjectDetailView projectId={projectId} onBack={goBack} onEdit={editProject} />
            : <ProjectsView onOpenProject={openProject} initialEditId={editProjectId} onEditHandled={() => setEditProjectId(null)} />)}
          {page === 'monthly' && <MonthlyView />}
          {page === 'resources' && <ResourcesView onOpenMember={openMember} />}
          {page === 'schedule' && <ScheduleView onOpenProject={openProject} />}
          {page === 'memberStats' && <MemberStatsView onOpenProject={openProject} />}
          {page === 'overtime' && <OvertimeView />}
          {page === 'settings' && <SettingsView onReset={() => setConfirmReset(true)} onImport={replaceState} />}
        </div>
      </main>

      {toast && <div className="toast">{toast}</div>}

      {confirmReset && (
        <ConfirmDialog
          title="重置全部数据"
          message="将清空本机的所有项目数据、全部待办事项、全部加班与调休记录，并把成员档案与各类名录恢复为空白状态。此操作不可撤销，请先导出备份。"
          onCancel={() => setConfirmReset(false)}
          onConfirm={() => { resetAll(); setConfirmReset(false); navigate('dashboard') }}
        />
      )}
    </div>
  )
}

export default function App() {
  return <StoreProvider><AppInner /></StoreProvider>
}
