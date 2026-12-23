import { useCallback, useSyncExternalStore } from 'react'
import { 默认最大延迟秒 } from '../循环优化/推迟检测'

/** 每个心法单独保存「不推迟」技能（技能名称，与模拟序列里的名字一致） */
const 存储键 = '循环模拟不推迟技能'
const 变化事件 = '循环模拟不推迟技能变化'

type 全部设置 = Record<string, string[]>

const 读取全部 = (): 全部设置 => {
  try {
    const 值 = JSON.parse(localStorage.getItem(存储键) || '{}')
    return 值 && typeof 值 === 'object' ? 值 : {}
  } catch {
    return {}
  }
}

let 缓存文本: string | null = null
let 缓存: 全部设置 = {}
const 快照 = () => {
  const 文本 = localStorage.getItem(存储键)
  if (文本 !== 缓存文本) {
    缓存文本 = 文本
    缓存 = 读取全部()
  }
  return 缓存
}

const 订阅 = (回调: () => void) => {
  const 存储变化 = (事件: StorageEvent) => 事件.key === 存储键 && 回调()
  window.addEventListener(变化事件, 回调)
  window.addEventListener('storage', 存储变化)
  return () => {
    window.removeEventListener(变化事件, 回调)
    window.removeEventListener('storage', 存储变化)
  }
}

const 空列表: string[] = []

export const 读取不推迟技能 = (心法: string) => 快照()[心法] || 空列表

export const 保存不推迟技能 = (心法: string, 列表: string[]) => {
  const 全部 = { ...读取全部() }
  if (列表.length) 全部[心法] = [...new Set(列表)]
  else delete 全部[心法]
  localStorage.setItem(存储键, JSON.stringify(全部))
  window.dispatchEvent(new Event(变化事件))
}

export const use不推迟技能 = (心法: string) => {
  const 列表 = useSyncExternalStore(订阅, () => 快照()[心法] || 空列表)
  const 切换 = useCallback(
    (技能: string) => {
      const 当前 = 读取不推迟技能(心法)
      保存不推迟技能(心法, 当前.includes(技能) ? 当前.filter((名) => 名 !== 技能) : [...当前, 技能])
    },
    [心法],
  )
  const 设置 = useCallback((新列表: string[]) => 保存不推迟技能(心法, 新列表), [心法])
  return { 列表, 切换, 设置 }
}

/* ---------- 每个不推迟技能最多能晚放多少秒 ---------- */

export { 默认最大延迟秒 }
export const 最大延迟上限秒 = 30

const 上限存储键 = '循环模拟不推迟上限'
type 全部上限 = Record<string, Record<string, number>>

const 读取全部上限 = (): 全部上限 => {
  try {
    const 值 = JSON.parse(localStorage.getItem(上限存储键) || '{}')
    return 值 && typeof 值 === 'object' ? 值 : {}
  } catch {
    return {}
  }
}

let 上限缓存文本: string | null = null
let 上限缓存: 全部上限 = {}
const 上限快照 = () => {
  const 文本 = localStorage.getItem(上限存储键)
  if (文本 !== 上限缓存文本) {
    上限缓存文本 = 文本
    上限缓存 = 读取全部上限()
  }
  return 上限缓存
}

const 订阅上限 = (回调: () => void) => {
  const 存储变化 = (事件: StorageEvent) => 事件.key === 上限存储键 && 回调()
  window.addEventListener(变化事件, 回调)
  window.addEventListener('storage', 存储变化)
  return () => {
    window.removeEventListener(变化事件, 回调)
    window.removeEventListener('storage', 存储变化)
  }
}

const 空上限: Record<string, number> = {}

export const 规范最大延迟 = (秒: unknown) => {
  const 数 = Number(秒)
  if (!Number.isFinite(数) || 数 < 0) return 默认最大延迟秒
  return Math.min(最大延迟上限秒, Math.round(数 * 100) / 100)
}

/** 技能 → 最多晚放几秒（只含单独设置过的） */
export const 读取最大延迟 = (心法: string) => 上限快照()[心法] || 空上限

export const 保存最大延迟 = (心法: string, 技能: string, 秒: number | null) => {
  const 全部 = { ...读取全部上限() }
  const 本心法 = { ...全部[心法] }
  if (秒 === null || 规范最大延迟(秒) === 默认最大延迟秒) delete 本心法[技能]
  else 本心法[技能] = 规范最大延迟(秒)
  if (Object.keys(本心法).length) 全部[心法] = 本心法
  else delete 全部[心法]
  localStorage.setItem(上限存储键, JSON.stringify(全部))
  window.dispatchEvent(new Event(变化事件))
}

export const use不推迟上限 = (心法: string) => {
  const 表 = useSyncExternalStore(订阅上限, () => 上限快照()[心法] || 空上限)
  const 取 = useCallback((技能: string) => 表[技能] ?? 默认最大延迟秒, [表])
  const 设 = useCallback((技能: string, 秒: number | null) => 保存最大延迟(心法, 技能, 秒), [心法])
  return { 表, 取, 设 }
}
