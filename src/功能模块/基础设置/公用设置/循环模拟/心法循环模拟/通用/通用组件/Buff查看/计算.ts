import { 每秒郭氏帧 } from '@/数据/常量'
import { 技能额外信息分隔符 } from '../../通用函数'

export type 变动类型 = '获得' | '叠层' | '刷新' | '消耗'

export interface Buff变动 {
  名称: string
  对象: '自身' | '目标'
  类型: 变动类型
  图标?: string
  /** 释放后的层数（消耗时为剩下的层数） */
  层数: number
  最大层数?: number
  /** 一次添加持续多少秒；没有就是常驻 */
  持续秒?: number
  /** 释放这一刻还剩多少秒 */
  剩余秒?: number
}

export interface 查看结果 {
  变动: Buff变动[]
  /** 按循环里第几个技能算的（从 1 开始）；没有时是接在循环最后 */
  位置?: number
  /** 释放时间（秒） */
  释放秒: number
}

type Buff表 = Record<string, any>

const 技能名 = (文本: string) => 文本.split(技能额外信息分隔符)[0]

const 有效 = (buff: any, 时间: number) => {
  if (!buff || !((buff.当前层数 ?? 1) > 0)) return false
  if (buff.最大持续时间 && buff.刷新时间 !== undefined) {
    return buff.刷新时间 + buff.最大持续时间 >= 时间
  }
  return true
}

const 对比 = (前: Buff表, 后: Buff表, 对象: '自身' | '目标', 前时间: number, 后时间: number) => {
  const 结果: Buff变动[] = []
  const 秒 = (帧?: number) => (帧 ? Math.round((帧 / 每秒郭氏帧) * 100) / 100 : undefined)
  for (const [名称, 现在] of Object.entries(后 || {})) {
    if (!有效(现在, 后时间)) continue
    // 两次释放之间的事件（DOT 跳、延迟触发）也会改 Buff：只算在这个技能释放那一刻刷新的
    if (现在.刷新时间 !== undefined && 现在.刷新时间 !== 后时间) continue
    const 原来 = 前?.[名称]
    const 原来有效 = 有效(原来, 前时间) && 有效(原来, 后时间)
    const 层数 = 现在.当前层数 ?? 1
    let 类型: 变动类型 | undefined
    if (!原来有效) 类型 = '获得'
    else if (层数 > (原来.当前层数 ?? 1)) 类型 = '叠层'
    else if (层数 < (原来.当前层数 ?? 1)) 类型 = '消耗'
    else if (现在.刷新时间 !== 原来.刷新时间) 类型 = '刷新'
    if (!类型) continue
    结果.push({
      名称,
      对象,
      类型,
      图标: 现在.图标,
      层数,
      最大层数: 现在.最大层数,
      持续秒: 秒(现在.最大持续时间),
      剩余秒:
        现在.最大持续时间 && 现在.刷新时间 !== undefined
          ? 秒(现在.刷新时间 + 现在.最大持续时间 - 后时间)
          : undefined,
    })
  }
  // 释放前还在、按持续时间也该还在、释放后没了：多半是被这个技能消耗掉
  for (const [名称, 原来] of Object.entries(前 || {})) {
    if (!有效(原来, 前时间) || !有效(原来, 后时间)) continue
    if (有效(后?.[名称], 后时间)) continue
    结果.push({
      名称,
      对象,
      类型: '消耗',
      图标: 原来.图标,
      层数: 0,
      最大层数: 原来.最大层数,
    })
  }
  return 结果
}

const 顺序: Record<变动类型, number> = { 获得: 0, 叠层: 1, 刷新: 2, 消耗: 3 }

/**
 * 看某个技能放出来会给哪些 Buff：用当前循环里它第一次出现的位置，
 * 模拟「放之前」和「刚放完」两次，对比自身和目标的 Buff 列表。
 * 当前循环里没有这个技能时，接在循环最后放一次。
 */
export const 查看技能Buff = (
  模拟: (测试循环: string[]) => any,
  序列: string[],
  技能: string,
): 查看结果 => {
  const i = 序列.findIndex((文本) => 技能名(文本) === 技能)
  const 前序列 = i >= 0 ? 序列.slice(0, i) : 序列
  const 后序列 = i >= 0 ? 序列.slice(0, i + 1) : [...序列, 技能]

  const 后 = 模拟(后序列)
  if (后?.循环执行结果 !== '成功') {
    const 原因 = 后?.循环异常信息?.异常信息 || 后?.循环异常信息?.信息
    throw new Error(
      i >= 0
        ? `模拟到这个技能时出错${原因 ? '：' + 原因 : ''}`
        : `当前循环里没有这个技能，接在最后也放不出来${原因 ? '：' + 原因 : ''}`,
    )
  }
  const 前 = 前序列.length ? 模拟(前序列) : undefined
  const 前时间 = 前?.当前时间 ?? 0
  const 后时间 = 后.当前时间 ?? 0
  const 变动 = [
    ...对比(前?.当前自身buff列表, 后.当前自身buff列表, '自身', 前时间, 后时间),
    ...对比(前?.当前目标buff列表, 后.当前目标buff列表, '目标', 前时间, 后时间),
  ].sort((甲, 乙) => 顺序[甲.类型] - 顺序[乙.类型])
  return { 变动, 位置: i >= 0 ? i + 1 : undefined, 释放秒: 后时间 / 每秒郭氏帧 }
}
