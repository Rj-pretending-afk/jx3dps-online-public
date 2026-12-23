import type { 单次模拟结果 } from '../批量合并循环/单次模拟'
import { 创建随机, 生成邻居 } from './搜索'
import { 技能名 } from './推迟检测'
import { 调整到时长, 逐个释放时间 } from './时长调整'
import type { 时长调整信息 } from './时长调整'
import type { 邻域配置 } from './搜索'
import type { 候选, 优化线程回复, 优化线程请求, 优化结果, 优化进度 } from './类型'

export interface 循环优化选项 {
  心法: string
  /** 模拟参数（不含测试循环） */
  基础参数: Record<string, any>
  /** 序列里出现的技能文本（含额外信息），序列用下标表示 */
  词表: string[]
  初始序列: number[]
  邻域: 邻域配置
  /** 不推迟的技能名：候选循环里这些技能晚放超限的次数不能比原循环多 */
  不推迟?: string[]
  /** 技能 → 最多晚放几秒 */
  不推迟上限?: Record<string, number>
  /** 主线程上把模拟结果算成秒伤（与面板同一口径） */
  评分: (结果: 单次模拟结果) => number
  预算毫秒: number
  线程数: number
  /** 束宽：同时保留的最好几条循环 */
  束宽?: number
  /** 不允许候选循环比原循环短超过这么多秒（防止靠删技能缩短战斗来抬秒伤）；undefined 表示不限制 */
  最多缩短秒?: number
  种子?: number
  /** 目标战斗时长（秒）：起始循环长了就截断、短了就重复后面的循环段补上；不填按当前循环 */
  目标秒?: number
  signal: AbortSignal
  进度?: (进度: 优化进度, 最佳: 候选) => void
}

const 序列键 = (序列: number[]) => 序列.join(',')

/** 取消时立即结束等待（被终止的 Worker 不会再回复） */
const 可中止 = <T>(承诺: Promise<T>, signal: AbortSignal) =>
  new Promise<T>((resolve, reject) => {
    const 中止 = () => reject(signal.reason ?? new DOMException('已取消', 'AbortError'))
    if (signal.aborted) return 中止()
    signal.addEventListener('abort', 中止, { once: true })
    承诺.then(resolve, reject).finally(() => signal.removeEventListener('abort', 中止))
  })

/** 启动若干个模拟 Worker 并完成初始化 */
const 启动线程池 = async (选项: 循环优化选项) => {
  const 线程: Worker[] = []
  const 终止全部 = () => 线程.forEach((线) => 线.terminate())
  try {
    await Promise.all(
      Array.from({ length: 选项.线程数 }, () => {
        const 线 = new Worker(new URL('./worker.ts', import.meta.url))
        线程.push(线)
        return new Promise<void>((resolve, reject) => {
          线.onmessage = ({ data }: MessageEvent<优化线程回复>) => {
            if (data.类型 === '就绪') resolve()
            else if (data.类型 === '初始化失败') reject(new Error(data.错误))
          }
          线.onerror = (事件) => reject(new Error(事件.message || '模拟线程加载失败'))
          const 请求: 优化线程请求 = {
            类型: '初始化',
            心法: 选项.心法,
            基础参数: 选项.基础参数,
            词表: 选项.词表,
            不推迟: 选项.不推迟,
            不推迟上限: 选项.不推迟上限,
            可编辑: [...选项.邻域.可编辑],
          }
          线.postMessage(请求)
        })
      }),
    )
  } catch (错误) {
    终止全部()
    throw 错误
  }
  return { 线程, 终止全部 }
}

export const 更好 = (甲: 候选, 乙: 候选) => 甲.秒伤 > 乙.秒伤

const 评估一次 = (
  线: Worker,
  编号: number,
  序列: number[],
  推迟?: { 上限?: number },
  记录时间?: boolean,
) =>
  new Promise<Extract<优化线程回复, { 类型: '结果' }>>((resolve, reject) => {
    线.onmessage = ({ data }: MessageEvent<优化线程回复>) => {
      if (data.类型 === '结果' && data.编号 === 编号) resolve(data)
    }
    线.onerror = (事件) => reject(new Error(事件.message || '模拟线程异常'))
    const 请求: 优化线程请求 = {
      类型: '评估',
      编号,
      序列,
      检查推迟: !!推迟,
      推迟上限: 推迟?.上限,
      记录时间,
    }
    线.postMessage(请求)
  })

