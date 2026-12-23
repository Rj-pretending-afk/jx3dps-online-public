import React from 'react'
import { Input } from 'antd'
import { 解析宏 } from '../../宏解释/核心/解析'
import { 宏字数上限 } from '../../宏解释/方案/类型'
import type { 心法说明 } from '../../宏解释/类型'
import styles from './index.module.less'

/** 读一个宏，返回里面的技能；写得不对时返回错误 */
export const 检查 = (
  文本: string,
  说明: 心法说明,
  只许施放 = false,
): { 技能: string[]; 错误?: string } => {
  if (!文本.trim()) return { 技能: [] }
  try {
    const { 页 } = 解析宏(文本, 说明)
    if (页.length > 1) return { 技能: [], 错误: '一个框里只放一个宏，不要写 #page' }
    if (页[0].语句.some((行) => 行.命令 === 'mcast'))
      return { 技能: [], 错误: '这里不支持 /mcast，请直接写技能' }
    const 技能 = [...new Set(页[0].语句.flatMap((行) => ('技能' in 行 ? [行.技能] : [])))]
    if (只许施放 && 文本.split('\n').some((行) => /^\s*\/(?!cast\s|\/)/.test(行)))
      return { 技能, 错误: '这里只能用 /cast' }
    if (文本.trim().length > 宏字数上限) return { 技能, 错误: `超过 ${宏字数上限} 字` }
    return { 技能 }
  } catch (错误) {
    return { 技能: [], 错误: (错误 as Error).message }
  }
}

interface 宏输入属性 {
  名称: string
  文本: string
  问题?: string
  /** 不算写错，提醒一下 */
  提醒?: React.ReactNode
  示例?: string
  disabled?: boolean
  更新: (文本: string) => void
  children?: React.ReactNode
}

export default function 宏输入({
  名称,
  文本,
  问题,
  提醒,
  示例,
  disabled,
  更新,
  children,
}: 宏输入属性) {
  return (
    <div className={styles.宏}>
      <div className={styles.宏头}>
        <span className={styles.宏名}>{名称}</span>
        <span className={styles.说明}>
          {文本.trim().length}/{宏字数上限} 字
        </span>
      </div>
      <Input.TextArea
        className={styles.输入}
        variant='borderless'
        autoSize={{ minRows: 5, maxRows: 12 }}
        spellCheck={false}
        aria-label={名称}
        placeholder={示例}
        disabled={disabled}
        status={问题 ? 'error' : undefined}
        value={文本}
        onChange={(e) => 更新(e.target.value)}
      />
      {问题 && <div className={styles.宏错误}>{问题}</div>}
      {提醒 && <div className={styles.宏提醒}>{提醒}</div>}
      {children}
    </div>
  )
}
