import { useCallback, useRef, useState } from 'react'
import type { 循环基础技能数据类型 } from './心法循环模拟/通用/通用框架/类型定义/技能'

/** 撤销栈最多保留的步数 */
const 最大步数 = 200
/** 拖入技能后，等待技能按钮完成添加的最长时间（部分技能会先弹窗选择段数） */
const 待插入有效毫秒 = 30000

/** 只比较技能名称和额外信息，忽略展示用的附加字段，避免拖拽等操作产生空记录 */
export const 循环内容键 = (循环: 循环基础技能数据类型[]) =>
  JSON.stringify((循环 || []).map(({ 技能名称, 额外信息 }) => [技能名称, 额外信息 || null]))

/**
 * 带撤销 / 重做的循环状态。
 * - setCycle：记录一步（内容未变化时忽略）
 * - 重置循环：清空循环和撤销栈（关闭模拟器时使用）
 */
export function use撤销循环() {
  const [cycle, 设置循环] = useState<循环基础技能数据类型[]>([])
  const 当前 = useRef<循环基础技能数据类型[]>([])
  const 过去 = useRef<循环基础技能数据类型[][]>([])
  const 未来 = useRef<循环基础技能数据类型[][]>([])
  const [栈状态, 设置栈状态] = useState({ 可撤销: false, 可重做: false })

  const 同步 = useCallback((下一个: 循环基础技能数据类型[]) => {
    当前.current = 下一个
    设置循环(下一个)
    设置栈状态({ 可撤销: 过去.current.length > 0, 可重做: 未来.current.length > 0 })
  }, [])

  // 从技能栏拖入时：技能按钮自身的点击逻辑会把技能追加到末尾，这里把它挪到拖放的位置
  const 待插入 = useRef<{ 位置: number; 截止: number } | null>(null)
  const 设置待插入位置 = useCallback((位置: number | null) => {
    待插入.current = 位置 === null ? null : { 位置, 截止: Date.now() + 待插入有效毫秒 }
  }, [])

  const setCycle = useCallback(
    (下一个: 循环基础技能数据类型[]) => {
      let 新循环 = 下一个 || []
      const 插入 = 待插入.current
      待插入.current = null
      if (
        插入 &&
        Date.now() < 插入.截止 &&
        新循环.length === 当前.current.length + 1 &&
        插入.位置 < 当前.current.length &&
        循环内容键(新循环.slice(0, -1)) === 循环内容键(当前.current)
      ) {
        const 位置 = Math.max(0, 插入.位置)
        const 新技能 = 新循环[新循环.length - 1]
        新循环 = [...新循环.slice(0, 位置), 新技能, ...新循环.slice(位置, -1)]
      }
      if (循环内容键(新循环) === 循环内容键(当前.current)) {
        // 内容相同：只更新引用（保留拖拽等组件需要的对象），不记录
        当前.current = 新循环
        设置循环(新循环)
        return
      }
      过去.current.push(当前.current)
      if (过去.current.length > 最大步数) 过去.current.shift()
      未来.current = []
      同步(新循环)
    },
    [同步],
  )

  const 撤销 = useCallback(() => {
    const 上一个 = 过去.current.pop()
    if (!上一个) return false
    未来.current.push(当前.current)
    同步(上一个)
    return true
  }, [同步])

  const 重做 = useCallback(() => {
    const 下一个 = 未来.current.pop()
    if (!下一个) return false
    过去.current.push(当前.current)
    同步(下一个)
    return true
  }, [同步])

  const 重置循环 = useCallback(() => {
    过去.current = []
    未来.current = []
    同步([])
  }, [同步])

  return { cycle, setCycle, 撤销, 重做, 重置循环, 设置待插入位置, ...栈状态 }
}
