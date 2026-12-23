import { useEffect, useRef, useSyncExternalStore } from 'react'
import { 执行行为, 获取已注册行为 } from '@/桌宠/工具/行为注册表'
import { 获取当前心法名 } from '@/数据/数据工具/获取当前数据'

/** 不跟着页面走的长时间计算（出宏、循环优化），面板收起或关掉模拟器后由悬浮窗显示 */
export interface 后台任务 {
  id: string
  心法: string
  名称: string
  说明: string
  /** 0～1；不限时的计算没有比例 */
  比例?: number
  状态: '计算中' | '完成' | '已停止' | '失败'
  停止: () => void
}

let 任务列: 后台任务[] = []
/** 正在屏幕上展开的面板，它的任务不用再在悬浮窗里显示 */
let 展开中: string[] = []
let 快照 = { 任务列, 展开中 }
const 听众 = new Set<() => void>()
const 打开器 = new Map<string, () => void>()
let 待打开 = ''

const 离开提醒 = (事件: BeforeUnloadEvent) => {
  事件.preventDefault()
  事件.returnValue = ''
}
let 已提醒 = false

const 通知 = () => {
  快照 = { 任务列, 展开中 }
  // 刷新或关掉网页会中断计算，算的时候先问一句
  const 要提醒 = 任务列.some((项) => 项.状态 === '计算中')
  if (要提醒 !== 已提醒) {
    if (要提醒) window.addEventListener('beforeunload', 离开提醒)
    else window.removeEventListener('beforeunload', 离开提醒)
    已提醒 = 要提醒
  }
  for (const 项 of 听众) 项()
}

export const 更新后台任务 = (任务: 后台任务) => {
  任务列 = 任务列.some((项) => 项.id === 任务.id)
    ? 任务列.map((项) => (项.id === 任务.id ? 任务 : 项))
    : [...任务列, 任务]
  通知()
}

export const 移除后台任务 = (id: string) => {
  任务列 = 任务列.filter((项) => 项.id !== id)
  通知()
}

const 订阅 = (通知我: () => void) => {
  听众.add(通知我)
  return () => {
    听众.delete(通知我)
  }
}
export const use后台计算 = () => useSyncExternalStore(订阅, () => 快照)

/** 展开任务的面板；模拟器没开就先打开它。做不到时返回 false */
export const 打开后台面板 = (任务: 后台任务) => {
  const 打开 = 打开器.get(任务.id)
  if (打开) {
    打开()
    return true
  }
  if (获取当前心法名() !== 任务.心法 || !获取已注册行为().includes('打开循环模拟')) return false
  待打开 = 任务.id
  执行行为('打开循环模拟')
  return true
}

/** 面板所在的组件用它登记：怎么展开、现在有没有展开 */
export const use后台面板 = (id: string, 展开: boolean, 打开: () => void) => {
  const 最新 = useRef(打开)
  最新.current = 打开
  useEffect(() => {
    打开器.set(id, () => 最新.current())
    if (待打开 === id) {
      待打开 = ''
      最新.current()
    }
    return () => {
      打开器.delete(id)
    }
  }, [id])
  useEffect(() => {
    if (!展开) return
    展开中 = [...展开中, id]
    通知()
    return () => {
      展开中 = 展开中.filter((项) => 项 !== id)
      通知()
    }
  }, [id, 展开])
}
