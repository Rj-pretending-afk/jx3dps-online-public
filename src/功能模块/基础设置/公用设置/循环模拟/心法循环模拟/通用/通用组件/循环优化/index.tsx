import React, { useContext, useMemo, useState, useSyncExternalStore } from 'react'
import {
  Alert,
  Button,
  Checkbox,
  Drawer,
  InputNumber,
  Progress,
  Segmented,
  Space,
  Statistic,
  Tooltip,
  message,
} from 'antd'
import { 延迟设定, 每秒郭氏帧 } from '@/数据/常量'
import { 移除后台任务 } from '@/组件/后台计算/状态'
import { use心法数据 } from '@/心法模块/心法上下文'
import CycleSimulatorContext from '../../../../context'
import { 循环内容键 } from '../../../../use撤销循环'
import { 生成实际技能序列 } from '../../通用函数'
import { 可选位置, 技能位置列表 } from '../../通用函数/技能位置'
import type { 技能位置 } from '../../通用函数/技能位置'
import type { 循环基础技能数据类型 } from '../../通用框架/类型定义/技能'
import { 更好 } from './优化器'
import { 取线程数, 存线程数, 满核心 } from '@/工具函数/线程数'
import { 开始优化, 停止优化, 后台编号, 订阅优化, 读取优化, 设置存储 } from './优化任务'
import type { 优化设置 } from './优化任务'
import { use不推迟技能, use不推迟上限, 最大延迟上限秒 } from '../不推迟技能/存储'
import { 默认最大延迟秒 } from './推迟检测'
import type { 推迟记录 } from './推迟检测'
import { 计算差异 } from './搜索'
import type { 差异项 } from './搜索'
import type { 改动 } from './类型'
import styles from './index.module.less'

type 改动类型 = 改动['类型']
const 全部改动: 改动类型[] = ['交换', '移动', '插入', '删除', '替换', 'GCD位置']
const 改动说明: Record<改动类型, string> = {
  交换: '交换相邻（最多隔 2 个）的两个技能',
  移动: '把一个技能前后挪动几格',
  插入: '插入一个循环里已有的技能',
  删除: '删掉一个技能',
  替换: '把一个技能换成循环里已有的另一个技能',
  GCD位置: '不占公共 GCD 的技能在默认 / 贴左 / 中间 / 贴右之间换（循环里右键技能也能手动设）',
}
const 时间选项 = [
  { label: '15 秒', value: 15 },
  { label: '30 秒', value: 30 },
  { label: '1 分钟', value: 60 },
  { label: '2 分钟', value: 120 },
]

const 百分比 = (新: number, 旧: number) => (旧 > 0 ? ((新 - 旧) / 旧) * 100 : 0)

/** 只展示改动附近的片段，前后各留几个技能作为上下文 */
const 差异片段 = (差异: 差异项[], 上下文 = 2) => {
  const 显示: boolean[] = Array.from({ length: 差异.length }, () => false)
  差异.forEach((项, i) => {
    if (项.类型 === '同') return
    for (let k = Math.max(0, i - 上下文); k <= Math.min(差异.length - 1, i + 上下文); k++)
      显示[k] = true
  })
  const 片段: { 起始: number; 项: 差异项[] }[] = []
  let 原位置 = 0
  差异.forEach((项, i) => {
    if (显示[i]) {
      const 上一个 = 片段[片段.length - 1]
      if (上一个 && 显示[i - 1]) 上一个.项.push(项)
      else 片段.push({ 起始: 原位置 + 1, 项: [项] })
    }
    if (项.类型 !== '增') 原位置++
  })
  return 片段
}

interface 循环优化属性 {
  模拟信息: any
  onClose: () => void
}

