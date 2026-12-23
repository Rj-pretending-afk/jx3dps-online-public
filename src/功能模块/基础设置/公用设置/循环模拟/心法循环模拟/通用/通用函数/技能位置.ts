/**
 * 不占公共 GCD 的技能（自身 GCD、鸟、其他门派 GCD 内可放的技能）在两个公共 GCD 技能之间放在哪：
 * - 贴左：左边技能放出后 1 帧
 * - 中间：两个技能中间
 * - 贴右：右边技能放出前 1 帧（右边技能 = GCD 转好 + 网络延迟）
 * 没设置就是原来的做法（和左边技能同一帧）。
 *
 * 做法和宏回放一样：在每个技能的「本轮模拟开始前」先把时间推进到要放的那一帧，
 * 所以不用改各心法的模拟器，23 个心法通用。
 */
import { 技能额外信息分隔符, 获取实际技能数据 } from './index'

export type 技能位置 = '贴左' | '中间' | '贴右'
export const 技能位置列表: 技能位置[] = ['贴左', '中间', '贴右']
export const 技能位置简称: Record<技能位置, string> = { 贴左: '左', 中间: '中', 贴右: '右' }
export const 技能位置说明: Record<技能位置, string> = {
  贴左: '贴左：左边技能放出后 1 帧就按',
  中间: '中间：放在左右两个技能中间',
  贴右: '贴右：右边技能 GCD 转好前 1 帧按',
}

type 技能GCD信息 = {
  技能名称?: string
  技能GCD组?: string
  检测GCD组?: string[]
  技能释放后添加GCD?: number
}

const 主GCD组缓存 = new WeakMap<object, Set<string>>()
/**
 * 一个心法里「占 GCD」的组：公共，加上大多数技能 GCD 等于这个心法常用 GCD 的组
 * （孤锋诀的单刀 / 双刀、凌海诀的九霄踏云步）。自身组不算。
 */
const 主GCD组 = (基础数据?: 技能GCD信息[]) => {
  if (!基础数据?.length) return new Set(['公共'])
  const 已有 = 主GCD组缓存.get(基础数据)
  if (已有) return 已有
  const 次数 = new Map<number, number>()
  for (const 项 of 基础数据) {
    const g = 项.技能释放后添加GCD || 0
    if (g > 0 && 项.技能GCD组 && 项.技能GCD组 !== '自身') 次数.set(g, (次数.get(g) || 0) + 1)
  }
  const 常用GCD = [...次数].sort((a, b) => b[1] - a[1])[0]?.[0]
  const 组内 = new Map<string, { 共: number; 常用: number }>()
  for (const 项 of 基础数据) {
    const 组 = 项.技能GCD组
    if (!组 || 组 === '自身') continue
    const 记 = 组内.get(组) || { 共: 0, 常用: 0 }
    记.共++
    if (常用GCD !== undefined && 项.技能释放后添加GCD === 常用GCD) 记.常用++
    组内.set(组, 记)
  }
  const 结果 = new Set(['公共'])
  for (const [组, 记] of 组内) if (记.常用 * 2 > 记.共) 结果.add(组)
  主GCD组缓存.set(基础数据, 结果)
  return 结果
}

/** 占 GCD：在主 GCD 组里，或者（分山劲、笑尘诀这类）检测GCD组里有公共 */
export const 占公共GCD = (技能?: 技能GCD信息, 基础数据?: 技能GCD信息[]) =>
  !!技能 &&
  ((!!技能.技能GCD组 && 主GCD组(基础数据).has(技能.技能GCD组)) ||
    !!技能.检测GCD组?.includes('公共'))

/** 不占 GCD 的技能才能选位置；基础数据是这个心法的技能列表（用来判断哪些组占 GCD） */
export const 可选位置 = (技能?: 技能GCD信息, 基础数据?: 技能GCD信息[]) =>
  !!技能?.技能名称 && 技能.技能名称 !== '换行' && !占公共GCD(技能, 基础数据)

interface 可推进模拟 {
  测试循环: string[]
  当前时间: number
  网络延迟?: number
  GCD组?: Record<string, number>
  技能基础数据?: (技能GCD信息 & { 技能名称: string })[]
  技能类实例集合?: Record<string, unknown>
  /** 模拟器自己的 GCD 检查（不同心法 GCD 组不一样，用它最准） */
  检查GCD?: (技能: unknown, 实例: unknown, 索引: number) => number
  本轮模拟开始前: () => void
  待生效事件结算: (时间: number) => void
  增加时间: (时间: number) => void
}

export const 读位置 = (输入?: string): 技能位置 | undefined => {
  if (!输入) return undefined
  const 位置 = (获取实际技能数据(输入).额外信息 as Record<string, unknown> | null)?.位置
  return 技能位置列表.includes(位置 as 技能位置) ? (位置 as 技能位置) : undefined
}

