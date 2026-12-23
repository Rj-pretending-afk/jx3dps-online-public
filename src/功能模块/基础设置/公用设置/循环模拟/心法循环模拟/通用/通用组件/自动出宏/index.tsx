import React, { useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  Button,
  Checkbox,
  Drawer,
  Progress,
  Segmented,
  Space,
  Tag,
  Tooltip,
  message,
} from 'antd'
import { useStore } from 'react-redux'
import type { RootState } from '@/store'
import { use心法数据 } from '@/心法模块/心法上下文'
import CycleSimulatorContext from '../../../../context'
import { 循环内容键 } from '../../../../use撤销循环'
import { 生成实际技能序列 } from '../../通用函数'
import { 创建宏存储 } from '../../宏解释/工具/配置存储'
import { 运行方案 } from '../../宏解释/方案/运行方案'
import type { 方案进展 } from '../../宏解释/方案/运行方案'
import { 循环技能名 } from '../../宏解释/方案/分工'
import { 宏字数上限 } from '../../宏解释/方案/类型'
import type { 插入说明, 方案类型, 方案结果 } from '../../宏解释/方案/类型'
import { 创建出宏存储 } from './存储'
import type { 出宏设置 } from './存储'
import 分工设置, { 取有效辅助宏 } from './分工设置'
import styles from './index.module.less'

const 类型表: { 类型: 方案类型; 名称: string; 说明: string }[] = [
  { 类型: '一键', 名称: '1 键宏', 说明: '全程只按一个宏' },
  { 类型: '二键', 名称: '2 键宏', 说明: '两个宏，按下面的次序切换' },
  {
    类型: '伪一键',
    名称: '伪一键宏',
    说明: '两个体态的动作条，在同一个格子各放一个宏，游戏随体态自动切换，手上仍只按一个键',
  },
  { 类型: '多段', 名称: '多段宏', 说明: '3～6 个宏，按下面的次序切换' },
]
const 时间选项 = [
  { label: '1 分钟', value: 60 },
  { label: '2 分钟', value: 120 },
  { label: '5 分钟', value: 300 },
]
const 线程数 = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1))
const 圈号 = ['①', '②', '③', '④', '⑤', '⑥']

const 复制 = async (文本: string) => {
  try {
    await navigator.clipboard.writeText(文本)
    message.success('已复制')
  } catch {
    message.error('复制失败，请手动选中文字复制')
  }
}

const 变化文字 = (结果: 方案结果) => {
  const 差 = 结果.秒伤 - 结果.基准秒伤
  const 比 = (差 / 结果.基准秒伤) * 100
  if (Math.abs(比) < 0.005) return { 文字: 'DPS 没有变化', 色: '#389e0d' }
  return 差 < 0
    ? { 文字: `降低 ${-差} DPS（-${(-比).toFixed(2)}%）`, 色: 比 < -5 ? '#cf1322' : '#d46b08' }
    : { 文字: `提高 ${差} DPS（+${比.toFixed(2)}%）`, 色: '#389e0d' }
}

function 宏文本({ 标题, 文本 }: { 标题: string; 文本: string }) {
  return (
    <div className={styles.宏}>
      <div className={styles.宏头}>
        <span className={styles.宏名}>{标题}</span>
        <span className={styles.说明}>
          {文本.length}/{宏字数上限} 字
        </span>
        <Button size='small' onClick={() => 复制(文本)}>
          复制
        </Button>
      </div>
      <pre className={styles.文本}>{文本}</pre>
    </div>
  )
}

const 时刻 = (秒: number) => {
  const 整 = Math.max(0, Math.floor(秒))
  return `${Math.floor(整 / 60)}:${String(整 % 60).padStart(2, '0')}`
}

