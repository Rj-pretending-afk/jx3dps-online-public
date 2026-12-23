import { 每秒郭氏帧 } from '@/数据/常量'
import type { 按键段 } from './类型'

/** 循环切成的几段：起手只打一次，其余每种小节各配一个宏 */
export interface 分段方案 {
  /** 每个键叫什么；第几个键就是第几个宏 */
  名称: string[]
  段: 按键段[]
  /** 越小越整齐：同一个宏里，前两个技能相同后面就该接同一个技能 */
  乱: number
}

const 不限次数 = 1e9
/** 起手最多这么久，再长就不叫起手了 */
const 起手上限帧 = 45 * 每秒郭氏帧
/** 平均不到这么久就换一次宏，手上按不过来 */
const 最短段帧 = 8 * 每秒郭氏帧
const 最多小节种类 = 3

/** 两个小节差多少：0 = 一模一样，1 = 毫无关系 */
const 小节差 = (左: string[], 右: string[]) => {
  let 前 = [0, ...右.map((_, i) => i + 1)]
  左.forEach((项, i) => {
    const 新 = [i + 1]
    右.forEach((另, j) => 新.push(Math.min(前[j + 1] + 1, 新[j] + 1, 前[j] + (项 === 另 ? 0 : 1))))
    前 = 新
  })
  return 前[右.length] / Math.max(左.length, 右.length, 1)
}

interface 小节 {
  /** 不含 */
  到: number
  技能: string[]
  /** 结尾没有出现换宏的记号，是战斗结束时剩下的半截 */
  半截: boolean
}

const 切小节 = (技能: string[], 记号: string[]) => {
  const 列: 小节[] = []
  let 从 = 0
  技能.forEach((项, i) => {
    const 切 = 记号.includes(项)
    if (!切 && i < 技能.length - 1) return
    列.push({ 到: i + 1, 技能: 技能.slice(从, i + 1), 半截: !切 })
    从 = i + 1
  })
  return 列
}

/** 把小节归成几种，回传每个小节是第几种；归不成就回 undefined */
const 归类 = (列: 小节[], 门槛: number): number[] | undefined => {
  const 整 = 列.filter((项) => !项.半截)
  const 代表: 小节[] = []
  for (const 项 of 整) if (代表.every((另) => 小节差(项.技能, 另.技能) > 门槛)) 代表.push(项)
  const 最近 = (项: 小节, 组: 小节[]) => {
    // 半截的小节只和别人的前半段比
    const 差 = 组.map(({ 技能 }) => 小节差(项.技能, 项.半截 ? 技能.slice(0, 项.技能.length) : 技能))
    return 差.indexOf(Math.min(...差))
  }
  // 只出现过一次的不值得单独写一个宏，并进最像的那种
  const 归 = 整.map((项) => 最近(项, 代表))
  const 常见 = 代表.filter((_, 号) => 归.filter((项) => 项 === 号).length >= 2)
  if (!常见.length || 常见.length > 最多小节种类) return undefined
  return 列.map((项) => 最近(项, 常见))
}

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

/** 爆发 = 带着别的小节里没有的技能，而且那个技能用得最少；占了一半以上时间的不算爆发 */
const 找爆发 = (技能: string[], 键: number[], 种类: number[]) => {
  const 用到 = 种类.map((号) => ({ 号, 集: new Set(技能.filter((_, i) => 键[i] === 号)) }))
  let 选: { 号: number; 次: number } | undefined
  for (const { 号, 集 } of 用到) {
    if (键.filter((项) => 项 === 号).length > 键.length / 2) continue
    for (const 项 of 集) {
      if (用到.some((另) => 另.号 !== 号 && 另.集.has(项))) continue
      const 次 = 技能.filter((另) => 另 === 项).length
      if (!选 || 次 < 选.次) 选 = { 号, 次 }
    }
  }
  return 选?.号
}

/**
 * 看循环能分成几段：找一两个反复出现的技能当「换宏的记号」，在它后面切开，
 * 差不多的小节归成一种，开头的几小节就是起手。所有切法按整齐程度排好。
 */
export const 分段 = (技能: string[], 时间: number[]): 分段方案[] => {
  const 可用 = [...new Set(技能)].filter((项) => 技能.filter((另) => 另 === 项).length >= 3)
  const 记号列 = 可用.flatMap((甲, i) => [[甲], ...可用.slice(i + 1).map((乙) => [甲, 乙])])
  const 表 = new Map<string, 分段方案>()

  /** 种：每个小节归哪种，-1 = 起手 */
  const 收下 = (列: 小节[], 种: number[]) => {
    const 每技能 = 列.flatMap((项, i) => 项.技能.map(() => 种[i]))
    const 种类 = [...new Set(种.filter((项) => 项 >= 0))]
    const 有起手 = 种[0] < 0
    if (种类.length + (有起手 ? 1 : 0) < 2) return
    const 爆发 = 种类.length > 1 ? 找爆发(技能, 每技能, 种类) : undefined
    const 其余 = 种类.filter((项) => 项 !== 爆发)
    const 次序 = [...(有起手 ? [-1] : []), ...(爆发 === undefined ? [] : [爆发]), ...其余]
    const 名称 = 次序.map((项) => {
      if (项 < 0) return '起手宏'
      if (项 === 爆发) return '爆发宏'
      const 名 = 爆发 === undefined ? '循环宏' : '持续宏'
      return 其余.length > 1 ? `${名} ${其余.indexOf(项) + 1}` : 名
    })
    const 段: 按键段[] = []
    let 段首 = 0
    列.forEach(({ 到, 技能: 小节技能 }, i) => {
      const 键 = 次序.indexOf(种[i])
      const 直到 = 小节技能[小节技能.length - 1]
      if (段[段.length - 1]?.键 === 键) 段.pop()
      else 段首 = 到 - 小节技能.length
      const 遍 = 技能.slice(段首, 到).filter((项) => 项 === 直到).length
      段.push({ 键, 次数: 不限次数, 直到, 遍 })
    })
    const 末 = 段.pop()!
    段.push({ 键: 末.键, 次数: 不限次数 })
    if (段.length < 2 || (时间[时间.length - 1] - 时间[0]) / 段.length < 最短段帧) return
    // 每多一个宏、每多切一次，都要多记一点东西；数到四次以上才换的很容易数错
    const 难数 = 段.reduce((和, 项) => 和 + Math.max(0, (项.遍 ?? 1) - 4), 0)
    const 乱 = 算乱(技能, 每技能) + 12 * 次序.length + 2 * 段.length + 2 * 难数
    const 标识 = JSON.stringify(段)
    if (!表.has(标识) || 乱 < 表.get(标识)!.乱) 表.set(标识, { 名称, 段, 乱 })
  }

  for (const 记号 of 记号列) {
    const 列 = 切小节(技能, 记号)
    for (const 门槛 of [0.15, 0.3, 0.45])
      for (let 起手节 = 0; 起手节 <= 4 && 列.length >= 起手节 + 3; 起手节++) {
        if (起手节 && 时间[列[起手节 - 1].到 - 1] - 时间[0] > 起手上限帧) break
        const 种 = 归类(列.slice(起手节), 门槛)
        if (种) 收下(列, [...列.slice(0, 起手节).map(() => -1), ...种])
      }
  }
  return [...表.values()].sort((左, 右) => 左.乱 - 右.乱)
}
