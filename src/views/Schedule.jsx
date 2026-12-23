import React, { useMemo, useState, useEffect, useLayoutEffect, useRef } from 'react'
import { useViewState } from '../navMemory.js'
import {
  useStore, PROJECT_TYPES, PROJECT_STATUS, MEMBER_STATUS, isBoardProject, isProgressComplete,
  projectStatus, isOverdue, isDueSoon, daysUntil, todayStr, monthNow, monthBounds,
  formatDate, formatMoney, addDays, roleDisplayName, getDesignerIds,
  projectTypeLabel, projectTypeBadgeColor
} from '../store.js'
import { Card, Badge, StatusBadge, EmptyState, Field, Input, Select, FilterBar, FilterItem, SectionTitle, ProgressBar } from '../components.jsx'

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']

// 项目专属色板：每个项目分配一种颜色，月历 / 周历 / 甘特图 / 首页保持一致
// 配色取自 color.screenhue.com 的协调方案（Macaron Shelf / Pastel Rainbow / Soft Spectrum /
// Poolside / Fresh Sprout / Cloud Nine / Peony Bloom / Lilac Garden / Tulip Field / Lemonade Stand）：
// bg 为方案浅色卡、fg 为同色相深色卡（文字对比度均 >= 4.5）、bar 为方案主色（色标圆点）。
// 12 色按色相交错排列，两两 RGB 距离 >= 40，保证日历里相邻条目背景色不相似。
// hue 为色相角（0-360），用于让日历中相邻条目的背景色拉开差距
export const PROJECT_PALETTE = [
  { bg: '#FF8A65', fg: '#3E2723', bar: '#CC5500', hue: 14 }, // Lemonade Stand · 珊瑚橙
  { bg: '#BAFFC9', fg: '#1B4332', bar: '#6BCB77', hue: 133 }, // Pastel Rainbow · 浅薄荷
  { bg: '#F7B267', fg: '#3E2723', bar: '#F4A261', hue: 31 }, // Tulip Field · 蜜橙
  { bg: '#7FD8F5', fg: '#05445E', bar: '#1B98E0', hue: 195 }, // Poolside · 晴青
  { bg: '#FDE68A', fg: '#6F5333', bar: '#F9D949', hue: 48 }, // Soft Spectrum · 奶油黄
  { bg: '#E8F7FF', fg: '#1B4965', bar: '#64B5F6', hue: 201 }, // Poolside · 冰蓝
  { bg: '#FFFFBA', fg: '#556B2F', bar: '#FFD93D', hue: 60 }, // Pastel Rainbow · 柠檬黄
  { bg: '#C4D3EA', fg: '#0D47A1', bar: '#51627E', hue: 216 }, // Cloud Nine · 雾霭蓝
  { bg: '#B5D99C', fg: '#1B4332', bar: '#8BC34A', hue: 95 }, // Peony Bloom · 苹果绿
  { bg: '#B8A1D9', fg: '#3A0CA3', bar: '#9D4EDD', hue: 265 }, // Lilac Garden · 淡紫
  { bg: '#8CC084', fg: '#1B4332', bar: '#52B788', hue: 112 }, // Fresh Sprout · 草绿
  { bg: '#F7C5CC', fg: '#9B2335', bar: '#F08A9C', hue: 352 }, // Macaron Shelf · 马卡龙粉
]

// 按开始日期依次取色：优先让「同一天会出现（日期区间重叠）」的项目背景色差距最大，
// 再用使用次数做均衡，避免只有少数几种颜色反复出现；各视图用全量项目调用，结果一致
export function buildProjectColors(projects) {
  const map = {}
  const n = PROJECT_PALETTE.length
  const usage = new Array(n).fill(0)
  const infos = [...projects]
    .sort((a, b) => String(a.startDate || '').localeCompare(String(b.startDate || ''))
      || String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN'))
    .map((p) => ({ p, s: String(p.startDate || ''), e: String(p.endDate || ''), colorIdx: null }))
  infos.forEach((info, idx) => {
    const neighbors = infos.slice(0, idx).filter((o) => info.s && o.e && info.s <= o.e && o.s <= info.e)
    const neighborColors = new Set(neighbors.map((o) => o.colorIdx))
    let best = 0
    let bestScore = -Infinity
    for (let i = 0; i < n; i++) {
      let minD = 120
      for (const o of neighbors) minD = Math.min(minD, bgDistance(PROJECT_PALETTE[i].bg, PROJECT_PALETTE[o.colorIdx].bg))
      // 同天共现的项目绝不复用同一颜色；其余情况取色差最大、使用较少的颜色
      const score = (neighborColors.has(i) ? -1000 : 0) + minD - usage[i]
      if (score > bestScore) { bestScore = score; best = i }
    }
    info.colorIdx = best
    usage[best] += 1
    map[info.p.id] = PROJECT_PALETTE[best]
  })
  return map
}

function bgRgb(hex) {
  const m = /^#([\da-f]{6})$/i.exec(hex || '')
  if (!m) return null
  return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)]
}

