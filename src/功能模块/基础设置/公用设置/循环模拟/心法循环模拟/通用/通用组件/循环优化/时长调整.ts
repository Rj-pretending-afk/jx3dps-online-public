import type { 单次模拟结果 } from '../批量合并循环/单次模拟'
import { 技能名 } from './推迟检测'

export interface 时长调整信息 {
  方式: '截断' | '重复'
  原秒: number
  新秒: number
  /** 重复时：从第几个技能起（从 1 开始）的那段被反复接在后面 */
  重复起点?: number
  原技能数: number
  新技能数: number
}

/** 每个位置的释放时间（秒）；没有「释放技能」日志的（如换行）沿用前一个 */
export const 逐个释放时间 = (序列文本: string[], 释放时间: Record<string, number[]> = {}) => {
  const 计数: Record<string, number> = {}
  let 上一个 = 0
  return 序列文本.map((文本) => {
    const 名 = 技能名(文本)
    const 次 = 计数[名] || 0
    计数[名] = 次 + 1
    const 时间 = 释放时间[名]?.[次]
    if (时间 !== undefined) 上一个 = 时间
    return 上一个
  })
}

/** 截到目标秒数：保留释放时间不超过目标的技能 */
export const 截到 = (序列: number[], 时间: number[], 目标秒: number) => {
  let 末 = 0
  for (let i = 0; i < 序列.length; i++) if (时间[i] <= 目标秒 + 1e-6) 末 = i + 1
  return 序列.slice(0, Math.max(1, 末))
}

/**
 * 延长时可以从哪里开始重复：起手不重复。
 * 候选是每个「换行」后面（循环一般按段换行），再补上均匀分布的几个位置。
 */
export const 重复起点候选 = (序列文本: string[], 上限 = 12) => {
  const 起点 = new Set<number>()
  序列文本.forEach((文本, i) => {
    if (技能名(文本) === '换行' && i + 1 < 序列文本.length) 起点.add(i + 1)
  })
  for (let k = 1; k <= 5; k++) 起点.add(Math.floor((序列文本.length * k) / 10))
  起点.delete(0)
  起点.add(0)
  const 全部 = [...起点].filter((i) => i < 序列文本.length - 1).sort((a, b) => a - b)
  if (全部.length <= 上限) return 全部
  // 太多就均匀挑
  return Array.from({ length: 上限 }, (_, k) => 全部[Math.floor((k * 全部.length) / 上限)])
}

/** 把 序列[起点..] 一遍遍接在后面，直到估计够 目标秒 */
export const 重复到 = (序列: number[], 时间: number[], 起点: number, 目标秒: number) => {
  const 总秒 = 时间[时间.length - 1] || 0
  const 段 = 序列.slice(起点)
  const 段秒 = Math.max(1, 总秒 - (时间[起点] ?? 0))
  const 次数 = Math.max(1, Math.ceil((目标秒 - 总秒) / 段秒) + 1)
  const 结果 = [...序列]
  for (let k = 0; k < 次数; k++) 结果.push(...段)
  return 结果
}

export type 带时间评估 = (
  序列: number[],
) => Promise<{ 结果?: 单次模拟结果; 秒伤?: number; 时间?: number[] }>

/**
 * 按目标战斗时长调整起始循环。差不到 1 秒不动。
 * 延长时每个重复起点都试一次，留秒伤最高的。
 */
export const 调整到时长 = async (
  序列: number[],
  词表: string[],
  目标秒: number,
  评估: 带时间评估,
): Promise<{ 序列: number[]; 信息?: 时长调整信息 }> => {
  const 原 = await 评估(序列)
  if (!原.结果 || !原.时间) throw new Error('当前循环模拟异常，没法调整战斗时长')
  const 原秒 = 原.结果.战斗时间
  const 原时间 = 原.时间
  if (Math.abs(目标秒 - 原秒) < 1) return { 序列 }

  const 收尾 = async (新: number[], 方式: 时长调整信息['方式'], 重复起点?: number) => {
    const 跑 = await 评估(新)
    if (!跑.结果) return undefined
    return {
      序列: 新,
      秒伤: 跑.秒伤 ?? 0,
      信息: {
        方式,
        原秒,
        新秒: 跑.结果.战斗时间,
        重复起点: 重复起点 === undefined ? undefined : 重复起点 + 1,
        原技能数: 序列.length,
        新技能数: 新.length,
      },
    }
  }

  if (目标秒 < 原秒) {
    let 新 = 截到(序列, 原.时间, 目标秒)
    // 截在某些技能中间可能放不出来：再往前退几个
    for (let 退 = 0; 退 < 10 && 新.length > 1; 退++) {
      const 成 = await 收尾(新, '截断')
      if (成) return 成
      新 = 新.slice(0, -1)
    }
    throw new Error('截到这个时长后循环放不出来，换一个时长试试')
  }

  const 文本 = 序列.map((词) => 词表[词])
  // 各个起点互不相关，一起算（评估函数自己按空闲线程排队）
  const 各起点 = await Promise.all(
    重复起点候选(文本).map(async (起点) => {
      const 长 = 重复到(序列, 原时间, 起点, 目标秒)
      const 跑 = await 评估(长)
      if (!跑.结果 || !跑.时间) return undefined
      return 收尾(截到(长, 跑.时间, 目标秒), '重复', 起点)
    }),
  )
  let 最好: Awaited<ReturnType<typeof 收尾>>
  for (const 成 of 各起点) if (成 && (!最好 || 成.秒伤 > 最好.秒伤)) 最好 = 成
  if (!最好)
    throw new Error('把当前循环接着重复放不出来（可能卡在冷却或体态上），没法延长到这个时长')
  return 最好
}
