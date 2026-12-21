import React, { useContext, useEffect, useMemo, useState } from 'react'
import { Button, Drawer, Empty, Modal, Popconfirm, Tag, Tooltip, message } from 'antd'
import { HistoryOutlined } from '@ant-design/icons'
import { use心法数据 } from '@/心法模块/心法上下文'
import { 延迟设定 } from '@/数据/常量'
import CycleSimulatorContext from '../../../../context'
import { 循环内容键 } from '../../../../use撤销循环'
import { 延迟帧转毫秒 } from '../../../../自定义延迟'
import type { 循环基础技能数据类型 } from '../../通用框架/类型定义/技能'
import { 创建循环历史存储, 历史上限 } from './存储'
import type { 循环历史快照 } from './存储'
import styles from './index.module.less'

/** 循环停止变化多久后自动记录一次快照（毫秒） */
const 自动保存间隔 = 3000

interface 循环历史属性 {
  技能基础数据: 循环基础技能数据类型[]
  /** 模拟结果异常时不记录 */
  循环异常?: boolean
}

const 显示时间 = (时间: number) => new Date(时间).toLocaleString('zh-CN', { hour12: false })
const 快照键 = (
  技能序列: { 技能名称: string; 额外信息?: any }[],
  秒伤: number,
  加速值?,
  网络延迟?,
) => `${循环内容键(技能序列 as any)}|${Math.round(秒伤)}|${加速值 ?? ''}|${网络延迟 ?? ''}`

