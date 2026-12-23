import { 取辅助宏, 更好 } from '../../宏解释/方案/运行方案'
import type { 方案回复, 方案类型, 方案结果, 方案请求 } from '../../宏解释/方案/类型'
import { 保存档案, 取记录存储 } from './出宏任务'
import { 写法文本, 创建草稿存储 } from './存储'

interface 哪一份 {
  键: string
  类型: 方案类型
  对照: boolean
}

/** 模拟玩家改过的宏；放在组件外面，收起面板也照样跑完、存好 */
interface 改宏状态 {
  在跑?: 哪一份 & { 说明: string }
  /** 上次没跑成的是哪一份、为什么 */
  出错?: 哪一份 & { 错误: string }
}

const 空状态: 改宏状态 = {}
const 状态表 = new Map<string, 改宏状态>()
const 停止表 = new Map<string, () => void>()
const 听众 = new Set<() => void>()
const 草稿表 = new Map<string, ReturnType<typeof 创建草稿存储>>()

export const 取草稿存储 = (心法: string) => {
  if (!草稿表.has(心法)) 草稿表.set(心法, 创建草稿存储(心法))
  return 草稿表.get(心法)!
}
const 改状态 = (心法: string, 新: 改宏状态) => {
  状态表.set(心法, 新)
  for (const 项 of 听众) 项()
}
export const 订阅改宏 = (通知: () => void) => {
  听众.add(通知)
  return () => {
    听众.delete(通知)
  }
}
export const 读取改宏 = (心法: string) => 状态表.get(心法) ?? 空状态
export const 停止改宏 = (心法: string) => 停止表.get(心法)?.()

/** 比已有的最高就换成它，下次接着算从它往上改 */
const 采用 = (心法: string, { 键, 类型, 对照 }: 哪一份, 结果: 方案结果) => {
  const 档案 = 取记录存储(心法)
    .读取()
    .find((项) => 项.键 === 键)
  const 位 = 对照 ? '对照' : '主'
  const 记录 = 档案?.各[类型]?.[位]
  if (!档案 || !记录 || !结果.成立 || !更好(结果, 记录.最好)) return false
  return 保存档案(心法, {
    ...档案,
    更新时间: Date.now(),
    各: {
      ...档案.各,
      [类型]: {
        ...档案.各[类型],
        [位]: {
          ...记录,
          最好: 结果,
          结束: undefined,
          提升: [
            ...(记录.最好?.基准秒伤 === 结果.基准秒伤 ? 记录.提升.slice(-19) : []),
            { 时刻: Date.now(), 秒伤: 结果.秒伤 },
          ],
        },
      },
    },
  })
}

interface 模拟选项 extends 哪一份 {
  请求: Omit<方案请求, '类型' | '种子' | '起点' | '预算毫秒'>
  /** 改的是哪一套 */
  底: 方案结果
}

export const 模拟改宏 = async ({ 请求, 键, 类型, 对照, 底 }: 模拟选项) => {
  const { 心法 } = 请求
  const 草稿存储 = 取草稿存储(心法)
  const 草稿 = 草稿存储.找(键, 类型, 对照)
  if (!草稿 || 读取改宏(心法).在跑) return
  const 份 = { 键, 类型, 对照 }
  改状态(心法, { 在跑: { ...份, 说明: '照你改的宏打一遍' } })
  const 线程 = new Worker(new URL('../../宏解释/方案/工作线程.ts', import.meta.url))
  try {
    const 结果 = await new Promise<方案结果 | undefined>((resolve, reject) => {
      停止表.set(心法, () => resolve(undefined))
      线程.onmessage = ({ data }: MessageEvent<方案回复>) => {
        if (data.类型 === '完成') resolve(data.结果)
        else if (data.类型 === '失败') reject(new Error(data.错误))
        else if (data.类型 === '进度' && data.秒伤)
          改状态(心法, {
            在跑: { ...份, 说明: `大约 ${data.秒伤} DPS，正在逐个动作复核，约半分钟` },
          })
      }
      线程.onerror = (事件) => reject(new Error(事件.message || '计算线程异常'))
      线程.postMessage({
        ...请求,
        基础宏: undefined,
        类型,
        辅助宏: 取辅助宏(请求.辅助宏, 对照),
        起点: { ...底, 存档: 草稿.存档, 来自: undefined, 改过: true },
        只打起点: true,
        预算毫秒: 0,
      } satisfies 方案请求)
    })
    if (结果) {
      const 已采用 = 采用(心法, 份, 结果)
      // 模拟的时候可能又改了几个字，留着新的
      const 眼下 = 草稿存储.找(键, 类型, 对照)
      if (眼下)
        草稿存储.存({
          ...眼下,
          模拟: {
            写法: 写法文本(草稿.存档),
            结果,
            之前最高: 底.成立 ? 底.秒伤 : 0,
            采用: 已采用,
          },
        })
    }
    改状态(心法, {})
  } catch (异常) {
    改状态(心法, {
      出错: { ...份, 错误: 异常 instanceof Error ? 异常.message : '模拟失败' },
    })
  } finally {
    线程.terminate()
    停止表.delete(心法)
  }
}
