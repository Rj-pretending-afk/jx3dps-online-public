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
import { 宏字数上限 } from '../../宏解释/方案/类型'
import type { 方案按键结果, 方案类型, 方案结果 } from '../../宏解释/方案/类型'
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

interface 自动出宏属性 {
  模拟信息: any
  onClose: () => void
}

export default function 自动出宏({ 模拟信息, onClose }: 自动出宏属性) {
  const 上下文 = useContext(CycleSimulatorContext)
  const { cycle } = 上下文
  const 心法 = use心法数据()
  const store = useStore<RootState>()
  const 宏存储 = useMemo(() => 创建宏存储(心法.名称), [心法.名称])

  const [选中, 设置选中] = useState<方案类型[]>(类型表.map((项) => 项.类型))
  const [预算秒, 设置预算秒] = useState(60)
  const [宏间调息, 设置宏间调息] = useState(true)
  const [用未核对增益, 设置用未核对增益] = useState(false)
  const [运行中, 设置运行中] = useState(false)
  const [进展, 设置进展] = useState<Partial<Record<方案类型, 方案进展>>>({})
  const [起始键, 设置起始键] = useState('')
  const [错误, 设置错误] = useState('')
  const 控制器 = useRef<AbortController>()

  useEffect(() => () => 控制器.current?.abort(), [])

  const 可运行 = !!模拟信息?.模拟参数 && cycle?.length >= 2 && 模拟信息?.循环执行结果 !== '异常'

  const 开始 = async () => {
    if (运行中 || !可运行 || !选中.length) return
    const 当前 = new AbortController()
    控制器.current = 当前
    设置错误('')
    设置运行中(true)
    设置起始键(循环内容键(cycle))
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

  const 存入宏栏 = (类型名: string, 按键: 方案按键结果[]) => {
    try {
      const 图标 = 模拟信息?.技能基础数据?.find((项: { 图标?: string }) => 项.图标)?.图标 || ''
      按键.forEach((键, i) => {
        const id = 宏存储.新增(图标)
        const 宏 = 宏存储.读取().宏.find((项) => 项.id === id)!
        const 翻页 = 键.页.length > 1
        const 文本 = 翻页
          ? 键.页.map((页) => `#page ${页.页名}\n${页.文本}`).join('\n')
          : 键.页[0].文本
        宏存储.更新({
          ...宏,
          名称: 类型名 + (按键.length > 1 ? ` ${i + 1}` : ''),
          编辑: { 模式: 翻页 ? '翻页' : '单页', 单页: 翻页 ? '' : 文本, 翻页: 翻页 ? 文本 : '' },
        })
      })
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
        {需手动.length > 0 && (
          <div className={styles.说明}>
            {需手动.join('、')} 不在宏里，要自己手动做，DPS 按当前循环里的时间计入。
          </div>
        )}
        <Button size='small' onClick={() => 存入宏栏(名称, 结果.按键)}>
          存到宏栏
        </Button>
      </>
    )
  }

  const 循环已变化 = !!起始键 && 起始键 !== 循环内容键(cycle)

  return (
    <Drawer
      title='按当前循环出宏'
      open
      width='min(820px, 100vw)'
      maskClosable={!运行中}
      onClose={() => {
        取消()
        onClose()
      }}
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
            onChange={(值) => 设置选中(值 as 方案类型[])}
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
            onChange={(值) => 设置预算秒(Number(值))}
          />
          <Tooltip title='换到另一个宏时，要等 1 秒公共调息才能放技能（伪一键宏换动作条时也算）'>
            <Checkbox
              checked={宏间调息}
              disabled={运行中}
              onChange={(e) => 设置宏间调息(e.target.checked)}
            >
              计入宏之间的 1 秒调息
            </Checkbox>
          </Tooltip>
          <Tooltip title='宏按 Buff 名称判断。默认只用已经和游戏核对过名称的 Buff；勾上后条件更多、DPS 可能更高，但要先在游戏里确认这些 Buff 名称有效'>
            <Checkbox
              checked={用未核对增益}
              disabled={运行中}
              onChange={(e) => 设置用未核对增益(e.target.checked)}
            >
              也用没核对过名称的 Buff
            </Checkbox>
          </Tooltip>
        </Space>
        <Space>
          {运行中 ? (
            <Button danger onClick={取消}>
              取消
            </Button>
          ) : (
            <Button type='primary' disabled={!可运行 || !选中.length} onClick={开始}>
              {Object.keys(进展).length ? '重新生成' : '开始生成'}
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
                渲染结果(名称, 项.结果)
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
