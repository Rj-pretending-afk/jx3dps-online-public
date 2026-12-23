import { 判定条件 } from '../核心/判定'
import { 解析条件 } from '../核心/解析'
import type { 宏条件, 宏状态, 心法说明 } from '../类型'
import type { 换键规则 } from './类型'

/** 照换宏的规则走一遍：平时按「起键」，条件成立时按规则指定的键，放出记号技能后换过去 */
export const 建走键 = (规则: 换键规则[], 起键: number, 说明: 心法说明) => {
  const 条件列: { 条件: 宏条件; 键: number }[] = []
  const 技能表 = new Map<string, number>()
  for (const 项 of 规则) {
    if (项.条件) 条件列.push({ 条件: 解析条件(项.条件, 说明), 键: 项.键 })
    if (项.技能) 技能表.set(项.技能, 项.键)
  }
  let 现键 = 起键
  return {
    条件列,
    看: (状态: 宏状态) => 条件列.find((项) => 判定条件(项.条件, 状态))?.键 ?? 现键,
    放: (技能: string) => {
      现键 = 技能表.get(技能) ?? 现键
    },
  }
}
