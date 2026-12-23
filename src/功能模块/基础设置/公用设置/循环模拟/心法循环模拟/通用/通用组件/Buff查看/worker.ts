import { 准备心法原始模拟 } from '../批量合并循环/单次模拟'
import { 查看技能Buff } from './计算'
import type { 查看结果 } from './计算'

export interface 查看请求 {
  编号: number
  心法: string
  基础参数: Record<string, any>
  序列: string[]
  技能: string
}

export interface 查看回复 {
  编号: number
  结果?: 查看结果
  错误?: string
}

let 模拟: Awaited<ReturnType<typeof 准备心法原始模拟>> | undefined
let 当前心法 = ''

const 处理 = async (请求: 查看请求): Promise<查看回复> => {
  try {
    if (!模拟 || 当前心法 !== 请求.心法) {
      模拟 = await 准备心法原始模拟(请求.心法)
      当前心法 = 请求.心法
    }
    const 运行 = 模拟
    const 结果 = 查看技能Buff(
      (测试循环) => 运行({ ...请求.基础参数, 测试循环 }),
      请求.序列,
      请求.技能,
      Array.isArray(请求.基础参数?.奇穴) ? 请求.基础参数.奇穴 : [],
    )
    return { 编号: 请求.编号, 结果 }
  } catch (错误) {
    return { 编号: 请求.编号, 错误: 错误 instanceof Error ? 错误.message : String(错误) }
  }
}

let 队列 = Promise.resolve()
self.onmessage = ({ data }: MessageEvent<查看请求>) => {
  队列 = 队列.then(async () => self.postMessage(await 处理(data)))
}
