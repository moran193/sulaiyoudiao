/* ============================================================
   GitHub Pages 公开版：纯本地独立工作台
   ------------------------------------------------------------
   本版本不加载云 SDK、不发起任何云端请求。所有数据仅保存在
   访问者本机浏览器的 localStorage，与 WorkBuddy 固定链接
   （团队共享云端数据库）完全隔离，互不影响。
   ============================================================ */

// 云端同步总开关：公开版关闭，store.js 据此跳过全部同步逻辑
export const CLOUD_SYNC_ENABLED = false

export const STATE_ROW_ID = 'main'
export const cloud = null

export function isValidState(s) {
  return !!s && typeof s === 'object' && Array.isArray(s.projects) && Array.isArray(s.members)
}

// 仅为保持 store.js 调用结构一致；公开版下不会被调用
export async function fetchCloudState() { return null }
export async function saveCloudState() { return true }
