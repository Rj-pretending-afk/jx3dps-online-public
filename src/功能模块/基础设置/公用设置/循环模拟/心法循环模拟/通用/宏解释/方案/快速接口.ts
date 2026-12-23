import { 占公共GCD, 取位置等待 } from '../../通用函数/技能位置'
import 获取当前数据 from '@/数据/数据工具/获取当前数据'
import { 初始化工作线程数据 } from '../通用/创建接口'
import { 创建心法说明 } from '../通用/说明'
import { 创建状态读取 } from '../通用/状态'
import { 读取特殊资源 } from '../通用/资源计算'
import { 创建原生快照 } from '../通用/原生快照'
import { 预检原生释放 } from '../通用/原生计划'
import { 读取宏网络计划 } from '../通用/宏循环回放'
import { 获取实际技能数据, 生成实际技能序列 } from '../../通用函数'
import { 正等待时刻 } from '../工具/时间'
import type { 原技能数据, 原技能实例, 原生特殊规则, 心法耦合表, 引擎接入 } from '../通用/类型'
import type { 等待来源, 心法说明, 宏状态, 心法运行接口 } from '../类型'

const 误差 = 0.000001

export interface 快速接口 extends 心法运行接口 {
  /** 按原循环的写法放一个技能（保留延迟、引导跳数等额外信息） */
  释放原动作: (编码: string) => Record<string, unknown>
  /** 原循环里的这个动作，此刻交给模拟器能不能放完（允许它自带的小延迟） */
  能放原动作: (编码: string) => boolean
  /** 原循环里带「延迟」的技能，还要主动等多少帧 */
  主动等待: (编码: string, 后面?: string[]) => number
  原生技能: (名称: string) => boolean
  /** 占 GCD 的技能，各在哪个 GCD 组 */
  占GCD: Map<string, string>
  /** 最近一个技能的实际释放时刻（含网络等待） */
  最近释放时刻: () => number
  /** 下一个会改变「能不能放 / 条件成不成立」的时刻 */
  下个变化: () => number
  有自身增益: (名称: string) => boolean
  /** 模拟器会自动放、不用手按的技能 */
  自动放: (名称: string) => boolean
}

// 模拟器的技能类带静态字段，每次开打前恢复到同一初始状态
const 初始基线 = new Map<string, () => void>()
export const 恢复初始基线 = (心法: string) => 初始基线.get(心法)?.()

/**
 * 给搜索用的宏接口：直接在一个原模拟器实例上往前推进，不保存历史。
 * 释放规则、时间轴、网络延迟都用原模拟器的；区别是不支持读条中打断，也不为「依赖后续技能」的动作重算前段，
 * 所以搜索结束后还要用原宏引擎完整复核一遍。
 */
