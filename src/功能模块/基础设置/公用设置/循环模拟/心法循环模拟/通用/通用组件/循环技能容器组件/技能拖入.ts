import { useCallback, useEffect, useRef } from 'react'

/**
 * 从下方技能栏拖入循环：
 * 各心法的技能按钮都渲染 <img class="cycle-add-btn">，浏览器原生就能拖动图片，
 * 这里在 document 上监听 dragstart 记住被拖的按钮，放下时再「点击」它，
 * 由技能按钮自己的逻辑把技能加到循环（禁用判断、段数弹窗等都保持不变），
 * 再由 setCycle 把新技能挪到放下的位置。
 */
const 技能按钮选择器 = 'img.cycle-add-btn'

export const use技能拖入 = () => {
  const 源 = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const 开始 = (事件: DragEvent) => {
      const 目标 = 事件.target as HTMLElement | null
      const 图标 = 目标?.closest?.(技能按钮选择器) as HTMLElement | null
      if (!图标) {
        源.current = null
        return
      }
      源.current = 图标
      if (事件.dataTransfer) {
        事件.dataTransfer.effectAllowed = 'copy'
        // 不带 URL，避免拖到地址栏或其他页面时打开图片
        事件.dataTransfer.setData('text/plain', '')
      }
    }
    const 结束 = () => {
      // drop 事件先于 dragend，延后清理以免放下时拿不到来源
      window.setTimeout(() => {
        源.current = null
      }, 0)
    }
    document.addEventListener('dragstart', 开始)
    document.addEventListener('dragend', 结束)
    return () => {
      document.removeEventListener('dragstart', 开始)
      document.removeEventListener('dragend', 结束)
    }
  }, [])

  const 拖拽源 = useCallback(() => 源.current, [])
  const 清除拖拽源 = useCallback(() => {
    源.current = null
  }, [])

  return { 拖拽源, 清除拖拽源 }
}

export interface 插入位置结果 {
  /** 插入到 cycle 的哪个索引之前（等于长度表示追加到末尾） */
  位置: number
  /** 插入提示线（相对容器内容的位置） */
  指示: { left: number; top: number; height: number } | null
}

/** 根据鼠标位置，找到最近的循环技能，判断插在它前面还是后面 */
export const 计算插入位置 = (
  容器: HTMLElement,
  x: number,
  y: number,
  循环长度: number,
): 插入位置结果 => {
  const 技能元素 = Array.from(容器.querySelectorAll<HTMLElement>('[data-cycle-index]'))
  if (!技能元素.length) {
    return { 位置: 循环长度, 指示: null }
  }
  const 容器矩形 = 容器.getBoundingClientRect()
  let 最近: { 元素: HTMLElement; 矩形: DOMRect; 距离: number } | null = null
  for (const 元素 of 技能元素) {
    const 矩形 = 元素.getBoundingClientRect()
    if (!矩形.width) continue
    // 同一行优先：纵向距离权重更大
    const dy = y < 矩形.top ? 矩形.top - y : y > 矩形.bottom ? y - 矩形.bottom : 0
    const dx = Math.abs(x - (矩形.left + 矩形.width / 2))
    const 距离 = dy * 10 + dx
    if (!最近 || 距离 < 最近.距离) 最近 = { 元素, 矩形, 距离 }
  }
  if (!最近) {
    return { 位置: 循环长度, 指示: null }
  }
  const 索引 = Number(最近.元素.dataset.cycleIndex)
  const 在前 = x < 最近.矩形.left + 最近.矩形.width / 2
  const 位置 = Math.min(循环长度, Math.max(0, 在前 ? 索引 : 索引 + 1))
  const 线x = 在前 ? 最近.矩形.left : 最近.矩形.right
  return {
    位置,
    指示: {
      left: 线x - 容器矩形.left + 容器.scrollLeft - 1,
      top: 最近.矩形.top - 容器矩形.top + 容器.scrollTop,
      height: 最近.矩形.height,
    },
  }
}
