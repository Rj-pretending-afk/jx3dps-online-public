import { 判定条件 } from '../核心/判定'
import { 创建条件目录 } from '../生成/条件目录'
import type { 心法说明 } from '../类型'
import { 创建方案引擎 } from './引擎'
import { 增益条件可信 } from './增益时长'
import type { 方案请求 } from './类型'

/** 一个能写进宏条件的 Buff；「键」用来记住玩家不要哪些 */
export interface 可用增益 {
  键: string
  对象: '自身' | '目标'
  名称: string
  /** 名称还没和游戏核对过 */
  未核对: boolean
  /** 能不能判断剩余时间（bufftime） */
  能判时间: boolean
  /** 循环里有它的时刻占多少 */
  占比: number
}

/** 从一个条件里取出它判断的 Buff；不是 Buff 条件就没有 */
export const 取增益 = (文本: string) => {
  const [, 目标, 名称] = 文本.match(/^(t?)(?:no)?buff(?:time)?:([^<>=~]+)/) ?? []
  if (!名称) return undefined
  const 对象: 可用增益['对象'] = 目标 ? '目标' : '自身'
  return { 对象, 名称, 键: `${对象}:${名称}` }
}

/** 名称对得上游戏的 Buff 才能写条件；带下划线的是计算器自己起的 */
export const 增益能写 = (心法: string, 文本: string) => {
  const 增益 = 取增益(文本)
  return (
    !增益 || (!增益.名称.includes('_') && 增益条件可信(心法, 增益.名称, 文本.includes('bufftime:')))
  )
}

export const 增益已核对 = (说明: 心法说明, 文本: string) => {
  const 增益 = 取增益(文本)
  if (!增益) return true
  const 已核对 = 增益.对象 === '目标' ? 说明.映射.目标增益 : 说明.映射.自身增益
  return Object.prototype.hasOwnProperty.call(已核对, 增益.名称)
}

/** 哪些条件能写进宏：名称对得上、玩家没排除 */
export const 建条件可用 =
  (心法: string, 说明: 心法说明, 用未核对增益 = false, 不用增益: string[] = []) =>
  (文本: string) =>
    !不用增益.includes(取增益(文本)?.键 ?? '') &&
    增益能写(心法, 文本) &&
    (用未核对增益 || 增益已核对(说明, 文本))

export interface 列增益请求 extends Omit<方案请求, '类型' | '预算毫秒'> {
  列增益: true
}

/** 照这条循环出宏时，可能写进条件的所有 Buff */
export const 列可用增益 = async ({ 列增益: _忽略, ...请求 }: 列增益请求): Promise<可用增益[]> => {
  const 引擎 = await 创建方案引擎({ ...请求, 类型: '一键', 预算毫秒: 0 })
  const { 样本, 说明 } = await 引擎.读取目标(请求.循环)
  const 表 = new Map<string, 可用增益>()
  const 占比 = new Map<string, number>()
  for (const { 文本, 条件 } of 创建条件目录(说明, 样本 as never, [])) {
    const 增益 = 取增益(文本)
    if (!增益 || !增益能写(请求.心法, 文本)) continue
    const 数 = 样本.filter((项) => 判定条件(条件, 项.状态)).length
    if (文本 === `${增益.对象 === '目标' ? 't' : ''}buff:${增益.名称}`)
      占比.set(增益.键, 数 / 样本.length)
    // 从头到尾都成立、或都不成立的条件没有用，出宏时也不看
    if (!数 || 数 === 样本.length) continue
    const 项 = 表.get(增益.键) ?? {
      ...增益,
      未核对: !增益已核对(说明, 文本),
      能判时间: false,
      占比: 0,
    }
    项.能判时间 ||= 文本.includes('bufftime:')
    表.set(增益.键, 项)
  }
  return [...表.values()]
    .map((项) => ({ ...项, 占比: 占比.get(项.键) ?? 0 }))
    .sort(
      (左, 右) =>
        Number(左.对象 === '目标') - Number(右.对象 === '目标') ||
        Number(左.未核对) - Number(右.未核对) ||
        右.占比 - 左.占比,
    )
}
