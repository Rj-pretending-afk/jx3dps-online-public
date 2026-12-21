import type { 单次模拟结果 } from '../../批量合并循环/单次模拟'

export type 预览用途 = '基准' | '预览'

export type 预览线程请求 =
  | { 类型: '设置'; 心法: string; 基础参数: Record<string, any> }
  | { 类型: '评估'; 编号: number; 用途: 预览用途; 循环: string[] }

export type 预览线程回复 =
  | { 类型: '就绪' }
  | { 类型: '初始化失败'; 错误: string }
  | { 类型: '结果'; 编号: number; 用途: 预览用途; 结果?: 单次模拟结果; 错误?: string }

export interface 拖动预览状态 {
  /** 正在预览的操作，例如「移到这里」「删除」「插入」 */
  操作: string
  计算中: boolean
  /** 当前循环（拖动前）的秒伤 */
  基准秒伤?: number
  /** 放下后的秒伤 */
  秒伤?: number
  /** 放下后的战斗时间（秒） */
  战斗时间?: number
  /** 放下后循环无法正常模拟时的原因 */
  错误?: string
  /** 与当前循环相同（放回原位） */
  无变化?: boolean
}
