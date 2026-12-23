/**
 * 不占公共 GCD 的技能（自身 GCD、鸟、其他门派 GCD 内可放的技能）在两个公共 GCD 技能之间放在哪：
 * - 贴左：左边技能放出后 1 帧
 * - 中间：两个技能中间
 * - 贴右：右边技能 GCD 转好前 1 帧
 * 没设置就是原来的做法（和左边技能同一帧）。
 *
 * 做法和宏回放一样：在每个技能的「本轮模拟开始前」先把时间推进到要放的那一帧，
 * 所以不用改各心法的模拟器，23 个心法通用。
 */
import { 获取实际技能数据 } from './index'

export type 技能位置 = '贴左' | '中间' | '贴右'
export const 技能位置列表: 技能位置[] = ['贴左', '中间', '贴右']
export const 技能位置简称: Record<技能位置, string> = { 贴左: '左', 中间: '中', 贴右: '右' }
export const 技能位置说明: Record<技能位置, string> = {
  贴左: '贴左：左边技能放出后 1 帧就按',
  中间: '中间：放在左右两个技能中间',
  贴右: '贴右：右边技能 GCD 转好前 1 帧按',
}

/** 不占公共 GCD 的技能才能选位置 */
export const 可选位置 = (技能?: { 技能名称?: string; 技能GCD组?: string }) =>
  !!技能?.技能名称 && 技能.技能名称 !== '换行' && 技能.技能GCD组 !== '公共'

interface 可推进模拟 {
  测试循环: string[]
  当前时间: number
  GCD组?: Record<string, number>
  技能基础数据?: { 技能名称: string; 技能GCD组?: string }[]
  本轮模拟开始前: () => void
  待生效事件结算: (时间: number) => void
  增加时间: (时间: number) => void
}

const 读位置 = (输入?: string): 技能位置 | undefined => {
  if (!输入) return undefined
  const 位置 = (获取实际技能数据(输入).额外信息 as Record<string, unknown> | null)?.位置
  return 技能位置列表.includes(位置 as 技能位置) ? (位置 as 技能位置) : undefined
}

/** 右边第一个占公共 GCD 的技能还要等几帧 */
const 右边等待 = (模拟: 可推进模拟, 索引: number) => {
  for (let k = 索引 + 1; k < Math.min(模拟.测试循环.length, 索引 + 6); k++) {
    const 名 = 获取实际技能数据(模拟.测试循环[k]).实际技能名称
    const 技能 = 模拟.技能基础数据?.find((项) => 项.技能名称 === 名)
    if (技能?.技能GCD组 === '公共') return Math.max(0, 模拟.GCD组?.公共 || 0)
  }
  return 0
}

/** 按位置算这次要先等几帧 */
export const 位置等待帧 = (位置: 技能位置, 右边: number) => {
  // 两个技能挨着（右边已经能放）就不等，免得把右边的技能往后推
  const 最多 = Math.max(0, 右边 - 1)
  const 想要 = 位置 === '贴左' ? 1 : 位置 === '中间' ? Math.floor(右边 / 2) : 右边 - 1
  return Math.max(0, Math.min(想要, 最多))
}

/** 第几个技能按它选的位置要先等几帧，没选就是 0 */
export const 取位置等待 = (实例: unknown, 索引: number) => {
  const 模拟 = 实例 as 可推进模拟
  const 位置 = 读位置(模拟.测试循环[索引])
  return 位置 ? 位置等待帧(位置, 右边等待(模拟, 索引)) : 0
}

export const 应用技能位置 = <T>(实例: T): T => {
  // 各心法模拟器的类型各不相同，这里只用到几个通用字段
  const 模拟 = 实例 as unknown as 可推进模拟
  if (!模拟.测试循环?.some((项) => 读位置(项))) return 实例
  const 原开始 = 模拟.本轮模拟开始前
  let 索引 = -1
  模拟.本轮模拟开始前 = function () {
    索引++
    const 等待 = 取位置等待(模拟, 索引)
    if (等待 > 0) {
      const 时间 = 模拟.当前时间 + 等待
      模拟.待生效事件结算(时间)
      if (时间 > 模拟.当前时间) 模拟.增加时间(时间 - 模拟.当前时间)
    }
    return 原开始.call(模拟)
  }
  return 实例
}
