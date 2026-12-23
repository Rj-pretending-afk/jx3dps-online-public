import { 获取实际技能数据 } from '../../通用函数'
import type { 辅助宏设置 } from './类型'

/** 每个动作由谁放：0 = 主宏，-1 = 照原时间自动触发，-2 = 手打，1 起 = 第几个辅助宏 */
export const 归主宏 = 0
export const 归自动 = -1
export const 归手打 = -2

/** 循环里真正的技能名，去掉排版用的「换行」；辅助宏的「第几个技能」都按它数 */
export const 循环技能名 = (循环: string[]): string[] =>
  循环.map((编码) => 获取实际技能数据(编码).实际技能名称).filter((技能) => 技能 !== '换行')

/** 这段技能在整条循环里出现的位置（含前后一模一样的重复，互不重叠） */
export const 找同段 = (技能列: string[], 从: number, 到: number): number[] => {
  const 段 = 技能列.slice(从 - 1, 到)
  if (!段.length) return []
  const 位置 = [从 - 1]
  const 扫 = (起: number, 止: number) => {
    for (let i = 起; i + 段.length <= 止; ) {
      if (段.every((技能, 序) => 技能列[i + 序] === 技能)) {
        位置.push(i)
        i += 段.length
      } else i++
    }
  }
  扫(0, 从 - 1)
  扫(到, 技能列.length)
  return 位置.sort((左, 右) => 左 - 右)
}

/** 往前、往后各看这么多个技能 */
export const 看几个 = 5
/** 这么多次手打前后都一样，才算固定搭配 */
export const 固定比例 = 0.6

/** 几串技能从头数起，大多数都相同的那一段 */
export const 找固定 = (各次: string[][]) => {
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

/** 手打技能做成爆发宏时，后面没有固定搭配就先带上这么多个技能 */
const 默认带几个 = 3

/** 橙武特效期间归橙武宏，要边模拟边判断，不在这里分。
 * 做成爆发宏的手打技能连同后面固定接的几个归爆发宏；手打最优先，其次按段认领的辅助宏，再次按技能认领的辅助宏，剩下的归主宏 */
export const 分配动作 = (
  技能列: string[],
  手打技能: string[] = [],
  辅助宏: 辅助宏设置[] = [],
): number[] => {
  const 归: number[] = 技能列.map((技能) => (手打技能.includes(技能) ? 归手打 : 归主宏))
  辅助宏.forEach((项, 序) => {
    if (项.方式 !== '爆发') return
    const [技能] = 项.技能
    // 别的手打技能由玩家穿插着按，不算进这一段
    const 位 = 技能列.flatMap((名, i) => (名 === 技能 || 归[i] === 归主宏 ? [i] : []))
    const 起列 = 位.flatMap((i, 第) => (技能列[i] === 技能 ? [第] : []))
    const { 段 } = 找固定(起列.map((第) => 位.slice(第 + 1, 第 + 1 + 看几个).map((i) => 技能列[i])))
    const 带 = 段.length || 默认带几个
    for (const 起 of 起列) {
      归[位[起]] = 序 + 1
      for (let 第 = 起 + 1; 第 <= 起 + 带 && 第 < 位.length && 技能列[位[第]] !== 技能; 第++)
        if (归[位[第]] === 归主宏) 归[位[第]] = 序 + 1
    }
  })
  辅助宏.forEach((项, 序) => {
    if (项.方式 !== '循环段') return
    for (const 起 of 找同段(技能列, 项.从, 项.到))
      for (let i = 起; i <= 起 + 项.到 - 项.从; i++) if (归[i] === 归主宏) 归[i] = 序 + 1
  })
  辅助宏.forEach((项, 序) => {
    if (项.方式 !== '技能') return
    技能列.forEach((技能, i) => {
      if (归[i] === 归主宏 && 项.技能.includes(技能)) 归[i] = 序 + 1
    })
  })
  return 归
}