function bgDistance(a, b) {
  const x = bgRgb(a), y = bgRgb(b)
  if (!x || !y) return 999
  return Math.sqrt((x[0] - y[0]) ** 2 + (x[1] - y[1]) ** 2 + (x[2] - y[2]) ** 2)
}

// 日历格子内按颜色错开显示顺序：保留首条（开始日期最早），其后每次挑与上一个背景色差距最大的项目，
// 保证上下相邻的条目颜色不相似；只影响日历内显示顺序，不改变任何统计口径
export function spreadByColor(list, colorMap) {
  if (!Array.isArray(list) || list.length < 3) return list
  const rest = list.slice(1)
  const out = [list[0]]
  let prev = (colorMap[list[0].id] || PROJECT_PALETTE[0]).bg
  while (rest.length) {
    let best = 0
    let bestScore = -1
    for (let i = 0; i < rest.length; i++) {
      const score = bgDistance(prev, (colorMap[rest[i].id] || PROJECT_PALETTE[0]).bg)
      if (score > bestScore) { bestScore = score; best = i }
    }
    const [picked] = rest.splice(best, 1)
    out.push(picked)
    prev = (colorMap[picked.id] || PROJECT_PALETTE[0]).bg
  }
  return out
}

function ProjectColorLegend({ projects, colorMap }) {
  const list = projects.filter((p) => colorMap[p.id])
  if (!list.length) return null
  return (
    <div className="cal-legend">
      <span className="cal-legend-title">项目色标</span>
      <div className="cal-legend-items">
        {list.map((p) => (
          <span key={p.id} className="cal-legend-item" title={p.name}>
            <i style={{ background: colorMap[p.id].bar }} />
            {p.name}
          </span>
        ))}
      </div>
    </div>
  )
}

