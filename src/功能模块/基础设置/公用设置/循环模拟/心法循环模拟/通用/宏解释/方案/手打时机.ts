import { 判定条件 } from '../核心/判定'
import { 创建名称导出 } from '../核心/名称'
import { 创建条件目录 } from '../生成/条件目录'
import { 归主宏, 归手打, 归自动 } from './分工'
import type { 决策样本, 目标循环 } from './引擎'
import type { 手打时机说明 } from './类型'

/** 往前、往后各看这么多个技能 */
const 看几个 = 5
/** 这么多次手打前后都一样，才算固定搭配 */
const 固定比例 = 0.6
/** 每个手打技能最多试这么多种按的时机 */
const 时机上限 = 14

export interface 手打时机 extends 手打时机说明 {
  /** 手打后多出来的 Buff，写成「自身:名称」「目标:名称」 */
  增益键: string[]
  /** 其中主要靠它给的：看到就知道刚按过它 */
  专属键: string[]
  /** 按完三个技能内，主宏最常放的 */
  常接: string[]
  /** 可以试的时机，宏条件的写法；空 = 好了就按 */
  条件列: string[]
}

/** 几串技能从头数起，大多数都相同的那一段 */
const 找固定 = (各次: string[][]) => {
  let 段: string[] = []
  let 次数 = 各次.length
  for (let 长 = 1; 长 <= 看几个; 长++) {
    const 数 = new Map<string, number>()
    for (const 项 of 各次)
      if (项.length >= 长) {
        const 键 = 项.slice(0, 长).join('→')
        数.set(键, (数.get(键) ?? 0) + 1)
      }
    const [最多] = [...数].sort((左, 右) => 右[1] - 左[1])
    if (!最多 || 最多[1] < 2 || 最多[1] < 各次.length * 固定比例) break
    段 = 最多[0].split('→')
    次数 = 最多[1]
  }
  return { 段, 次数 }
}

/**
 * 看循环里每次手打的前后：固定跟着哪些技能、给了哪些 Buff，
 * 再找出玩家看得见、又最能认出「就是这时候按」的几种时机。
 */
export const 分析手打 = (目标: 目标循环, 条件可用: (文本: string) => boolean): 手打时机[] => {
  const { 说明, 样本, 手打样本 } = 目标
  const 动作 = 目标.动作.filter((项) => 项.归 !== 归自动)
  const 名称 = 创建名称导出(说明)
  const 手打技能 = [...new Set(手打样本.map((项) => 项.目标!))]
  if (!手打技能.length) return []
  const 目录 = 创建条件目录(
    说明,
    [...样本, ...手打样本] as never,
    [...new Set(动作.map((项) => 项.技能))].map((技能) => ({ 命令: 'cast', 技能 })) as never,
  ).filter(
    ({ 文本 }) =>
      // 手按的时候看不出小数，也分不清「正好等于几」
      !/^cd:|\.\d|time:.*=|:\d+(?:[<>=~]|$)/.test(文本) && 条件可用(文本),
  )
  return 手打技能.map((技能) => {
    const 位置 = 动作.flatMap((项, i) => (项.技能 === 技能 ? [i] : []))
    const 前 = 找固定(
      位置.map((i) =>
        动作
          .slice(Math.max(0, i - 看几个), i)
          .map((项) => 项.技能)
          .reverse(),
      ),
    )
    const 后 = 找固定(位置.map((i) => 动作.slice(i + 1, i + 1 + 看几个).map((项) => 项.技能)))

    const 该按 = 手打样本.filter((项) => 项.目标 === 技能)
    const 不按 = 样本.filter((项) => 项.可放.includes(技能) && 项.归 !== 归手打)
    const 之后 = 样本.filter((项) => 项.手打前?.includes(技能))
    const 多出 = new Map<string, number>()
    之后.forEach((后来, i) => {
      const 原来 = 该按[i]?.状态
      if (!原来) return
      for (const [对象, 类] of [
        ['自身', '自身增益'],
        ['目标', '目标增益'],
      ] as const)
        for (const [名, 项] of Object.entries(后来.状态[类])) {
          if (项.层数 <= (原来[类][名]?.层数 ?? 0)) continue
          const 键 = `${对象}:${名}`
          多出.set(键, (多出.get(键) ?? 0) + 1)
        }
    })
    const 增益键 = [...多出]
      .filter(
        ([键, 数]) =>
          数 >= 该按.length / 2 &&
          条件可用((键.startsWith('目标') ? 't' : '') + 'buff:' + 键.slice(3)),
      )
      .map(([键]) => 键)

    // 整条循环里这个 Buff 一共涨过几次
    const 涨数 = (键: string) => {
      const [类, 名] = [键.startsWith('目标') ? '目标增益' : '自身增益', 键.slice(3)] as const
      return 样本.filter(
        (项, i) =>
          i &&
          (项.状态[类 as '自身增益'][名]?.层数 ?? 0) >
            (样本[i - 1].状态[类 as '自身增益'][名]?.层数 ?? 0),
      ).length
    }
    const 专属键 = 增益键.filter((键) => 多出.get(键)! >= 涨数(键) * 固定比例)
    const 接 = new Map<string, number>()
    for (const i of 位置)
      for (const 项 of 动作.slice(i + 1, i + 4))
        if (项.归 === 归主宏) 接.set(项.技能, (接.get(项.技能) ?? 0) + 1)

    const 比 = (列: 决策样本[], 条件: (typeof 目录)[number]['条件']) =>
      列.length ? 列.filter((项) => 判定条件(条件, 项.状态)).length / 列.length : 0
    const 排好 = 目录
      .filter(({ 文本 }) => !文本.endsWith(':' + 名称.技能(技能)) && !文本.includes('~='))
      .map(({ 文本, 条件 }) => ({ 文本, 中: 比(该按, 条件), 误: 比(不按, 条件) }))
      .filter((项) => 项.中 >= 0.3 && 项.中 > 项.误)
      .sort((左, 右) => 右.中 - 右.误 - (左.中 - 左.误) || 左.文本.length - 右.文本.length)
    // 同一个 Buff、同一个技能的写法只留最好的一种，时机才有差别
    const 见过 = new Set<string>()
    const 单 = 排好.filter(({ 文本 }) => {
      const 键 = 文本.replace(/[<>=].*$/, 文本.startsWith('last_skill') ? 文本 : '')
      if (见过.has(键)) return false
      见过.add(键)
      return true
    })
    const 接在后 = 单.filter((项) => 项.文本.startsWith('last_skill')).slice(0, 3)
    const 其余 = 单.filter((项) => !项.文本.startsWith('last_skill')).slice(0, 6)
    const 双 = 接在后.flatMap((左) => 其余.slice(0, 2).map((右) => `${左.文本}&${右.文本}`))
    return {
      技能,
      次数: 位置.length,
      前: 前.段.reverse(),
      前次: 前.次数,
      后: 后.段,
      后次: 后.次数,
      增益: 增益键.map((项) => (项.startsWith('目标') ? '目标的' : '') + 项.slice(3)),
      增益键,
      有专属增益: 专属键.length > 0,
      专属键,
      常接: [...接]
        .sort((左, 右) => 右[1] - 左[1])
        .slice(0, 3)
        .map(([名]) => 名),
      条件列: [
        ...new Set([...接在后.map((项) => 项.文本), '', ...其余.map((项) => 项.文本), ...双]),
      ].slice(0, 时机上限),
    }
  })
}
