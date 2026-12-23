import type { 循环技能详情 } from '@/@types/循环'
import { 初始化心法数据, 在指定心法数据下执行 } from '@/数据/数据工具/获取当前数据'
import { 每秒郭氏帧 } from '@/数据/常量'
import { 模拟器加载表 } from './加载模拟器'

export interface 单次模拟结果 {
  /** 秒 */
  战斗时间: number
  技能详情: 循环技能详情[]
  /** 每个技能每次释放的时间（秒，按释放顺序）；仅在要求时记录 */
  释放时间?: Record<string, number[]>
}

/** 从战斗日志里按顺序取出每个技能的释放时间（各心法模拟器都会记「释放技能」日志） */
const 提取释放时间 = (战斗日志: any[] | undefined) => {
  const 结果: Record<string, number[]> = {}
  for (const 日志 of 战斗日志 || []) {
    if (日志?.日志类型 !== '释放技能' || !日志?.日志) continue
    ;(结果[日志.日志] ||= []).push((日志.日志时间 || 0) / 每秒郭氏帧)
  }
  return 结果
}

/**
 * 在 Worker 内加载某心法的数据与模拟器，返回模拟器的原始结果（Buff 列表、当前时间等），
 * 不检查是否成功，由调用方判断 循环执行结果。
 */
export const 准备心法原始模拟 = async (心法: string) => {
  const 加载 = 模拟器加载表[心法]
  if (!加载) throw new Error('该心法暂不支持后台模拟：' + 心法)
  const 数据 = await 初始化心法数据(心法, false)
  const [模拟模块] = await 加载()
  return (参数: Record<string, any>): any =>
    在指定心法数据下执行(数据, () => 模拟模块.default(参数))
}

/**
 * 在 Worker 内加载某心法的数据与模拟器，返回可重复调用的「单次模拟」函数。
 * 批量合并循环与循环优化共用，保证两边的模拟口径一致。
 */
export const 准备心法模拟 = async (心法: string) => {
  const 加载 = 模拟器加载表[心法]
  if (!加载) throw new Error('该心法暂不支持后台模拟：' + 心法)
  const 数据 = await 初始化心法数据(心法, false)
  const [模拟模块, 日志模块] = await 加载()
  const 斩杀常量 =
    心法 === '分山劲_悟' ? await import('../../../分山劲_悟/constant/skill') : undefined

  return (原参数: Record<string, any>, 选项?: { 记录释放时间?: boolean }): 单次模拟结果 => {
    const 参数 = { ...原参数 }
    if (斩杀常量 && 参数.斩杀模拟) {
      const { 斩杀推算最短循环秒, 斩杀时间占比 } = 斩杀常量
      const 测量 = 在指定心法数据下执行(数据, () => 模拟模块.default({ ...参数, 斩杀模拟: false }))
      参数.斩杀开始帧 =
        测量.当前时间 >= 斩杀推算最短循环秒 * 每秒郭氏帧
          ? Math.round(斩杀时间占比 * 测量.当前时间)
          : undefined
      参数.斩杀模拟 = 参数.斩杀开始帧 !== undefined
    }
    return 在指定心法数据下执行(数据, () => {
      const 模拟 = 模拟模块.default(参数)
      if (模拟.循环执行结果 !== '成功') {
        throw new Error(JSON.stringify(模拟.循环异常信息) || '循环执行异常')
      }
      if (!(模拟.当前时间 > 0)) throw new Error('循环没有有效战斗时间')
      return {
        战斗时间: 模拟.当前时间 / 每秒郭氏帧,
        技能详情: 日志模块.getDpsCycle(模拟.最终日志, 模拟.当前时间, 参数.大橙武模拟),
        ...(选项?.记录释放时间 ? { 释放时间: 提取释放时间(模拟.最终日志) } : {}),
      }
    })
  }
}
