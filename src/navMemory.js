import { useState, useCallback } from 'react'

/* ============================================================
 * 导航记忆：返回时精确回到「点击进入时的地方」
 * 1) useViewState —— 视图卸载后仍保留 UI 状态（筛选、视图模式、缩放、月份…）
 * 2) captureScroll / restoreScroll —— 记录进入前的滚动位置、内部滚动容器、
 *    以及被点击元素在视口中的相对位置，返回时按锚点校准
 * ============================================================ */

/* ---------- 视图 UI 状态缓存（应用内内存，刷新页面即清空） ---------- */
const VIEW_CACHE = new Map()

export function useViewState(scope, key, initial) {
  const cacheKey = `${scope}:${key}`
  const [value, setValue] = useState(() => {
    if (VIEW_CACHE.has(cacheKey)) return VIEW_CACHE.get(cacheKey)
    const v = typeof initial === 'function' ? initial() : initial
    VIEW_CACHE.set(cacheKey, v)
    return v
  })
  const set = useCallback((next) => {
    setValue((prev) => {
      const v = typeof next === 'function' ? next(prev) : next
      VIEW_CACHE.set(cacheKey, v)
      return v
    })
  }, [cacheKey])
  return [value, set]
}

/* ---------- DOM 路径：相对 .content 的 child index 链 ---------- */
function contentRoot() {
  return document.querySelector('.content')
}

function pathOf(el) {
  const root = contentRoot()
  if (!root || !el || el === root || el.nodeType !== 1) return null
  const parts = []
  let cur = el
  while (cur && cur !== root) {
    const parent = cur.parentElement
    if (!parent) return null
    parts.unshift(Array.prototype.indexOf.call(parent.children, cur))
    cur = parent
  }
  return cur === root ? parts.join('.') : null
}

function elByPath(path) {
  let el = contentRoot()
  if (!el || !path) return null
  for (const seg of path.split('.')) {
    el = el?.children[Number(seg)]
    if (!el) return null
  }
  return el
}

function signature(el) {
  return (el?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80)
}

/* ---------- 最近一次点击的元素，作为「进入时的地方」的锚点 ---------- */
let lastClicked = null
const ANCHOR_CLASS = /(project-card|pc-|gantt-|day-project|cal-pill|todo-|member-card|overview-|week-|hw-|ot-row|mps-|data-table|stat-card|table-wrap|nav-item)/

function pickAnchor(el) {
  let cur = el
  let depth = 0
  while (cur && depth < 8 && cur !== document.body) {
    if (cur.nodeType === 1) {
      const cls = typeof cur.className === 'string' ? cur.className : ''
      if (cur.hasAttribute('data-anchor') || cur.tagName === 'TR' || ANCHOR_CLASS.test(cls)) return cur
    }
    cur = cur.parentElement
    depth += 1
  }
  return el && el.nodeType === 1 ? el : null
}

if (typeof document !== 'undefined') {
  // capture 阶段先于 React 的合成事件，保证 pushHistory 时拿到的正是本次点击
  document.addEventListener('click', (e) => { lastClicked = e.target }, true)
}

/* ---------- 内部可滚动容器 ---------- */
function scrollables() {
  const root = contentRoot()
  if (!root) return []
  return Array.from(root.querySelectorAll('*')).filter((el) => {
    if (!(el.scrollTop > 0 || el.scrollLeft > 0)) return false
    const s = getComputedStyle(el)
    const canY = /(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 1
    const canX = /(auto|scroll)/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 1
    return canY || canX
  })
}

/* ---------- 进入子页面前，拍下当前位置 ---------- */
export function captureScroll() {
  if (typeof window === 'undefined') return null
  const inner = scrollables()
    .map((el) => ({ path: pathOf(el), top: el.scrollTop, left: el.scrollLeft }))
    .filter((s) => s.path)
  const anchorEl = pickAnchor(lastClicked)
  const anchorPath = anchorEl ? pathOf(anchorEl) : null
  let anchor = null
  if (anchorPath) {
    const r = anchorEl.getBoundingClientRect()
    anchor = { path: anchorPath, sig: signature(anchorEl), top: r.top, left: r.left }
  }
  return { x: window.scrollX, y: window.scrollY, inner, anchor }
}

/* ---------- 返回时还原：先粗定位，再按锚点精校准 ---------- */
export function restoreScroll(snap) {
  if (!snap) return
  window.scrollTo(snap.x, snap.y)
  for (const s of snap.inner || []) {
    const el = elByPath(s.path)
    if (el) { el.scrollTop = s.top; el.scrollLeft = s.left }
  }
  if (snap.anchor) {
    const el = elByPath(snap.anchor.path)
    if (el && signature(el) === snap.anchor.sig) {
      const r = el.getBoundingClientRect()
      const dy = r.top - snap.anchor.top
      const dx = r.left - snap.anchor.left
      if (Math.abs(dy) > 1 || Math.abs(dx) > 1) window.scrollBy(dx, dy)
    }
  }
}
