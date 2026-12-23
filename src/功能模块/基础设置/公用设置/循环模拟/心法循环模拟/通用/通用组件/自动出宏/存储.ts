import { 创建本地存储, 是对象 } from '@/工具函数/本地存储'
import type { 方案记录 } from '../../宏解释/方案/运行方案'
import type { 方案类型, 辅助宏设置 } from '../../宏解释/方案/类型'

export interface 我的宏设置 {
  /** 每个体态的动作条各一个宏；没有体态动作条的心法不看这项 */
  分体态: boolean
  起手: string
  /** 起手宏放出这个技能、或放够这么多个技能后换主宏 */
  按到: string | number
  主: string
  体态: Record<string, string>
  /** 生成多少秒的循环 */
  秒: number
  /** 自己手打的技能，自动找最好的时机；没选过就用默认的 */
  手打?: string[]
}

export interface 出宏设置 {
  类型: 方案类型[]
  /** 每种宏算多久；0 = 不限时，算到没有提升 */
  预算秒: number
  /** 0 = 满核心 */
  线程数: number
  宏间调息: boolean
  用未核对增益: boolean
  手打技能: string[]
  辅助宏: 辅助宏设置[]
  /** 循环里有橙武时，特效期间单独出一个宏 */
  橙武宏: boolean
  我的宏: 我的宏设置
  从我的宏改: boolean
}

export const 默认设置: 出宏设置 = {
  类型: ['一键', '二键', '伪一键', '多段'],
  预算秒: 120,
  线程数: 0,
  宏间调息: true,
  用未核对增益: false,
  手打技能: [],
  辅助宏: [],
  橙武宏: true,
  我的宏: { 分体态: true, 起手: '', 按到: '', 主: '', 体态: {}, 秒: 300 },
  从我的宏改: true,
}

const 校验设置 = (值: unknown) =>
  是对象(值) &&
  是对象(值.设置) &&
  [值.设置.类型, 值.设置.手打技能, 值.设置.辅助宏].every(Array.isArray) &&
  值.设置.辅助宏.every((项: unknown) => 是对象(项) && Array.isArray(项.技能))

export const 创建设置存储 = (心法: string) =>
  创建本地存储<{ 设置: 出宏设置 }>('jx3dps:自动出宏:' + 心法, { 设置: 默认设置 }, 校验设置)

/** 旧设置里没有的项补默认值；没有线程数的，旧默认的 1 分钟也换成新默认 */
export const 补全设置 = (设置: 出宏设置): 出宏设置 => ({
  ...默认设置,
  ...设置,
  预算秒: 设置.线程数 === undefined && 设置.预算秒 === 60 ? 默认设置.预算秒 : 设置.预算秒,
})

/** 出宏规则改过就加一：以前按旧规则算的宏不再接着算，只留作记录 */
export const 规则版本 = 3

/** 一条循环在一套配装和设置下的计算记录 */
export interface 出宏档案 {
  键: string
  循环键: string
  设置键: string
  /** 技能名和额外信息，用来把循环放回模拟器 */
  循环: { 技能名称: string; 额外信息?: any }[]
  更新时间: number
  各: Partial<Record<方案类型, { 主?: 方案记录; 对照?: 方案记录 }>>
}

/** 每个心法最多留这么多条循环的记录 */
export const 记录上限 = 10

export const 创建记录存储 = (心法: string) =>
  创建本地存储<出宏档案[]>(
    'jx3dps:出宏记录:' + 心法,
    [],
    (值) =>
      Array.isArray(值) &&
      值.every(
        (项) => 是对象(项) && typeof 项.键 === 'string' && Array.isArray(项.循环) && 是对象(项.各),
      ),
  )
