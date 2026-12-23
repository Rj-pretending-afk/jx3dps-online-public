import { 创建条件目录 } from '../生成/条件目录'
import { 创建名称导出 } from '../核心/名称'
import { 判定条件 } from '../核心/判定'
import { 解析宏, 解析条件 } from '../核心/解析'
import type { 决策样本, 目标循环 } from './引擎'
import { 取增益, 建条件可用 } from './可用增益'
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
/** 离 Buff 刚上、快没的时刻太近的判断，手一慢就错过，不用（秒） */
const 时间余量 = 0.4

const 数位 = (值: number) => {
  let 数 = 值 - ((值 >>> 1) & 0x55555555)
  数 = (数 & 0x33333333) + ((数 >>> 2) & 0x33333333)
  return Math.imul((数 + (数 >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24
}

/**
 * 从目标循环的决策样本里学宏：在 128 字以内，找一组「条件 + 技能」，
 * 让它在每个时刻选中的技能与目标循环尽量一致。
 */
export const 创建学习器 = (
  心法: string,
  目标: 目标循环,
  随机: () => number,
  用未核对增益 = false,
  /** 玩家不要写进宏的 Buff */
  不用增益: string[] = [],
  /** 手打技能给的 Buff：宏要跟着手打变，多试试它们 */
  多试增益: string[] = [],
) => {
  const { 样本, 说明 } = 目标
  const 技能表 = [...new Set([...目标.技能, ...目标.辅助技能, ...目标.起手技能])]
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
  const 被排除 = (文本: string) => 不用增益.includes(取增益(文本)?.键 ?? '')
  const 名称可用 = 建条件可用(心法, 说明, 用未核对增益, 不用增益)
  const 该多试 = (文本: string) => 多试增益.includes(取增益(文本)?.键 ?? '')
  const 目录 = 创建条件目录(
    说明,
    样本 as never,
    技能表.map((技能) => ({ 命令: 'cast', 技能 })) as never,
  )
  /** 每个 Buff 在循环里出现过的最长剩余时间 */
  const 最长剩余 = new Map<string, number>()
  const 拆时间 = (文本: string) => 文本.match(/^(t?bufftime:[^<>=~]+)[<>=~]+([\d.]+)$/)
  for (const { 文本 } of 目录) {
    const [, 名称, 值] = 拆时间(文本) ?? []
    if (名称) 最长剩余.set(名称, Math.max(最长剩余.get(名称) ?? 0, Number(值)))
  }
  const 时间稳妥 = (文本: string) => {
    const [, 名称, 值] = 拆时间(文本) ?? []
    return !名称 || (Number(值) >= 时间余量 && Number(值) <= 最长剩余.get(名称)! - 时间余量)
  }
  const 去重 = new Map<string, { 文本: string; 位: Uint32Array }>()
  for (const { 文本, 条件 } of 目录) {
    if (不用.test(文本) || !名称可用(文本) || !时间稳妥(文本)) continue
    const 位 = 转位((项) => 判定条件(条件, 项.状态))
    const 成立数 = 位.reduce((和, 格) => 和 + 数位(格), 0)
    if (!成立数 || 成立数 === 样本.length) continue
    const 键 = 位.join()
    const 已有 = 去重.get(键)
    // 效果一样时先留手打技能的 Buff：手打晚了，只有它还准
    const 比新的好 =
      已有 &&
      (该多试(已有.文本) === 该多试(文本) ? 已有.文本.length <= 文本.length : 该多试(已有.文本))
    if (!比新的好) 去重.set(键, { 文本, 位 })
  }
  const 原子表 = [...去重.values()].sort((左, 右) => (左.文本 < 右.文本 ? -1 : 1))

  /** 玩家自己写的、但搜索时不许用的条件：留在他写的那一行，不抽给别的行 */
  const 禁抽 = new Set<number>()
  /** 找这个条件；目录里没有的也收下 */
  const 找原子 = (文本: string) => {
    const 已有 = 原子表.findIndex((项) => 项.文本 === 文本)
    if (已有 >= 0) return 已有
    const 条件 = 解析条件(文本, 说明)
    const 序 = 原子表.push({ 文本, 位: 转位((项) => 判定条件(条件, 项.状态)) }) - 1
    if (不用.test(文本) || !名称可用(文本)) 禁抽.add(序)
    return 序
  }
  /** 找这个技能；循环里没用到的也收下，只是没有样本可学 */
  const 找技能 = (技能: string) => {
    const 已有 = 技能表.indexOf(技能)
    if (已有 >= 0) return 已有
    技能名.push(名称导出.技能(技能))
    可放.push(new Uint32Array(格数))
    该放.push(new Uint32Array(格数))
    return 技能表.push(技能) - 1
  }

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

  /** 去掉永远轮不到的行：上面已经有同一个技能的无条件行，或者条件一样的行 */
  const 规整 = (宏: 宏) =>
    宏.filter(
      (行, 序) =>
        !宏
          .slice(0, 序)
          .some(
            (前) =>
              前.技能 === 行.技能 &&
              (!前.原子.length ||
                (前.原子.join() === 行.原子.join() && 前.符.join() === 行.符.join())),
          ),
    )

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
        .filter((项) => !禁抽.has(项.序))
        .sort((左, 右) => 右.分 - 左.分)
        .slice(0, 60)
        .map((项) => 项.序)
    })
  }
  type 排名表 = ReturnType<typeof 排名>

  const 多试 = 原子表.flatMap(({ 文本 }, 序) => (该多试(文本) ? [序] : []))
  /** 全部能抽的条件；没有禁用的时候不必每次重排 */
  let 可抽列: number[] = []
  const 可抽 = () => {
    if (可抽列.length !== 原子表.length - 禁抽.size)
      可抽列 = 原子表.flatMap((_, 序) => (禁抽.has(序) ? [] : [序]))
    return 可抽列
  }
  const 抽原子 = (名次: 排名表, 技能: number) => {
    if (多试.length && 随机() < 0.2) return 抽(多试)
    const 好 = 名次[技能]
    if (!好.length || 随机() < 0.25) return 抽(可抽())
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
      const 邻 = Math.min(原子表.length - 1, Math.max(0, 原子[第] + 步))
      if (!禁抽.has(邻)) 原子[第] = 邻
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
    const 好 = 规整(宏)
    return 好.length && 总字数(好) <= 宏字数上限 ? 好 : undefined
  }

  const 取技能池 = (范围: number[]) => {
    const 池 = [...new Set(范围.map((i) => 答案[i]))].filter((项) => 项 >= 0)
    if (池.length) return 池
    // 只给起手宏的手打技能，别的宏不能放
    return 技能表.flatMap((技能, i) => (目标.起手技能.includes(技能) ? [] : [i]))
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

  /**
   * 从循环里推导宏：每次挑「放对最多、抢错最少」的一行接在下面，
   * 再看剩下没人管的时刻需要什么，直到没有值得加的行。同时保留几条路，免得第一步选窄了。
   */
  const 推导 = (
    范围: number[],
    {
      抢罚 = 1,
      字罚 = 0.01,
      /** 随机不看一部分条件，换出不同的写法 */
      丢弃 = 0,
      束宽 = 3,
    } = {},
  ): 宏 => {
    const 池 = 取技能池(范围)
    const 候选 = 可抽().filter(() => 随机() >= 丢弃)
    const 行表 = new Map<string, 宏行>()
    const 取行 = (技能: number, 原子: number[], 符: ('&' | '|')[]) => {
      const 键 = 技能 + ':' + 原子.join() + 符.join('')
      let 行 = 行表.get(键)
      if (!行) 行表.set(键, (行 = 建行(技能, 原子, 符)))
      return 行
    }
    const 加分 = ({ 技能, 位, 字数 }: 宏行, 剩: Uint32Array) => {
      const 对 = 该放[技能]
      let 分 = -字罚 * 字数
      for (let i = 0; i < 格数; i++) {
        const 中 = 剩[i] & 位[i]
        if (!中) continue
        分 += 数位(中 & 对[i]) - 抢罚 * 数位(中 & ~对[i] & ~该等[i])
        for (let 抢 = 中 & 该等[i]; 抢; 抢 &= 抢 - 1)
          分 -= 权重[(i << 5) + 31 - Math.clz32(抢 & -抢)]
      }
      return 分
    }
    const 排前 = (行列: 宏行[], 剩: Uint32Array, 数: number) =>
      行列
        .map((行) => ({ 行, 分: 加分(行, 剩) }))
        .sort((左, 右) => 右.分 - 左.分)
        .slice(0, 数)
    let 束 = [{ 宏: [] as 宏, 剩: 转范围(范围), 分: 0 }]
    for (;;) {
      const 下一批: typeof 束 = []
      for (const 项 of 束) {
        const 可加 = 池.flatMap((技能) => {
          const 单 = 排前(
            [取行(技能, [], []), ...候选.map((序) => 取行(技能, [序], []))],
            项.剩,
            80,
          )
          const 带条件 = 单.map((项) => 项.行).filter((行) => 行.原子.length)
          const 双 = 带条件
            .slice(0, 5)
            .flatMap((左) =>
              带条件.flatMap((右) =>
                右 === 左
                  ? []
                  : (['&', '|'] as const).map((符) => 取行(技能, [左.原子[0], 右.原子[0]], [符])),
              ),
            )
          return [...单.slice(0, 束宽), ...排前(双, 项.剩, 束宽)]
        })
        let 收 = 0
        for (const { 行, 分 } of 可加.sort((左, 右) => 右.分 - 左.分)) {
          if (分 <= 0 || 收 >= 束宽) break
          const 宏 = 规整([...项.宏, 行])
          if (宏.length === 项.宏.length || 总字数(宏) > 宏字数上限) continue
          收++
          下一批.push({ 宏, 剩: 项.剩.map((格, i) => 格 & ~行.位[i]), 分: 项.分 + 分 })
        }
      }
      if (!下一批.length) return 束[0].宏.length ? 束[0].宏 : [建行(抽(池), [], [])]
      束 = 下一批.sort((左, 右) => 右.分 - 左.分).slice(0, 束宽)
    }
  }

  /** 挑一个放错的时刻，对着它改：给抢先的行加条件，或者让该放的技能排到它前面 */
  const 改错 = (原: 宏, 范围: number[]): 宏 | undefined => {
    const 首中 = (i: number) => 原.findIndex(({ 位 }) => (位[i >> 5] >>> (i & 31)) & 1)
    const 错处 = 范围.filter((i) => (原[首中(i)]?.技能 ?? -1) !== 答案[i])
    if (!错处.length) return undefined
    const 错 = 抽(错处)
    const 行号 = 首中(错)
    const 答 = 答案[错]
    const 换 = (序: number, 行: 宏行) => 原.map((旧, i) => (i === 序 ? 行 : 旧))
    const 新列: 宏[] = []
    原子表.forEach(({ 位 }, 序) => {
      if (禁抽.has(序)) return
      if (!((位[错 >> 5] >>> (错 & 31)) & 1)) {
        if (行号 < 0 || 原[行号].原子.length >= 3) return
        const { 技能, 原子, 符 } = 原[行号]
        新列.push(换(行号, 建行(技能, [序, ...原子], 原子.length ? ['&', ...符] : [])))
        return
      }
      if (答 < 0) return
      const 行 = 建行(答, [序], [])
      新列.push(行号 < 0 ? [...原, 行] : [...原.slice(0, 行号), 行, ...原.slice(行号)])
      // 该放的技能已经有行，只是条件没成立：放宽它
      原.forEach(({ 技能, 原子, 符 }, i) => {
        if (技能 === 答 && 原子.length && 原子.length < 3 && (行号 < 0 || i < 行号))
          新列.push(换(i, 建行(技能, [序, ...原子], ['|', ...符])))
      })
    })
    const 内 = 转范围(范围)
    const 好 = 新列
      .map(规整)
      .filter((宏) => 总字数(宏) <= 宏字数上限)
      .map((宏) => ({ 宏, 分: 按位打分(宏, 内) }))
      .sort((左, 右) => 右.分 - 左.分)
      .slice(0, 12)
    return 好.length ? 好[Math.floor(随机() ** 2 * 好.length)].宏 : undefined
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

  /** 每个时刻会放哪个技能，一个技能一份位图 */
  const 各放 = (宏: 宏) => {
    const 表 = 技能表.map(() => new Uint32Array(格数))
    const 剩 = new Uint32Array(格数).fill(-1)
    for (const { 技能, 位 } of 宏)
      for (let i = 0; i < 格数; i++) {
        表[技能][i] |= 剩[i] & 位[i]
        剩[i] &= ~位[i]
      }
    return 表
  }
  const 真看缓存 = new Map<string, boolean>()
  /** 有没有哪个指定的条件真起作用：去掉这个条件、或去掉这一行，放的技能都会变 */
  const 真看 = (宏: 宏, 标识: string, 是它: (条件: string) => boolean) => {
    if (!宏.some((行) => 行.原子.some((序) => 是它(原子表[序].文本)))) return false
    const 键 = 标识 + 导出(宏)
    const 存 = 真看缓存.get(键)
    if (存 !== undefined) return 存
    const 原放 = 各放(宏)
    const 不同 = (另: 宏) => {
      const 新放 = 各放(另)
      let 数 = 0
      新放.forEach((位, 技能) => {
        for (let i = 0; i < 格数; i++) 数 += 数位(位[i] & ~原放[技能][i])
      })
      // 去掉一行后有些时刻干脆没技能可放，也算变了
      原放.forEach((位, 技能) => {
        const 新位 = 新放[技能]
        for (let i = 0; i < 格数; i++) 数 += 数位(位[i] & ~新位[i])
      })
      return 数 >= 2
    }
    const 有用 = 宏.some((行, 序) =>
      行.原子.some(
        (原, 第) =>
          是它(原子表[原].文本) &&
          不同(宏.filter((_, i) => i !== 序)) &&
          不同(宏.map((项, i) => (i === 序 ? 减条件(项, 第) : 项))),
      ),
    )
    if (真看缓存.size > 5000) 真看缓存.clear()
    真看缓存.set(键, 有用)
    return 有用
  }

  /** 在最上面加一行「有这个条件就放这个技能」，放不下就去掉最下面的 */
  const 垫顶 = (原: 宏, 技能名称: string, 条件: string): 宏 | undefined => {
    const 技能 = 技能表.indexOf(技能名称)
    const 原子 = 原子表.findIndex((项) => 项.文本 === 条件)
    if (技能 < 0 || 原子 < 0) return undefined
    const 宏 = [建行(技能, [原子], []), ...原]
    while (总字数(宏) > 宏字数上限) 宏.pop()
    return 规整(宏)
  }

  /** 这个技能不带条件写在第一行，别处不再写 */
  const 置顶 = (原: 宏, 技能名称: string): 宏 => {
    const 技能 = 技能表.indexOf(技能名称)
    if (技能 < 0) return 原
    const 宏 = [建行(技能, [], []), ...原.filter((行) => 行.技能 !== 技能)]
    while (总字数(宏) > 宏字数上限) 宏.pop()
    return 宏
  }

  /** 是不是「置顶」过的样子；玩家改成别的写法就不是了 */
  const 已置顶 = (宏: 宏, 技能名称: string) =>
    宏.every((行, 序) => (技能表[行.技能] === 技能名称) === !序) && !宏[0]?.原子.length

  /** 从宏里拿掉某个技能的所有行 */
  const 去技能 = (宏: 宏, 技能: string) => 宏.filter((行) => 技能表[行.技能] !== 技能)

  /** 把宏文本拆成一行行的技能和条件 */
  const 读行列 = (文本: string) => {
    const { 页 } = 解析宏(文本, 说明)
    if (页.length > 1) throw new Error('一个框里只放一个宏，不要写 #page')
    const 行列 = 文本.split(/\r\n|\n|\r/)
    return 页[0].语句.map((语句) => {
      if (语句.命令 === 'mcast') throw new Error('这里不支持 /mcast，请直接写技能')
      const 内容 = 行列[语句.行号 - 1].trim().replace(/^\/\w+\s+/, '')
      const 条件 = (
        内容.match(/^\[(.*?)\]/)?.[1] ??
        内容.match(/^(.*\S)\s+\S+$/)?.[1] ??
        ''
      ).replace(/\s+/g, '')
      return {
        技能: 语句.技能,
        条件列: 条件.split(/[&|]/).filter(Boolean),
        符: (条件.match(/[&|]/g) ?? []) as ('&' | '|')[],
      }
    })
  }

  /** 把存下来的（可能是玩家改过的）宏读回来；读不懂就不要了。「原样」连重复的行也留着 */
  const 导入 = (文本: string, 原样 = false): 宏 | undefined => {
    if (!文本.trim()) return []
    try {
      const 宏 = 读行列(文本).map(({ 技能, 条件列, 符 }) =>
        建行(找技能(技能), 条件列.map(找原子), 符),
      )
      return 原样 ? 宏 : 规整(宏)
    } catch {
      return undefined
    }
  }

  /** 读玩家自己写的宏：条件不在目录里的也收下，循环里没有的技能、排除了的 Buff 条件去掉 */
  const 读玩家宏 = (文本: string) => {
    const 去掉: string[] = []
    const 去条件: string[] = []
    const 宏: 宏 = []
    for (const { 技能: 名称, 条件列, 符 } of 读行列(文本)) {
      const 技能 = 技能表.indexOf(名称)
      if (技能 < 0) {
        去掉.push(名称导出.技能(名称))
        continue
      }
      let 新行 = 建行(技能, 条件列.map(找原子), 符)
      for (let 第 = 条件列.length - 1; 第 >= 0; 第--) {
        if (!被排除(条件列[第])) continue
        去条件.push(条件列[第])
        新行 = 减条件(新行, 第)
      }
      宏.push(新行)
    }
    if (!宏.length) throw new Error('宏里的技能当前循环都没有用到')
    if (总字数(宏) > 宏字数上限) throw new Error(`超过 ${宏字数上限} 字`)
    return { 宏: 规整(宏), 去掉: [...new Set(去掉)], 去条件 }
  }

  return {
    导入,
    读玩家宏,
    垫底,
    垫顶,
    置顶,
    已置顶,
    真看,
    去技能,
    学,
    推导,
    改错,
    朴素,
    减条件,
    打分,
    变异,
    排名,
    取技能池,
    名称可用,
    导出,
    抽,
  }
}
