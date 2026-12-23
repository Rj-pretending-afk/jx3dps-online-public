import React, { useEffect, useState } from 'react'
import { Button, Tooltip } from 'antd'
import type { 可用增益, 列增益请求 } from '../../宏解释/方案/可用增益'
import { 列增益 } from './打宏任务'
import type { 出宏设置 } from './存储'
import styles from './index.module.less'

/** 循环改动后等这么久再重新列，免得连着改时反复算 */
const 等待毫秒 = 600

interface Buff清单属性 {
  设置: 出宏设置
  更改: (新: Partial<出宏设置>) => void
  /** 没有能正常模拟的循环时不填 */
  请求?: Omit<列增益请求, '列增益'>
  open: boolean
  disabled: boolean
}

/** 出宏时可能写进条件的 Buff，点一下就不许用 */
export default function Buff清单({ 设置, 更改, 请求, open, disabled }: Buff清单属性) {
  const [全部, 设置全部] = useState<可用增益[]>()
  const [错误, 设置错误] = useState('')
  const { 不用增益, 用未核对增益 } = 设置

  useEffect(() => {
    if (!open || disabled || !请求) return
    const 控制 = new AbortController()
    const 定时 = setTimeout(() => {
      列增益({ ...structuredClone(请求), 列增益: true }, 控制.signal)
        .then((列) => {
          设置全部(列)
          设置错误('')
        })
        .catch((异常) => {
          if (!控制.signal.aborted) 设置错误(异常 instanceof Error ? 异常.message : '列不出来')
        })
    }, 等待毫秒)
    return () => {
      clearTimeout(定时)
      控制.abort()
    }
  }, [请求, open, disabled])

  if (!请求) return null
  const 列 = (全部 ?? []).filter((项) => 用未核对增益 || !项.未核对)
  const 键列 = 列.map((项) => 项.键)
  // 别的循环里排除的也留着显示，不然没处取消
  const 另外 = 不用增益.filter((键) => !键列.includes(键))
  const 切换 = (键: string) =>
    更改({
      不用增益: 不用增益.includes(键) ? 不用增益.filter((项) => 项 !== 键) : [...不用增益, 键],
    })
  const 按钮 = (键: string, 名称: string, 提示: string) => {
    const 不用 = 不用增益.includes(键)
    return (
      <Tooltip key={键} title={`${提示}。${不用 ? '点一下恢复' : '点一下不许用'}`}>
        <Button
          size='small'
          type={不用 ? 'dashed' : 'default'}
          danger={不用}
          disabled={disabled}
          aria-pressed={不用}
          className={不用 ? styles.不用 : undefined}
          onClick={() => 切换(键)}
        >
          {名称}
        </Button>
      </Tooltip>
    )
  }
  const 说明 = (项: 可用增益) =>
    [
      `循环里约 ${Math.round(项.占比 * 100)}% 的时刻有`,
      项.能判时间 ? '能判断剩余时间' : '只判断有没有和层数',
      项.未核对 ? '名称还没和游戏核对过' : '',
    ]
      .filter(Boolean)
      .join('，')

  return (
    <div className={styles.辅助宏}>
      <div className={styles.分工行}>
        <span>宏里可能用到的 Buff</span>
        <span className={styles.说明}>
          {全部
            ? `点一下就不许用（划掉的不会写进宏，也不会用来换宏）。已排除 ${不用增益.length} 个`
            : 错误
              ? ''
              : '正在从当前循环里找…'}
        </span>
        {列.length > 0 && (
          <Button
            size='small'
            type='text'
            disabled={disabled}
            onClick={() => 更改({ 不用增益: [...new Set([...不用增益, ...键列])] })}
          >
            全部不用
          </Button>
        )}
        {不用增益.length > 0 && (
          <Button
            size='small'
            type='text'
            disabled={disabled}
            onClick={() => 更改({ 不用增益: [] })}
          >
            全部恢复
          </Button>
        )}
      </div>
      {错误 && <span className={styles.宏错误}>列不出 Buff：{错误}</span>}
      {(['自身', '目标'] as const).map((对象) => {
        const 组 = 列.filter((项) => 项.对象 === 对象)
        return (
          组.length > 0 && (
            <div key={对象} className={styles.分工行}>
              <span className={styles.分工名}>{对象}</span>
              {组.map((项) => 按钮(项.键, 项.名称 + (项.未核对 ? ' ?' : ''), 说明(项)))}
            </div>
          )
        )
      })}
      {全部 && 另外.length > 0 && (
        <div className={styles.分工行}>
          <span className={styles.分工名}>其他</span>
          {另外.map((键) => 按钮(键, 键.replace(':', '·'), '这条循环用不到，以前排除的'))}
        </div>
      )}
      {全部 && !用未核对增益 && 全部.some((项) => 项.未核对) && (
        <span className={styles.说明}>
          另有 {全部.filter((项) => 项.未核对).length} 个 Buff
          名称没和游戏核对过，默认不用；勾上「也用没核对过名称的 Buff」后会列在这里（带 ?）
        </span>
      )}
    </div>
  )
}
