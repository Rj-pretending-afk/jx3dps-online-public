import type { RootState } from '@/store'
import type { 选中秘籍信息 } from '@/@types/秘籍'
import type { 技能位置 } from '../../通用函数/技能位置'

export type 方案类型 = '一键' | '二键' | '伪一键' | '多段'
/** 起手宏和循环宏之外，最多再加几个 */
export const 可加宏数: Record<方案类型, number> = { 一键: 0, 伪一键: 0, 二键: 1, 多段: 3 }

export interface 方案页 {
  体态?: number
  页名?: string
  文本: string
}

/** 一个动作条按键：普通宏只有一页；伪一键宏按体态各放一个宏 */
export interface 方案按键 {
  /** 起手宏单独占一个键 */
  名称?: string
  页: 方案页[]
}

/** 什么时候换到哪个键：条件成立就按它，或者放出「技能」后换过去 */
export interface 换键规则 {
  键: number
  条件?: string
  技能?: string
}

/** 按住某个键，直到它放出「次数」个技能；最后一段一直按到结束 */
export interface 按键段 {
  键: number
  次数: number
  /** 放出这个技能后就换到下一段，不管放了几个；要放出「遍」次，默认 1 次 */
  直到?: string
  遍?: number
  /** 只有最后一段有：平时按「键」，照规则临时换到别的键；那个键没有当前体态的宏就仍按「键」 */
  规则?: 换键规则[]
}

/** 和主宏配合的额外宏：代替一部分按键，或者代替循环里的一段 */
export interface 辅助宏设置 {
  id: string
  名称: string
  /** 「橙武」：橙武特效触发后到特效消失前，都只按它。
   * 「爆发」：一个手打技能（「技能」里唯一的那个）和它后面固定接的几个，做成一个宏 */
  方式: '技能' | '循环段' | '橙武' | '爆发'
  /** 方式为「技能」：循环里的这些技能都由它放 */
  技能: string[]
  /** 方式为「循环段」：从第几个到第几个技能（从 1 数，含两端）；前后一模一样的段也归它 */
  从: number
  到: number
}

export interface 方案候选 {
  /** 辅助宏的文本，次序与请求里的一致 */
  辅助?: string[]
  /** 手打的规律，写成宏的样子；任何时候都先看它，不占宏的公共调息 */
  手打?: string
  /** 每个爆发宏按下后放几个技能再换回去，次序与辅助宏一致；不是爆发宏的写 0 */
  爆发个数?: number[]
  按键: 方案按键[]
  按法: 按键段[]
}

/** 玩家自己写的宏，出宏时从它开始改 */
export interface 基础宏 {
  /** 开打时先按它，可以不填 */
  起手?: string
  /** 起手宏放出这个技能（或放够这么多个技能）后，换成主宏 */
  按到?: string | number
  /** 不分体态的主宏 */
  主?: string
  /** 每个体态的动作条各一个宏 */
  体态?: Record<string, string>
}

export interface 方案请求 {
  类型: 方案类型
  心法: string
  /** 模拟参数（不含测试循环） */
  参数: Record<string, any>
  循环: string[]
  /** 算秒伤用的配装状态，与面板同一份 */
  状态: Pick<RootState, 'data'>
  评分: { 奇穴数据: string[]; 秘籍信息: 选中秘籍信息; 增益启用: boolean }
  /** 切换到另一个宏时计 1 秒公共调息 */
  宏间调息: boolean
  /** 也用没和游戏核对过名字的 Buff 写条件；默认不用，免得宏在游戏里不生效 */
  用未核对增益?: boolean
  /** 不写进宏条件、也不用来换宏的 Buff，「自身:名称」或「目标:名称」 */
  不用增益?: string[]
  /** 以它为底来改 */
  基础宏?: 基础宏
  /** 不写进宏、由玩家自己按的技能 */
  手打技能?: string[]
  手打影响?: Record<string, 手打影响>
  /** 手打技能在起手阶段写进起手宏，换主宏之后才由玩家手打；默认从头到尾都手打 */
  起手含手打?: boolean
  辅助宏?: 辅助宏设置[]
  /** 上次最好的结果，接着它往上改 */
  起点?: 方案结果
  /** 不搜索，只把起点那套宏照原样打一遍、逐动作复核 */
  只打起点?: boolean
  预算毫秒: number
  种子?: number
}

