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
