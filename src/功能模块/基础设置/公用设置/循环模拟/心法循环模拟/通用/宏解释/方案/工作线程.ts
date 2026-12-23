import { 打宏 } from './打宏'
import type { 打宏回复, 打宏请求 } from './打宏'
import { 列可用增益 } from './可用增益'
import type { 可用增益, 列增益请求 } from './可用增益'
import { 搜索方案 } from './搜索'
import type { 方案回复, 方案请求 } from './类型'

const 回复 = (消息: 方案回复 | 打宏回复 | { 类型: '列完'; 结果: 可用增益[] }) =>
  self.postMessage(消息)

let 放行: (() => void) | undefined

self.onmessage = async ({ data }: MessageEvent<方案请求 | 打宏请求 | 列增益请求 | '复核'>) => {
  if (data === '复核') {
    放行?.()
    return
  }
  let 上次 = 0
  try {
    if ('列增益' in data) {
      回复({ 类型: '列完', 结果: await 列可用增益(data) })
      return
    }
    if ('候选' in data) {
      回复({ 类型: '打完', 结果: await 打宏(data) })
      return
    }
    const 结果 = await 搜索方案(
      data,
      (进度) => {
        const 现在 = performance.now()
        if (现在 - 上次 < 250 && 进度.比例 < 0.99) return
        上次 = 现在
        回复(进度)
      },
      (分, 基准秒伤) =>
        new Promise<void>((resolve) => {
          放行 = resolve
          回复({ 类型: '待核', 分, 基准秒伤 })
        }),
    )
    回复({ 类型: '完成', 结果 })
  } catch (错误) {
    回复({ 类型: '失败', 错误: 错误 instanceof Error ? 错误.message : String(错误) })
  }
}
