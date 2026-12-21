import React from 'react'
import { createPortal } from 'react-dom'
import { DeleteOutlined, LoadingOutlined } from '@ant-design/icons'
import type { 拖动预览状态 } from './类型'
import styles from './index.module.less'

const 百分比 = (新: number, 旧: number) => (旧 > 0 ? ((新 - 旧) / 旧) * 100 : 0)

/** 拖动时浮在页面顶部的秒伤预估 */
export const 拖动预览提示: React.FC<{ 预览: 拖动预览状态 | null }> = ({ 预览 }) => {
  if (!预览) return null
  const { 操作, 计算中, 基准秒伤, 秒伤, 战斗时间, 错误, 无变化 } = 预览

  let 内容: React.ReactNode
  if (无变化) {
    内容 = (
      <span>
        当前秒伤 <b>{基准秒伤 ?? '…'}</b>
        <span className={styles.次要}>　拖到别的位置即可预估</span>
      </span>
    )
  } else if (计算中) {
    内容 = (
      <span>
        <LoadingOutlined /> 正在计算{操作 ? `「${操作}」` : ''}后的秒伤…
      </span>
    )
  } else if (错误) {
    内容 = (
      <span className={styles.错误}>
        {操作 ? `${操作}后` : ''}循环无法正常模拟：{错误}
      </span>
    )
  } else if (秒伤 !== undefined) {
    const 差 = 基准秒伤 !== undefined ? 秒伤 - 基准秒伤 : undefined
    const 样式 = 差 === undefined || 差 === 0 ? '' : 差 > 0 ? styles.增 : styles.减
    内容 = (
      <span>
        {操作 ? `${操作}后` : ''}秒伤 <b className={样式}>{秒伤}</b>
        {差 !== undefined ? (
          <span className={样式}>
            {'　'}
            {差 >= 0 ? '+' : ''}
            {差}（{差 >= 0 ? '+' : ''}
            {百分比(秒伤, 基准秒伤 as number).toFixed(2)}%）
          </span>
        ) : null}
        {战斗时间 !== undefined ? (
          <span className={styles.次要}>　战斗 {战斗时间.toFixed(2)} 秒</span>
        ) : null}
      </span>
    )
  }

  return createPortal(
    <div className={styles.提示} role='status' aria-live='polite'>
      {内容}
    </div>,
    document.body,
  )
}

interface 删除区属性 {
  显示: boolean
  悬停: boolean
  进入: () => void
  离开: () => void
  放下: () => void
}

/** 拖动循环里的技能时出现在页面底部，把技能拖进来就删除 */
export const 拖动删除区: React.FC<删除区属性> = ({ 显示, 悬停, 进入, 离开, 放下 }) => {
  if (!显示) return null
  return createPortal(
    <div
      className={`${styles.删除区} ${悬停 ? styles.删除区悬停 : ''}`}
      onDragEnter={(e) => {
        e.preventDefault()
        进入()
      }}
      onDragOver={(e) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) 离开()
      }}
      onDrop={(e) => {
        e.preventDefault()
        放下()
      }}
    >
      <DeleteOutlined className={styles.删除图标} />
      <span>{悬停 ? '松开删除这个技能' : '拖到这里删除'}</span>
    </div>,
    document.body,
  )
}
