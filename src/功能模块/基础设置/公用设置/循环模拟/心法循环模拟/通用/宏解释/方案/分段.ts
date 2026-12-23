import { 每秒郭氏帧 } from '@/数据/常量'
import type { 心法说明 } from '../类型'
import type { 决策样本 } from './引擎'
import { 建走键 } from './换键'
import type { 换键规则 } from './类型'

/** 起手宏按到放出「直到」第「遍」次 */
export interface 起手段 {
  直到: string
  遍: number
}

/** 循环宏之外再配几个宏，各在什么时候按；第 0 个是平时按的循环宏 */
export interface 换宏计划 {
  名称: string[]
  规则: 换键规则[]
  /** 除了循环宏的那几个，再往上加宏时用 */
  块列: 换宏块[]
}

/** 起手最多这么久，再长就不叫起手了 */
export const 起手上限帧 = 30 * 每秒郭氏帧
/** 平均隔这么久才放一次的，算爆发或长 CD 技能 */
const 长间隔帧 = 12 * 每秒郭氏帧
/** 平均不到这么久就换一次宏，手上按不过来 */
const 最短段帧 = 5 * 每秒郭氏帧

/** 越小越整齐：同一个宏里，前两个技能相同后面就该接同一个技能 */
const 算乱 = (技能: string[], 键: number[]) => {
  const 接 = new Map<string, Map<string, number>>()
  技能.forEach((项, i) => {
    const 前文 = [键[i], 技能[i - 2], 技能[i - 1]].join()
    const 表 = 接.get(前文) ?? new Map<string, number>()
    表.set(项, (表.get(项) ?? 0) + 1)
    接.set(前文, 表)
  })
  let 乱 = 0
  for (const 表 of 接.values()) {
    const 总 = [...表.values()].reduce((和, 数) => 和 + 数, 0)
    for (const 数 of 表.values()) 乱 += 1 - 数 * Math.log2(数 / 总)
  }
  return 乱
}

/** 「放够几个技能」换个好记的说法：放出某个技能第几次 */
export const 起手到 = (技能: string[], 数: number): 起手段 => {
  const 直到 = 技能[数 - 1]
  return { 直到, 遍: 技能.slice(0, 数).filter((项) => 项 === 直到).length }
}

/** 起手换主宏的时机：拿掉这一段之后，剩下的循环最整齐的几种 */
export const 找起手 = (技能: string[], 时间: number[]): 起手段[] => {
  const 列: { 数: number; 乱: number }[] = []
  for (let 数 = 4; 数 < 技能.length / 2 && 时间[数 - 1] - 时间[0] <= 起手上限帧; 数++) {
    const 键 = 技能.map((_, i) => (i < 数 ? 0 : 1))
    列.push({ 数, 乱: 算乱(技能, 键) })
  }
  const 选: number[] = []
  for (const { 数 } of 列.sort((左, 右) => 左.乱 - 右.乱))
    if (选.length < 5 && 选.every((项) => Math.abs(项 - 数) > 1)) 选.push(数)
  return 选.map((数) => 起手到(技能, 数))
}

/** 循环宏之外的一个宏：什么时候换过去、什么时候换回来 */
export interface 换宏块 {
  名称: string
  规则: (键: number, 循环键: number) => 换键规则[]
}

/**
 * 按爆发、长 CD 技能和 Buff 状态，看已有的宏之外再加哪一个最值得，按整齐程度排好。
 * 只用玩家看得见的时机换宏：某个技能好了、放出某个技能之后、有某个 Buff 的时候。
 */