export const 创建快速接口 =
  (记录状态: boolean) =>
  async (
    表: 心法耦合表,
    特殊: 原生特殊规则,
    参数: Record<string, unknown>,
    气血: number,
    环境: Record<string, number>,
  ): Promise<快速接口> => {
    await 初始化工作线程数据(表.名称)
    const 构造 = await 特殊.加载构造器()
    恢复初始基线(表.名称)
    const 模拟 = 构造({ ...参数, 测试循环: [] })
    if (!初始基线.has(表.名称)) 初始基线.set(表.名称, 创建原生快照(模拟, new Map()))

    const 接入: 引擎接入 = {
      模拟,
      体态允许: () => true,
      读取特殊资源: () => ({
        ...读取特殊资源(模拟.角色状态信息, 表),
        ...特殊.读取特殊资源?.(模拟),
      }),
    }
    const 表含DOT = {
      ...表,
      DOT: Object.keys(模拟.技能类实例集合).filter((名) => !!模拟.技能类实例集合[名].DOT运行数据),
    }
    const 说明: 心法说明 = 创建心法说明(模拟, 表含DOT, 获取当前数据().奇穴数据)
    说明.支持打断 = false
    for (const [字段, 配置] of Object.entries(说明.环境字段)) 环境[字段] = 配置.默认值
    const 读取 = 创建状态读取(接入, 表含DOT, 说明.技能, 气血, 环境, !记录状态)
    const 未学习 = new Set(
      Object.entries(说明.释放规则)
        .filter(([, 规则]) =>
          规则.some((条件) => 条件.类型 === '奇穴' && !模拟.奇穴.includes(条件.名称)),
        )
        .map(([名称]) => 名称),
    )
    const 技能表 = new Map(模拟.技能基础数据.map((项) => [项.技能名称, 项]))
    const 原延迟 = 模拟.网络延迟
    const 输入: string[] = []
    let 上个技能 = ''
    let 当前状态: 宏状态 = 读取(上个技能)
    let 上次结束 = 当前状态.时间
    let 上次调息: Record<string, number> = { ...模拟.GCD组 }
    let 同时毫秒 = -1
    let 同时次数 = 0
    let 限流至 = -Infinity
    const 缓存 = new Map<string, string | null>()

    const 推进 = (时间: number) => {
      模拟.待生效事件结算(时间)
      if (时间 > 模拟.当前时间) 模拟.增加时间(时间 - 模拟.当前时间)
    }

    const 实例列表 = Object.values(模拟.技能类实例集合) as 原技能实例[]
    const 读充能 = () => 实例列表.map((实例) => 实例.技能运行数据 && { ...实例.技能运行数据 })
    const 写充能 = (数据: ReturnType<typeof 读充能>) =>
      数据.forEach((项, 索引) => {
        if (项) 实例列表[索引].技能运行数据 = 项
      })
    let 上次充能 = 读充能()

    /** 网络延迟按「上个动作刚结束时」的调息和充能判断，所以临时把它们拨回去再查 */
    const 网络等待 = (编码: string, 索引: number) => {
      if (!原延迟) return 0
      const 现在 = 模拟.当前时间
      const 现调息 = 模拟.GCD组
      const 现充能 = 实例列表.map((实例) => 实例.技能运行数据)
      模拟.当前时间 = 上次结束
      模拟.GCD组 = { ...上次调息 }
      写充能(上次充能)
      try {
        return 读取宏网络计划(模拟, 编码, 索引)?.网络等待 ?? 0
      } finally {
        模拟.当前时间 = 现在
        模拟.GCD组 = 现调息
        写充能(现充能)
      }
    }

    /** 让原模拟器把一个技能完整放完；返回是否放得出 */
    const 执行 = (编码: string, 宏动作: boolean) => {
      const 索引 = 输入.length
      模拟.测试循环 = [...输入, 编码, '']
      if (宏动作) {
        const 时间 = 模拟.当前时间 + 网络等待(编码, 索引)
        if (时间 > 模拟.当前时间) 推进(时间)
      }
      // 网络等待在上面单独算过；试放时只问「此刻放不放得出」
      模拟.网络延迟 = 0
      try {
        模拟.模拟(索引)
      } finally {
        模拟.网络延迟 = 原延迟
      }
      // 占位的空技能会清掉异常标记，按有没有写入释放记录判断
      return 模拟.技能释放记录.length === 索引 + 1
    }

    const 编码动作 = (名称: string) =>
      生成实际技能序列([{ 技能名称: 名称, 额外信息: { 宏执行: 1 } }])[0]

    const 试放 = (名称: string) => {
      const 技能 = 技能表.get(名称)
      const 实例 = 模拟.技能类实例集合[名称] as 原技能实例 | undefined
      if (!技能 || !实例 || 未学习.has(名称) || 特殊.不可手放?.(模拟, 名称)) return false
      // 公共调息没转完的直接排除，省掉大半预检
      if (!实例.检查GCD && 模拟.技能释放前检查GCD统一方法(技能) > 误差) return false
      const 资格 = 预检原生释放(模拟, 输入, 名称, false, 特殊.预检浅恢复)
      if (资格 !== undefined) return 资格
      const 恢复 = 创建原生快照(模拟, new Map())
      try {
        return 执行(编码动作(名称), false) && 释放时刻() <= 当前状态.时间 + 误差
      } finally {
        恢复()
      }
    }

    const 释放时刻 = () => {
      const 记录 = 模拟.技能释放记录[模拟.技能释放记录.length - 1]
      return 记录.开始读条时间 ?? 记录.实际释放时间
    }

    const 实际动作 = (名称: string): string | null => {
      if (当前状态.时间 < 限流至) return null
      const 已有 = 缓存.get(名称)
      if (已有 !== undefined) return 已有
      const 结果 = (表.动作候选?.[名称] || [名称]).find(试放) ?? null
      缓存.set(名称, 结果)
      return 结果
    }

    const 刷新 = () => {
      当前状态 = 读取(上个技能)
      缓存.clear()
    }

    const 提交 = (名称: string, 编码: string, 宏动作: boolean) => {
      if (!执行(编码, 宏动作)) throw new Error('原模拟器拒绝在当前时刻释放：' + 名称)
      输入.push(编码)
      const 时间 = 释放时刻()
      const 毫秒 = Math.floor((时间 * 1000) / 当前状态.每秒帧)
      同时次数 = 毫秒 === 同时毫秒 ? 同时次数 + 1 : 1
      同时毫秒 = 毫秒
      限流至 = 同时次数 >= 5 ? 时间 + 当前状态.每秒帧 * 0.01 : -Infinity
      刷新()
      上次结束 = 当前状态.时间
      上次调息 = { ...模拟.GCD组 }
      上次充能 = 读充能()
    }

    return {
      说明,
      奇穴: 模拟.奇穴,
      原生技能: (名称) => !!技能表.get(名称) && !!模拟.技能类实例集合[名称],
      获取状态: () => 当前状态,
      可以释放技能: (名称) => 实际动作(名称) !== null,
      获取实际技能名称: (名称) => 实际动作(名称) ?? 名称,
      推进时间: (时间) => {
        推进(时间)
        模拟.本轮模拟开始前()
        模拟.本轮模拟结束后()
        刷新()
      },
      获取事件来源: () => {
        const 来源: 等待来源[] = []
        if (限流至 > 当前状态.时间) 来源.push({ 类型: '宏限流', 时间: 限流至 })
        for (const 项 of 模拟.待生效事件队列)
          if (项.事件时间 > 当前状态.时间) 来源.push({ 类型: '原生事件', 时间: 项.事件时间 })
        for (const 剩余 of Object.values(模拟.GCD组))
          if (剩余 > 0) 来源.push({ 类型: 'GCD', 时间: 正等待时刻(当前状态.时间, 剩余) })
        return 来源
      },
      下个事件时间: () => Infinity,
      下个变化: () => {
        const 现在 = 当前状态.时间
        let 时间 = Infinity
        const 加入 = (候选: number) => {
          if (候选 > 现在 + 误差 && 候选 < 时间) 时间 = 候选
        }
        加入(限流至)
        for (const 项 of 模拟.待生效事件队列) 加入(项.事件时间)
        for (const 剩余 of Object.values(模拟.GCD组)) if (剩余 > 0) 加入(正等待时刻(现在, 剩余))
        for (const 实例 of 实例列表)
          for (const 充能 of 实例.技能运行数据?.待充能时间点 || []) 加入(充能)
        for (const 列表 of [当前状态.自身增益, 当前状态.目标增益])
          for (const 项 of Object.values(列表)) if (项.剩余帧 > 0) 加入(现在 + 项.剩余帧 + 0.01)
        return 时间
      },
      释放技能: (名称) => {
        const 实际 = 实际动作(名称)
        if (!实际) throw new Error('原模拟器拒绝在当前时刻释放：' + 名称)
        const 决策时间 = 当前状态.时间
        const 起点 = 上次结束
        上个技能 = 名称
        提交(实际, 编码动作(实际), true)
        return { 宏执行: 1, 宏等待: Math.max(0, 决策时间 - 起点) }
      },
      最近释放时刻: 释放时刻,
      有自身增益: (名称) => !!模拟.当前自身buff列表?.[名称],
      自动放: (名称) => !!特殊.不可手放?.(模拟, 名称),
      能放原动作: (编码) => {
        const 恢复 = 创建原生快照(模拟, new Map())
        try {
          return 执行(编码, false)
        } finally {
          恢复()
        }
      },
      释放原动作: (编码) => {
        const 宏等待 = Math.max(0, 当前状态.时间 - 上次结束)
        const { 实际技能名称, 额外信息 } = 获取实际技能数据(编码) as {
          实际技能名称: string
          额外信息: Record<string, unknown> | null
        }
        // 等待（含贴左 / 中间 / 贴右）都算进宏等待了，这里不再重复
        const 其余 = { ...额外信息, 宏执行: 1 } as Record<string, unknown>
        delete 其余.延迟
        delete 其余.宏等待
        delete 其余.位置
        上个技能 = 实际技能名称
        提交(实际技能名称, 生成实际技能序列([{ 技能名称: 实际技能名称, 额外信息: 其余 }])[0], true)
        return { ...其余, 宏等待 }
      },
      占GCD: new Map(
        模拟.技能基础数据
          .filter((项) => 占公共GCD(项, 模拟.技能基础数据))
          .map((项) => [
            项.技能名称,
            (项 as { 检测GCD组?: string[] }).检测GCD组?.includes('公共')
              ? '公共'
              : 项.技能GCD组 || '公共',
          ]),
      ),
      主动等待: (编码, 后面 = []) => {
        const { 实际技能名称, 额外信息 } = 获取实际技能数据(编码) as {
          实际技能名称: string
          额外信息: Record<string, number | 'GCD'> | null
        }
        if (typeof 额外信息?.宏等待 === 'number') return 额外信息.宏等待
        // 选了贴左 / 中间 / 贴右的，和循环模拟里等一样久
        if (额外信息?.位置) {
          const 原循环 = 模拟.测试循环
          模拟.测试循环 = [编码, ...后面]
          try {
            const 等待 = 取位置等待(模拟, 0)
            if (等待 > 0) return 等待
          } finally {
            模拟.测试循环 = 原循环
          }
        }
        if (!额外信息?.延迟 && !特殊.教师等待GCD技能?.includes(实际技能名称)) return 0
        const 技能 = 技能表.get(实际技能名称) as 原技能数据
        const 实例 = 模拟.技能类实例集合[实际技能名称] as 原技能实例
        const 恢复 = 创建原生快照(模拟, new Map())
        try {
          模拟.测试循环 = [...输入, 编码, '']
          实例.统一初始化?.(额外信息 ?? undefined)
          实例.释放前初始化?.(额外信息 ?? undefined)
          return 模拟.检查GCD?.(技能, 实例, 输入.length) || 0
        } finally {
          恢复()
        }
      },
      结束读条: () => undefined,
      获取日志: () => [],
    }
  }
