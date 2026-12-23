import type { 方案回复, 方案类型, 方案结果, 方案请求 } from './类型'

export interface 方案进展 {
  比例: number
  说明: string
  秒伤?: number
  结果?: 方案结果
  /** 出了橙武宏时，另外找一套不带橙武宏的来比 */
  对照?: 方案结果
  错误?: string
}

interface 运行选项 {
  请求: Omit<方案请求, '类型' | '种子'>
  类型列: 方案类型[]
  线程数: number
  signal: AbortSignal
  更新: (类型: 方案类型, 进展: 方案进展) => void
}

const 更好 = (新: 方案结果, 旧?: 方案结果) =>
  !旧 || (新.成立 !== 旧.成立 ? 新.成立 : 新.秒伤 > 旧.秒伤)

/** 每种宏各开几个线程，用不同的随机起点同时找，最后取最好的一份 */
export const 运行方案 = async ({ 请求, 类型列, 线程数, signal, 更新 }: 运行选项) => {
  const 要对照 = !!请求.辅助宏?.some((项) => 项.方式 === '橙武')
  const 对照数 = 要对照 ? 1 : 0
  const 搜索份 = Math.max(1, Math.min(3, Math.floor(线程数 / 类型列.length) - 对照数))
  // 最后一份是对照
  const 份数 = 搜索份 + 对照数
  const 任务 = Array.from({ length: 份数 }, (_, 份) =>
    类型列.map((类型) => ({ 类型, 种子: 份 * 1009 + 7 })),
  ).flat()
  const 汇总 = new Map(
    类型列.map((类型) => [
      类型,
      { 比例: Array.from({ length: 份数 }, () => 0), 剩余: 份数, 秒伤: 0 } as {
        比例: number[]
        剩余: number
        秒伤: number
        最好?: 方案结果
        对照?: 方案结果
        错误?: string
      },
    ]),
  )

  const 执行 = (任务号: number) =>
    new Promise<void>((resolve) => {
      const { 类型, 种子 } = 任务[任务号]
      const 份 = Math.floor(任务号 / 类型列.length)
      const 总 = 汇总.get(类型)!
      const 是对照 = 份 >= 搜索份
      const 线程 = new Worker(new URL('./工作线程.ts', import.meta.url))
      const 上报 = (说明: string) =>
        更新(类型, {
          比例: 总.比例.reduce((和, 项) => 和 + 项, 0) / 份数,
          说明,
          秒伤: 总.秒伤 || undefined,
          结果: 总.剩余 ? undefined : 总.最好,
          对照: 总.剩余 ? undefined : 总.对照,
          错误: 总.剩余 || 总.最好 ? undefined : 总.错误,
        })
      const 结束 = () => {
        线程.terminate()
        signal.removeEventListener('abort', 结束)
        resolve()
      }
      const 收尾 = () => {
        总.比例[份] = 1
        总.剩余--
        上报('')
        结束()
      }
      signal.addEventListener('abort', 结束, { once: true })
      线程.onmessage = ({ data }: MessageEvent<方案回复>) => {
        if (data.类型 === '进度') {
          总.比例[份] = data.比例
          if (!是对照) 总.秒伤 = Math.max(总.秒伤, data.秒伤 ?? 0)
          上报(data.说明)
          return
        }
        if (data.类型 === '失败') 总.错误 = data.错误
        else if (是对照) 总.对照 = data.结果
        else if (更好(data.结果, 总.最好)) 总.最好 = data.结果
        收尾()
      }
      线程.onerror = (事件) => {
        总.错误 = 事件.message || '计算线程异常'
        收尾()
      }
      const 辅助宏 = 是对照 ? 请求.辅助宏?.filter((项) => 项.方式 !== '橙武') : 请求.辅助宏
      线程.postMessage({ ...请求, 辅助宏, 类型, 种子 } satisfies 方案请求)
    })

  let 下个 = 0
  await Promise.all(
    Array.from({ length: Math.min(线程数, 任务.length) }, async () => {
      while (下个 < 任务.length && !signal.aborted) await 执行(下个++)
    }),
  )
}