export default function 循环优化({ 模拟信息, onClose }: 循环优化属性) {
  const 上下文 = useContext(CycleSimulatorContext)
  const { cycle, setCycle, 模拟DPS结果, 加速值, 网络延迟, 自定义延迟毫秒 } = 上下文
  const 心法 = use心法数据()

  const {
    运行中,
    进度,
    结果,
    错误,
    时间预算: 上次预算,
  } = useSyncExternalStore(订阅优化, () => 读取优化(心法.名称))
  const [设置, 设置设置] = useState(() => 设置存储.读取())
  // 正在算的时候显示这次用的时间
  const 时间预算 = 运行中 ? 上次预算 : 设置.时间预算
  const 更改 = (新: Partial<优化设置>) => {
    const 全 = { ...设置, ...新 }
    设置设置(全)
    try {
      设置存储.保存(全)
    } catch {
      // 存不下就只在这次打开时有效
    }
  }
  const [允许改动, 设置允许改动] = useState<改动类型[]>(全部改动)
  const [保持时长, 设置保持时长] = useState(true)
  const 当前战斗秒 = (模拟信息?.当前时间 || 0) / 每秒郭氏帧
  const [改时长, 设置改时长] = useState(false)
  const [目标秒, 设置目标秒] = useState<number>(() => Math.round(当前战斗秒) || 300)
  const { 列表: 不推迟全部, 切换: 切换不推迟 } = use不推迟技能(心法.名称)
  const { 取: 取最大延迟, 设: 设最大延迟 } = use不推迟上限(心法.名称)
  const [遵守不推迟, 设置遵守不推迟] = useState(true)
  const [保留手设位置, 设置保留手设位置] = useState(true)
  // 词表：循环里出现过的每种「技能 + 额外信息」，序列用它的下标表示
  const { 词表, 词条目, 初始序列, 原词数, 位置变体, 手设位置词 } = useMemo(() => {
    const 文本列表 = 生成实际技能序列(cycle || [])
    const 下标 = new Map<string, number>()
    const 词表: string[] = []
    const 词条目: 循环基础技能数据类型[] = []
    const 初始序列 = 文本列表.map((文本, i) => {
      let 词 = 下标.get(文本)
      if (词 === undefined) {
        词 = 词表.length
        下标.set(文本, 词)
        词表.push(文本)
        词条目.push(cycle[i])
      }
      return 词
    })
    // 不占公共 GCD 的技能：再加上它在其他 GCD 内位置的版本（不出现在初始序列里，只给「GCD位置」改动用）
    const 基础数据 = 模拟信息?.技能基础数据 as
      | { 技能名称: string; 技能GCD组?: string }[]
      | undefined
    const 位置变体 = new Map<number, number[]>()
    const 手设位置词 = new Set<number>()
    const 原词数 = 词表.length
    const 分组 = new Map<string, number[]>()
    for (let 词 = 0; 词 < 原词数; 词++) {
      const 条目 = 词条目[词]
      const 基础 = 基础数据?.find((项) => 项.技能名称 === 条目?.技能名称)
      if (
        !可选位置(
          {
            技能名称: 条目?.技能名称,
            技能GCD组: 基础?.技能GCD组 ?? (条目 as any)?.技能GCD组,
            检测GCD组: (基础 as any)?.检测GCD组 ?? (条目 as any)?.检测GCD组,
          },
          基础数据 as any,
        )
      )
        continue
      const { 位置: 原位置, 延迟: _延迟, ...其他 } = (条目?.额外信息 || {}) as Record<string, any>
      if (原位置) 手设位置词.add(词)
      const 组键 = `${条目.技能名称}|${JSON.stringify(其他)}`
      const 组 = 分组.get(组键) || []
      // 默认 + 三种位置，各一个词（已有的直接复用）
      for (const 位置 of [undefined, ...技能位置列表] as (技能位置 | undefined)[]) {
        const 额外信息 = { ...其他, ...(位置 ? { 位置 } : {}) }
        const 新条目 = {
          ...条目,
          额外信息: Object.keys(额外信息).length ? 额外信息 : undefined,
        } as 循环基础技能数据类型
        if (!新条目.额外信息) delete 新条目.额外信息
        const 文本 = 生成实际技能序列([新条目])[0]
        let 新词 = 下标.get(文本)
        if (新词 === undefined) {
          新词 = 词表.length
          下标.set(文本, 新词)
          词表.push(文本)
          词条目.push(新条目)
        }
        if (!组.includes(新词)) 组.push(新词)
      }
      分组.set(组键, 组)
    }
    for (const 组 of 分组.values())
      for (const 词 of 组)
        位置变体.set(
          词,
          组.filter((别) => 别 !== 词),
        )
    return { 词表, 词条目, 初始序列, 原词数, 位置变体, 手设位置词 }
  }, [cycle, 模拟信息?.技能基础数据])

  // 只有出现在当前循环里的不推迟技能才有意义
  const 循环技能名 = useMemo(() => new Set(词条目.map((项) => 项?.技能名称)), [词条目])
  const 生效不推迟 = useMemo(
    () => 不推迟全部.filter((名) => 循环技能名.has(名)),
    [不推迟全部, 循环技能名],
  )
  const 技能图标 = (名: string) =>
    词条目.find((项) => 项?.技能名称 === 名)?.图标 ||
    模拟信息?.技能基础数据?.find((项) => 项?.技能名称 === 名)?.图标

  const 延迟显示 =
    自定义延迟毫秒 !== undefined
      ? `${自定义延迟毫秒} ms`
      : 延迟设定.find((项) => 项.value === 网络延迟)?.label || String(网络延迟)

  const 可运行 = !!模拟信息?.模拟参数 && 初始序列.length >= 2 && 模拟信息?.循环执行结果 !== '异常'

  const 开始 = () => {
    if (运行中 || !可运行) return
    // 模拟参数取自当前这次模拟，只替换技能序列
    const { 测试循环: _忽略, ...基础参数 } = 模拟信息.模拟参数
    const 可编辑 = new Set(
      词条目.map((项, i) => (项?.技能名称 === '换行' ? -1 : i)).filter((i) => i >= 0),
    )
    // 手动设过位置的那几处不让优化器改位置（其他改动照常）
    const 用到的变体 = new Map<number, number[]>(
      [...位置变体].filter(([词]) => !(保留手设位置 && 手设位置词.has(词))),
    )
    void 开始优化({
      评分: {
        奇穴数据: 上下文.奇穴信息,
        秘籍信息: 上下文.秘籍信息,
        增益启用: 上下文.增益启用,
      },
      优化: {
        心法: 心法.名称,
        基础参数: structuredClone(基础参数),
        词表,
        初始序列,
        邻域: {
          可编辑,
          // 插入 / 替换只用循环里原有的技能，位置交给「GCD位置」改动
          可插入: [...可编辑].filter((词) => 词 < 原词数),
          位置变体: 用到的变体,
          允许: Object.fromEntries(全部改动.map((类型) => [类型, 允许改动.includes(类型)])) as any,
          最远移动: 6,
        },
        不推迟: 遵守不推迟 ? 生效不推迟 : undefined,
        不推迟上限: 遵守不推迟
          ? Object.fromEntries(生效不推迟.map((名) => [名, 取最大延迟(名)]))
          : undefined,
        线程数: 取线程数(设置.线程数),
        最多缩短秒: 保持时长 ? 1 : undefined,
        目标秒: 改时长 && 目标秒 > 0 ? 目标秒 : undefined,
      },
      时间预算,
      起始键: 循环内容键(cycle),
      词条目,
    })
  }

  const 差异 = useMemo(() => (结果 ? 计算差异(结果.基准.序列, 结果.最佳.序列) : []), [结果])
  const 片段 = useMemo(() => 差异片段(差异), [差异])
  const 有提升 = !!结果 && 更好(结果.最佳, 结果.基准)
  // 改过战斗时长的，即使没找到更高的，也可以把调整后的循环放回去
  const 可应用 = 有提升 || !!结果?.时长调整
  const 检查了推迟 = !!结果?.检查推迟
  const 循环已变化 = !!结果 && 结果.起始键 !== 循环内容键(cycle)
  const 基准偏差 =
    结果 && 模拟DPS结果?.秒伤 && !循环已变化 && !结果.时长调整
      ? Math.abs(百分比(结果.基准.秒伤, 模拟DPS结果.秒伤))
      : 0

  const 应用 = () => {
    if (!结果 || !可应用) return
    // 词条目保存的是原循环里的技能对象（含额外信息），直接拼回去
    setCycle(结果.最佳.序列.map((词) => 结果.词条目[词]))
    message.success(
      `已应用优化结果：秒伤 ${结果.基准.秒伤} → ${结果.最佳.秒伤}${
        检查了推迟 ? `，推迟 ${结果.基准.推迟次数} → ${结果.最佳.推迟次数} 次` : ''
      }，可按 Ctrl+Z 撤销`,
    )
    移除后台任务(后台编号(心法.名称))
    onClose()
  }

  const 显示词 = (词: number) => {
    const 条目 = 结果?.词条目[词]
    const 额外 = 条目?.额外信息 ? JSON.stringify(条目.额外信息) : ''
    return (
      <Tooltip title={额外 ? `${条目?.技能名称} ${额外}` : undefined}>
        <span>
          {条目?.图标 ? <img className={styles.图标} src={条目.图标} alt='' /> : null}
          {条目?.技能名称}
          {(条目?.额外信息 as any)?.位置 ? `·${(条目?.额外信息 as any).位置}` : ''}
          {额外 && !(条目?.额外信息 as any)?.位置 ? '*' : ''}
        </span>
      </Tooltip>
    )
  }

  const 时间进度 = 进度 ? Math.min(100, (进度.用时毫秒 / (上次预算 * 1000)) * 100) : 0

  return (
    <Drawer
      title='循环优化'
      open
      width='min(760px, 100vw)'
      maskClosable={!运行中}
      onClose={onClose}
      extra={
        <Button size='small' onClick={onClose}>
          缩小
        </Button>
      }
    >
      <div className={styles.容器}>
        <Alert
          type='info'
          showIcon
          message='在当前循环附近随机做小改动（交换、移动、插入、删除、替换），用模拟器算出秒伤，保留最好的几条继续改。'
          description={`使用当前加速值 ${加速值}、延迟 ${延迟显示}、奇穴秘籍和增益。模拟失败（技能放不出、循环异常）的改动会被丢弃。缩小后计算照常进行，由悬浮窗显示进度。结果是近似最优，时间越长通常越好；每次运行的随机路线不同。`}
        />
        <div className={styles.设置}>
          <div className={styles.设置项}>
            <span className={styles.标签}>搜索时间</span>
            <Segmented
              size='small'
              options={时间选项}
              value={时间预算}
              disabled={运行中}
              onChange={(值) => 更改({ 时间预算: Number(值) })}
            />
          </div>
          <div className={styles.设置项}>
            <Tooltip
              title={`这台电脑一共 ${满核心} 个线程，默认全用上。边算边玩游戏觉得卡的话可以调小`}
            >
              <span className={styles.标签}>并行线程</span>
            </Tooltip>
            <InputNumber
              size='small'
              min={1}
              max={满核心}
              precision={0}
              value={取线程数(设置.线程数)}
              disabled={运行中}
              onChange={(值) => 值 && 更改({ 线程数: 存线程数(值) })}
            />
          </div>
          <div className={styles.设置项}>
            <span className={styles.标签}>允许的改动</span>
            <Checkbox.Group
              disabled={运行中}
              value={允许改动}
              onChange={(值) => 设置允许改动(值 as 改动类型[])}
              options={全部改动.map((类型) => ({
                value: 类型,
                label: <Tooltip title={改动说明[类型]}>{类型}</Tooltip>,
              }))}
            />
          </div>
          {位置变体.size ? (
            <div className={styles.设置项}>
              <Tooltip title='你在循环里右键设过「GCD 内位置」的那几处，优化时不改它们的位置（还是可以被挪动）。不勾的话也会试别的位置，改了会在下面的改动里列出来。'>
                <Checkbox
                  checked={保留手设位置}
                  disabled={运行中 || !允许改动.includes('GCD位置')}
                  onChange={(e) => 设置保留手设位置(e.target.checked)}
                >
                  保留我手动设的 GCD 内位置
                  {手设位置词.size ? `（${手设位置词.size} 种）` : ''}
                </Checkbox>
              </Tooltip>
            </div>
          ) : null}
          <div className={styles.设置项}>
            <Tooltip title='设一个战斗时长：比当前循环短就从那个时间截断；比当前循环长就把后面的循环段（不含起手）一遍遍接上补够，会试几个不同的起点，挑秒伤最高的，再在这个长度上优化。'>
              <Checkbox
                checked={改时长}
                disabled={运行中}
                onChange={(e) => 设置改时长(e.target.checked)}
              >
                战斗时长改成
              </Checkbox>
            </Tooltip>
            <InputNumber
              size='small'
              min={10}
              max={1800}
              step={30}
              value={目标秒}
              disabled={运行中 || !改时长}
              onChange={(值) => 值 && 设置目标秒(Number(值))}
              addonAfter='秒'
              style={{ width: 120 }}
            />
            <span className={styles.说明}>当前循环 {当前战斗秒.toFixed(1)} 秒</span>
          </div>
          <div className={styles.设置项}>
            <Tooltip title='删技能会让战斗变短，秒伤看起来更高但打的总量变少。勾选后，比原循环短 1 秒以上的结果不算数。'>
              <Checkbox
                checked={保持时长}
                disabled={运行中}
                onChange={(e) => 设置保持时长(e.target.checked)}
              >
                战斗时长不缩短（容差 1 秒）
              </Checkbox>
            </Tooltip>
          </div>
          <div className={styles.设置项}>
            <Tooltip
              title={`在模拟器头部点「不推迟」再点下方技能按钮来标记。每个技能后面的秒数是它最多能晚放多久（默认 ${默认最大延迟秒} 秒）：技能已经能放、却先放了别的，晚放超过这个秒数就算一次超限。勾选后，优化结果的超限次数不会比当前循环多；当前循环本来就超限的地方会在结果里列出来。充能技能有一层就算能放。检查要多做模拟，搜索会慢一些。`}
            >
              <Checkbox
                checked={遵守不推迟}
                disabled={运行中 || !生效不推迟.length}
                onChange={(e) => 设置遵守不推迟(e.target.checked)}
              >
                不推迟的技能
              </Checkbox>
            </Tooltip>
            {生效不推迟.length ? (
              生效不推迟.map((名) => (
                <span key={名} className={styles.不推迟标签}>
                  {技能图标(名) ? <img className={styles.图标} src={技能图标(名)} alt='' /> : null}
                  {名}
                  <Tooltip title='最多晚放几秒（技能能放之后）'>
                    <InputNumber
                      className={styles.延迟输入}
                      size='small'
                      min={0}
                      max={最大延迟上限秒}
                      step={0.25}
                      precision={2}
                      value={取最大延迟(名)}
                      disabled={运行中}
                      onChange={(值) => 设最大延迟(名, typeof 值 === 'number' ? 值 : null)}
                    />
                  </Tooltip>
                  秒
                  <Tooltip title='取消不推迟'>
                    <span
                      className={styles.取消}
                      role='button'
                      tabIndex={0}
                      onClick={() => !运行中 && 切换不推迟(名)}
                      onKeyDown={(e) => e.key === 'Enter' && !运行中 && 切换不推迟(名)}
                    >
                      ×
                    </span>
                  </Tooltip>
                </span>
              ))
            ) : (
              <span className={styles.说明}>
                还没有标记（在模拟器头部点「不推迟」，再点下方技能按钮）
              </span>
            )}
          </div>
        </div>
        <Space>
          {运行中 ? (
            <Button danger onClick={() => 停止优化(心法.名称)}>
              停止
            </Button>
          ) : (
            <Tooltip title={可运行 ? undefined : '需要至少 2 个技能且当前循环能正常模拟'}>
              <Button type='primary' onClick={开始} disabled={!可运行 || !允许改动.length}>
                {结果 ? '重新优化' : '开始优化'}
              </Button>
            </Tooltip>
          )}
          <span className={styles.说明}>
            当前循环 {初始序列.length} 个技能，{词表.length} 种
          </span>
        </Space>

        {(运行中 || 进度) && (
          <div className={styles.进度}>
            <Progress
              percent={Math.round(时间进度)}
              status={运行中 ? 'active' : 'normal'}
              showInfo={false}
            />
            {进度 ? (
              <div className={styles.说明}>
                已模拟 {进度.已评估} 条（有效 {进度.有效}）· {进度.速度.toFixed(1)} 条/秒 · 单次模拟{' '}
                {进度.平均模拟毫秒.toFixed(0)} ms · 最佳 {进度.最佳秒伤}
                {进度.最佳秒伤 > 进度.基准秒伤
                  ? `（+${进度.最佳秒伤 - 进度.基准秒伤}，+${百分比(进度.最佳秒伤, 进度.基准秒伤).toFixed(2)}%）`
                  : ''}
              </div>
            ) : (
              <div className={styles.说明}>正在启动模拟线程…</div>
            )}
          </div>
        )}

        {错误 && <Alert type='error' showIcon message={错误} />}

        {结果 && (
          <div className={styles.结果}>
            {基准偏差 > 0.1 && (
              <Alert
                type='warning'
                showIcon
                message={`优化器算出的当前循环秒伤（${结果.基准.秒伤}）与面板（${模拟DPS结果.秒伤}）相差 ${基准偏差.toFixed(2)}%，该心法可能有额外的模拟步骤，结果仅供参考。`}
              />
            )}
            {循环已变化 && (
              <Alert
                type='warning'
                showIcon
                message='模拟器里现在的循环和优化时的不同，应用会覆盖它（仍可撤销）。'
              />
            )}
            {结果.时长调整 ? (
              <Alert
                type='info'
                showIcon
                message={
                  结果.时长调整.方式 === '截断'
                    ? `按设定的战斗时长，把当前循环（${结果.时长调整.原秒.toFixed(1)} 秒、${结果.时长调整.原技能数} 个技能）截到 ${结果.时长调整.新秒.toFixed(1)} 秒（${结果.时长调整.新技能数} 个技能）再优化。下面的「当前秒伤」是截断后的。`
                    : `按设定的战斗时长，把当前循环（${结果.时长调整.原秒.toFixed(1)} 秒、${结果.时长调整.原技能数} 个技能）从第 ${结果.时长调整.重复起点} 个技能起的那段一遍遍接上，补到 ${结果.时长调整.新秒.toFixed(1)} 秒（${结果.时长调整.新技能数} 个技能）再优化。下面的「当前秒伤」是补长后的。`
                }
              />
            ) : null}
            <Space size='large' wrap>
              <Statistic
                title={结果.时长调整 ? '调整时长后秒伤' : '当前秒伤'}
                value={结果.基准.秒伤}
              />
              <Statistic
                title='优化后秒伤'
                value={结果.最佳.秒伤}
                valueStyle={有提升 ? { color: '#389e0d' } : undefined}
                suffix={
                  有提升 ? (
                    <span className={styles.增益}>
                      +{结果.最佳.秒伤 - 结果.基准.秒伤}（+
                      {百分比(结果.最佳.秒伤, 结果.基准.秒伤).toFixed(2)}%）
                    </span>
                  ) : null
                }
              />
              {检查了推迟 ? (
                <Statistic
                  title='不推迟技能晚放超限'
                  value={`${结果.基准.推迟次数} → ${结果.最佳.推迟次数} 次`}
                  valueStyle={结果.最佳.推迟次数 > 0 ? { color: '#d46b08' } : { color: '#389e0d' }}
                />
              ) : null}
              <Statistic
                title='战斗时间'
                value={`${结果.基准.战斗时间.toFixed(2)} → ${结果.最佳.战斗时间.toFixed(2)} 秒`}
              />
            </Space>
            <div className={styles.说明}>
              {结果.已取消 ? '提前停止，' : ''}共模拟 {结果.已评估} 条（有效 {结果.有效}），用时{' '}
              {(结果.用时毫秒 / 1000).toFixed(1)} 秒，{结果.速度.toFixed(1)} 条/秒，最佳结果刷新{' '}
              {结果.提升次数} 次。
            </div>
            {检查了推迟 && 结果.最佳.推迟记录?.length ? (
              <推迟明细
                标题={
                  有提升
                    ? '优化结果里仍然超限的地方（当前循环本来就有，优化没有增加；可以手动拖到前面）'
                    : '当前循环里超限的地方（可以手动拖到前面）'
                }
                记录={结果.最佳.推迟记录}
              />
            ) : null}
            {可应用 ? (
              <>
                {!有提升 ? (
                  <Alert
                    type='info'
                    showIcon
                    message='在这个时长上没有找到秒伤更高的改法，可以直接应用调整时长后的循环。'
                  />
                ) : null}
                {有提升 ? (
                  <>
                    <div className={styles.标题}>
                      改动（删 {差异.filter((项) => 项.类型 === '删').length} / 增{' '}
                      {差异.filter((项) => 项.类型 === '增').length}）
                    </div>
                    <div className={styles.差异}>
                      {片段.map((段, i) => (
                        <div key={i} className={styles.片段}>
                          <span className={styles.位置}>第 {段.起始} 个起</span>
                          {段.项.map((项, k) => (
                            <span
                              key={k}
                              className={
                                项.类型 === '增'
                                  ? styles.增
                                  : 项.类型 === '删'
                                    ? styles.删
                                    : styles.同
                              }
                            >
                              {项.类型 === '增' ? '+' : 项.类型 === '删' ? '−' : ''}
                              {显示词(项.词)}
                            </span>
                          ))}
                        </div>
                      ))}
                    </div>
                  </>
                ) : null}
                <Space>
                  <Button type='primary' onClick={应用}>
                    应用到循环
                  </Button>
                  <span className={styles.说明}>应用后可 Ctrl+Z 撤销，循环历史会自动记录</span>
                </Space>
              </>
            ) : (
              <Alert
                type='info'
                showIcon
                message={
                  检查了推迟
                    ? '这次没有找到不增加推迟、秒伤又更高的循环，可以延长搜索时间或放开更多改动类型再试。'
                    : '这次没有找到秒伤更高的循环，可以延长搜索时间或放开更多改动类型再试。'
                }
              />
            )}
          </div>
        )}
      </div>
    </Drawer>
  )
}

function 推迟明细({ 标题, 记录 }: { 标题: string; 记录: 推迟记录[] }) {
  return (
    <div>
      <div className={styles.标题}>{标题}</div>
      <ul className={styles.推迟列表}>
        {记录.slice(0, 8).map((项, i) => (
          <li key={i}>
            第 {项.位置} 个 {项.技能}：晚放了 {项.提前秒.toFixed(2)} 秒（最多{' '}
            {项.允许秒 ?? 默认最大延迟秒} 秒），那时放的是 {项.让位技能}
          </li>
        ))}
        {记录.length > 8 ? <li>……共 {记录.length} 处</li> : null}
      </ul>
    </div>
  )
}
