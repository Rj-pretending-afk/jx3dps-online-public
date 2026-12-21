import { 准备心法模拟 } from '../批量合并循环/单次模拟'
import type { 优化线程请求, 优化线程回复 } from './类型'

let 模拟: ReturnType<typeof 准备心法模拟> extends Promise<infer T> ? T : never
let 基础参数: Record<string, any> = {}
let 词表: string[] = []

const 回复 = (消息: 优化线程回复) => self.postMessage(消息)

self.onmessage = async ({ data }: MessageEvent<优化线程请求>) => {
  if (data.类型 === '初始化') {
    try {
      模拟 = await 准备心法模拟(data.心法)
      基础参数 = data.基础参数
      词表 = data.词表
      回复({ 类型: '就绪' })
    } catch (错误) {
      回复({ 类型: '初始化失败', 错误: 错误 instanceof Error ? 错误.message : String(错误) })
    }
    return
  }
  const 开始 = performance.now()
  try {
    const 结果 = 模拟({ ...基础参数, 测试循环: data.序列.map((索引) => 词表[索引]) })
    回复({ 类型: '结果', 编号: data.编号, 结果, 用时: performance.now() - 开始 })
  } catch (错误) {
    回复({
      类型: '结果',
      编号: data.编号,
      错误: 错误 instanceof Error ? 错误.message : String(错误),
      用时: performance.now() - 开始,
    })
  }
}
