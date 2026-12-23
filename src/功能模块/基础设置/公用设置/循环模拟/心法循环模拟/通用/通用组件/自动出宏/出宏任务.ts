import { 更新后台任务 } from '@/组件/后台计算/状态'
import { 运行方案 } from '../../宏解释/方案/运行方案'
import type { 任务状态, 方案任务 } from '../../宏解释/方案/运行方案'
import type { 方案类型, 方案请求 } from '../../宏解释/方案/类型'
import { 创建记录存储, 记录上限 } from './存储'
import type { 出宏档案 } from './存储'

/** 计算放在页面组件外面：收起面板、关掉模拟器、去别的页面都不会停 */
export interface 出宏运行 {
  键: string
  限时秒: number
  各: Partial<Record<方案类型, { 主?: 任务状态; 对照?: 任务状态 }>>
}

interface 出宏状态 {
  运行?: 出宏运行
  错误: string
}

const 空状态: 出宏状态 = { 错误: '' }
const 状态表 = new Map<string, 出宏状态>()
const 控制表 = new Map<string, AbortController>()
const 听众 = new Set<() => void>()
const 存储表 = new Map<string, ReturnType<typeof 创建记录存储>>()

export const 后台编号 = (心法: string) => '出宏:' + 心法
export const 取记录存储 = (心法: string) => {
  if (!存储表.has(心法)) 存储表.set(心法, 创建记录存储(心法))
  return 存储表.get(心法)!
}

const 改状态 = (心法: string, 新: 出宏状态) => {
  状态表.set(心法, 新)
  for (const 项 of 听众) 项()
}
export const 订阅出宏 = (通知: () => void) => {
  听众.add(通知)
  return () => {
    听众.delete(通知)
  }
}
export const 读取出宏 = (心法: string) => 状态表.get(心法) ?? 空状态
export const 停止出宏 = (心法: string) => 控制表.get(心法)?.abort()

export const 时长文字 = (秒: number) => {
  const 整 = Math.round(秒)
  if (整 < 60) return `${整} 秒`
  const 分 = Math.floor(整 / 60)
  return 分 < 60 ? `${分} 分 ${整 % 60} 秒` : `${Math.floor(分 / 60)} 小时 ${分 % 60} 分`
}

/** 存档案；浏览器放不下时从最旧的开始丢 */
const 保存档案 = (心法: string, 档案: 出宏档案) => {
  const 存储 = 取记录存储(心法)
  let 列表 = [档案, ...存储.读取().filter((项) => 项.键 !== 档案.键)].slice(0, 记录上限)
  for (;;) {
    try {
      存储.保存(列表)
      return true
    } catch {
      if (列表.length <= 1) return false
      列表 = 列表.slice(0, -1)
    }
  }
}

interface 开始选项 {
  请求: Omit<方案请求, '类型' | '种子' | '起点' | '预算毫秒'>
  /** 循环、设置这些信息；以前算过同一份时会接着算 */
  档案: Omit<出宏档案, '各' | '更新时间'>
  类型列: 方案类型[]
  /** 0 = 不限时，算到没有提升 */
  限时秒: number
  线程数: number
}