export function ScheduleView({ onOpenProject }) {
  const { state } = useStore()
  const { projects, members } = state
  const today = todayStr()
  const [mode, setMode] = useViewState('schedule', 'mode', 'month')
  const [ym, setYm] = useViewState('schedule', 'ym', monthNow)
  const [weekStart, setWeekStart] = useViewState('schedule', 'weekStart', () => {
    const d = new Date(today + 'T00:00:00')
    const day = d.getDay() || 7
    d.setDate(d.getDate() - day + 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  })
  const [filters, setFilters] = useViewState('schedule', 'filters', { member: '', role: '', type: '', status: '' })

  const filtered = useMemo(() => projects.filter((p) => {
    // 与首页看板 / 成员统计同一口径：未成交、已完成、已取消及进度 100% 的项目
    // 均不进入排期视图（月历 / 周历 / 甘特图 / 色标 / 当日完整项目）
    if (!isBoardProject(p)) return false
    if (isProgressComplete(p)) return false
    if (filters.type && p.type !== filters.type) return false
    if (filters.status && projectStatus(p) !== filters.status) return false
    if (filters.role === 'designer' && getDesignerIds(p).length === 0) return false
    if (filters.role && filters.role !== 'designer' && !p[filters.role]) return false
    if (filters.member && !getDesignerIds(p).includes(filters.member)) return false
    return true
  }), [projects, filters])

  const projectColors = useMemo(() => buildProjectColors(projects), [projects])

  const memberOptions = [
    { value: '', label: '全部成员' },
    ...members.map((m) => ({ value: m.id, label: `${m.name}（${m.role}）` })),
  ]

  const control = (
    <FilterBar>
      <FilterItem label="日历视图">
        <Select value={mode} onChange={(e) => setMode(e.target.value)} options={[
          { value: 'month', label: '月度日历' }, { value: 'week', label: '周度日历' },
        ]} />
      </FilterItem>
      {mode === 'month' && <FilterItem label="月份"><Input type="month" value={ym} onChange={(e) => setYm(e.target.value)} /></FilterItem>}
      {mode === 'week' && <FilterItem label="周起始"><Input type="date" value={weekStart} onChange={(e) => setWeekStart(e.target.value)} /></FilterItem>}
      <FilterItem label="设计师"><Select value={filters.member} onChange={(e) => setFilters({ ...filters, member: e.target.value })} options={memberOptions} /></FilterItem>
      <FilterItem label="类型"><Select value={filters.type} onChange={(e) => setFilters({ ...filters, type: e.target.value })} options={[{ value: '', label: '全部类型' }, ...PROJECT_TYPES]} /></FilterItem>
      <FilterItem label="状态"><Select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} options={[{ value: '', label: '全部状态' }, ...PROJECT_STATUS]} /></FilterItem>
    </FilterBar>
  )

  const projectDot = (p) => {
    const c = projectColors[p.id] || PROJECT_PALETTE[0]
    const overdue = isOverdue(p, today)
    return (
      <span
        className={`cal-pill ${overdue ? 'overdue' : ''}`}
        style={{ background: c.bg, color: c.fg }}
        title={`${p.name}｜${p.startDate} ~ ${p.endDate}｜${projectStatus(p)}｜${p.progress}%${overdue ? '｜已逾期' : ''}`}
        onClick={(e) => { e.stopPropagation(); onOpenProject(p.id) }}
      >
        {overdue ? '⚠️ ' : ''}{p.name}
      </span>
    )
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>项目排期</h1>
          <p>上方日历（月度 / 周度切换）与下方独立甘特图卡片共用同一项目数据 · 未成交 / 已完成 / 已取消 / 进度 100% 的项目不显示 · 修改项目时间后自动联动</p>
        </div>
      </div>

      <Card title="筛选" extra={control} />

      {/* 日历卡片：月度 / 周度由筛选栏切换，始终显示 */}
      {mode === 'month' && <MonthCalendar ym={ym} filtered={filtered} projectDot={projectDot} today={today} members={members} projectColors={projectColors} onOpenProject={onOpenProject} />}
      {mode === 'week' && <WeekCalendar start={weekStart} filtered={filtered} projectDot={projectDot} today={today} members={members} onShift={setWeekStart} projectColors={projectColors} />}

      {/* 甘特图独立成卡片，常驻在日历卡片下方，与日历共用同一份筛选数据 */}
      <GanttChart projects={filtered} today={today} members={members} onOpenProject={onOpenProject} projectColors={projectColors} />
    </div>
  )
}

