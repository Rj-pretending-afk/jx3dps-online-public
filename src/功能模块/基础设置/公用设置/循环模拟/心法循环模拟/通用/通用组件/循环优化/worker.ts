import { 准备心法模拟 } from '../批量合并循环/单次模拟'
import { 统计推迟 } from './推迟检测'
import type { 优化线程请求, 优化线程回复 } from './类型'

let 模拟: ReturnType<typeof 准备心法模拟> extends Promise<infer T> ? T : never
let 基础参数: Record<string, any> = {}
let 词表: string[] = []
let 不推迟 = new Set<string>()
let 不推迟上限: Record<string, number> = {}
let 可编辑词 = new Set<number>()

const 回复 = (消息: 优化线程回复) => self.postMessage(消息)

self.onmessage = async ({ data }: MessageEvent<优化线程请求>) => {
  if (data.类型 === '初始化') {
    try {
      模拟 = await 准备心法模拟(data.心法)
      基础参数 = data.基础参数
      词表 = data.词表
      不推迟 = new Set(data.不推迟 || [])
      不推迟上限 = data.不推迟上限 || {}
      可编辑词 = new Set(data.可编辑 || [])
      回复({ 类型: '就绪' })
    } catch (错误) {
      回复({ 类型: '初始化失败', 错误: 错误 instanceof Error ? 错误.message : String(错误) })
    }
    return
  }
  const 开始 = performance.now()
  try {
    const 检查推迟 = 不推迟.size > 0 && !!data.检查推迟
    const 序列文本 = data.序列.map((索引) => 词表[索引])
    const 结果 = 模拟(
      { ...基础参数, 测试循环: 序列文本 },
      { 记录释放时间: 检查推迟 || !!data.记录时间 },
    )
    let 推迟: ReturnType<typeof 统计推迟> | undefined
    if (检查推迟) {
      推迟 = 统计推迟({
        模拟: (测试循环) => 模拟({ ...基础参数, 测试循环 }, { 记录释放时间: true }),
        序列文本,
        主结果: 结果,
        不推迟,
        最大延迟: 不推迟上限,
        可编辑: (位置) => 可编辑词.has(data.序列[位置]),
        上限: data.推迟上限,
      })
      if (!data.记录时间) delete 结果.释放时间
    }
    回复({
      类型: '结果',
      编号: data.编号,
      结果,
      用时: performance.now() - 开始,
      推迟次数: 推迟?.次数 ?? 0,
      推迟记录: 推迟?.记录,
    })
  } catch (错误) {
    回复({
      类型: '结果',
      编号: data.编号,
      错误: 错误 instanceof Error ? 错误.message : String(错误),
      用时: performance.now() - 开始,
    })
  }
}
