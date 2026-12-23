import type { 打宏回复, 打宏结果, 打宏请求 } from '../../宏解释/方案/打宏'

/** 在后台线程里把宏打一遍 */
export const 开始打宏 = (请求: 打宏请求) =>
  new Promise<打宏结果>((resolve, reject) => {
    const 线程 = new Worker(new URL('../../宏解释/方案/工作线程.ts', import.meta.url))
    线程.onmessage = ({ data }: MessageEvent<打宏回复>) => {
      线程.terminate()
      if (data.类型 === '打完') resolve(data.结果)
      else reject(new Error(data.错误))
    }
    线程.onerror = (事件) => {
      线程.terminate()
      reject(new Error(事件.message || '计算线程异常'))
    }
    线程.postMessage(请求)
  })

/** 找手打时机：每个线程从不同的地方开始找，取最好的 */
export const 多线程打宏 = async (请求: 打宏请求, 线程数: number) => {
  const 结果 = await Promise.all(
    Array.from({ length: 线程数 }, (_, i) => 开始打宏({ ...请求, 种子: 7 + i })),
  )
  return 结果.reduce((最好, 项) => (项.秒伤 > 最好.秒伤 ? 项 : 最好))
}