function MonthCalendar({ ym, filtered, projectDot, today, members, projectColors, onOpenProject }) {
  const [selected, setSelected] = useViewState('scheduleMonth', 'selected', today)
  // 切换月份时把选中日调整到该月，避免面板显示与日历不一致
  useEffect(() => {
    if (selected.slice(0, 7) === ym) return
    setSelected(today.slice(0, 7) === ym ? today : `${ym}-01`)
  }, [ym])

  const [y, m] = ym.split('-').map(Number)
  const first = new Date(y, m - 1, 1)
  const startOffset = (first.getDay() || 7) - 1
  const daysInMonth = new Date(y, m, 0).getDate()
  // 按当月实际需要的周数渲染，不再固定 6 行
  const weeks = Math.ceil((startOffset + daysInMonth) / 7)
  const startDate = new Date(y, m - 1, 1 - startOffset)
  const cells = []
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(startDate)
    d.setDate(startDate.getDate() + i)
    const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const inMonth = d.getMonth() === m - 1
    const ps = filtered
      .filter((p) => p.startDate && p.endDate && p.startDate <= ds && p.endDate >= ds)
      .sort((a, b) => (a.startDate || '').localeCompare(b.startDate || '') || String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN'))
    cells.push({ ds, day: d.getDate(), inMonth, ps: spreadByColor(ps, projectColors) })
  }
  const selectedCell = cells.find((c) => c.ds === selected)
  const selectedProjects = selectedCell
    ? selectedCell.ps
    : filtered.filter((p) => p.startDate && p.endDate && p.startDate <= selected && p.endDate >= selected)

  return (
    <Card title={`${ym} 月度日历`} subtitle="点击任意日期查看当日完整项目 · 点击项目条可直接查看详情">
      <div className="calendar">
        <div className="cal-weekdays">{WEEKDAYS.map((w) => <div key={w}>周{w}</div>)}</div>
        <div className="cal-grid">
          {cells.map((c) => (
            <div
              key={c.ds}
              className={`cal-cell ${c.inMonth ? '' : 'outside'} ${c.ds === today ? 'today' : ''} ${c.ds === selected ? 'selected' : ''}`}
              onClick={() => setSelected(c.ds)}
            >
              <div className="cal-day">
                <span className="cal-day-num">{c.day}</span>
                {c.ds === today && <span className="cal-day-today">今天</span>}
                {c.ps.length > 0 && <span className="cal-day-count">{c.ps.length} 项</span>}
              </div>
              <div className="cal-events">
                {c.ps.map((p) => <div key={p.id} className="cal-event">{projectDot(p)}</div>)}
                {c.ps.length === 0 && <div className="cal-empty">—</div>}
              </div>
            </div>
          ))}
        </div>
      </div>
      <DayDetailPanel
        ds={selected}
        projects={selectedProjects}
        members={members}
        projectColors={projectColors}
        today={today}
        onOpenProject={onOpenProject}
        onGoToday={() => setSelected(today)}
      />
      <ProjectColorLegend projects={filtered} colorMap={projectColors} />
    </Card>
  )
}

// 当日完整项目面板：显示选中日期的全部项目及完整字段，不受日历格子空间限制
function DayDetailPanel({ ds, projects, members, projectColors, today, onOpenProject, onGoToday }) {
  const d = new Date(ds + 'T00:00:00')
  const weekLabel = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]
  return (
    <div className="day-panel">
      <div className="day-panel-head">
        <div className="day-panel-title">
          <b>{ds}</b>
          <span className="day-panel-sub">{weekLabel} · 当日完整项目</span>
          <Badge color={projects.length ? 'blue' : 'gray'} dot={false}>{projects.length} 个项目</Badge>
        </div>
        {ds !== today && today.slice(0, 7) === ds.slice(0, 7) && (
          <button className="btn btn-ghost btn-sm" onClick={onGoToday}>回到今天</button>
        )}
      </div>
      {projects.length === 0
        ? <div className="day-panel-empty"><EmptyState text="该日期没有进行中的项目" /></div>
        : (
          <div className="day-projects">
            {projects.map((p) => {
              const c = projectColors[p.id] || PROJECT_PALETTE[0]
              const overdue = isOverdue(p, today)
              const soon = !overdue && isDueSoon(p, today)
              const designers = getDesignerIds(p)
                .map((id) => members.find((mm) => mm.id === id)?.name)
                .filter(Boolean)
              return (
                <div key={p.id} className="day-project" onClick={() => onOpenProject(p.id)}>
                  <span className="day-project-bar" style={{ background: c.bar }} />
                  <div className="day-project-main">
                    <div className="day-project-top">
                      <b className="day-project-name">{p.name}</b>
                      <Badge color={projectTypeBadgeColor(p.type)} dot={false}>{projectTypeLabel(p.type)}</Badge>
                      <StatusBadge status={projectStatus(p)} />
                      {overdue && <Badge color="red" dot={false}>⚠️ 已逾期</Badge>}
                      {soon && <Badge color="amber" dot={false}>临期</Badge>}
                    </div>
                    <div className="day-project-meta">
                      <span>周期 <b>{p.startDate || '—'} ~ {p.endDate || '—'}</b></span>
                      <span>进度 <b>{p.progress || 0}%</b></span>
                      <span>负责人 <b>{roleDisplayName(p, 'lead', members) || '—'}</b></span>
                      <span>策划 <b>{roleDisplayName(p, 'planner', members) || '—'}</b></span>
                      <span>执行 <b>{roleDisplayName(p, 'executor', members) || '—'}</b></span>
                      <span>设计师 <b>{designers.length ? designers.join('、') : '—'}</b></span>
                      {p.dealStatus === '已成交' && <span>成交 <b>{formatMoney(p.dealAmount)}</b></span>}
                    </div>
                    <div className="day-project-progress"><ProgressBar value={p.progress || 0} /></div>
                  </div>
                  <span className="day-project-go">查看详情 →</span>
                </div>
              )
            })}
          </div>
        )}
    </div>
  )
}