/** 循环里设了贴左 / 中间 / 贴右的技能，打出来有几次在那个位置 */
export interface 位置说明 {
  技能: string
  要: 技能位置
  实际: Record<技能位置, number>
  /** 有几次是宏放的；宏看不到 GCD 还剩多久，位置只能碰巧对上 */
  宏放: number
}

export interface 方案按键结果 extends 方案按键 {
  /** 这个键在按法里一共放了多少个技能 */
  释放次数: number
}

export interface 按法说明 {
  键: number
  /** 旧记录才有：放出这个技能「遍」次后换 */
  直到?: string
  遍?: number
  技能: string[]
}

/** 什么时候按、按出了什么 */
export interface 插入说明 {
  /** 秒 */
  时间: number
  技能: string[]
}

/** 手打技能在循环里前后固定搭配什么、给了什么 Buff */
export interface 手打时机说明 {
  技能: string
  /** 循环里一共按了几次 */
  次数: number
  /** 按之前固定放的技能，从早到晚；「前次」是这样的有几次 */
  前: string[]
  前次: number
  后: string[]
  后次: number
  增益: string[]
  /** 有没有主要靠它给、宏又能判断的 Buff */
  有专属增益: boolean
}

/** 玩家说这个手打技能放出来后，循环变不变；没说的由计算决定 */
export type 手打影响 = '会' | '不会'

export interface 手打结果 {
  /** 什么时候按，宏条件的写法；空 = 好了就按；旧记录没有，是照循环里的时间按的 */
  条件?: string
  时机?: 手打时机说明
  影响?: 手打影响
  /** 宏的条件或换宏时机里，有没有看它 */
  跟着变?: boolean
  技能: string
  次数: number
  /** 循环里原本要放几次 */
  应放: number
  用法: 插入说明[]
}

export interface 辅助宏结果 {
  id: string
  名称: string
  文本: string
  次数: number
  应放: number
  用法: 插入说明[]
  /** 爆发宏才有：什么时候按、按住放几个技能 */
  条件?: string
  时机?: 手打时机说明
  个数?: number
}

export interface 手打建议 {
  技能: string
  次数: number
  /** 改成手打后大约能多多少秒伤 */
  提升: number
}

/** 一个宏放在哪个键上、哪个体态的动作条里 */
export interface 宏位置 {
  键: number
  体态?: number
}

/** 能还原成搜索起点的写法（含没按到的键） */
export interface 方案存档 {
  /** 每个宏放在哪个键、哪个体态 */
  位: 宏位置[]
  名称: string[]
  宏: string[]
  段: 按键段[]
  辅: string[]
  /** 每个手打技能什么时候按 */
  手打?: string
  爆发个数?: number[]
}

export interface 方案结果 {
  /** 玩家的基础宏原样打出来的成绩 */
  基础?: { 秒伤: number; 去掉: string[]; 去条件?: string[] }
  存档?: 方案存档
  /** 玩家自己改过的，或者是从他改的那套往上算出来的 */
  改过?: boolean
  /** 只打起点时才有：每个宏里一次都没放出来的行，次序和存档一致 */
  没放的行?: { 宏: string[][]; 辅: string[][] }
  位置?: 位置说明[]
  手打: 手打结果[]
  辅助: 辅助宏结果[]
  建议: 手打建议[]
  /** 手打都晚按几秒，宏还能打多少 */
  晚按?: { 秒: number; 秒伤: number }[]
  类型: 方案类型
  /** 单独算的没有更高，直接用了这种宏的结果 */
  来自?: 方案类型
  成立: boolean
  /** 不成立时的原因 */
  原因?: string
  按键: 方案按键结果[]
  按法: 按法说明[]
  /** 换宏的规则；旧记录没有，只能照「按法」一段一段换 */
  段?: 按键段[]
  秒伤: number
  基准秒伤: number
  /** 与目标循环逐个技能完全一致 */
  完全一致: boolean
  一致技能数: number
  目标技能数: number
  战斗时间: number
  试算次数: number
  /** 目标循环里宏放不了、已跳过的技能 */
  跳过技能: string[]
}

export type 方案回复 =
  | { 类型: '进度'; 说明: string; 比例: number; 秒伤?: number; 基准秒伤?: number }
  /** 搜完了，等着复核；分数不够的会直接被关掉 */
  | { 类型: '待核'; 分: number; 基准秒伤: number }
  | { 类型: '完成'; 结果: 方案结果 }
  | { 类型: '失败'; 错误: string }

export const 宏字数上限 = 128
/** 秒伤损失超过这个比例，就算宏能一直放技能，也不再当作原来的循环 */
export const 最大损失比例 = 0.3
