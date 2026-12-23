import React, { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button, Progress, message } from 'antd'
import { use后台计算, 打开后台面板, 移除后台任务 } from './状态'
import type { 后台任务 } from './状态'
import styles from './悬浮窗.module.less'

const 位置键 = 'jx3dps:后台计算:位置'
const 读位置 = (): { 右: number; 下: number } => {
  try {
    const 值 = JSON.parse(localStorage.getItem(位置键) || '')
    if (Number.isFinite(值?.右) && Number.isFinite(值?.下)) return 值
  } catch {
    // 没存过就用默认位置
  }
  return { 右: 16, 下: 16 }
}

export default function 后台计算悬浮窗() {
  const { 任务列, 展开中 } = use后台计算()
  const [位置, 设置位置] = useState(读位置)
  const [收成条, 设置收成条] = useState(false)
  const 拖动 = useRef<{ x: number; y: number; 右: number; 下: number }>()
  const 窗 = useRef<HTMLDivElement>(null)
  const 显示 = 任务列.filter((项) => !展开中.includes(项.id))
  if (!显示.length) return null

  const 夹住 = ({ 右, 下 }: { 右: number; 下: number }) => ({
    右: Math.max(0, Math.min(右, window.innerWidth - (窗.current?.offsetWidth ?? 280))),
    下: Math.max(0, Math.min(下, window.innerHeight - (窗.current?.offsetHeight ?? 60))),
  })
  const 查看 = (任务: 后台任务) => {
    if (!打开后台面板(任务)) message.info(`先回到「${任务.心法}」的计算器页面，再点「展开」`)
  }

  return createPortal(
    <div
      ref={窗}
      className={styles.窗}
      style={{ right: 位置.右, bottom: 位置.下 }}
      role='status'
      aria-label='后台计算'
    >
      <div
        className={styles.头}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return
          e.currentTarget.setPointerCapture(e.pointerId)
          拖动.current = { x: e.clientX, y: e.clientY, ...位置 }
        }}
        onPointerMove={(e) => {
          const 起 = 拖动.current
          if (起) 设置位置(夹住({ 右: 起.右 + 起.x - e.clientX, 下: 起.下 + 起.y - e.clientY }))
        }}
        onPointerUp={() => {
          拖动.current = undefined
          try {
            localStorage.setItem(位置键, JSON.stringify(位置))
          } catch {
            // 存不下就下次回到默认位置
          }
        }}
      >
        <span>后台计算{收成条 ? `（${显示.length}）` : ''}</span>
        <Button size='small' type='text' onClick={() => 设置收成条((旧) => !旧)}>
          {收成条 ? '显示' : '收起'}
        </Button>
      </div>
      {!收成条 &&
        显示.map((任务) => (
          <div key={任务.id} className={styles.任务}>
            <div className={styles.名称}>
              {任务.名称} · {任务.心法}
              <span className={styles.说明}>{任务.状态}</span>
            </div>
            {任务.比例 !== undefined && 任务.状态 === '计算中' && (
              <Progress percent={Math.round(任务.比例 * 100)} size='small' status='active' />
            )}
            <div className={styles.说明}>{任务.说明}</div>
            <div className={styles.按钮}>
              <Button size='small' onClick={() => 查看(任务)}>
                展开
              </Button>
              {任务.状态 === '计算中' ? (
                <Button size='small' danger onClick={任务.停止}>
                  停止
                </Button>
              ) : (
                <Button size='small' type='text' onClick={() => 移除后台任务(任务.id)}>
                  关掉
                </Button>
              )}
            </div>
          </div>
        ))}
    </div>,
    document.body,
  )
}