function WeekCalendar({ start, filtered, projectDot, today, members, onShift, projectColors }) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const ds = addDays(start, i)
    const ps = filtered.filter((p) => p.startDate && p.endDate && p.startDate <= ds && p.endDate >= ds)
    return { ds, label: `${['周一','周二','周三','周四','周五','周六','周日'][i]} ${ds.slice(5)}`, ps: spreadByColor(ps, projectColors) }
  })
  return (
    <Card
      title={`周度日历 · ${start} ~ ${addDays(start, 6)}`}
      extra={
        <div className="btn-group">
          <button className="btn btn-outline btn-sm" onClick={() => onShift(addDays(start, -7))}>← 上一周</button>
          <button className="btn btn-outline btn-sm" onClick={() => onShift(today)}>本周</button>
          <button className="btn btn-outline btn-sm" onClick={() => onShift(addDays(start, 7))}>下一周 →</button>
        </div>
      }
    >
      <div className="week-grid">
        {days.map((d) => (
          <div className={`week-col ${d.ds === today ? 'today' : ''}`} key={d.ds}>
            <div className="week-head">{d.label}</div>
            <div className="week-body">
              {d.ps.length === 0 && <div className="week-empty">无项目</div>}
              {d.ps.map((p) => <div key={p.id} className="week-event">{projectDot(p)}</div>)}
            </div>
          </div>
        ))}
      </div>
      <ProjectColorLegend projects={filtered} colorMap={projectColors} />
    </Card>
  )
}

// 甘特图缩放档位：日期列宽 / 行高 / 色条高 / 日期字号一起联动
// 左侧「项目名称 / 负责人」为冻结列：宽度恒定，不随缩放变化，横向滚动与缩放时始终固定不动
const GANTT_ZOOM_STEPS = [
  { label: '60%',  day: 20, row: 30, bar: 16, font: 9 },
  { label: '80%',  day: 25, row: 34, bar: 19, font: 9.5 },
  { label: '100%', day: 30, row: 40, bar: 22, font: 10 },
  { label: '125%', day: 38, row: 48, bar: 26, font: 11 },
  { label: '150%', day: 45, row: 56, bar: 30, font: 12 },
  { label: '200%', day: 60, row: 70, bar: 38, font: 13 },
]
// 冻结列固定宽度：足够让项目名称 / 负责人换行完整显示，且缩放时保持不变
const GANTT_NAME_W = 260

