import React, { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Button } from 'antd'
import { use不推迟技能 } from './存储'
import styles from './index.module.less'
import { 技能按钮选择器 as 按钮选择器, 技能按钮点击区, 找按钮容器, 解析技能名 } from '../技能栏DOM'

/**
 * 下方技能栏的「不推迟」标记：按 DOM 给按钮加标记、在设置模式下拦截点击（见 技能栏DOM）。
 */
const 标记类 = 'cycle-no-delay-marked'
const 设置中类 = 'cycle-no-delay-picking'

interface 不推迟标记属性 {
  心法: string
  技能基础数据?: any[]
  设置中: boolean
  设置设置中: (值: boolean) => void
}

export default function 不推迟标记({ 心法, 技能基础数据, 设置中, 设置设置中 }: 不推迟标记属性) {
  const { 列表, 切换 } = use不推迟技能(心法)

  // 给技能栏按钮打标记（技能栏会随模拟重新渲染，用 MutationObserver 保持）
  useEffect(() => {
    const 已标记 = new Set(列表)
    let 待处理 = 0
    const 应用 = () => {
      待处理 = 0
      document.querySelectorAll(按钮选择器).forEach((图标) => {
        const 容器 = 找按钮容器(图标)
        if (!容器) return
        const 标记 = 已标记.has(解析技能名(容器, 技能基础数据))
        if (容器.classList.contains(标记类) !== 标记) 容器.classList.toggle(标记类, 标记)
      })
    }
    应用()
    const 观察 = new MutationObserver(() => {
      if (!待处理) 待处理 = requestAnimationFrame(应用)
    })
    观察.observe(document.body, { childList: true, subtree: true })
    return () => {
      观察.disconnect()
      if (待处理) cancelAnimationFrame(待处理)
      document.querySelectorAll('.' + 标记类).forEach((元素) => 元素.classList.remove(标记类))
    }
  }, [列表, 技能基础数据])

  // 设置模式：点技能栏按钮切换标记，不加入循环
  useEffect(() => {
    if (!设置中) return
    document.body.classList.add(设置中类)
    const 点击 = (事件: MouseEvent) => {
      const 目标 = 事件.target as HTMLElement | null
      if (!目标?.closest?.(技能按钮点击区)) return
      const 容器 = 找按钮容器(目标)
      if (!容器) return
      事件.preventDefault()
      事件.stopPropagation()
      const 名 = 解析技能名(容器, 技能基础数据)
      if (名) 切换(名)
    }
    const 按键 = (事件: KeyboardEvent) => {
      if (事件.key === 'Escape') {
        事件.stopPropagation()
        设置设置中(false)
      }
    }
    // 拖动也不应该在设置模式下把技能加进循环
    const 拖动 = (事件: DragEvent) => {
      if ((事件.target as HTMLElement | null)?.closest?.(按钮选择器)) 事件.preventDefault()
    }
    document.addEventListener('click', 点击, true)
    document.addEventListener('keydown', 按键, true)
    document.addEventListener('dragstart', 拖动, true)
    return () => {
      document.body.classList.remove(设置中类)
      document.removeEventListener('click', 点击, true)
      document.removeEventListener('keydown', 按键, true)
      document.removeEventListener('dragstart', 拖动, true)
    }
  }, [设置中, 技能基础数据, 切换, 设置设置中])

  if (!设置中) return null
  return createPortal(
    <div className={styles.提示} role='status'>
      <span>
        点下方技能按钮设置 / 取消「不推迟」：⚡优化时这些技能能放就放，不会为了更高秒伤往后压。已选{' '}
        {列表.length} 个
      </span>
      <Button size='small' type='primary' onClick={() => 设置设置中(false)}>
        完成
      </Button>
    </div>,
    document.body,
  )
}
