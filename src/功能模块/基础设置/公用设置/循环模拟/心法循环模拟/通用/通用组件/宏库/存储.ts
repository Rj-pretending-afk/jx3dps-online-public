import { useMemo, useSyncExternalStore } from 'react'
import { 创建本地存储, 是对象, 生成id } from '@/工具函数/本地存储'
import { 指纹 } from '@/工具函数/指纹'
import { 创建记录存储 } from '../自动出宏/存储'
import { 记录转宏套 } from './转换'

/** 配在一起用的一套宏 */
export interface 宏套 {
  id: string
  名称: string
  宏: { 名称: string; 文本: string }[]
  /** 怎么按，一句一条 */
  按法: string[]
  备注: string
  /** 存进来时打出的秒伤，和当时那条循环的秒伤 */
  秒伤?: number
  基准秒伤?: number
  /** 存进来以后改过文字，秒伤就不准了 */
  改过?: boolean
  /** 用在哪些循环上 */
  循环键: string[]
  更新时间: number
  /** 出宏的计算记录，还没存进宏库，只能看 */
  记录?: boolean
}
export type 新宏套 = Pick<宏套, '名称' | '宏' | '按法' | '秒伤' | '基准秒伤'>

const 前缀 = 'jx3dps:宏库:'
const 记录前缀 = 'jx3dps:出宏记录:'
const 套数上限 = 100

/** 同一条循环的键一样；换行只是排版，不算 */
export const 序列键 = (序列: string[]) => 指纹(序列.filter((项) => !项.startsWith('换行')).join())

const 宏文本 = (套: Pick<宏套, '宏'>) => 套.宏.map((项) => 项.文本.trim()).join('\n\n')

const 创建宏库 = (心法: string) => {
  const 存储 = 创建本地存储<宏套[]>(
    前缀 + 心法,
    [],
    (值) =>
      Array.isArray(值) &&
      值.every(
        (项) =>
          是对象(项) &&
          typeof 项.id === 'string' &&
          typeof 项.名称 === 'string' &&
          [项.宏, 项.按法, 项.循环键].every(Array.isArray) &&
          项.宏.every((宏: unknown) => 是对象(宏) && typeof 宏.文本 === 'string'),
      ),
  )
  const 改 = (id: string, 新: Partial<宏套>) =>
    存储.保存(存储.读取().map((项) => (项.id === id ? { ...项, ...新, 更新时间: Date.now() } : 项)))
  return {
    订阅: 存储.订阅,
    读取: 存储.读取,
    改,
    删: (id: string) => 存储.保存(存储.读取().filter((项) => 项.id !== id)),
    /** 宏一模一样的只留一套，记上它又用在哪条循环 */
    存: (套: 新宏套, 序列列: string[][], 另加键: string[] = []) => {
      const 旧列 = 存储.读取()
      const 键列 = [...序列列.map(序列键), ...另加键]
      const 旧 = 旧列.find((项) => !!宏文本(项) && 宏文本(项) === 宏文本(套))
      if (旧) {
        const { 名称: _名称, ...新 } = 套
        改(旧.id, { ...新, 改过: false, 循环键: [...new Set([...键列, ...旧.循环键])] })
        return
      }
      if (旧列.length >= 套数上限) throw new Error(`宏库最多放 ${套数上限} 套，请先删掉一些`)
      存储.保存([
        { ...套, id: 生成id(), 备注: '', 循环键: [...new Set(键列)], 更新时间: Date.now() },
        ...旧列,
      ])
    },
  }
}

const 宏库表 = new Map<string, ReturnType<typeof 创建宏库>>()
export const 取宏库 = (心法: string) => {
  if (!宏库表.has(心法)) 宏库表.set(心法, 创建宏库(心法))
  return 宏库表.get(心法)!
}

/** 这个心法的全部宏：存进宏库的，加上出宏记录里每种最好的 */
export const use宏库 = (心法: string) => {
  const 宏库 = 取宏库(心法)
  const 记录存储 = useMemo(() => 创建记录存储(心法), [心法])
  const 存的 = useSyncExternalStore(宏库.订阅, 宏库.读取)
  const 档案列 = useSyncExternalStore(记录存储.订阅, 记录存储.读取)
  return useMemo(() => {
    const 有 = new Set(存的.map(宏文本))
    return [
      ...存的,
      ...档案列.flatMap(记录转宏套).filter((套) => {
        const 文本 = 宏文本(套)
        if (有.has(文本)) return false
        有.add(文本)
        return true
      }),
    ]
  }, [存的, 档案列])
}

/** 用在这条循环上的宏，DPS 高的在前；改过文字、没有 DPS 的排后面 */
export const 找循环的宏 = (列: 宏套[], 序列列: string[][]) => {
  const 键列 = 序列列.map(序列键)
  const 分 = (套: 宏套) => (套.改过 ? 0 : (套.秒伤 ?? 0))
  return 列
    .filter((套) => 套.循环键.some((键) => 键列.includes(键)))
    .sort((左, 右) => 分(右) - 分(左) || 右.更新时间 - 左.更新时间)
}

/** 存过宏或算过宏的心法 */
export const 列有宏的心法 = () => {
  try {
    return [
      ...new Set(
        Object.keys(localStorage).flatMap((键) => {
          const 头 = [前缀, 记录前缀].find((项) => 键.startsWith(项))
          if (!头 || 键.includes(':recovery:')) return []
          return (localStorage.getItem(键)?.length ?? 0) > 2 ? [键.slice(头.length)] : []
        }),
      ),
    ]
  } catch {
    return []
  }
}
