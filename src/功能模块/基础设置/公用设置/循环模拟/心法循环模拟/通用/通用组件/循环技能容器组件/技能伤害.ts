import React from 'react'
import type { 日志伤害项 } from '@/计算模块/计算函数'

export interface 单技能伤害 {
  /** 归到这次释放的期望伤害合计 */
  伤害: number
  /** 归到这次释放的伤害条数 */
  段数: number
}

/** 循环索引 → 该次释放造成的伤害；null 表示不显示 */
export const 技能伤害映射Context = React.createContext<Map<number, 单技能伤害> | null>(null)

interface 释放信息 {
  index: number
  时间: number
  名称列表: string[]
}

const 名称匹配 = (日志: string, 名称: string) =>
  !!名称 && (日志 === 名称 || 日志.startsWith(名称) || (名称.length >= 2 && 日志.includes(名称)))

/**
 * 把每条伤害日志归到「此前最近一次同名技能释放」上：
 * 直接伤害、多段伤害和以技能名命名的 DOT 都会算进去；
 * 名字对不上的伤害（例如被动、特效）不归到任何图标。
 */
export const 计算技能伤害映射 = (显示技能列表: any[], 日志伤害列表: 日志伤害项[]) => {
  const 映射 = new Map<number, 单技能伤害>()
  if (!显示技能列表?.length || !日志伤害列表?.length) return 映射

  const 释放列表: 释放信息[] = 显示技能列表
    .filter((技能) => typeof 技能?.实际释放时间 === 'number' && 技能?.技能名称 !== '换行')
    .map((技能) => ({
      index: 技能.index,
      时间: 技能.实际释放时间,
      名称列表: [技能?.技能释放记录结果?.实际伤害技能, 技能?.技能原始名称, 技能?.技能名称].filter(
        Boolean,
      ),
    }))
    .sort((a, b) => a.时间 - b.时间 || a.index - b.index)

  if (!释放列表.length) return 映射

  for (const 日志 of 日志伤害列表) {
    if (!日志?.伤害) continue
    // 二分找到最后一个 时间 <= 日志时间 的释放
    let 低 = 0
    let 高 = 释放列表.length - 1
    let 起点 = -1
    while (低 <= 高) {
      const 中 = (低 + 高) >> 1
      if (释放列表[中].时间 <= 日志.日志时间) {
        起点 = 中
        低 = 中 + 1
      } else {
        高 = 中 - 1
      }
    }
    for (let i = 起点; i >= 0; i--) {
      const 释放 = 释放列表[i]
      if (释放.名称列表.some((名称) => 名称匹配(日志.日志, 名称))) {
        const 原值 = 映射.get(释放.index) || { 伤害: 0, 段数: 0 }
        映射.set(释放.index, { 伤害: 原值.伤害 + 日志.伤害, 段数: 原值.段数 + 1 })
        break
      }
    }
  }
  return 映射
}

/** 1234 → 1234，12345 → 1.2万 */
export const 格式化伤害 = (伤害: number) =>
  伤害 >= 10000 ? `${(伤害 / 10000).toFixed(伤害 >= 1000000 ? 0 : 1)}万` : `${Math.round(伤害)}`