export const 规划换宏 = (
  样本: 决策样本[],
  说明: 心法说明,
  条件可用: (文本: string) => boolean,
  已有: 换宏块[],
  /** 不许拿来换宏的手打技能；要先试的宏名 */
  { 不跟 = [], 先试 = [] }: { 不跟?: string[]; 先试?: string[] } = {},
): 换宏计划[] => {
  let 刚手打: string[] = []
  const 决策 = 样本.flatMap((项) => {
    刚手打 = [...刚手打, ...(项.手打前 ?? [])]
    if (!项.目标) return []
    const 新 = { ...项, 手打前: 刚手打 }
    刚手打 = []
    return [新]
  })
  if (决策.length < 10) return []
  const 手打 = 决策.flatMap((项) => 项.手打前)
  const 技能 = 决策.map((项) => 项.目标!)
  const 总帧 = 决策[决策.length - 1].状态.时间 - 决策[0].状态.时间
  const 用到 = [...new Set(技能)]

  const 评 = (块列: 换宏块[]) => {
    const 规则 = 块列.flatMap((项, i) => 项.规则(i + 1, 0))
    // 同一个技能不能又当进又当出
    const 去向 = new Map<string, number>()
    for (const 项 of 规则) {
      if (!项.技能) continue
      if ((去向.get(项.技能) ?? 项.键) !== 项.键) return undefined
      去向.set(项.技能, 项.键)
    }
    const 走 = 建走键(规则, 0, 说明)
    const 键 = 决策.map(({ 状态, 目标, 手打前 }) => {
      手打前.forEach(走.放)
      const 现 = 走.看(状态)
      走.放(目标!)
      return 现
    })
    const 换 = 键.filter((项, i) => i && 项 !== 键[i - 1]).length
    if (总帧 / (换 + 1) < 最短段帧) return undefined
    for (let 号 = 0; 号 <= 块列.length; 号++) {
      const 次 = 键.filter((项, i) => 项 === 号 && 项 !== 键[i - 1]).length
      const 占 = 键.filter((项) => 项 === 号).length / 键.length
      // 只进去过一次，或者几乎不用、几乎一直在用的，不值得单独一个宏
      if (次 < 2 || 占 < 0.05 || 占 > 0.9) return undefined
    }
    const 分组 = 键.map((项, i) => 项 * 100 + 决策[i].体态)
    const 乱 = 算乱(技能, 分组) + 12 * 块列.length + 0.5 * 换
    return { 名称: ['循环宏', ...块列.map((项) => 项.名称)], 规则, 乱, 键 }
  }
  const 能评 = (块列: 换宏块[]) => {
    try {
      return 评(块列)
    } catch {
      // 宏里写不出的条件
      return undefined
    }
  }

  const 块列: 换宏块[] = []
  // 手打技能前后常常搭配一段爆发，也能当换宏的时机
  for (const 甲 of new Set([...手打, ...用到])) {
    if (不跟.includes(甲)) continue
    const 次 = [...手打, ...技能].filter((项) => 项 === 甲).length
    if (次 < 2 || 总帧 / 次 < 长间隔帧) continue
    for (const 乙 of 用到) {
      if (乙 === 甲) continue
      for (const 等好 of [true, false])
        块列.push({
          名称: `爆发宏·${甲}`,
          规则: (键, 循环键) => [
            ...(等好 ? [{ 键, 条件: `skill_notin_cd:${甲}` }] : []),
            { 键, 技能: 甲 },
            { 键: 循环键, 技能: 乙 },
          ],
        })
    }
  }
  for (const [字头, 类] of [
    ['buff:', '自身增益'],
    ['tbuff:', '目标增益'],
  ] as const) {
    const 名单 = new Set(决策.flatMap(({ 状态 }) => Object.keys(状态[类])))
    for (const 名 of 名单)
      if (条件可用(字头 + 名))
        块列.push({ 名称: `${名}期间宏`, 规则: (键) => [{ 键, 条件: 字头 + 名 }] })
  }

  const 见过 = new Set<string>()
  const 同名 = new Map<string, number>()
  return (
    块列
      .filter((项) => 已有.every((另) => 另.名称 !== 项.名称))
      .flatMap((项) => {
        const 全 = [...已有, 项]
        const 计划 = 能评(全)
        return 计划 ? [{ ...计划, 块列: 全 }] : []
      })
      .sort((左, 右) => 左.乱 - 右.乱)
      .filter(({ 键, 名称 }) => {
        // 效果一样的只留一个，同一个技能的最多留两种
        const 标识 = 键.join()
        const 名 = 名称[名称.length - 1]
        if (见过.has(标识) || (同名.get(名) ?? 0) >= 2) return false
        见过.add(标识)
        同名.set(名, (同名.get(名) ?? 0) + 1)
        return true
      })
      .map((项, 序, 全) => {
        const 名 = 项.名称[项.名称.length - 1]
        const 第二种 = 全.slice(0, 序).some((另) => 另.名称[另.名称.length - 1] === 名)
        return { 项, 级: 先试.includes(名) ? -1 : 第二种 ? 2 : 名.startsWith('爆发宏') ? 0 : 1 }
      })
      // 每个长 CD 技能都先试一种拆法，再试 Buff，最后才是同一个技能的第二种
      .sort((左, 右) => 左.级 - 右.级)
      .slice(0, 16)
      .map(({ 项 }) => 项)
  )
}
