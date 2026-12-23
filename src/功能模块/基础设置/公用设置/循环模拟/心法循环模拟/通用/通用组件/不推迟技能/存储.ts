import { useCallback, useSyncExternalStore } from 'react'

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