function 用法列表({ 用法 }: { 用法: 插入说明[] }) {
  return (
    <div className={styles.次序}>
      {用法.map((项, i) => (
        <Tooltip key={i} title={项.技能.join(' → ')}>
          <Tag>
            {时刻(项.时间)}
            {项.技能.length > 1 ? ` ×${项.技能.length}` : ''}
          </Tag>
        </Tooltip>
      ))}
    </div>
  )
}

const 次数文字 = ({ 次数, 应放 }: { 次数: number; 应放: number }) =>
  次数 < 应放 ? `放出 ${次数}/${应放} 次，其余没赶上` : `${次数} 次`

interface 自动出宏属性 {
  open: boolean
  模拟信息: any
  onClose: () => void
}

export default function 自动出宏({ open, 模拟信息, onClose }: 自动出宏属性) {
  const 上下文 = useContext(CycleSimulatorContext)
  const { cycle } = 上下文
  const 心法 = use心法数据()
  const store = useStore<RootState>()
  const 宏存储 = useMemo(() => 创建宏存储(心法.名称), [心法.名称])

  const 出宏存储 = useMemo(() => 创建出宏存储(心法.名称), [心法.名称])
  const [初始] = useState(() => 出宏存储.读取())

  const [设置, 设置设置] = useState<出宏设置>(初始.设置)
  const { 类型: 选中, 预算秒, 宏间调息, 用未核对增益 } = 设置
  const 更改 = (新: Partial<出宏设置>) => 设置设置((旧) => ({ ...旧, ...新 }))
  const [运行中, 设置运行中] = useState(false)
  const [进展, 设置进展] = useState<Partial<Record<方案类型, 方案进展>>>(初始.进展)
  const [看对照, 设置看对照] = useState<Partial<Record<方案类型, boolean>>>({})
  const [起始键, 设置起始键] = useState(初始.循环键)
  const [起始设置键, 设置起始设置键] = useState(初始.设置键)
  const [错误, 设置错误] = useState('')
  const 控制器 = useRef<AbortController>()

  useEffect(() => () => 控制器.current?.abort(), [])

  // 设置和算完的结果都留着，关掉面板或刷新页面也不丢
  useEffect(() => {
    if (运行中) return
    try {
      出宏存储.保存({
        设置,
        进展: Object.fromEntries(Object.entries(进展).filter(([, 项]) => 项?.结果 || 项?.错误)),
        循环键: 起始键,
        设置键: 起始设置键,
      })
    } catch {
      // 存不下就只保留在当前页面
    }
  }, [出宏存储, 设置, 进展, 起始键, 起始设置键, 运行中])

  const 技能列 = useMemo(() => 循环技能名(生成实际技能序列(cycle ?? [])), [cycle])
  const 辅助宏 = 取有效辅助宏(设置, 技能列)
  const 手打技能 = 设置.手打技能.filter((技能) => 技能列.includes(技能))
  const 设置键 = JSON.stringify([手打技能, 辅助宏, 宏间调息, 用未核对增益])

  const 可运行 = !!模拟信息?.模拟参数 && cycle?.length >= 2 && 模拟信息?.循环执行结果 !== '异常'

  const 开始 = async () => {
    if (运行中 || !可运行 || !选中.length) return
    const 当前 = new AbortController()
    控制器.current = 当前
    设置错误('')
    设置运行中(true)
    设置起始键(循环内容键(cycle))
    设置起始设置键(设置键)
    const 类型列 = 类型表.map((项) => 项.类型).filter((类型) => 选中.includes(类型))
    设置进展(Object.fromEntries(类型列.map((类型) => [类型, { 比例: 0, 说明: '准备中' }])))
    try {
      const { 测试循环: _忽略, ...参数 } = 模拟信息.模拟参数
      await 运行方案({
        请求: structuredClone({
          心法: 心法.名称,
          参数,
          循环: 生成实际技能序列(cycle),
          状态: { data: store.getState().data },
          评分: {
            奇穴数据: 上下文.奇穴信息,
            秘籍信息: 上下文.秘籍信息,
            增益启用: 上下文.增益启用,
          },
          宏间调息,
          用未核对增益,
          手打技能,
          辅助宏,
          预算毫秒: 预算秒 * 1000,
        }),
        类型列,
        线程数,
        signal: 当前.signal,
        更新: (类型, 新) => {
          if (控制器.current === 当前) 设置进展((旧) => ({ ...旧, [类型]: 新 }))
        },
      })
    } catch (异常) {
      if (!当前.signal.aborted) 设置错误(异常 instanceof Error ? 异常.message : '生成失败')
    } finally {
      if (控制器.current === 当前) 设置运行中(false)
    }
  }

  const 取消 = () => {
    控制器.current?.abort()
    设置运行中(false)
  }

  const 存入宏栏 = (类型名: string, 结果: 方案结果) => {
    try {
      const 图标 = 模拟信息?.技能基础数据?.find((项: { 图标?: string }) => 项.图标)?.图标 || ''
      const 存 = (名称: string, 文本: string, 翻页: boolean) => {
        const id = 宏存储.新增(图标)
        const 宏 = 宏存储.读取().宏.find((项) => 项.id === id)!
        宏存储.更新({
          ...宏,
          名称,
          编辑: { 模式: 翻页 ? '翻页' : '单页', 单页: 翻页 ? '' : 文本, 翻页: 翻页 ? 文本 : '' },
        })
      }
      结果.按键.forEach((键, i) => {
        const 翻页 = 键.页.length > 1
        const 文本 = 翻页
          ? 键.页.map((页) => `#page ${页.页名}\n${页.文本}`).join('\n')
          : 键.页[0].文本
        存(类型名 + (结果.按键.length > 1 ? ` ${i + 1}` : ''), 文本, 翻页)
      })
      for (const 项 of 结果.辅助) if (项.文本) 存(项.名称 || '辅助宏', 项.文本, false)
      message.success('已存到宏栏')
    } catch (异常) {
      message.error(异常 instanceof Error ? 异常.message : '保存失败')
    }
  }

  const 渲染结果 = (名称: string, 结果: 方案结果) => {
    if (!结果.成立)
      return <Alert type='error' showIcon message='无法生成' description={结果.原因} />
    const 变化 = 变化文字(结果)
    const 一键 = 进展.一键?.结果
    const 需手动 = 结果.跳过技能.filter((技能) => 技能 !== '触发橙武')
    const 白加键 = ['二键', '多段'].includes(结果.类型) && 一键?.成立 && 一键.秒伤 >= 结果.秒伤
    return (
      <>
        <div className={styles.数据}>
          <span className={styles.秒伤}>{结果.秒伤}</span>
          <span style={{ color: 变化.色, fontWeight: 500 }}>{变化.文字}</span>
          <Tooltip title='宏打出来的技能，和当前循环按先后顺序对得上的个数'>
            <span className={styles.说明}>
              {结果.完全一致
                ? '技能次序与当前循环完全一致'
                : `对上 ${结果.一致技能数}/${结果.目标技能数} 个技能`}
            </span>
          </Tooltip>
        </div>
        {白加键 && (
          <Alert type='info' showIcon message='多加的键没有带来提升，这次直接用 1 键宏就好。' />
        )}
        <div className={styles.宏列}>
          {结果.按键.map((键, i) =>
            键.页.map((页) => (
              <宏文本
                key={`${i}-${页.体态 ?? ''}`}
                标题={
                  页.页名
                    ? `${页.页名} 动作条`
                    : 结果.按键.length > 1
                      ? `${圈号[i]} 宏 ${i + 1}（放 ${键.释放次数} 次）`
                      : 结果.辅助.length
                        ? '主宏'
                        : '宏'
                }
                文本={页.文本}
              />
            )),
          )}
        </div>
        {结果.按法.length > 1 && (
          <div>
            <div className={styles.说明}>
              按键次序（共切换 {结果.按法.length - 1} 次，数字是放出几个技能后换键，悬停看技能）
            </div>
            <div className={styles.次序}>
              {结果.按法.map((段, i) => (
                <Tooltip key={i} title={段.技能.join(' → ')}>
                  <Tag>
                    {圈号[段.键]} ×{段.技能.length}
                  </Tag>
                </Tooltip>
              ))}
            </div>
          </div>
        )}
        {结果.辅助.map((项) => (
          <div key={项.id} className={styles.辅助宏}>
            {项.文本 && 项.应放 ? (
              <>
                <宏文本 标题={`${项.名称 || '辅助宏'}（${次数文字(项)}）`} 文本={项.文本} />
                <span className={styles.说明}>
                  {项.id === '橙武'
                    ? '橙武特效一触发就换成它，特效消失后换回主宏。下面是当前循环里触发的时间：'
                    : '到这些时间换成它，放完标出的技能数再换回主宏，悬停看技能：'}
                </span>
                <用法列表 用法={项.用法} />
              </>
            ) : (
              <span className={styles.说明}>{项.名称}：循环里没有归它放的技能</span>
            )}
          </div>
        ))}
        {结果.手打.length > 0 && (
          <div className={styles.辅助宏}>
            <span>手打技能（已计入 DPS）</span>
            {结果.手打.map((项) => (
              <div key={项.技能}>
                <span className={styles.说明}>
                  {项.技能}：{次数文字(项)}
                </span>
                <用法列表 用法={项.用法} />
              </div>
            ))}
          </div>
        )}
        {结果.建议.length > 0 && (
          <div className={styles.分工行}>
            <Tooltip title='把这个技能从现在的宏里拿掉、改成自己按，估算的提升；重新生成后宏会跟着重调'>
              <span className={styles.说明}>改成手打大约能提高：</span>
            </Tooltip>
            {结果.建议.map((项) => (
              <Button
                key={项.技能}
                size='small'
                disabled={运行中 || 设置.手打技能.includes(项.技能)}
                onClick={() => 更改({ 手打技能: [...设置.手打技能, 项.技能] })}
              >
                {项.技能}（按 {项.次数} 次）+{((项.提升 / 结果.基准秒伤) * 100).toFixed(1)}%
              </Button>
            ))}
          </div>
        )}
        {需手动.length > 0 && (
          <div className={styles.说明}>
            {需手动.join('、')} 不在宏里，要自己手动做，DPS 按当前循环里的时间计入。
          </div>
        )}
        <Button size='small' onClick={() => 存入宏栏(名称, 结果)}>
          存到宏栏
        </Button>
      </>
    )
  }

  const 有结果 = Object.keys(进展).length > 0
  const 设置已变化 = 有结果 && !!起始设置键 && 起始设置键 !== 设置键
  const 循环已变化 = 有结果 && !!起始键 && 起始键 !== 循环内容键(cycle)

  return (
    <Drawer
      title='按当前循环出宏'
      open={open}
      width='min(760px, 100vw)'
      // 不盖住后面的页面，点别处也不关；关掉只是收起，计算和结果都还在
      mask={false}
      keyboard={false}
      onClose={onClose}
    >
      <div className={styles.容器}>
        <Alert
          type='info'
          showIcon
          message='照着当前循环自动写宏，再用模拟器把宏从头打一遍，和当前循环比 DPS。'
          description={`每个宏不超过 ${宏字数上限} 字，只用宏规则里有的条件。结果是限定时间内找到的最好写法，时间越长通常越好。`}
        />
        <Space wrap>
          <Checkbox.Group
            disabled={运行中}
            value={选中}
            onChange={(值) => 更改({ 类型: 值 as 方案类型[] })}
            options={类型表.map((项) => ({
              value: 项.类型,
              label: <Tooltip title={项.说明}>{项.名称}</Tooltip>,
            }))}
          />
        </Space>
        <Space wrap>
          <span>计算时间</span>
          <Segmented
            size='small'
            options={时间选项}
            value={预算秒}
            disabled={运行中}
            onChange={(值) => 更改({ 预算秒: Number(值) })}
          />
          <Tooltip title='换到另一个宏时，要等 1 秒公共调息才能放技能（伪一键宏换动作条时也算）'>
            <Checkbox
              checked={宏间调息}
              disabled={运行中}
              onChange={(e) => 更改({ 宏间调息: e.target.checked })}
            >
              计入宏之间的 1 秒调息
            </Checkbox>
          </Tooltip>
          <Tooltip title='宏按 Buff 名称判断。默认只用已经和游戏核对过名称的 Buff；勾上后条件更多、DPS 可能更高，但要先在游戏里确认这些 Buff 名称有效'>
            <Checkbox
              checked={用未核对增益}
              disabled={运行中}
              onChange={(e) => 更改({ 用未核对增益: e.target.checked })}
            >
              也用没核对过名称的 Buff
            </Checkbox>
          </Tooltip>
        </Space>
        <分工设置 设置={设置} 更改={更改} 技能列={技能列} disabled={运行中} />
        <Space>
          {运行中 ? (
            <Button danger onClick={取消}>
              取消
            </Button>
          ) : (
            <Button type='primary' disabled={!可运行 || !选中.length} onClick={开始}>
              {有结果 ? '重新生成' : '开始生成'}
            </Button>
          )}
          <span className={styles.说明}>
            {可运行 ? `当前循环 ${cycle.length} 个技能` : '需要一条能正常模拟的循环'}
          </span>
        </Space>
        {错误 && <Alert type='error' showIcon message={错误} />}
        {循环已变化 && (
          <Alert type='warning' showIcon message='循环已经改过，下面的宏对应的是改动前的循环。' />
        )}
        {设置已变化 && !运行中 && (
          <Alert type='warning' showIcon message='设置已经改过，重新生成后才会生效。' />
        )}
        {类型表.map(({ 类型, 名称, 说明 }) => {
          const 项 = 进展[类型]
          if (!项) return null
          return (
            <div key={类型} className={styles.卡片}>
              <div className={styles.标题}>
                {名称}
                <span className={styles.说明}>{说明}</span>
              </div>
              {项.结果 ? (
                <>
                  {项.对照?.成立 && (
                    <div className={styles.分工行}>
                      <Segmented
                        size='small'
                        value={看对照[类型] ? '不带' : '带'}
                        options={[
                          {
                            label: `带橙武宏 ${项.结果.成立 ? 项.结果.秒伤 : '无法生成'}`,
                            value: '带',
                          },
                          { label: `不带橙武宏 ${项.对照.秒伤}`, value: '不带' },
                        ]}
                        onChange={(值) => 设置看对照((旧) => ({ ...旧, [类型]: 值 === '不带' }))}
                      />
                      {项.结果.成立 && 项.对照.秒伤 >= 项.结果.秒伤 && (
                        <span className={styles.说明}>这次单独出橙武宏没有带来提升</span>
                      )}
                    </div>
                  )}
                  {渲染结果(名称, 看对照[类型] && 项.对照?.成立 ? 项.对照 : 项.结果)}
                </>
              ) : 项.错误 ? (
                <Alert type='error' showIcon message='无法生成' description={项.错误} />
              ) : (
                <>
                  <Progress
                    percent={Math.round(项.比例 * 100)}
                    status={运行中 ? 'active' : 'normal'}
                    size='small'
                  />
                  <span className={styles.说明}>
                    {运行中 ? 项.说明 : '已取消'}
                    {项.秒伤 ? ` · 目前最好 ${项.秒伤}` : ''}
                  </span>
                </>
              )}
            </div>
          )
        })}
      </div>
    </Drawer>
  )
}
