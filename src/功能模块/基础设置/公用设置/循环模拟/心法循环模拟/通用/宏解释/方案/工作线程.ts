import { 搜索方案 } from './搜索'
import type { 方案回复, 方案请求 } from './类型'

const 回复 = (消息: 方案回复) => self.postMessage(消息)

self.onmessage = async ({ data }: MessageEvent<方案请求>) => {
  let 上次 = 0
  try {
    const 结果 = await 搜索方案(data, (进度) => {
      const 现在 = performance.now()
      if (现在 - 上次 < 250 && 进度.比例 < 0.99) return
      上次 = 现在
      回复(进度)
    })
    回复({ 类型: '完成', 结果 })
  } catch (错误) {
    回复({ 类型: '失败', 错误: 错误 instanceof Error ? 错误.message : String(错误) })
  }
}
