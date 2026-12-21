import { 获取缓存映射 } from '@/心法模块/模块工具/获取缓存映射'
import { 创建本地存储, 是对象 } from '@/工具函数/本地存储'
import type { 草稿技能 } from '../循环草稿/存储'

/** 每个心法最多保留的历史快照数 */
export const 历史上限 = 50

export interface 循环历史快照 {
  /** 保存时间（毫秒时间戳），同时作为唯一标识 */
  保存时间: number
  心法: string
  秒伤: number
  总伤?: number
  /** 战斗时长（秒） */
  战斗时间?: number
  加速值?: number
  网络延迟?: number
  奇穴?: string[]
  技能序列: 草稿技能[]
}

const 校验快照 = (快照: unknown): 快照 is 循环历史快照 =>
  是对象(快照) &&
  Number.isSafeInteger(快照.保存时间) &&
  typeof 快照.心法 === 'string' &&
  Number.isFinite(快照.秒伤) &&
  Array.isArray(快照.技能序列) &&
  快照.技能序列.every((技能) => 是对象(技能) && typeof 技能.技能名称 === 'string')

const 校验历史 = (值: unknown): 值 is 循环历史快照[] => Array.isArray(值) && 值.every(校验快照)

export const 创建循环历史存储 = (心法: string) => {
  const 存储 = 创建本地存储<循环历史快照[]>(获取缓存映射(心法).循环模拟历史, [], 校验历史)
  return {
    ...存储,
    /** 新快照放最前，超出上限的旧快照丢弃 */
    添加: (快照: Omit<循环历史快照, '保存时间'>) => {
      const 原列表 = 存储.读取()
      let 保存时间 = Date.now()
      while (原列表.some((项) => 项.保存时间 === 保存时间)) 保存时间 += 1
      存储.保存([{ ...快照, 保存时间 }, ...原列表].slice(0, 历史上限))
    },
    删除: (保存时间: number) => {
      存储.保存(存储.读取().filter((项) => 项.保存时间 !== 保存时间))
    },
    清空: () => 存储.保存([]),
  }
}