export const 开始出宏 = async ({ 请求, 档案: 信息, 类型列, 限时秒, 线程数 }: 开始选项) => {
  const { 心法 } = 请求
  if (读取出宏(心法).运行) return
  const 控制 = new AbortController()
  控制表.set(心法, 控制)
  const 旧 = 取记录存储(心法)
    .读取()
    .find((项) => 项.键 === 信息.键)
  let 档案: 出宏档案 = { ...信息, 更新时间: Date.now(), 各: 旧?.各 ?? {} }
  const 出橙武 = !!请求.辅助宏?.some((项) => 项.方式 === '橙武')
  const 任务列: 方案任务[] = 类型列.flatMap((类型) =>
    (出橙武 ? [false, true] : [false]).map((对照) => ({
      类型,
      对照,
      记录: 档案.各[类型]?.[对照 ? '对照' : '主'],
    })),
  )
  let 运行: 出宏运行 = { 键: 信息.键, 限时秒, 各: {} }
  let 存失败 = false
  const 开始时刻 = performance.now()

  const 报后台 = (状态: '计算中' | '完成' | '已停止' | '失败') => {
    const 态列 = Object.values(运行.各)
      .flatMap((项) => [项?.主, 项?.对照])
      .filter((项) => !!项)
    const 好 = 态列
      .map((项) => 项?.记录.最好)
      .filter((项) => 项?.成立)
      .sort((左, 右) => 右!.秒伤 - 左!.秒伤)[0]
    const 眼下 = Math.max(0, ...态列.map((项) => 项?.眼下秒伤 ?? 0))
    const 在算 = 态列.filter((项) => 项?.计算中).length
    const 差 = 好 ? (好.秒伤 / 好.基准秒伤 - 1) * 100 : 0
    更新后台任务({
      id: 后台编号(心法),
      心法,
      名称: '出宏',
      状态,
      比例: 限时秒
        ? 态列.reduce((和, 项) => 和 + (项?.计算中 ? Math.min(1, 项.本次秒 / 限时秒) : 1), 0) /
          Math.max(1, 态列.length)
        : undefined,
      说明: [
        好
          ? `最好：${好.类型}宏 ${好.秒伤}（${差 >= 0 ? '+' : ''}${差.toFixed(2)}%）`
          : 眼下
            ? `眼下最好 ${眼下}，还没复核`
            : '还没有算出能用的宏',
        状态 === '计算中'
          ? `已算 ${时长文字((performance.now() - 开始时刻) / 1000)}，还有 ${在算} 组在算`
          : '',
      ]
        .filter(Boolean)
        .join(' · '),
      停止: () => 控制.abort(),
    })
  }

  改状态(心法, { 运行, 错误: '' })
  try {
    await 运行方案({
      请求,
      任务列,
      参考: Object.entries(档案.各)
        .filter(([类型]) => !类型列.includes(类型 as 方案类型))
        .flatMap(([, 各]) =>
          [false, true].flatMap((对照) => {
            const 结果 = 各?.[对照 ? '对照' : '主']?.最好
            return 结果 ? [{ 对照, 结果 }] : []
          }),
        ),
      限时毫秒: 限时秒 ? 限时秒 * 1000 : undefined,
      线程数,
      signal: 控制.signal,
      更新: (序, 态) => {
        const { 类型, 对照 } = 任务列[序]
        const 位 = 对照 ? '对照' : '主'
        const 旧态 = 运行.各[类型]?.[位]
        运行 = { ...运行, 各: { ...运行.各, [类型]: { ...运行.各[类型], [位]: 态 } } }
        // 每算完一轮、每种宏停下时存一次，中途关网页也只丢正在算的这一轮
        if (
          (态.记录.轮次 || 态.记录.最好) &&
          (态.记录.最好 !== 旧态?.记录.最好 ||
            态.记录.轮次 !== (旧态?.记录.轮次 ?? 0) ||
            态.记录.结束 !== 旧态?.记录.结束)
        ) {
          档案 = {
            ...档案,
            更新时间: Date.now(),
            各: { ...档案.各, [类型]: { ...档案.各[类型], [位]: 态.记录 } },
          }
          存失败 = !保存档案(心法, 档案)
        }
        改状态(心法, { 运行, 错误: 存失败 ? '浏览器存不下计算记录，刷新后会丢失。' : '' })
        报后台('计算中')
      },
    })
    报后台(控制.signal.aborted ? '已停止' : '完成')
    改状态(心法, { 错误: 读取出宏(心法).错误 })
  } catch (异常) {
    控制.abort()
    报后台('失败')
    改状态(心法, { 错误: 异常 instanceof Error ? 异常.message : '生成失败' })
  }
}
