import React, { useContext, useMemo, useState } from 'react'
import { Button, Drawer, Empty, Popconfirm, Segmented, Select, message } from 'antd'
import { use心法数据 } from '@/心法模块/心法上下文'
import CycleSimulatorContext from '../../../../context'
import { 生成实际技能序列 } from '../../通用函数'
import { 创建宏存储 } from '../../宏解释/工具/配置存储'
import { 列有宏的心法, 取宏库, 找循环的宏, use宏库, 序列键 } from './存储'
import 宏套卡 from './宏套卡'
import styles from './index.module.less'

/** 按心法放宏：自己存的能改，出宏记录里最好的也列在这里 */
export default function 宏库({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { cycle } = useContext(CycleSimulatorContext)
  const { 名称: 当前心法 } = use心法数据()
  const [选的心法, 设置选的心法] = useState<string>()
  const 心法 = 选的心法 ?? 当前心法
  const 是当前 = 心法 === 当前心法
  const [只看当前, 设置只看当前] = useState(false)
  const 宏库 = 取宏库(心法)
  const 全部 = use宏库(心法)
  const 序列 = useMemo(() => 生成实际技能序列(cycle ?? []), [cycle])
  const 在用 = 是当前 && 序列.length ? 找循环的宏(全部, [序列]) : []
  const 展示 = 只看当前 && 是当前 ? 在用 : 全部
  const 心法列 = useMemo(
    () => [...new Set([当前心法, ...(open ? 列有宏的心法() : [])])],
    [当前心法, open, 全部],
  )

  const 做 = (事: () => void, 说法?: string) => {
    try {
      事()
      if (说法) message.success(说法)
    } catch (异常) {
      message.error(异常 instanceof Error ? 异常.message : '没有存下来')
    }
  }
  const 当前序列 = 序列.length ? [序列] : []
  const 收宏栏 = () => {
    const 宏 = 创建宏存储(心法)
      .读取()
      .宏.map(({ 名称, 编辑 }) => ({
        名称,
        文本: 编辑.模式 === '翻页' ? 编辑.翻页 : 编辑.单页,
      }))
      .filter((项) => 项.文本.trim())
    if (!宏.length) return void message.info('宏栏里还没有写好的宏')
    做(() => 宏库.存({ 名称: '宏栏里的宏', 宏, 按法: [] }, 当前序列), '已存进宏库')
  }

  return (
    <Drawer
      title='宏库'
      open={open}
      width='min(760px, 100vw)'
      mask={false}
      keyboard={false}
      onClose={onClose}
    >
      <div className={styles.容器}>
        <div className={styles.行}>
          <Select
            size='small'
            className={styles.名称}
            aria-label='心法'
            value={心法}
            options={心法列.map((项) => ({ value: 项, label: 项 }))}
            onChange={设置选的心法}
          />
          {是当前 && (
            <Segmented
              size='small'
              value={只看当前 ? '当前' : '全部'}
              options={[
                { label: `全部 ${全部.length}`, value: '全部' },
                { label: `当前循环 ${在用.length}`, value: '当前' },
              ]}
              onChange={(值) => 设置只看当前(值 === '当前')}
            />
          )}
          {是当前 && (
            <>
              <Button
                size='small'
                onClick={() =>
                  做(() =>
                    宏库.存(
                      { 名称: '新的一套宏', 宏: [{ 名称: '主宏', 文本: '' }], 按法: [] },
                      当前序列,
                    ),
                  )
                }
              >
                新建一套
              </Button>
              <Button size='small' onClick={收宏栏}>
                把宏栏的宏存成一套
              </Button>
            </>
          )}
        </div>
        <span className={styles.说明}>
          存进来的宏边写边存。出宏算出来的最好几套也列在这里，存进宏库后才能改名、改字。
        </span>
        {!展示.length && (
          <Empty
            description={
              只看当前 && 是当前
                ? '这条循环还没有宏，可以用「出宏」算，或者新建一套'
                : '这个心法还没有宏，可以用「出宏」算，或者新建一套'
            }
          />
        )}
        {展示.map((套) => (
          <宏套卡
            key={套.id}
            套={套}
            在用={在用.includes(套)}
            更改={套.记录 ? undefined : (新) => 做(() => 宏库.改(套.id, 新))}
            操作={
              套.记录 ? (
                <Button
                  size='small'
                  onClick={() =>
                    做(() => {
                      const { id: _id, 记录: _记录, 循环键, 备注: _备注, ...新 } = 套
                      宏库.存(新, [], 循环键)
                    }, '已存进宏库')
                  }
                >
                  存进宏库
                </Button>
              ) : (
                <>
                  <Button
                    size='small'
                    onClick={() =>
                      做(() => 宏库.改(套.id, { 宏: [...套.宏, { 名称: '新的宏', 文本: '' }] }))
                    }
                  >
                    加一个宏
                  </Button>
                  {是当前 && 序列.length > 0 && !在用.includes(套) && (
                    <Button
                      size='small'
                      onClick={() =>
                        做(
                          () => 宏库.改(套.id, { 循环键: [序列键(序列), ...套.循环键] }),
                          '首页用这条循环时会显示它',
                        )
                      }
                    >
                      用在当前循环
                    </Button>
                  )}
                  <Popconfirm
                    title='删掉这套宏？删了不能恢复'
                    onConfirm={() => 做(() => 宏库.删(套.id))}
                  >
                    <Button size='small' type='text' danger>
                      删除
                    </Button>
                  </Popconfirm>
                </>
              )
            }
          />
        ))}
      </div>
    </Drawer>
  )
}
