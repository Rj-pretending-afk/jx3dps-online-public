import type { 单次模拟结果 } from '../批量合并循环/单次模拟'
import { 技能额外信息分隔符 } from '../../通用函数'

/** 推迟超过这么多秒才算（小于它的多半是延迟抖动） */
export const 推迟容差秒 = 0.25

export interface 推迟记录 {
  技能: string
  /** 第几个技能（从 1 开始，按优化前序列） */
  位置: number
  /** 原本在这个时间点放的技能 */
  让位技能: string
  /** 能提前多少秒放 */
  提前秒: number
}

export const 技能名 = (文本: string) => 文本.split(技能额外信息分隔符)[0]

/**
 * 统计「不推迟」技能被推迟了几次。
 *
 * 做法：对每个不推迟技能 X 的每一次释放，把它和前面最近的一个可编辑技能 P 对调再模拟。
 * 如果对调后 X 能在 P 原来的释放时间（容差内）放出来，并且比原来早超过容差，
 * 说明当时 X 已经能放、却先放了 P，算一次推迟。
 * - 对调后模拟失败（条件不满足）不算推迟；
 * - 对调后 X 要等冷却 / 充能才能放（比 P 原来的时间晚）也不算，那是本来就放不了；
 * - P 本身也是不推迟技能时跳过（两个都要先放，总有一个要等）。
 * 充能技能同样处理：只要有一层能放就应该放。
 */
export const 统计推迟 = (参数: {
  模拟: (测试循环: string[]) => 单次模拟结果
  序列文本: string[]
  主结果: 单次模拟结果
  不推迟: Set<string>
  可编辑: (位置: number) => boolean
  /** 超过这个次数就停（调用方只关心是否超过） */
  上限?: number
  容差秒?: number
}): { 次数: number; 记录: 推迟记录[]; 已截断: boolean } => {
  const { 模拟, 序列文本, 主结果, 不推迟, 可编辑 } = 参数
  const 上限 = 参数.上限 ?? Infinity
  const 容差 = 参数.容差秒 ?? 推迟容差秒
  const 记录: 推迟记录[] = []
  if (!不推迟.size || !主结果.释放时间) return { 次数: 0, 记录, 已截断: false }

  const 名称 = 序列文本.map(技能名)
  // 第 i 个技能是它同名技能的第几次出现（与释放时间数组下标对应）
  const 次序: number[] = []
  const 计数: Record<string, number> = {}
  名称.forEach((名, i) => {
    次序[i] = 计数[名] || 0
    计数[名] = 次序[i] + 1
  })

  for (let j = 0; j < 序列文本.length; j++) {
    const 名 = 名称[j]
    if (!不推迟.has(名) || !可编辑(j)) continue
    let k = j - 1
    while (k >= 0 && (!可编辑(k) || 名称[k] === 名)) k--
    if (k < 0 || 不推迟.has(名称[k])) continue

    const 原时间 = 主结果.释放时间[名]?.[次序[j]]
    const 让位时间 = 主结果.释放时间[名称[k]]?.[次序[k]]
    if (原时间 === undefined || 让位时间 === undefined) continue
    // 原来就紧跟着放的，不可能再早
    if (原时间 - 让位时间 <= 容差) continue

    const 对调 = [...序列文本]
    ;[对调[k], 对调[j]] = [对调[j], 对调[k]]
    let 新时间: number | undefined
    try {
      新时间 = 模拟(对调).释放时间?.[名]?.[次序[j]]
    } catch {
      continue
    }
    if (新时间 === undefined) continue
    if (新时间 <= 让位时间 + 容差 && 原时间 - 新时间 > 容差) {
      记录.push({ 技能: 名, 位置: j + 1, 让位技能: 名称[k], 提前秒: 原时间 - 新时间 })
      if (记录.length > 上限) return { 次数: 记录.length, 记录, 已截断: true }
    }
  }
  return { 次数: 记录.length, 记录, 已截断: false }
}