function 循环历史面板({ 心法, 技能基础数据, 循环异常 }: 循环历史属性 & { 心法: string }) {
  const { cycle, setCycle, 模拟DPS结果, 加速值, 网络延迟, 奇穴信息 } =
    useContext(CycleSimulatorContext)
  const 存储 = useMemo(() => 创建循环历史存储(心法), [心法])
  const [列表, 设置列表] = useState<循环历史快照[]>(() => 存储.读取())
  const [打开, 设置打开] = useState(false)

  useEffect(() => 存储.订阅(() => 设置列表(存储.读取())), [存储])

  const 当前秒伤 = Math.round(模拟DPS结果?.秒伤 || 0)
  const 内容键 = useMemo(() => 循环内容键(cycle), [cycle])

  // 自动快照：循环和结果稳定一段时间后记录；完全相同的快照不重复记录
  useEffect(() => {
    if (!cycle?.length || !当前秒伤 || 循环异常) return
    const 定时器 = window.setTimeout(() => {
      const 技能序列 = cycle.map(({ 技能名称, 额外信息 }) => ({
        技能名称,
        额外信息: 额外信息 ? { ...额外信息 } : undefined,
      }))
      const 键 = 快照键(技能序列, 当前秒伤, 加速值, 网络延迟)
      if (存储.读取().some((项) => 快照键(项.技能序列, 项.秒伤, 项.加速值, 项.网络延迟) === 键)) {
        return
      }
      try {
        存储.添加({
          心法,
          秒伤: 当前秒伤,
          总伤: Math.round(模拟DPS结果?.总伤 || 0),
          战斗时间: 模拟DPS结果?.秒伤计算时间,
          加速值,
          网络延迟,
          奇穴: 奇穴信息,
          技能序列,
        })
      } catch (错误) {
        console.warn('[循环历史] 自动保存失败', 错误)
      }
    }, 自动保存间隔)
    return () => window.clearTimeout(定时器)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [内容键, 当前秒伤, 加速值, 网络延迟, 循环异常, 存储])

  const 最高秒伤 = useMemo(() => Math.max(0, ...列表.map((项) => 项.秒伤)), [列表])

  const 恢复 = (快照: 循环历史快照) => {
    const 序列: 循环基础技能数据类型[] = []
    for (const 技能 of 快照.技能序列) {
      const 基础数据 = 技能基础数据.find((项) => 项.技能名称 === 技能.技能名称)
      if (!基础数据) {
        message.error(`当前心法找不到技能「${技能.技能名称}」，未恢复。`)
        return
      }
      序列.push({ ...基础数据, 额外信息: 技能.额外信息 ? { ...技能.额外信息 } : undefined })
    }
    setCycle(序列)
    const 设置不同 =
      (快照.加速值 !== undefined && 快照.加速值 !== 加速值) ||
      (快照.网络延迟 !== undefined && 快照.网络延迟 !== 网络延迟)
    message.success(
      设置不同 ? '已恢复技能序列（当时的加速/延迟与现在不同，DPS 可能不一样）' : '已恢复技能序列',
    )
  }

  const 延迟名称 = (值?: number) =>
    值 === undefined
      ? '-'
      : (延迟设定.find((项) => 项.value === 值)?.label ?? `${延迟帧转毫秒(值)} ms`)

  return (
    <>
      <Tooltip title='自动记录的循环快照，可随时恢复'>
        <Button size='small' icon={<HistoryOutlined />} onClick={() => 设置打开(true)}>
          历史
        </Button>
      </Tooltip>
      <Drawer
        title={`循环历史（${心法}）`}
        placement='right'
        width={440}
        open={打开}
        onClose={() => 设置打开(false)}
        extra={
          <Button
            size='small'
            danger
            disabled={!列表.length}
            onClick={() =>
              Modal.confirm({
                title: '清空全部历史？',
                content: `将删除${心法}的 ${列表.length} 条历史快照，无法恢复。`,
                okText: '清空',
                cancelText: '取消',
                okButtonProps: { danger: true },
                onOk: () => 存储.清空(),
              })
            }
          >
            清空
          </Button>
        }
      >
        <p className={styles.tip}>
          循环停止改动 {自动保存间隔 / 1000} 秒后自动记录，最多保留 {历史上限} 条。恢复后可用 Ctrl+Z
          撤销。
        </p>
        {列表.length ? (
          <div className={styles.list}>
            {列表.map((快照) => {
              const 差值 = 当前秒伤 ? 快照.秒伤 - 当前秒伤 : 0
              const 是当前 =
                快照键(快照.技能序列, 快照.秒伤, 快照.加速值, 快照.网络延迟) ===
                快照键(cycle, 当前秒伤, 加速值, 网络延迟)
              return (
                <div
                  key={快照.保存时间}
                  className={`${styles.item} ${是当前 ? styles.current : ''}`}
                >
                  <div className={styles.row}>
                    <span className={styles.dps}>{快照.秒伤}</span>
                    {快照.秒伤 === 最高秒伤 ? <Tag color='gold'>最高</Tag> : null}
                    {是当前 ? <Tag color='blue'>当前</Tag> : null}
                    {!是当前 && 差值 ? (
                      <span className={差值 > 0 ? styles.up : styles.down}>
                        {差值 > 0 ? '+' : ''}
                        {差值}
                      </span>
                    ) : null}
                    <span className={styles.time}>{显示时间(快照.保存时间)}</span>
                  </div>
                  <div className={styles.meta}>
                    {快照.技能序列.length} 个技能 · 加速 {快照.加速值 ?? '-'} ·{' '}
                    {延迟名称(快照.网络延迟)}
                    {快照.战斗时间 ? ` · ${Number(快照.战斗时间).toFixed(1)} 秒` : ''}
                  </div>
                  <div
                    className={styles.skills}
                    title={快照.技能序列.map((技能) => 技能.技能名称).join(',')}
                  >
                    {快照.技能序列.map((技能) => 技能.技能名称).join('、')}
                  </div>
                  <div className={styles.actions}>
                    <Button
                      size='small'
                      type='primary'
                      disabled={是当前}
                      onClick={() => 恢复(快照)}
                    >
                      恢复
                    </Button>
                    <Popconfirm
                      title='删除这条历史？'
                      okText='删除'
                      cancelText='取消'
                      onConfirm={() => 存储.删除(快照.保存时间)}
                    >
                      <Button size='small' danger type='text'>
                        删除
                      </Button>
                    </Popconfirm>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <Empty description='暂无历史，编辑循环后会自动记录' />
        )}
      </Drawer>
    </>
  )
}

export default function 循环历史(props: 循环历史属性) {
  const { 名称 } = use心法数据()
  return <循环历史面板 key={名称} 心法={名称} {...props} />
}
