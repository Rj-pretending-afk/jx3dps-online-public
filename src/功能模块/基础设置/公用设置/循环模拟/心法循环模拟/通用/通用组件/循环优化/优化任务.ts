import store from '@/store'
import { 创建本地存储, 是对象 } from '@/工具函数/本地存储'
import { 更新后台任务 } from '@/组件/后台计算/状态'
import { 创建循环秒伤评分器 } from '@/计算模块/计算函数'
import 获取当前数据, { 在指定心法数据下执行 } from '@/数据/数据工具/获取当前数据'
import type { 循环基础技能数据类型 } from '../../通用框架/类型定义/技能'
import { 运行循环优化 } from './优化器'
import type { 循环优化选项 } from './优化器'
import type { 优化进度, 优化结果 } from './类型'

/** 优化放在页面组件外面：收起面板、关掉模拟器、去别的页面都不会停 */
export interface 优化状态 {
  运行中: boolean
  时间预算: number
  进度?: 优化进度
  /** 词条目：优化那条循环里的技能，结果的序列用它的下标表示 */
  结果?: 优化结果 & { 起始键: string; 检查推迟: boolean; 词条目: 循环基础技能数据类型[] }
  错误: string
}

const 空状态: 优化状态 = { 运行中: false, 时间预算: 120, 错误: '' }
const 状态表 = new Map<string, 优化状态>()
const 控制表 = new Map<string, AbortController>()
const 听众 = new Set<() => void>()

export interface 优化设置 {
  时间预算: number
  /** 0 = 满核心 */
  线程数: number
}
export const 设置存储 = 创建本地存储<优化设置>(
  'jx3dps:循环优化:设置',
  { 时间预算: 120, 线程数: 0 },
  (值) => 是对象(值) && 值.时间预算 > 0 && 值.线程数 >= 0,
)

export const 后台编号 = (心法: string) => '优化:' + 心法
export const 订阅优化 = (通知: () => void) => {
  听众.add(通知)
  return () => {
    听众.delete(通知)
  }
}
export const 读取优化 = (心法: string) => 状态表.get(心法) ?? 空状态
export const 停止优化 = (心法: string) => 控制表.get(心法)?.abort()

interface 开始选项 {
  评分: Parameters<typeof 创建循环秒伤评分器>[0]
  优化: Omit<循环优化选项, '评分' | 'signal' | '进度' | '预算毫秒'>
  时间预算: number
  起始键: string
  词条目: 循环基础技能数据类型[]
}

export const 开始优化 = async ({ 评分, 优化, 时间预算, 起始键, 词条目 }: 开始选项) => {
  const { 心法 } = 优化
  if (读取优化(心法).运行中) return
  const 控制 = new AbortController()
  控制表.set(心法, 控制)

  const 更新 = (新: Omit<优化状态, '时间预算'>, 名: '计算中' | '完成' | '已停止' | '失败') => {
    状态表.set(心法, { ...新, 时间预算 })
    for (const 项 of 听众) 项()
    const { 进度, 错误 } = 新
    const 提升 = 进度 ? (进度.最佳秒伤 / 进度.基准秒伤 - 1) * 100 : 0
    const 成绩 = 进度
      ? `最佳 ${进度.最佳秒伤}（${提升 > 0 ? `+${提升.toFixed(2)}%` : '还没有提升'}）· 已模拟 ${进度.已评估} 条`
      : 名 === '计算中'
        ? '正在启动模拟线程…'
        : '还没有结果'
    更新后台任务({
      id: 后台编号(心法),
      心法,
      名称: '循环优化',
      状态: 名,
      比例: Math.min(1, (进度?.用时毫秒 ?? 0) / (时间预算 * 1000)),
      说明: 错误 || 成绩,
      停止: () => 控制.abort(),
    })
  }

  更新({ 运行中: true, 错误: '' }, '计算中')
  try {
    // 评分在主线程，用开始时的配装和心法数据；中途换心法、改配装都不影响
    const 状态 = store.getState()
    const 心法数据 = 获取当前数据()
    const 评分器 = 创建循环秒伤评分器(评分)(undefined, () => 状态)
    const 结果 = await 运行循环优化({
      ...优化,
      评分: (模拟) => 在指定心法数据下执行(心法数据, () => 评分器(模拟.技能详情, 模拟.战斗时间)),
      预算毫秒: 时间预算 * 1000,
      signal: 控制.signal,
      进度: (进度) => 更新({ 运行中: true, 错误: '', 进度 }, '计算中'),
    })
    更新(
      {
        运行中: false,
        错误: '',
        进度: 结果,
        结果: { ...结果, 起始键, 检查推迟: !!优化.不推迟?.length, 词条目 },
      },
      结果.已取消 ? '已停止' : '完成',
    )
  } catch (异常) {
    // 还没算出基准就停了，没有结果可留
    if (控制.signal.aborted) 更新({ 运行中: false, 错误: '' }, '已停止')
    else 更新({ 运行中: false, 错误: 异常 instanceof Error ? 异常.message : '优化失败' }, '失败')
  }
}