/**
 * 循环优化：以现有模拟器为评分函数的束搜索（局部搜索）。
 * 每个 Worker 空闲时就从当前最好的几条循环里挑一条，做一次随机小改动（交换 / 移动 / 插入 / 删除 / 替换）后模拟；
 * 模拟失败（技能不能放、循环异常）的候选直接丢弃，所以结果一定是模拟器认可的合法循环。
 */
export const 运行循环优化 = async (选项: 循环优化选项): Promise<优化结果> => {
  const { signal, 评分, 邻域, 预算毫秒 } = 选项
  const 束宽 = Math.max(1, 选项.束宽 ?? 4)
  const 随机 = 创建随机(选项.种子 ?? Date.now())
  signal.throwIfAborted()

  const 开始 = performance.now()
  const 池 = 启动线程池(选项)
  const { 线程, 终止全部 } = await 可中止(池, signal).catch((错误) => {
    池.then(
      (已启动) => 已启动.终止全部(),
      () => undefined,
    )
    throw 错误
  })
  const 中止 = () => 终止全部()
  signal.addEventListener('abort', 中止, { once: true })

  let 编号 = 0
  let 已评估 = 0
  let 有效 = 0
  let 模拟总毫秒 = 0
  let 提升次数 = 0

  const 打分 = (序列: number[], 回复: Extract<优化线程回复, { 类型: '结果' }>) => {
    已评估++
    模拟总毫秒 += 回复.用时
    if (!回复.结果) return undefined
    const 秒伤 = 评分(回复.结果)
    if (!Number.isFinite(秒伤) || 秒伤 <= 0) return undefined
    return {
      序列,
      键: 序列键(序列),
      秒伤,
      战斗时间: 回复.结果.战斗时间,
      推迟次数: 回复.推迟次数 ?? 0,
      推迟记录: 回复.推迟记录,
    } as 候选
  }

  try {
    // 设了战斗时长：先把起始循环截断或重复到那个时长
    let 初始序列 = 选项.初始序列
    let 时长调整: 时长调整信息 | undefined
    if (选项.目标秒 && 选项.目标秒 > 0) {
      // 简单的线程借还：几个起点可以同时在不同线程上算
      const 空闲 = [...线程]
      const 排队: ((线: Worker) => void)[] = []
      const 借 = () =>
        空闲.length ? Promise.resolve(空闲.pop()!) : new Promise<Worker>((r) => 排队.push(r))
      const 还 = (线: Worker) => {
        const 下一个 = 排队.shift()
        if (下一个) 下一个(线)
        else 空闲.push(线)
      }
      const 调整 = await 可中止(
        调整到时长(初始序列, 选项.词表, 选项.目标秒, async (序列) => {
          signal.throwIfAborted()
          const 线 = await 借()
          let 回复: Awaited<ReturnType<typeof 评估一次>>
          try {
            回复 = await 评估一次(线, 编号++, 序列, undefined, true)
          } finally {
            还(线)
          }
          if (!回复.结果) return {}
          const 秒伤 = 评分(回复.结果)
          return {
            结果: 回复.结果,
            秒伤,
            时间: 逐个释放时间(
              序列.map((词) => 选项.词表[词]),
              回复.结果.释放时间,
            ),
          }
        }),
        signal,
      )
      初始序列 = 调整.序列
      时长调整 = 调整.信息
    }

    // 先在 Worker 里模拟一次起始循环，作为基准
    const 检查推迟 = !!选项.不推迟?.length
    const 基准回复 = await 可中止(
      评估一次(线程[0], 编号++, 初始序列, 检查推迟 ? {} : undefined),
      signal,
    )
    const 基准 = 打分(初始序列, 基准回复)
    if (!基准)
      throw new Error(基准回复.错误 ? `当前循环模拟异常：${基准回复.错误}` : '当前循环没有有效秒伤')
    有效++

    const 最短战斗时间 = 选项.最多缩短秒 === undefined ? 0 : 基准.战斗时间 - 选项.最多缩短秒
    // 不推迟技能不能靠删掉 / 换掉来「少推迟」：每种的次数不能比当前循环少
    const 不推迟集 = new Set(检查推迟 ? 选项.不推迟 : [])
    const 词名 = 选项.词表.map(技能名)
    const 数不推迟 = (序列: number[]) => {
      const 数: Record<string, number> = {}
      for (const 词 of 序列) if (不推迟集.has(词名[词])) 数[词名[词]] = (数[词名[词]] || 0) + 1
      return 数
    }
    const 基准不推迟数 = 数不推迟(初始序列)
    const 保留不推迟 = (序列: number[]) => {
      if (!不推迟集.size) return true
      const 数 = 数不推迟(序列)
      return Object.entries(基准不推迟数).every(([名, 次]) => (数[名] || 0) >= 次)
    }
    const 已见 = new Set<string>([基准.键])
    let 束: 候选[] = [基准]
    let 最佳 = 基准
    let 上次进度 = 0

    const 当前进度 = (): 优化进度 => {
      const 用时毫秒 = performance.now() - 开始
      return {
        已评估,
        有效,
        无效: 已评估 - 有效,
        用时毫秒,
        基准秒伤: 基准.秒伤,
        最佳秒伤: 最佳.秒伤,
        最佳战斗时间: 最佳.战斗时间,
        基准推迟次数: 基准.推迟次数,
        最佳推迟次数: 最佳.推迟次数,
        提升次数,
        速度: 已评估 / Math.max(0.001, 用时毫秒 / 1000),
        平均模拟毫秒: 已评估 ? 模拟总毫秒 / 已评估 : 0,
      }
    }

    const 加入束 = (候: 候选) => {
      if (候.战斗时间 < 最短战斗时间) return
      有效++
      if (更好(候, 最佳)) {
        最佳 = 候
        提升次数++
      }
      if (束.length < 束宽 || 更好(候, 束[束.length - 1])) {
        束 = [...束, 候].sort((a, b) => (更好(a, b) ? -1 : 更好(b, a) ? 1 : 0)).slice(0, 束宽)
      }
    }

    const 挑选候选 = () => {
      for (let 尝试 = 0; 尝试 < 50; 尝试++) {
        // 偏向当前最好的循环
        const 父 = 束[Math.floor(随机() * 随机() * 束.length)]
        const 子 = 生成邻居(父.序列, 邻域, 随机)
        if (!子) continue
        const 键 = 序列键(子)
        if (已见.has(键)) continue
        已见.add(键)
        if (!保留不推迟(子)) continue
        return 子
      }
      return undefined
    }

    // 搜索时间从准备好起始循环之后算（改战斗时长、检查推迟都要先模拟几次）
    const 截止 = performance.now() + 预算毫秒
    const 工作 = async (线: Worker) => {
      while (!signal.aborted && performance.now() < 截止) {
        const 子 = 挑选候选()
        if (!子) return
        const 回复 = await 评估一次(线, 编号++, 子)
        if (signal.aborted) return
        let 候 = 打分(子, 回复)
        // 推迟检查要多做很多次模拟，只对能进束的候选做：推迟次数不能比原循环多
        if (
          候 &&
          检查推迟 &&
          候.战斗时间 >= 最短战斗时间 &&
          (束.length < 束宽 || 更好(候, 束[束.length - 1]))
        ) {
          const 检查 = await 评估一次(线, 编号++, 子, { 上限: 基准.推迟次数 })
          if (signal.aborted) return
          if (!检查.结果 || (检查.推迟次数 ?? 0) > 基准.推迟次数) 候 = undefined
          else 候 = { ...候, 推迟次数: 检查.推迟次数 ?? 0, 推迟记录: 检查.推迟记录 }
        }
        if (候) 加入束(候)
        if (performance.now() - 上次进度 > 250) {
          上次进度 = performance.now()
          选项.进度?.(当前进度(), 最佳)
        }
      }
    }

    await Promise.race([
      Promise.all(线程.map(工作)),
      new Promise<void>((resolve) =>
        signal.addEventListener('abort', () => resolve(), { once: true }),
      ),
    ])

    const 进度 = 当前进度()
    选项.进度?.(进度, 最佳)
    return { ...进度, 基准, 最佳, 时长调整, 已取消: signal.aborted }
  } finally {
    signal.removeEventListener('abort', 中止)
    终止全部()
  }
}
