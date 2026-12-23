import { 创建条件目录 } from '../生成/条件目录'
import { 创建名称导出 } from '../核心/名称'
import { 判定条件 } from '../核心/判定'
import type { 决策样本, 目标循环 } from './引擎'
import { 宏字数上限 } from './类型'

/** 宏的一行：技能 + 最多三个条件（& 和 | 同级、右结合，与游戏一致） */
export interface 宏行 {
  技能: number
  原子: number[]
  符: ('&' | '|')[]
  /** 会抢到哪些样本：条件成立且技能放得出（按位存，32 个样本一格） */
  位: Uint32Array
  字数: number
}
export type 宏 = 宏行[]

export const 创建随机 = (种子: number) => {
  let 值 = 种子 >>> 0
  return () => {
    值 = (值 + 0x6d2b79f5) >>> 0
    let 数 = Math.imul(值 ^ (值 >>> 15), 1 | 值)
    数 = (数 + Math.imul(数 ^ (数 >>> 7), 61 | 数)) ^ 数
    return ((数 ^ (数 >>> 14)) >>> 0) / 4294967296
  }
}

const 等待权重 = 0.5

const 数位 = (值: number) => {
  let 数 = 值 - ((值 >>> 1) & 0x55555555)
  数 = (数 & 0x33333333) + ((数 >>> 2) & 0x33333333)
  return Math.imul((数 + (数 >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24
}

/**
 * 从目标循环的决策样本里学宏：在 128 字以内，找一组「条件 + 技能」，
 * 让它在每个时刻选中的技能与目标循环尽量一致。
 */
export const 创建学习器 = (目标: 目标循环, 随机: () => number, 用未核对增益 = false) => {
  const { 样本, 说明 } = 目标
  const 技能表 = [...new Set([...目标.技能, ...目标.辅助技能])]
  const 名称导出 = 创建名称导出(说明)
  const 技能名 = 技能表.map(名称导出.技能)
  const 格数 = Math.ceil(样本.length / 32)
  const 转位 = (判断: (项: 决策样本, i: number) => boolean) => {
    const 位 = new Uint32Array(格数)
    样本.forEach((项, i) => {
      if (判断(项, i)) 位[i >> 5] |= 1 << (i & 31)
    })
    return 位
  }
  const 可放 = 技能表.map((技能) => 转位((项) => 项.可放.includes(技能)))
  const 该放 = 技能表.map((技能) => 转位((项) => 项.目标 === 技能))
  const 该等 = 转位((项) => !项.目标)
  const 答案 = Int16Array.from(样本, (项) => (项.目标 ? 技能表.indexOf(项.目标) : -1))
  const 权重 = Float64Array.from(样本, (项) => (项.目标 ? 1 : 项.权重 * 等待权重))

  // 候选条件：去掉恒真恒假，以及在所有样本上效果相同的，只留最短写法
  const 不用 = /^(last_skill|cd:)|:\d+(?:[<>=~]|$)/
  /** Buff 条件按名称判断，名称得和游戏里的一样；带下划线的是计算器自己起的 */
  const 名称可用 = (文本: string) => {
    const 增益 = 文本.match(/^(t?)(?:no)?buff(?:time)?:([^<>=~]+)/)
    if (!增益) return true
    if (增益[2].includes('_')) return false
    const 已核对 = 增益[1] ? 说明.映射.目标增益 : 说明.映射.自身增益
    return 用未核对增益 || Object.prototype.hasOwnProperty.call(已核对, 增益[2])
  }
  const 去重 = new Map<string, { 文本: string; 位: Uint32Array }>()
  for (const { 文本, 条件 } of 创建条件目录(
    说明,
    样本 as never,
    技能表.map((技能) => ({ 命令: 'cast', 技能 })) as never,
  )) {
    if (不用.test(文本) || !名称可用(文本)) continue
    const 位 = 转位((项) => 判定条件(条件, 项.状态))
    const 成立数 = 位.reduce((和, 格) => 和 + 数位(格), 0)
    if (!成立数 || 成立数 === 样本.length) continue
    const 键 = 位.join()
    const 已有 = 去重.get(键)
    if (!已有 || 文本.length < 已有.文本.length) 去重.set(键, { 文本, 位 })
  }
  const 原子表 = [...去重.values()].sort((左, 右) => (左.文本 < 右.文本 ? -1 : 1))

  const 抽 = <T>(列表: T[]) => 列表[Math.floor(随机() * 列表.length)]

  const 建行 = (技能: number, 原子: number[], 符: ('&' | '|')[]): 宏行 => {
    // 「/cast 」6 字 + 条件和空格 + 技能名 + 换行
    let 字数 = 7 + 技能名[技能].length
    for (let i = 0; i < 原子.length; i++) 字数 += 原子表[原子[i]].文本.length + 1
    if (!原子.length) return { 技能, 原子, 符, 位: 可放[技能], 字数 }
    const 位 = 原子表[原子[原子.length - 1]].位.slice()
    for (let 第 = 原子.length - 2; 第 >= 0; 第--) {
      const 左 = 原子表[原子[第]].位
      if (符[第] === '&') for (let i = 0; i < 格数; i++) 位[i] &= 左[i]
      else for (let i = 0; i < 格数; i++) 位[i] |= 左[i]
    }
    const 放 = 可放[技能]
    for (let i = 0; i < 格数; i++) 位[i] &= 放[i]
    return { 技能, 原子, 符, 位, 字数 }
  }

  const 总字数 = (宏: 宏) => 宏.reduce((和, 项) => 和 + 项.字数, -1)

  const 转范围 = (范围: number[]) => {
    const 位 = new Uint32Array(格数)
    范围.forEach((i) => {
      位[i >> 5] |= 1 << (i & 31)
    })
    return 位
  }

  const 剩余 = new Uint32Array(格数)
  /** 放对一次得 1 分；该等的时候抢放要扣分 */
  const 按位打分 = (宏: 宏, 范围: Uint32Array) => {
    let 分 = -0.004 * 总字数(宏)
    剩余.set(范围)
    for (let 行 = 0; 行 < 宏.length; 行++) {
      const { 位, 技能 } = 宏[行]
      const 对 = 该放[技能]
      for (let i = 0; i < 格数; i++) {
        const 中 = 剩余[i] & 位[i]
        if (!中) continue
        剩余[i] &= ~中
        分 += 数位(中 & 对[i])
        for (let 抢 = 中 & 该等[i]; 抢; 抢 &= 抢 - 1)
          分 -= 权重[(i << 5) + 31 - Math.clz32(抢 & -抢)]
      }
    }
    return 分
  }
  const 打分 = (宏: 宏, 范围: number[]) => 按位打分(宏, 转范围(范围))

  /** 每个技能最能区分「该放 / 不该放」的条件 */
  const 排名 = (范围: number[]) => {
    const 内 = 转范围(范围)
    return 技能表.map((_, 技能) => {
      const 正 = 该放[技能].map((格, i) => 格 & 内[i])
      const 负 = 可放[技能].map((格, i) => 格 & 内[i] & ~该放[技能][i])
      const 数 = (位: Uint32Array, 掩: Uint32Array) => {
        let 和 = 0
        for (let i = 0; i < 格数; i++) 和 += 数位(位[i] & 掩[i])
        return 和
      }
      const 正数 = 数(正, 正)
      const 负数 = 数(负, 负)
      if (!正数 || !负数) return []
      return 原子表
        .map(({ 位 }, 序) => ({ 序, 分: 数(位, 正) / 正数 - 数(位, 负) / 负数 }))
        .sort((左, 右) => 右.分 - 左.分)
        .slice(0, 60)
        .map((项) => 项.序)
    })
  }
  type 排名表 = ReturnType<typeof 排名>

  const 抽原子 = (名次: 排名表, 技能: number) => {
    const 好 = 名次[技能]
    if (!好.length || 随机() < 0.25) return Math.floor(随机() * 原子表.length)
    return 好[Math.floor(随机() ** 2 * 好.length)]
  }
  const 随机行 = (名次: 排名表, 技能: number) => {
    const 个数 = 原子表.length ? 抽([0, 1, 1, 1, 2, 2]) : 0
    const 原子 = Array.from({ length: 个数 }, () => 抽原子(名次, 技能))
    return 建行(技能, 原子, 个数 === 2 ? [随机() < 0.7 ? '&' : '|'] : [])
  }

  const 减条件 = (原: 宏行, 第: number) =>
    建行(
      原.技能,
      原.原子.filter((_, i) => i !== 第),
      原.符.filter((_, i) => i !== Math.min(第, 原.符.length - 1)),
    )

  /** 随机改一处；改完超字数则返回 undefined */
  const 变异 = (原: 宏, 名次: 排名表, 技能池: number[]): 宏 | undefined => {
    const 宏 = 原.slice()
    const 位 = Math.floor(随机() * 宏.length)
    const 当前 = 宏[位]
    const 种类 = 当前 ? 随机() : 0
    if (种类 < 0.2) 宏.splice(Math.floor(随机() * (宏.length + 1)), 0, 随机行(名次, 抽(技能池)))
    else if (种类 < 0.3) 宏.splice(位, 1)
    else if (种类 < 0.45) {
      宏.splice(位, 1)
      宏.splice(Math.floor(随机() * (宏.length + 1)), 0, 当前)
    } else if (种类 < 0.6) 宏[位] = 随机行(名次, 当前.技能)
    else if (种类 < 0.65) 宏[位] = 随机行(名次, 抽(技能池))
    else if (种类 < 0.8 && 当前.原子.length) {
      // 换成相邻的阈值
      const 原子 = 当前.原子.slice()
      const 第 = Math.floor(随机() * 原子.length)
      const 步 = (1 + Math.floor(随机() * 6)) * (随机() < 0.5 ? -1 : 1)
      原子[第] = Math.min(原子表.length - 1, Math.max(0, 原子[第] + 步))
      宏[位] = 建行(当前.技能, 原子, 当前.符)
    } else if (种类 < 0.9 && 当前.原子.length && 当前.原子.length < 3) {
      宏[位] = 建行(
        当前.技能,
        [抽原子(名次, 当前.技能), ...当前.原子],
        [随机() < 0.6 ? '&' : '|', ...当前.符],
      )
    } else if (当前.原子.length) {
      宏[位] = 减条件(当前, Math.floor(随机() * 当前.原子.length))
    } else 宏[位] = 随机行(名次, 当前.技能)
    return 宏.length && 总字数(宏) <= 宏字数上限 ? 宏 : undefined
  }

  const 取技能池 = (范围: number[]) => {
    const 池 = [...new Set(范围.map((i) => 答案[i]))].filter((项) => 项 >= 0)
    return 池.length ? 池 : 技能表.map((_, i) => i)
  }

  /** 模拟退火 */
  const 学 = (范围: number[], 起点: 宏 = [], 步数 = 20000, 初温 = 2, 条件罚 = 0) => {
    // 条件越多越容易只对这条循环管用，罚一点能学出更稳的写法
    const 评 = (项: 宏) => 按位打分(项, 内) - 条件罚 * 项.reduce((和, 行) => 和 + 行.原子.length, 0)
    const 名次 = 排名(范围)
    const 内 = 转范围(范围)
    const 池 = 取技能池(范围)
    let 当前 = 起点.length ? 起点 : [建行(抽(池), [], [])]
    let 当前分 = 评(当前)
    let 最好 = 当前
    let 最好分 = 当前分
    for (let 步 = 0; 步 < 步数; 步++) {
      const 温度 = 初温 * (1 - 步 / 步数) ** 2 + 0.01
      const 新 = 变异(当前, 名次, 池)
      if (!新) continue
      const 分 = 评(新)
      if (分 >= 当前分 || 随机() < Math.exp((分 - 当前分) / 温度)) {
        当前 = 新
        当前分 = 分
        if (分 > 最好分) {
          最好 = 新
          最好分 = 分
        }
      }
    }
    return 最好
  }

  /** 不带条件的优先级宏：越是「能放就该放」的技能排越前，加点随机换换次序 */
  const 朴素 = (范围: number[]) => {
    const 内 = 转范围(范围)
    const 数 = (位: Uint32Array) => 位.reduce((和, 格, i) => 和 + 数位(格 & 内[i]), 0)
    const 宏: 宏 = []
    取技能池(范围)
      .map((技能) => ({
        技能,
        先: 数(该放[技能]) / Math.max(1, 数(可放[技能])) + 随机() * 0.4,
      }))
      .sort((左, 右) => 右.先 - 左.先)
      .forEach(({ 技能 }) => {
        const 行 = 建行(技能, [], [])
        if (总字数(宏) + 行.字数 <= 宏字数上限) 宏.push(行)
      })
    return 宏
  }

  /** 宏对目标循环里每个技能的把握：放对得 1 分，等待时抢放要扣分 */
  const 逐技能命中 = (宏: 宏) => {
    const 命中 = new Float64Array(目标.技能.length)
    样本.forEach(({ 序号, 归 }, i) => {
      if (归) return
      const 行 = 宏.find(({ 位 }) => (位[i >> 5] >>> (i & 31)) & 1)
      if (!行 || 序号 >= 命中.length) return
      if (行.技能 === 答案[i]) 命中[序号]++
      else if (答案[i] < 0) 命中[序号] -= 权重[i]
    })
    return 命中
  }

  const 导出 = (宏: 宏) =>
    宏
      .map((项) => {
        const 条件 = 项.原子.map((序, i) => (i ? 项.符[i - 1] : '') + 原子表[序].文本).join('')
        return '/cast ' + (条件 ? 条件 + ' ' : '') + 技能名[项.技能]
      })
      .join('\n')

  /** 前一个宏没有的技能，用后一个宏的行垫在下面，放不下就算了 */
  const 垫底 = (前: 宏, 后: 宏) => {
    const 宏 = 前.slice()
    for (const 行 of 后)
      if (宏.every((项) => 项.技能 !== 行.技能) && 总字数(宏) + 行.字数 <= 宏字数上限) 宏.push(行)
    return 宏
  }

  /** 从宏里拿掉某个技能的所有行 */
  const 去技能 = (宏: 宏, 技能: string) => 宏.filter((行) => 技能表[行.技能] !== 技能)

  /** 把导出的文本读回来；有认不出的条件或技能就不要了 */
  const 导入 = (文本: string): 宏 | undefined => {
    const 宏: 宏 = []
    for (const 行 of 文本.split('\n').filter(Boolean)) {
      const [, 条件, 名称] = 行.match(/^\/cast (?:(\S+) )?(\S+)$/) ?? []
      const 技能 = 技能名.indexOf(名称)
      const 原子 = (条件?.split(/[&|]/) ?? []).map((项) =>
        原子表.findIndex(({ 文本 }) => 文本 === 项),
      )
      if (技能 < 0 || 原子.includes(-1)) return undefined
      宏.push(建行(技能, 原子, (条件?.match(/[&|]/g) ?? []) as ('&' | '|')[]))
    }
    return 宏
  }

  return { 导入, 垫底, 去技能, 学, 朴素, 减条件, 打分, 变异, 排名, 取技能池, 逐技能命中, 导出, 抽 }
}
