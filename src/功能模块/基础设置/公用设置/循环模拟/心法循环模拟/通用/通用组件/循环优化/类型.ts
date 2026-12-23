import type { 单次模拟结果 } from '../批量合并循环/单次模拟'
import type { 推迟记录 } from './推迟检测'
import type { 时长调整信息 } from './时长调整'

export type 优化线程请求 =
  | {
      类型: '初始化'
      心法: string
      基础参数: Record<string, any>
      词表: string[]
      /** 不推迟的技能名；为空时不检查 */
      不推迟?: string[]
      /** 技能 → 最多晚放几秒；没写的用默认值 */
      不推迟上限?: Record<string, number>
      /** 可编辑（会参与对调检查）的词下标 */
      可编辑?: number[]
    }
  | {
      类型: '评估'
      编号: number
      序列: number[]
      检查推迟?: boolean
      推迟上限?: number
      /** 回复里带上每个技能的释放时间 */
      记录时间?: boolean
    }

export type 优化线程回复 =
  | { 类型: '就绪' }
  | { 类型: '初始化失败'; 错误: string }
  | {
      类型: '结果'
      编号: number
      结果?: 单次模拟结果
      错误?: string
      用时: number
      /** 不推迟技能被推迟的次数（超过上限时只数到上限 + 1） */
      推迟次数?: number
      推迟记录?: 推迟记录[]
    }

/** 一次改动：位置都指改动前序列中的下标 */
export type 改动 =
  | { 类型: '交换'; 甲: number; 乙: number }
  | { 类型: '移动'; 从: number; 到: number }
  | { 类型: '插入'; 位置: number; 词: number }
  | { 类型: '删除'; 位置: number }
  | { 类型: '替换'; 位置: number; 词: number }
  /** 不占公共 GCD 的技能换一种 GCD 内位置（换成同一技能的另一个位置变体） */
  | { 类型: 'GCD位置'; 位置: number; 词: number }

export interface 候选 {
  序列: number[]
  键: string
  秒伤: number
  /** 秒 */
  战斗时间: number
  /** 不推迟技能被推迟的次数（没有设置时为 0） */
  推迟次数: number
  推迟记录?: 推迟记录[]
}

export interface 优化进度 {
  已评估: number
  有效: number
  无效: number
  用时毫秒: number
  基准秒伤: number
  最佳秒伤: number
  最佳战斗时间: number
  基准推迟次数: number
  最佳推迟次数: number
  /** 最佳结果被刷新的次数 */
  提升次数: number
  /** 每秒评估数 */
  速度: number
  /** 单次模拟平均耗时（毫秒，Worker 内） */
  平均模拟毫秒: number
}

export interface 优化结果 extends 优化进度 {
  基准: 候选
  最佳: 候选
  /** 按设定的战斗时长截断 / 重复过起始循环 */
  时长调整?: 时长调整信息
  /** 被用户取消（仍返回取消前的最佳结果） */
  已取消: boolean
}
