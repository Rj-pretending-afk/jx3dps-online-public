import { 每秒郭氏帧 } from '@/数据/常量'
import { 解析宏 } from '../核心/解析'
import type { 宏状态, 心法说明 } from '../类型'
import { 归手打 } from './分工'
import type { 方案引擎, 模拟结果, 目标动作 } from './引擎'
import { 创建随机 } from './学习'
import type { 方案候选 } from './类型'

/** 找规律最多用掉这么多时间，剩下的用来逐次微调 */
const 规律比例 = 0.5
/** 一次手打最多挪这么多秒 */
const 最大挪动 = 8

export interface 手打规律 {
  技能: string
  /** 宏条件的写法；空 = 能放就放 */
  条件: string
}

export interface 手打方案 {
  结果: 模拟结果
  /** 不手打，只按宏 */
  只按宏秒伤: number
  /** 不看时间表，照这个规律按 */
  规律: 手打规律[]
  规律秒伤: number
}

const 手打文本 = (规律: 手打规律[]) =>
  规律.map(({ 技能, 条件 }) => `/cast ${条件 ? 条件 + ' ' : ''}${技能}`).join('\n')

/** 宏原样不动，找出手打技能插在什么时候 DPS 最高：先找好记的规律，再把每次按的时间前后挪 */
export const 找手打时机 = async (
  引擎: 方案引擎,
  候选: 方案候选,
  秒: number,
  技能列: string[],
  说明: 心法说明,
  { 种子, 预算毫秒 }: { 种子: number; 预算毫秒: number },
): Promise<手打方案> => {
  const 开始 = performance.now()
  const 用时比 = () => (performance.now() - 开始) / 预算毫秒
  const 随机 = 创建随机(种子)
  const 抽 = <T>(列: T[]) => 列[Math.floor(随机() * 列.length)]
  const 打乱 = <T>(列: T[]) =>
    列
      .map((项) => ({ 项, 序: 随机() }))
      .sort((左, 右) => 左.序 - 右.序)
      .map(({ 项 }) => 项)
  const 空 = 引擎.空目标(秒)

  // 见过的增益都可以当「什么时候按」的条件
  const 见过: Record<'自身增益' | '目标增益', Set<string>> = {
    自身增益: new Set(),
    目标增益: new Set(),
  }
  const 看状态 = (状态: 宏状态) => {
    for (const 类 of ['自身增益', '目标增益'] as const)
      for (const [名称, 项] of Object.entries(状态[类])) if (项.剩余帧 > 0) 见过[类].add(名称)
  }
  const 只按宏 = await 引擎.模拟(候选, 空, { 看状态 })
  const 能用 = (条件: string) => {
    try {
      解析宏(`/cast ${条件} ${技能列[0]}`, 说明)
      return true
    } catch {
      return false
    }
  }
  const 条件池 = [
    ...[...new Set([...只按宏.技能, ...技能列])].map((技能) => 'last_skill=' + 技能),
    ...[...见过.自身增益].flatMap((名) => [
      `buff:${名}`,
      `nobuff:${名}`,
      ...[2, 5, 10].map((值) => `bufftime:${名}<${值}`),
    ]),
    ...[...见过.目标增益].flatMap((名) => [`tbuff:${名}`, `tnobuff:${名}`]),
  ].filter(能用)

  /** 本来不卡的宏，手打后卡住就不要 */
  const 更好 = (新: 模拟结果, 旧: 模拟结果) => 新.秒伤 > 旧.秒伤 && (!新.卡住 || !!只按宏.卡住)

  let 规律: 手打规律[] = []
  let 最好 = 只按宏
  for (let 趟 = 0; 用时比() < 规律比例; 趟++) {
    let 有变 = false
    for (const 技能 of 打乱(技能列)) {
      const 现在 = 规律.find((项) => 项.技能 === 技能)
      const 新条件 = [
        undefined,
        '',
        ...条件池,
        // 第二趟起，在已有的条件上再加一个
        ...(趟 && 现在?.条件 ? 条件池.map((项) => `${现在.条件}&${项}`) : []),
      ].filter((项) => 项 !== 现在?.条件)
      for (const 条件 of 打乱(新条件)) {
        if (用时比() >= 规律比例) break
        const 其余 = 规律.filter((项) => 项.技能 !== 技能)
        const 新 = 条件 === undefined ? 其余 : [...其余, { 技能, 条件 }]
        const 结果 = await 引擎.模拟({ ...候选, 手打: 手打文本(新) }, 空)
        if (!更好(结果, 最好)) continue
        最好 = 结果
        规律 = 新
        有变 = true
      }
    }
    if (!有变 && 趟) break
  }
  const 规律秒伤 = 最好.秒伤

  const 取动作 = (结果: 模拟结果): 目标动作[] =>
    结果.插入
      .filter((项) => 项.归 === 归手打)
      .map(({ 决策, 技能 }) => ({ 时间: 决策, 技能, 编码: 技能, 归: 归手打 }))
  const 打一遍 = (动作: 目标动作[]) => 引擎.模拟(候选, { ...空, 动作 })
  let 动作 = 取动作(最好)
  // 换成固定时间后可能差一点点，微调以它自己的成绩为准
  let 当前 = await 打一遍(动作)
  while (用时比() < 1) {
    const 新 = [...动作]
    const i = Math.floor(随机() * 新.length)
    const 选 = 随机()
    if (!新.length || 选 < 0.25) {
      const 技能 = 抽(技能列)
      新.push({ 时间: 随机() * 空.截止帧, 技能, 编码: 技能, 归: 归手打 })
    } else if (选 < 0.4) 新.splice(i, 1)
    else {
      const 挪 = (随机() * 2 - 1) * 最大挪动 * 每秒郭氏帧
      // 有时连后面的一起挪，免得和后面的次序错开
      const 止 = 选 < 0.55 ? 新.length : i + 1
      for (let 序 = i; 序 < 止; 序++) 新[序] = { ...新[序], 时间: Math.max(0, 新[序].时间 + 挪) }
    }
    新.sort((左, 右) => 左.时间 - 右.时间)
    const 结果 = await 打一遍(新)
    if (!更好(结果, 当前)) continue
    当前 = 结果
    // 没按出来的顺手去掉
    动作 = 取动作(结果)
  }
  return {
    结果: 更好(当前, 最好) ? 当前 : 最好,
    只按宏秒伤: 只按宏.秒伤,
    规律,
    规律秒伤,
  }
}
