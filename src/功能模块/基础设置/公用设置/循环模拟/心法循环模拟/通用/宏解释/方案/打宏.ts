import { 创建方案引擎 } from './引擎'
import type { 方案候选, 方案请求 } from './类型'

export interface 打宏请求 extends Omit<方案请求, '类型' | '预算毫秒'> {
  候选: 方案候选
  /** 打多久；不填就按当前循环的时长打，手打和辅助宏也照当前循环插进来 */
  秒?: number
}

export interface 打宏结果 {
  /** 打出来的循环，能直接放进循环模拟器 */
  序列: string[]
  秒伤: number
  战斗时间: number
  /** 中途超过 10 秒放不出技能 */
  卡住: boolean
  /** 一直按着起手宏，没等到换主宏的时候 */
  没换主宏: boolean
}

export type 打宏回复 = { 类型: '打完'; 结果: 打宏结果 } | { 类型: '失败'; 错误: string }

/** 把宏从头打一遍，得到它实际打出来的循环 */
export const 打宏 = async ({ 候选, 秒, ...请求 }: 打宏请求): Promise<打宏结果> => {
  const 引擎 = await 创建方案引擎({ ...请求, 类型: '一键', 预算毫秒: 0 })
  const 目标 = 秒 ? 引擎.空目标(秒) : await 引擎.读取目标(请求.循环)
  const 结果 = await 引擎.模拟(候选, 目标)
  if (!结果.序列.length) throw new Error('这个宏一个技能都放不出来，请检查条件')
  return {
    序列: 结果.序列,
    秒伤: 结果.秒伤,
    战斗时间: 结果.战斗时间,
    卡住: !!结果.卡住,
    没换主宏: 候选.按法.length > 1 && 结果.键.every((键) => 键 === 候选.按法[0].键),
  }
}
