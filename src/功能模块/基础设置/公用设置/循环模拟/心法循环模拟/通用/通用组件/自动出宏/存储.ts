import { 创建本地存储, 是对象 } from '@/工具函数/本地存储'
import type { 方案进展 } from '../../宏解释/方案/运行方案'
import type { 方案类型, 辅助宏设置 } from '../../宏解释/方案/类型'

export interface 出宏设置 {
  类型: 方案类型[]
  预算秒: number
  宏间调息: boolean
  用未核对增益: boolean
  手打技能: string[]
  辅助宏: 辅助宏设置[]
  /** 循环里有橙武时，特效期间单独出一个宏 */
  橙武宏: boolean
}

export interface 出宏记录 {
  设置: 出宏设置
  /** 上次生成的结果，以及生成时的循环和设置 */
  进展: Partial<Record<方案类型, 方案进展>>
  循环键: string
  设置键: string
}

export const 默认记录: 出宏记录 = {
  设置: {
    类型: ['一键', '二键', '伪一键', '多段'],
    预算秒: 60,
    宏间调息: true,
    用未核对增益: false,
    手打技能: [],
    辅助宏: [],
    橙武宏: true,
  },
  进展: {},
  循环键: '',
  设置键: '',
}

const 校验 = (值: unknown) =>
  是对象(值) &&
  是对象(值.设置) &&
  [值.设置.类型, 值.设置.手打技能, 值.设置.辅助宏].every(Array.isArray) &&
  值.设置.辅助宏.every((项: unknown) => 是对象(项) && Array.isArray(项.技能)) &&
  是对象(值.进展)

export const 创建出宏存储 = (心法: string) =>
  创建本地存储<出宏记录>('jx3dps:自动出宏:' + 心法, 默认记录, 校验)