function GanttChart({ projects, today, members, onOpenProject, projectColors }) {
  const [range, setRange] = useViewState('scheduleGantt', 'range', 120)
  const [zoomIdx, setZoomIdx] = useViewState('scheduleGantt', 'zoomIdx', 2)
  const [selectedProjectId, setSelectedProjectId] = useViewState('scheduleGantt', 'selectedProjectId', null)
  const [selectedDate, setSelectedDate] = useViewState('scheduleGantt', 'selectedDate', null)
  const scrollRef = useRef(null)
  const metricsRef = useRef(null)

  const z = GANTT_ZOOM_STEPS[zoomIdx]
  const dayW = z.day
  const rowH = z.row
  const barH = z.bar
  const nameW = GANTT_NAME_W

  const sorted = useMemo(() => [...projects].filter((p) => p.startDate && p.endDate).sort((a, b) => a.startDate.localeCompare(b.startDate)), [projects])

  // Ctrl / ⌘ + 滚轮缩放：用原生 passive:false 监听才能阻止浏览器整页缩放
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onWheel = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return
      e.preventDefault()
      setZoomIdx((i) => Math.max(0, Math.min(GANTT_ZOOM_STEPS.length - 1, i + (e.deltaY < 0 ? 1 : -1))))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [sorted.length])

  // 缩放后保持「视口中心那一天」不动，避免表格一放大视野就跳走
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el || !metricsRef.current) { metricsRef.current = { dayW, nameW }; return }
    const prev = metricsRef.current
    if (prev.dayW !== dayW || prev.nameW !== nameW) {
      const centerDay = (el.scrollLeft + el.clientWidth / 2 - prev.nameW) / prev.dayW
      el.scrollLeft = Math.max(0, nameW + centerDay * dayW - el.clientWidth / 2)
    }
    metricsRef.current = { dayW, nameW }
  }, [dayW, nameW])

  // Esc 取消选中
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { setSelectedProjectId(null); setSelectedDate(null) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const selectDate = (ds) => {
    setSelectedDate((prev) => (prev === ds ? null : ds))
    setSelectedProjectId(null)
  }
  const selectProject = (id) => {
    setSelectedProjectId((prev) => (prev === id ? null : id))
    setSelectedDate(null)
  }
  const clearSelection = () => { setSelectedProjectId(null); setSelectedDate(null) }

  const scrollToToday = (index) => {
    const el = scrollRef.current
    if (!el) return
    el.scrollTo({ left: Math.max(0, index * dayW - el.clientWidth / 3), behavior: 'smooth' })
  }
  const fitWidth = (total) => {
    const el = scrollRef.current
    if (!el) return
    const target = (el.clientWidth - nameW) / Math.max(1, total)
    let best = 0, diff = Infinity
    GANTT_ZOOM_STEPS.forEach((s, i) => {
      const d = Math.abs(s.day - target)
      if (d < diff) { diff = d; best = i }
    })
    setZoomIdx(best)
  }

  if (!sorted.length) {
    return <Card title="项目甘特图"><EmptyState text="暂无包含日期的项目数据" /></Card>
  }

  let min = sorted.reduce((a, p) => (p.startDate < a ? p.startDate : a), sorted[0].startDate)
  let max = sorted.reduce((a, p) => (p.endDate > a ? p.endDate : a), sorted[0].endDate)
  if (today < min) min = today
  if (today > max) max = today
  const start = addDays(min, -3)
  const totalDays = Math.min(range, Math.max(30, Math.round((new Date(max) - new Date(min)) / 86400000) + 10))
  const dates = Array.from({ length: totalDays }, (_, i) => addDays(start, i))
  const todayIndex = dates.indexOf(today)

  const monthGroups = []
  dates.forEach((ds, i) => {
    const key = ds.slice(0, 7)
    const last = monthGroups[monthGroups.length - 1]
    if (last && last.key === key) last.count += 1
    else monthGroups.push({ key, count: 1, startIndex: i })
  })

  const selectedProject = selectedProjectId ? sorted.find((p) => p.id === selectedProjectId) : null
  const dayProjects = selectedDate
    ? sorted.filter((p) => p.startDate <= selectedDate && p.endDate >= selectedDate)
    : []
  const panelProjects = selectedProject ? [selectedProject] : dayProjects
  const hasSelection = !!selectedDate || !!selectedProject
  const selectedWeekLabel = selectedDate ? `周${WEEKDAYS[(new Date(selectedDate + 'T00:00:00').getDay() + 6) % 7]}` : ''

  return (
    <Card title="项目甘特图" subtitle="色条为项目专属色 · 左侧项目名称 / 负责人列固定不动且完整显示 · 点击日期 / 项目行即可选中查看 · 红色描边为逾期，虚线为今天">
      <div className="gantt-toolbar">
        <div className="btn-group">
          <button className="btn btn-outline btn-sm" disabled={zoomIdx === 0} onClick={() => setZoomIdx((i) => i - 1)} title="缩小（Ctrl + 滚轮向下）">− 缩小</button>
          <span className="gantt-zoom-label" title="当前表格缩放比例">{z.label}</span>
          <button className="btn btn-outline btn-sm" disabled={zoomIdx === GANTT_ZOOM_STEPS.length - 1} onClick={() => setZoomIdx((i) => i + 1)} title="放大（Ctrl + 滚轮向上）">＋ 放大</button>
        </div>
        <div className="btn-group">
          <button className="btn btn-ghost btn-sm" disabled={zoomIdx === 2} onClick={() => setZoomIdx(2)}>重置</button>
          <button className="btn btn-ghost btn-sm" onClick={() => fitWidth(totalDays)}>适应宽度</button>
          <button className="btn btn-ghost btn-sm" onClick={() => { if (todayIndex >= 0) { scrollToToday(todayIndex); setSelectedDate(today); setSelectedProjectId(null) } }}>回到今天</button>
        </div>
        <FilterItem label="显示天数">
          <Select value={range} onChange={(e) => setRange(Number(e.target.value))} options={[{ value: 60, label: '60 天' }, { value: 120, label: '120 天' }, { value: 240, label: '240 天' }]} />
        </FilterItem>
        <span className="muted gantt-toolbar-note">共 {sorted.length} 个项目 · 横向可滚动 · Ctrl + 滚轮缩放</span>
      </div>
      <div className="gantt-scroll" ref={scrollRef}>
        <div
          className="gantt-inner"
          style={{
            width: nameW + totalDays * dayW,
            '--name-w': `${nameW}px`, '--day-w': `${dayW}px`,
            '--row-h': `${rowH}px`, '--bar-h': `${barH}px`, '--day-font': `${z.font}px`,
          }}
        >
          <div className="gantt-header">
            <div className="gantt-name gantt-head-cell">项目名称 / 负责人</div>
            <div className="gantt-timeline">
              <div className="gantt-months">
                {monthGroups.map((g) => <div key={g.key} style={{ width: g.count * dayW }}>{g.key}</div>)}
              </div>
              <div className="gantt-days">
                {dates.map((ds) => {
                  const d = new Date(ds + 'T00:00:00')
                  const wd = d.getDay()
                  return (
                    <button
                      type="button"
                      key={ds}
                      className={`gantt-day ${wd === 0 || wd === 6 ? 'weekend' : ''} ${ds === today ? 'today' : ''} ${ds === selectedDate ? 'selected' : ''}`}
                      style={{ width: dayW }}
                      onClick={() => selectDate(ds)}
                      title={`${ds} 周${WEEKDAYS[(wd + 6) % 7]} · 点击查看当日项目`}
                    >{d.getDate()}</button>
                  )
                })}
              </div>
            </div>
          </div>
          <div className="gantt-body">
            {/* 背景层：周末 / 今天 / 选中列高亮、日界线与今天竖线，一次渲染即可贯穿所有行 */}
            <div className="gantt-overlay" aria-hidden="true">
              {dates.map((ds, i) => {
                const wd = new Date(ds + 'T00:00:00').getDay()
                const cls = ds === selectedDate ? 'selected' : ds === today ? 'today' : (wd === 0 || wd === 6) ? 'weekend' : ''
                if (!cls) return null
                return <div key={ds} className={`gantt-col ${cls}`} style={{ left: i * dayW, width: dayW }} />
              })}
              {todayIndex >= 0 && <div className="gantt-today-line" style={{ left: todayIndex * dayW + dayW / 2 }} />}
            </div>
            {sorted.map((p) => {
              const sIdx = dates.indexOf(p.startDate)
              const eIdx = dates.indexOf(p.endDate)
              const from = sIdx >= 0 ? sIdx : 0
              const to = eIdx >= 0 ? eIdx : 0
              const left = from * dayW
              const width = Math.max(dayW, (to - from + 1) * dayW)
              const lead = roleDisplayName(p, 'lead', members)
              const c = projectColors[p.id] || PROJECT_PALETTE[0]
              const overdue = isOverdue(p, today)
              const isSelected = p.id === selectedProjectId
              return (
                <div
                  className={`gantt-row ${isSelected ? 'selected' : ''}`}
                  key={p.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  onClick={() => selectProject(p.id)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectProject(p.id) } }}
                  title={`点击选中「${p.name}」（再点一次或按 Esc 取消）`}
                >
                  <div className="gantt-name">
                    <b title={p.name}>{p.name}</b>
                    <small title={`${lead || '—'} · ${projectStatus(p)} · ${p.progress || 0}%`}>{lead || '—'} · {projectStatus(p)} · {p.progress || 0}%</small>
                  </div>
                  <div className="gantt-track">
                    <div
                      className={`gantt-bar ${isSelected ? 'selected' : ''} ${overdue ? 'overdue' : ''}`}
                      style={{ left, width, background: c.bar }}
                      title={`${p.name} ${p.startDate}~${p.endDate}${overdue ? '（已逾期）' : ''} · 点击选中`}
                    >
                      <span>{p.progress}%</span>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {hasSelection ? (
        <div className="day-panel gantt-panel">
          <div className="day-panel-head">
            <div className="day-panel-title">
              {selectedProject ? (
                <>
                  <b>{selectedProject.name}</b>
                  <span className="day-panel-sub">项目信息</span>
                  <Badge color={projectTypeBadgeColor(selectedProject.type)} dot={false}>{projectTypeLabel(selectedProject.type)}</Badge>
                </>
              ) : (
                <>
                  <b>{selectedDate}</b>
                  <span className="day-panel-sub">{selectedWeekLabel} · 当日完整项目</span>
                  <Badge color={dayProjects.length ? 'blue' : 'gray'} dot={false}>{dayProjects.length} 个项目</Badge>
                </>
              )}
            </div>
            <div className="btn-group">
              {selectedProject && <button className="btn btn-outline btn-sm" onClick={() => onOpenProject(selectedProject.id)}>查看完整详情 →</button>}
              <button className="btn btn-ghost btn-sm" onClick={clearSelection}>✕ 取消选择</button>
            </div>
          </div>
          {panelProjects.length === 0
            ? <div className="day-panel-empty"><EmptyState text="该日期没有进行中的项目" /></div>
            : (
              <div className="day-projects">
                {panelProjects.map((p) => {
                  const c = projectColors[p.id] || PROJECT_PALETTE[0]
                  const overdue = isOverdue(p, today)
                  const soon = !overdue && isDueSoon(p, today)
                  const designers = getDesignerIds(p)
                    .map((id) => members.find((mm) => mm.id === id)?.name)
                    .filter(Boolean)
                  return (
                    <div key={p.id} className="day-project" onClick={() => onOpenProject(p.id)}>
                      <span className="day-project-bar" style={{ background: c.bar }} />
                      <div className="day-project-main">
                        <div className="day-project-top">
                          <b className="day-project-name">{p.name}</b>
                          <Badge color={projectTypeBadgeColor(p.type)} dot={false}>{projectTypeLabel(p.type)}</Badge>
                          <StatusBadge status={projectStatus(p)} />
                          {overdue && <Badge color="red" dot={false}>⚠️ 已逾期</Badge>}
                          {soon && <Badge color="amber" dot={false}>临期</Badge>}
                        </div>
                        <div className="day-project-meta">
                          <span>周期 <b>{p.startDate || '—'} ~ {p.endDate || '—'}</b></span>
                          <span>进度 <b>{p.progress || 0}%</b></span>
                          <span>负责人 <b>{roleDisplayName(p, 'lead', members) || '—'}</b></span>
                          <span>策划 <b>{roleDisplayName(p, 'planner', members) || '—'}</b></span>
                          <span>执行 <b>{roleDisplayName(p, 'executor', members) || '—'}</b></span>
                          <span>设计师 <b>{designers.length ? designers.join('、') : '—'}</b></span>
                        </div>
                        <div className="day-project-progress"><ProgressBar value={p.progress || 0} /></div>
                      </div>
                      <span className="day-project-go">查看详情 →</span>
                    </div>
                  )
                })}
              </div>
            )}
        </div>
      ) : (
        <div className="gantt-hint">💡 点击日期查看当日项目，点击项目行或色条查看项目信息；再点一次或按 Esc 取消选择。工具栏 − / ＋ 或 Ctrl + 滚轮可放大缩小表格，横向拖动滚动条查看更远日期；左侧「项目名称 / 负责人」为冻结列，缩放与横向滚动时始终固定不动，名称自动换行完整显示，不会被截断。</div>
      )}
      <ProjectColorLegend projects={sorted} colorMap={projectColors} />
    </Card>
  )
}

// 成员统计相关区块（项目清单、分布图、占比图）均已迁移至「成员统计」导航页（src/views/MemberStats.jsx）
