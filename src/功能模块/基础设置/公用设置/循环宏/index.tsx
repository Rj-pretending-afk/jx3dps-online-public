import React, { useState } from 'react'
import { Button, Drawer, Empty, Select, Tooltip } from 'antd'
import useCycle from '@/hooks/use-cycle'
import { use心法数据 } from '@/心法模块/心法上下文'
import { 找循环的宏, use宏库 } from '../循环模拟/心法循环模拟/通用/通用组件/宏库/存储'
import 宏套卡 from '../循环模拟/心法循环模拟/通用/通用组件/宏库/宏套卡'

/** 首页看眼下这条循环该用哪套宏 */
function 循环宏() {
  const [open, 设置open] = useState(false)
  const [选的, 设置选的] = useState<string>()
  const { 名称 } = use心法数据()
  const { 当前循环信息 } = useCycle()
  const { 技能序列, 多挡位序列 } = 当前循环信息 ?? {}
  const 列 = 找循环的宏(use宏库(名称), [
    ...(技能序列?.length ? [技能序列] : []),
    ...Object.values(多挡位序列 ?? {}),
  ])
  const 套 = 列.find((项) => 项.id === 选的) ?? 列[0]

  return (
    <>
      <Tooltip title='看当前循环用的宏'>
        <Button aria-label='当前循环的宏' onClick={() => 设置open(true)}>
          宏
        </Button>
      </Tooltip>
      <Drawer
        title={`宏 · ${当前循环信息?.名称 ?? '没有循环'}`}
        open={open}
        width='min(720px, 100vw)'
        onClose={() => 设置open(false)}
      >
        {列.length > 1 && (
          <Select
            style={{ width: '100%', marginBottom: 12 }}
            aria-label='选一套宏'
            value={套.id}
            options={列.map((项) => ({
              value: 项.id,
              label: `${项.名称}${项.秒伤 ? ` · ${项.秒伤} DPS${项.改过 ? '（改之前）' : ''}` : ''}`,
            }))}
            onChange={设置选的}
          />
        )}
        {套 ? (
          <宏套卡 套={套} />
        ) : (
          <Empty description='这条循环还没有宏。打开「循环模拟」导入它，用「出宏」算一次，或者在「宏库」里给它配一套，这里就会显示。' />
        )}
      </Drawer>
    </>
  )
}

export default 循环宏
