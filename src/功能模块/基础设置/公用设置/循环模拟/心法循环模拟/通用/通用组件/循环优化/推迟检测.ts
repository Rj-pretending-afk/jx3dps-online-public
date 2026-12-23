import type { 单次模拟结果 } from '../批量合并循环/单次模拟'
import { 技能额外信息分隔符 } from '../../通用函数'

/** 判断「这个空档 X 已经能放」时允许的误差（延迟抖动） */
export const 推迟容差秒 = 0.25
/** 没有单独设置时，晚放超过这么多秒算一次推迟 */
export const 默认最大延迟秒 = 0.25

export interface 推迟记录 {
  技能: string
  /** 第几个技能（从 1 开始，按优化前序列） */
  位置: number
  /** 原本在这个时间点放的技能 */
  让位技能: string
  /** 能提前多少秒放（实际晚放了多少秒） */
  提前秒: number
  /** 这个技能允许晚放的秒数 */
  允许秒: number
}

export const 技能名 = (文本: string) => 文本.split(技能额外信息分隔符)[0]

/**
 * 统计「不推迟」技能晚放超过允许秒数的次数。
 *
 * 做法：对每个不推迟技能 X 的每一次释放（原时间 T），往前找最近的一个空档 k：
 * 它的释放时间比 T 早超过 X 允许的秒数。把 X 挪到 k 前面再模拟：
 * - X 在 k 原来的时间（容差内）就放出来了：说明那时已经能放，记一次推迟；
 * - X 要等一会儿才放（冷却 / 充能 / 条件）：按原循环里它能放之后的第一个空档算晚放了多少，
 *   仍然超过允许秒数才记；
 * - 挪过去模拟失败（条件不满足）不算。
 * 不会把 X 挪过另一个不推迟技能或另一个同名技能（两个都要先放，总有一个要等）。
 * 充能技能同样处理：只要有一层能放就应该放。
 */
export const 统计推迟 = (参数: {
  模拟: (测试循环: string[]) => 单次模拟结果
  序列文本: string[]
  主结果: 单次模拟结果
  不推迟: Set<string>
  /** 技能 → 最多晚放几秒；没写的用默认值 */
  最大延迟?: Record<string, number>
  可编辑: (位置: number) => boolean
  /** 超过这个次数就停（调用方只关心是否超过） */
  上限?: number
  容差秒?: number
}): { 次数: number; 记录: 推迟记录[]; 已截断: boolean } => {
  const { 模拟, 序列文本, 主结果, 不推迟, 可编辑 } = 参数
  const 上限 = 参数.上限 ?? Infinity
  const 容差 = 参数.容差秒 ?? 推迟容差秒
  const 记录: 推迟记录[] = []
  const 释放时间 = 主结果.释放时间
  if (!不推迟.size || !释放时间) return { 次数: 0, 记录, 已截断: false }

  const 名称 = 序列文本.map(技能名)
  // 第 i 个技能是它同名技能的第几次出现（与释放时间数组下标对应）
  const 次序: number[] = []
  const 计数: Record<string, number> = {}
  名称.forEach((名, i) => {
    次序[i] = 计数[名] || 0
    计数[名] = 次序[i] + 1
  })
  const 时间 = (i: number) => 释放时间[名称[i]]?.[次序[i]]

  for (let j = 0; j < 序列文本.length; j++) {
    const 名 = 名称[j]
    if (!不推迟.has(名) || !可编辑(j)) continue
    const 原时间 = 时间(j)
    if (原时间 === undefined) continue
    const 允许 = Math.max(0, 参数.最大延迟?.[名] ?? 默认最大延迟秒)

    // 往前找第一个早于「原时间 - 允许」的可编辑空档
    let k = j - 1
    let 目标 = -1
    for (; k >= 0; k--) {
      if (名称[k] === 名 || 不推迟.has(名称[k])) break
      if (!可编辑(k)) continue
      const 空档时间 = 时间(k)
      if (空档时间 === undefined) continue
      if (原时间 - 空档时间 > 允许 + 1e-6) {
        目标 = k
        break
      }
    }
    if (目标 < 0) continue

    const 挪动 = [...序列文本]
    挪动.splice(j, 1)
    挪动.splice(目标, 0, 序列文本[j])
    let 新时间: number | undefined
    try {
      新时间 = 模拟(挪动).释放时间?.[名]?.[次序[j]]
    } catch {
      continue
    }
    if (新时间 === undefined || 新时间 >= 原时间) continue

    // 原循环里 X 已经能放之后的第一个空档（目标 … j-1 之间）
    let 应放时间: number | undefined
    let 让位 = 目标
    for (let i = 目标; i < j; i++) {
      const 空档时间 = 时间(i)
      if (空档时间 === undefined || 空档时间 < 新时间 - 容差) continue
      应放时间 = 空档时间
      让位 = i
      break
    }
    if (应放时间 === undefined) continue
    const 晚放 = 原时间 - 应放时间
    if (晚放 > 允许 + 1e-6 && 晚放 > 0) {
      记录.push({ 技能: 名, 位置: j + 1, 让位技能: 名称[让位], 提前秒: 晚放, 允许秒: 允许 })
      if (记录.length > 上限) return { 次数: 记录.length, 记录, 已截断: true }
    }
  }
  return { 次数: 记录.length, 记录, 已截断: false }
}
