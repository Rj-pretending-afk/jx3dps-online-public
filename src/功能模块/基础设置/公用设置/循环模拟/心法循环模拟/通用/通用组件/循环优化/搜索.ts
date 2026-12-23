import type { 改动 } from './类型'

/** 带种子的随机数（mulberry32），同一种子可复现同一次搜索 */
export const 创建随机 = (种子: number) => {
  let 状态 = 种子 >>> 0
  return () => {
    状态 = (状态 + 0x6d2b79f5) >>> 0
    let t = 状态
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const 随机整数 = (随机: () => number, 上限: number) => Math.floor(随机() * 上限)

export interface 邻域配置 {
  /** 可以被移动 / 删除 / 替换的词（换行等占位技能不参与） */
  可编辑: Set<number>
  /** 可以插入或替换成的词 */
  可插入: number[]
  /** 允许的改动类型 */
  允许: {
    交换: boolean
    移动: boolean
    插入: boolean
    删除: boolean
    替换: boolean
    GCD位置?: boolean
  }
  /** 词 → 同一技能其他 GCD 内位置的词（只有不占公共 GCD 的技能有） */
  位置变体?: Map<number, number[]>
  /** 移动的最远距离 */
  最远移动: number
}

export const 应用改动 = (序列: number[], 改: 改动): number[] => {
  const 新 = [...序列]
  switch (改.类型) {
    case '交换':
      ;[新[改.甲], 新[改.乙]] = [新[改.乙], 新[改.甲]]
      return 新
    case '移动': {
      const [词] = 新.splice(改.从, 1)
      新.splice(改.到, 0, 词)
      return 新
    }
    case '插入':
      新.splice(改.位置, 0, 改.词)
      return 新
    case '删除':
      新.splice(改.位置, 1)
      return 新
    case '替换':
    case 'GCD位置':
      新[改.位置] = 改.词
      return 新
  }
}

/** 随机生成一次合法改动；找不到时返回 undefined */
export const 随机改动 = (序列: number[], 配置: 邻域配置, 随机: () => number): 改动 | undefined => {
  const 可选位置: number[] = []
  序列.forEach((词, 位置) => 配置.可编辑.has(词) && 可选位置.push(位置))
  if (!可选位置.length) return undefined
  const 权重: [改动['类型'], number][] = (
    [
      ['交换', 0.3],
      ['移动', 0.25],
      ['替换', 0.15],
      ['插入', 0.15],
      ['删除', 0.15],
      ['GCD位置', 0.2],
    ] as [改动['类型'], number][]
  ).filter(([类型]) => 配置.允许[类型] && (类型 !== 'GCD位置' || !!配置.位置变体?.size))
  if (!权重.length) return undefined
  const 总权重 = 权重.reduce((和, [, 值]) => 和 + 值, 0)

  for (let 尝试 = 0; 尝试 < 20; 尝试++) {
    let 抽 = 随机() * 总权重
    const 类型 = (权重.find(([, 值]) => (抽 -= 值) < 0) || 权重[权重.length - 1])[0]
    const 甲 = 可选位置[随机整数(随机, 可选位置.length)]
    const 距离 = 1 + 随机整数(随机, Math.max(1, 配置.最远移动))
    const 方向 = 随机() < 0.5 ? -1 : 1
    switch (类型) {
      case '交换': {
        // 交换附近的两个技能（相邻为主）
        const 乙 = 甲 + 方向 * Math.min(距离, 3)
        if (乙 < 0 || 乙 >= 序列.length || !配置.可编辑.has(序列[乙]) || 序列[乙] === 序列[甲])
          continue
        return { 类型, 甲: Math.min(甲, 乙), 乙: Math.max(甲, 乙) }
      }
      case '移动': {
        const 到 = 甲 + 方向 * 距离
        if (到 < 0 || 到 >= 序列.length) continue
        return { 类型, 从: 甲, 到 }
      }
      case '替换': {
        const 词 = 配置.可插入[随机整数(随机, 配置.可插入.length)]
        if (词 === undefined || 词 === 序列[甲]) continue
        return { 类型, 位置: 甲, 词 }
      }
      case '插入': {
        const 词 = 配置.可插入[随机整数(随机, 配置.可插入.length)]
        if (词 === undefined) continue
        return { 类型, 位置: 随机整数(随机, 序列.length + 1), 词 }
      }
      case '删除':
        if (可选位置.length <= 1) continue
        return { 类型, 位置: 甲 }
      case 'GCD位置': {
        // 随便挑一处有位置变体的技能，换成另一种位置
        const 可换: number[] = []
        序列.forEach((词, 位置) => 配置.位置变体?.get(词)?.length && 可换.push(位置))
        if (!可换.length) return undefined
        const 位置 = 可换[随机整数(随机, 可换.length)]
        const 变体 = 配置.位置变体!.get(序列[位置])!
        return { 类型, 位置, 词: 变体[随机整数(随机, 变体.length)] }
      }
    }
  }
  return undefined
}

/** 生成一个邻居：一次改动为主，偶尔连续两次（跳出只改一处无法变好的局部） */
export const 生成邻居 = (序列: number[], 配置: 邻域配置, 随机: () => number) => {
  const 次数 = 随机() < 0.25 ? 2 : 1
  let 结果 = 序列
  for (let i = 0; i < 次数; i++) {
    const 改 = 随机改动(结果, 配置, 随机)
    if (!改) break
    结果 = 应用改动(结果, 改)
  }
  return 结果 === 序列 ? undefined : 结果
}

export type 差异项 = { 类型: '同' | '增' | '删'; 词: number }

/** 最长公共子序列差异：用于展示优化结果相对当前循环改了哪里 */
export const 计算差异 = (原: number[], 新: number[]): 差异项[] => {
  const 行 = 原.length
  const 列 = 新.length
  const 表 = Array.from({ length: 行 + 1 }, () => new Uint16Array(列 + 1))
  for (let i = 行 - 1; i >= 0; i--) {
    for (let j = 列 - 1; j >= 0; j--) {
      表[i][j] = 原[i] === 新[j] ? 表[i + 1][j + 1] + 1 : Math.max(表[i + 1][j], 表[i][j + 1])
    }
  }
  const 结果: 差异项[] = []
  let i = 0
  let j = 0
  while (i < 行 && j < 列) {
    if (原[i] === 新[j]) {
      结果.push({ 类型: '同', 词: 原[i] })
      i++
      j++
    } else if (表[i + 1][j] >= 表[i][j + 1]) {
      结果.push({ 类型: '删', 词: 原[i++] })
    } else {
      结果.push({ 类型: '增', 词: 新[j++] })
    }
  }
  while (i < 行) 结果.push({ 类型: '删', 词: 原[i++] })
  while (j < 列) 结果.push({ 类型: '增', 词: 新[j++] })
  return 结果
}