/**
 * 右边第一个占公共 GCD 的技能：在第几个、还要等几帧 GCD、离现在几帧放出（GCD + 网络延迟）。
 * 模拟器只在 GCD 还没好时才给技能加网络延迟。
 */
const 右边技能 = (模拟: 可推进模拟, 索引: number) => {
  for (let k = 索引 + 1; k < Math.min(模拟.测试循环.length, 索引 + 6); k++) {
    const 输入 = 转换旧G延迟(模拟.测试循环[k])
    // 自己也选了位置的不算右边技能（和原来 G 的做法一样）
    if (读位置(输入)) continue
    const 名 = 获取实际技能数据(输入).实际技能名称
    const 技能 = 模拟.技能基础数据?.find((项) => 项.技能名称 === 名)
    if (占公共GCD(技能, 模拟.技能基础数据)) {
      let GCD = 模拟.GCD组?.公共 || 0
      if (typeof 模拟.检查GCD === 'function') {
        try {
          GCD = 模拟.检查GCD(技能, 模拟.技能类实例集合?.[名], k) || 0
        } catch {
          // 查不了就按公共 GCD
        }
      }
      GCD = Math.max(0, GCD)
      return { 索引: k, GCD, 放出: GCD > 0 ? GCD + (模拟.网络延迟 || 0) : 0 }
    }
  }
  return undefined
}

/** 按位置算这次要先等几帧；右边 = 右边技能离现在几帧放出 */
export const 位置等待帧 = (位置: 技能位置, 右边: number) => {
  // 两个技能挨着（右边已经能放）就不等，免得把右边的技能往后推
  const 最多 = Math.max(0, 右边 - 1)
  const 想要 = 位置 === '贴左' ? 1 : 位置 === '中间' ? Math.floor(右边 / 2) : 右边 - 1
  return Math.max(0, Math.min(想要, 最多))
}

/** 第几个技能按它选的位置要先等几帧，没选就是 0 */
export const 取位置等待 = (实例: unknown, 索引: number) => {
  const 模拟 = 实例 as 可推进模拟
  const 位置 = 读位置(转换旧G延迟(模拟.测试循环[索引]))
  return 位置 ? 位置等待帧(位置, 右边技能(模拟, 索引)?.放出 || 0) : 0
}

/**
 * 旧循环里的「延迟 G」（等到后一个技能 GCD 好了再放）不再单独起作用：
 * 没选位置的当成「贴右」，选了位置的以位置为准。G 图标现在只表示这个技能不占公共 GCD。
 */
export const 转换旧G延迟 = (输入: string) => {
  if (!输入?.includes(技能额外信息分隔符)) return 输入
  const { 实际技能名称, 额外信息 } = 获取实际技能数据(输入) as {
    实际技能名称: string
    额外信息: Record<string, unknown> | null
  }
  if (额外信息?.延迟 !== 'GCD') return 输入
  const { 延迟: _延迟, ...其他 } = 额外信息
  const 新 = { ...其他, 位置: (其他.位置 as 技能位置) || '贴右' }
  return `${实际技能名称}${技能额外信息分隔符}${JSON.stringify(新)}`
}

export const 应用技能位置 = <T>(实例: T): T => {
  // 各心法模拟器的类型各不相同，这里只用到几个通用字段
  const 模拟 = 实例 as unknown as 可推进模拟
  if (模拟.测试循环?.some((项) => 项?.includes?.('"GCD"')))
    模拟.测试循环 = 模拟.测试循环.map(转换旧G延迟)
  if (!模拟.测试循环?.some((项) => 读位置(项))) return 实例
  const 原开始 = 模拟.本轮模拟开始前
  let 索引 = -1
  /** 第几个技能最早什么时候放：等过了 GCD，右边技能就不会再加网络延迟，这里补回去，保证它不被提前 */
  const 保底 = new Map<number, number>()
  const 推进到 = (时间: number) => {
    if (时间 <= 模拟.当前时间) return
    模拟.待生效事件结算(时间)
    if (时间 > 模拟.当前时间) 模拟.增加时间(时间 - 模拟.当前时间)
  }
  模拟.本轮模拟开始前 = function () {
    索引++
    const 最早 = 保底.get(索引)
    if (最早 !== undefined) {
      保底.delete(索引)
      推进到(最早)
    }
    const 等待 = 取位置等待(模拟, 索引)
    if (等待 > 0) {
      const 右边 = 右边技能(模拟, 索引)
      if (右边 && 右边.GCD > 0 && 等待 >= 右边.GCD)
        保底.set(右边.索引, Math.max(保底.get(右边.索引) ?? 0, 模拟.当前时间 + 右边.放出))
      推进到(模拟.当前时间 + 等待)
    }
    return 原开始.call(模拟)
  }
  return 实例
}
