import React, { useState } from 'react'
import { Button, Divider, InputNumber, Select, Space, Tooltip } from 'antd'
import { CloseOutlined } from '@ant-design/icons'
import { 延迟设定 } from '@/数据/常量'
import {
  最大自定义延迟毫秒,
  是合法延迟毫秒,
  毫秒转延迟帧,
  自定义延迟选项值,
  解析自定义延迟选项值,
  读取自定义延迟列表,
  保存自定义延迟列表,
} from '../../../../自定义延迟'
import styles from './index.module.less'

interface 延迟选择属性 {
  网络延迟: number
  更新网络延迟: (延迟: number) => void
  自定义延迟毫秒?: number
  设置自定义延迟毫秒?: (毫秒: number) => void
}

// 删除正在使用的自定义延迟时，退回到它所在的预设档位
const 毫秒对应档位 = (毫秒: number) =>
  毫秒 === 0 ? 0 : 毫秒 <= 45 ? 1 : 毫秒 <= 75 ? 2 : 毫秒 <= 105 ? 3 : 4

function 延迟选择({ 网络延迟, 更新网络延迟, 自定义延迟毫秒, 设置自定义延迟毫秒 }: 延迟选择属性) {
  const [自定义列表, 设置自定义列表] = useState<number[]>(() => 读取自定义延迟列表())
  const [输入毫秒, 设置输入毫秒] = useState<number | null>(null)
  const [展开, 设置展开] = useState(false)

  const 支持自定义 = !!设置自定义延迟毫秒

  const 添加 = () => {
    if (!是合法延迟毫秒(输入毫秒) || !设置自定义延迟毫秒) return
    设置自定义列表(保存自定义延迟列表([...自定义列表, 输入毫秒]))
    设置自定义延迟毫秒(输入毫秒)
    设置输入毫秒(null)
    设置展开(false)
  }

  const 删除 = (毫秒: number) => {
    设置自定义列表(保存自定义延迟列表(自定义列表.filter((项) => 项 !== 毫秒)))
    if (自定义延迟毫秒 === 毫秒) 更新网络延迟(毫秒对应档位(毫秒))
  }

  const 选项: { value: number | string; label: string }[] = [
    ...(支持自定义
      ? 自定义列表.map((毫秒) => ({ value: 自定义延迟选项值(毫秒), label: `${毫秒} ms` }))
      : []),
    ...延迟设定,
  ]

  const 渲染选项 = (选项: { value?: unknown; label?: React.ReactNode }) => {
    const 毫秒 = 解析自定义延迟选项值(选项.value)
    if (毫秒 === undefined) return 选项.label
    return (
      <span className={styles.延迟选项}>
        <span>{选项.label}</span>
        <CloseOutlined
          className={styles.延迟删除}
          aria-label={`删除 ${毫秒} ms`}
          onMouseDown={(事件) => 事件.preventDefault()}
          onClick={(事件) => {
            事件.stopPropagation()
            删除(毫秒)
          }}
        />
      </span>
    )
  }

  const 当前值 =
    支持自定义 && 自定义延迟毫秒 !== undefined ? 自定义延迟选项值(自定义延迟毫秒) : 网络延迟

  return (
    <Tooltip
      // 下拉框展开时不显示提示，避免提示框盖住选项
      open={展开 ? false : undefined}
      placement='left'
      title={
        自定义延迟毫秒 !== undefined
          ? `自定义 ${自定义延迟毫秒} ms ≈ ${毫秒转延迟帧(自定义延迟毫秒).toFixed(2)} 帧（1 帧 = 62.5ms）`
          : undefined
      }
    >
      <Select
        size='small'
        className={styles.select}
        value={当前值 as any}
        open={展开}
        onOpenChange={设置展开}
        popupMatchSelectWidth={false}
        optionRender={(选项) => 渲染选项(选项.data)}
        onChange={(值: number | string) => {
          const 毫秒 = 解析自定义延迟选项值(值)
          if (毫秒 !== undefined) 设置自定义延迟毫秒?.(毫秒)
          else 更新网络延迟(Number(值))
        }}
        options={选项}
        popupRender={(菜单) =>
          支持自定义 ? (
            <>
              {菜单}
              <Divider style={{ margin: '4px 0' }} />
              <Space.Compact size='small' style={{ padding: '0 8px 4px' }}>
                <InputNumber
                  size='small'
                  aria-label='自定义延迟毫秒'
                  placeholder='自定义'
                  min={0}
                  max={最大自定义延迟毫秒}
                  precision={0}
                  value={输入毫秒}
                  suffix='ms'
                  style={{ width: 120 }}
                  onChange={(值) => 设置输入毫秒(值 as number | null)}
                  onKeyDown={(事件) => {
                    // 不让下拉框把回车当成「选中当前高亮项」
                    事件.stopPropagation()
                    if (事件.key === 'Enter') {
                      事件.preventDefault()
                      添加()
                    }
                  }}
                />
                <Button
                  size='small'
                  type='primary'
                  disabled={!是合法延迟毫秒(输入毫秒)}
                  onClick={添加}
                >
                  添加
                </Button>
              </Space.Compact>
            </>
          ) : (
            菜单
          )
        }
      />
    </Tooltip>
  )
}

export default React.memo(延迟选择)
