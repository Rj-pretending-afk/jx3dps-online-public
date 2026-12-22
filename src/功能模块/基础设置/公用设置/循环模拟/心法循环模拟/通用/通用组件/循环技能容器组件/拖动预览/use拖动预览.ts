import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useStore } from 'react-redux'
import type { RootState } from '@/store'
import { 创建循环秒伤评分器 } from '@/计算模块/计算函数'
import { use心法数据 } from '@/心法模块/心法上下文'
import CycleSimulatorContext from '@/功能模块/基础设置/公用设置/循环模拟/context'
import { 生成实际技能序列 } from '../../../通用函数'
import { 模拟器加载表 } from '../../批量合并循环/加载模拟器'
import type { 单次模拟结果 } from '../../批量合并循环/单次模拟'
import type { 拖动预览状态, 预览线程回复, 预览线程请求, 预览用途 } from './类型'

type 评分函数 = (技能详情: 单次模拟结果['技能详情'], 战斗时间: number) => number

/** 循环异常信息通常是一大段 JSON，只留一句话给提示框 */
const 简化错误 = (错误: string) => {
  try {
    const 信息 = JSON.parse(错误)
    if (信息?.异常信息) {
      return 信息.异常索引 ? `第 ${信息.异常索引} 个技能：${信息.异常信息}` : String(信息.异常信息)
    }
  } catch {
    // 不是 JSON，按普通文本处理
  }
  const 文本 = 错误
    .replace(/[{}"[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return 文本.length > 40 ? `${文本.slice(0, 40)}…` : 文本 || '循环执行异常'
}

/**
 * 拖动循环技能时实时预估「放下后」的秒伤。
 * - 开始()：拖动开始时调用，准备模拟线程并算一次当前循环作为基准
 * - 请求(循环, 操作)：拖到新位置时调用，只保留最新一次请求（线程忙时旧请求直接丢弃）
 * - 结束()：拖动结束时调用，隐藏预览
 */
export function use拖动预览(模拟信息: any) {
  const 上下文 = useContext(CycleSimulatorContext)
  const 心法 = use心法数据()
  const store = useStore<RootState>()

  const [预览, 设置预览] = useState<拖动预览状态 | null>(null)

  const 线程 = useRef<Worker | null>(null)
  const 线程心法 = useRef('')
  const 参数键 = useRef('')
  const 忙 = useRef(false)
  const 待发基准 = useRef<string[] | null>(null)
  const 待发预览 = useRef<{ 编号: number; 循环: string[] } | null>(null)
  const 编号 = useRef(0)
  const 最新编号 = useRef(-1)
  const 最新键 = useRef('')
  const 评分 = useRef<评分函数 | null>(null)
  const 基准 = useRef<{ 键: string; 秒伤?: number; 计算中: boolean }>({ 键: '', 计算中: false })
  const 进行中 = useRef(false)

  // 最新的模拟信息 / 上下文，供稳定的回调读取
  const 最新 = useRef({ 模拟信息, 上下文, 心法名称: 心法?.名称 as string })
  最新.current = { 模拟信息, 上下文, 心法名称: 心法?.名称 as string }

  useEffect(
    () => () => {
      线程.current?.terminate()
      线程.current = null
    },
    [],
  )

  const 发送下一个 = useCallback(() => {
    const 线 = 线程.current
    if (!线 || 忙.current) return
    let 请求: 预览线程请求 | null = null
    if (待发基准.current) {
      请求 = { 类型: '评估', 编号: -1, 用途: '基准', 循环: 待发基准.current }
      待发基准.current = null
    } else if (待发预览.current) {
      请求 = { 类型: '评估', 用途: '预览', ...待发预览.current }
      待发预览.current = null
    }
    if (!请求) return
    忙.current = true
    线.postMessage(请求)
  }, [])

  const 打分 = (结果?: 单次模拟结果) => {
    if (!结果 || !评分.current) return undefined
    const 秒伤 = 评分.current(结果.技能详情, 结果.战斗时间)
    return Number.isFinite(秒伤) && 秒伤 > 0 ? Math.round(秒伤) : undefined
  }

  const 收到 = useCallback(
    ({ data }: MessageEvent<预览线程回复>) => {
      if (data.类型 === '初始化失败') {
        忙.current = false
        待发基准.current = null
        待发预览.current = null
        线程心法.current = ''
        参数键.current = ''
        if (进行中.current) {
          设置预览((旧) => (旧 ? { ...旧, 计算中: false, 错误: `预览不可用：${data.错误}` } : 旧))
        }
        return
      }
      if (data.类型 !== '结果') return
      忙.current = false
      const 用途: 预览用途 = data.用途
      if (用途 === '基准') {
        基准.current = { ...基准.current, 秒伤: 打分(data.结果), 计算中: false }
        if (进行中.current) {
          设置预览((旧) => (旧 ? { ...旧, 基准秒伤: 基准.current.秒伤 } : 旧))
        }
      } else if (data.编号 === 最新编号.current && 进行中.current) {
        const 秒伤 = 打分(data.结果)
        设置预览((旧) =>
          旧
            ? {
                ...旧,
                计算中: false,
                秒伤,
                战斗时间: data.结果?.战斗时间,
                错误: 秒伤 === undefined ? 简化错误(data.错误 || '没有有效伤害') : undefined,
              }
            : 旧,
        )
      }
      发送下一个()
    },
    [发送下一个],
  )

  const 可用 = useCallback(() => {
    const { 模拟信息: 信息, 心法名称 } = 最新.current
    return !!信息?.模拟参数 && !!心法名称 && !!模拟器加载表[心法名称]
  }, [])

  const 开始 = useCallback(() => {
    if (!可用()) return false
    const { 模拟信息: 信息, 上下文: ctx, 心法名称 } = 最新.current
    const { 测试循环: _忽略, ...基础参数 } = 信息.模拟参数
    const 状态 = store.getState()
    评分.current = 创建循环秒伤评分器({
      奇穴数据: ctx.奇穴信息,
      秘籍信息: ctx.秘籍信息,
      增益启用: ctx.增益启用,
    })(undefined, () => 状态)

    if (!线程.current) {
      线程.current = new Worker(new URL('./worker.ts', import.meta.url))
      线程.current.onmessage = 收到
      线程.current.onerror = () => {
        忙.current = false
        if (进行中.current) {
          设置预览((旧) => (旧 ? { ...旧, 计算中: false, 错误: '预览线程加载失败' } : 旧))
        }
      }
      线程心法.current = ''
      参数键.current = ''
    }
    let 键 = ''
    try {
      键 = `${心法名称}|${JSON.stringify(基础参数)}`
    } catch {
      键 = `${心法名称}|${Date.now()}`
    }
    if (键 !== 参数键.current) {
      参数键.current = 键
      线程心法.current = 心法名称
      基准.current = { 键: '', 计算中: false }
      try {
        线程.current.postMessage({ 类型: '设置', 心法: 心法名称, 基础参数 } as 预览线程请求)
      } catch {
        // 参数里有不能跨线程传递的内容：这个心法不做预览
        参数键.current = ''
        return false
      }
    }

    const 当前序列 = 生成实际技能序列(ctx.cycle || [])
    const 当前键 = JSON.stringify(当前序列)
    if (基准.current.键 !== 当前键) {
      基准.current = { 键: 当前键, 计算中: true }
      待发基准.current = 当前序列
      发送下一个()
    }
    进行中.current = true
    最新键.current = 当前键
    设置预览({ 操作: '', 计算中: false, 无变化: true, 基准秒伤: 基准.current.秒伤 })
    return true
  }, [store, 收到, 发送下一个, 可用])

  const 请求 = useCallback(
    (新循环: any[] | null, 操作: string) => {
      if (!进行中.current) return
      if (!新循环) {
        最新编号.current = -2
        最新键.current = ''
        设置预览((旧) => (旧 ? { ...旧, 操作, 计算中: false, 无变化: true } : 旧))
        return
      }
      const 序列 = 生成实际技能序列(新循环)
      const 键 = JSON.stringify(序列)
      if (键 === 最新键.current) {
        设置预览((旧) => (旧 && 旧.操作 !== 操作 ? { ...旧, 操作 } : 旧))
        return
      }
      最新键.current = 键
      if (键 === 基准.current.键) {
        最新编号.current = -2
        设置预览((旧) =>
          旧 ? { ...旧, 操作, 计算中: false, 无变化: true, 秒伤: undefined, 错误: undefined } : 旧,
        )
        return
      }
      const 本次 = 编号.current++
      最新编号.current = 本次
      待发预览.current = { 编号: 本次, 循环: 序列 }
      设置预览((旧) =>
        旧
          ? { ...旧, 操作, 计算中: true, 无变化: false, 错误: undefined }
          : { 操作, 计算中: true, 无变化: false },
      )
      发送下一个()
    },
    [发送下一个],
  )

  const 结束 = useCallback(() => {
    进行中.current = false
    最新编号.current = -2
    最新键.current = ''
    待发预览.current = null
    设置预览(null)
  }, [])

  return { 预览, 开始, 请求, 结束 }
}
