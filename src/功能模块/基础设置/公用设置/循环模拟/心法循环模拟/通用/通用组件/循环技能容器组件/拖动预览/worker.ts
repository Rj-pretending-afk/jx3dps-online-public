import { 准备心法模拟 } from '../../批量合并循环/单次模拟'
import type { 预览线程请求, 预览线程回复 } from './类型'

/**
 * 拖动预览用的模拟线程：拖动技能时把「放下后的循环」交给它模拟一次，
 * 主线程再按面板口径算出秒伤。和循环优化共用同一个单次模拟函数。
 */
let 模拟: Awaited<ReturnType<typeof 准备心法模拟>> | undefined
let 当前心法 = ''
let 基础参数: Record<string, any> = {}

const 回复 = (消息: 预览线程回复) => self.postMessage(消息)
const 错误文本 = (错误: unknown) => (错误 instanceof Error ? 错误.message : String(错误))

const 处理 = async (请求: 预览线程请求) => {
  if (请求.类型 === '设置') {
    try {
      if (!模拟 || 请求.心法 !== 当前心法) {
        模拟 = await 准备心法模拟(请求.心法)
        当前心法 = 请求.心法
      }
      基础参数 = 请求.基础参数
      回复({ 类型: '就绪' })
    } catch (错误) {
      模拟 = undefined
      当前心法 = ''
      回复({ 类型: '初始化失败', 错误: 错误文本(错误) })
    }
    return
  }
  if (!模拟) {
    回复({ 类型: '结果', 编号: 请求.编号, 用途: 请求.用途, 错误: '模拟器未就绪' })
    return
  }
  try {
    const 结果 = 模拟({ ...基础参数, 测试循环: 请求.循环 })
    回复({ 类型: '结果', 编号: 请求.编号, 用途: 请求.用途, 结果 })
  } catch (错误) {
    回复({ 类型: '结果', 编号: 请求.编号, 用途: 请求.用途, 错误: 错误文本(错误) })
  }
}

// 按顺序处理：「设置」在加载模拟器时是异步的，后面的「评估」要等它完成
let 队列 = Promise.resolve()
self.onmessage = ({ data }: MessageEvent<预览线程请求>) => {
  队列 = 队列.then(() => 处理(data))
}
