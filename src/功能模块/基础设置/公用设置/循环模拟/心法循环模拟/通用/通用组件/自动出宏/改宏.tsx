import React, { useEffect, useState } from 'react'
import { Alert, Button, InputNumber, Popconfirm, Select, Space } from 'antd'
import type { 按键段, 方案存档, 方案结果, 辅助宏设置 } from '../../宏解释/方案/类型'
import { 创建宏任务 } from '../../宏解释/工具/运行任务'
import type { 心法说明 } from '../../宏解释/类型'
import { 写法文本 } from './存储'
import type { 改宏草稿 } from './存储'
import 宏输入, { 检查 } from './宏输入'
import { 用法列表 } from './index'
import styles from './index.module.less'

const 起手名 = '起手宏'
const 不限次数 = 1e9

interface 改宏属性 {
  心法: string
  参数: Record<string, any>
  草稿: 改宏草稿
  /** 眼下最高的那套 */
  最好: 方案结果
  /** 出宏时的辅助宏，次序和存档里的一致 */
  辅助宏: 辅助宏设置[]
  /** 正在模拟这一份时，走到哪一步 */
  进度?: string
  错误?: string
  /** 现在不能模拟的原因 */
  不能模拟?: string
  更改: (存档: 方案存档) => void
  模拟: () => void
  停止: () => void
  恢复: () => void
  删除: () => void
  /** 对打出来的结果还能做什么 */
  操作: (结果: 方案结果) => React.ReactNode
}

/** 每次按辅助宏放出了什么，一样的合起来数 */
const 归并用法 = (用法: { 技能: string[] }[]) => {
  const 表 = new Map<string, number>()
  for (const { 技能 } of 用法) {
    const 串 = 技能.join(' → ')
    表.set(串, (表.get(串) ?? 0) + 1)
  }
  return [...表].sort((左, 右) => 右[1] - 左[1]).slice(0, 3)
}
const 换 = <T,>(列: T[], 序: number, 新: T) => 列.map((旧, i) => (i === 序 ? 新 : 旧))
const 比 = (新: number, 旧: number) => {
  const 差 = (新 / 旧 - 1) * 100
  if (Math.abs(差) < 0.005) return '一样'
  return `${差 >= 0 ? '高' : '低'} ${Math.abs(差).toFixed(2)}%`
}

/** 在算出来的宏上自己改，边写边存，再照原样模拟一遍 */
export default function 改宏({
  心法,
  参数,
  草稿,
  最好,
  辅助宏,
  进度,
  错误,
  不能模拟,
  更改,
  模拟,
  停止,
  恢复,
  删除,
  操作,
}: 改宏属性) {
  const { 存档 } = 草稿
  const [说明, 设置说明] = useState<心法说明>()
  const [读取错误, 设置读取错误] = useState('')
  const 参数文本 = JSON.stringify(参数)
  useEffect(() => {
    let 有效 = true
    const 任务 = 创建宏任务({ 类型: '说明', 心法, 参数: JSON.parse(参数文本) })
    任务.结果
      .then((回复) => 有效 && 设置说明(回复.说明))
      .catch((异常: Error) => 有效 && 设置读取错误(异常.message))
    return () => {
      有效 = false
      任务.取消()
    }
  }, [心法, 参数文本])

  const 查 = (文本: string): { 技能: string[]; 错误?: string } => {
    if (!文本.trim()) return { 技能: [], 错误: '不能留空' }
    return 说明 ? 检查(文本, 说明, true) : { 技能: [] }
  }
  const 页名 = (体态: number) =>
    Object.entries(说明?.翻页体态 ?? {}).find(([, 值]) => 值 === 体态)?.[0] ?? `体态 ${体态}`
  /** 循环里没有归它放的技能，本来就是空的 */
  const 有辅 = 存档.辅.map((文本, 序) => !!文本 || !!最好.存档?.辅[序])
  const 有错 = [...存档.宏, ...存档.辅.filter((_, 序) => 有辅[序])].some((文本) => 查(文本).错误)

  const 头 = 存档.段.length > 1 ? 存档.段[0] : undefined
  const 改头 = (新: Partial<按键段>) =>
    更改({ ...存档, 段: [{ ...存档.段[0], ...新 }, ...存档.段.slice(1)] })
  const 起手号 = 存档.位.findIndex((项) => 存档.名称[项.键] === 起手名)
  const 换宏技能 = [
    ...new Set([...(头?.直到 ? [头.直到] : []), ...(起手号 < 0 ? [] : 查(存档.宏[起手号]).技能)]),
  ]

  const 上次 = 草稿.模拟
  const 没变 = 上次?.写法 === 写法文本(存档)
  const 提醒 = (行列?: string[]) =>
    没变 && !!行列?.length ? (
      <>
        这些行一次都没放出来：
        {行列.map((行, i) => (
          <div key={i}>{行}</div>
        ))}
      </>
    ) : undefined

  return (
    <div className={styles.辅助宏}>
      <div className={styles.分工行}>
        <span className={styles.宏名}>我改的宏</span>
        <span className={styles.说明}>每打一个字就存，关掉网页也在</span>
      </div>
      <div className={styles.宏列}>
        {存档.位.map(({ 键, 体态 }, 序) => (
          <宏输入
            key={'主' + 序}
            名称={存档.名称[键] + (体态 === undefined ? '' : ` · ${页名(体态)} 动作条`)}
            文本={存档.宏[序]}
            问题={查(存档.宏[序]).错误}
            提醒={提醒(上次?.结果.没放的行?.宏[序])}
            示例={说明?.示例}
            更新={(文本) => 更改({ ...存档, 宏: 换(存档.宏, 序, 文本) })}
          />
        ))}
        {存档.辅.map(
          (文本, 序) =>
            有辅[序] && (
              <宏输入
                key={'辅' + 序}
                名称={辅助宏[序]?.名称 || '辅助宏'}
                文本={文本}
                问题={查(文本).错误}
                提醒={提醒(上次?.结果.没放的行?.辅[序])}
                示例={说明?.示例}
                更新={(新) => 更改({ ...存档, 辅: 换(存档.辅, 序, 新) })}
              >
                {!!存档.爆发个数?.[序] && (
                  <div className={styles.宏尾}>
                    <span>按住放完</span>
                    <InputNumber
                      size='small'
                      min={1}
                      max={30}
                      precision={0}
                      aria-label={`${辅助宏[序]?.名称 || '辅助宏'}放几个技能`}
                      value={存档.爆发个数[序]}
                      onChange={(值) =>
                        值 && 更改({ ...存档, 爆发个数: 换(存档.爆发个数!, 序, 值) })
                      }
                    />
                    <span>个技能，再换回主宏</span>
                  </div>
                )}
              </宏输入>
            ),
        )}
      </div>
      {头 && (
        <div className={styles.分工行}>
          <span>起手宏按到</span>
          <Select
            size='small'
            className={styles.名称}
            aria-label='改过的起手宏按到'
            value={头.直到 ?? ''}
            options={[
              ...换宏技能.map((技能) => ({ value: 技能, label: `放出 ${技能}` })),
              { value: '', label: '放够几个技能' },
            ]}
            onChange={(值) =>
              改头(
                值
                  ? { 直到: 值, 遍: 1, 次数: 不限次数 }
                  : { 直到: undefined, 遍: undefined, 次数: 8 },
              )
            }
          />
          <InputNumber
            size='small'
            min={1}
            max={100}
            precision={0}
            aria-label={头.直到 ? '第几次放出时换' : '起手宏放几个技能后换'}
            value={头.直到 ? (头.遍 ?? 1) : 头.次数}
            onChange={(值) => 值 && 改头(头.直到 ? { 遍: 值 } : { 次数: 值 })}
          />
          <span>{头.直到 ? '次' : '个'}，然后换循环宏</span>
        </div>
      )}
      <Space wrap>
        {进度 ? (
          <Button size='small' danger onClick={停止}>
            停止
          </Button>
        ) : (
          <Button size='small' type='primary' disabled={!说明 || 有错 || !!不能模拟} onClick={模拟}>
            模拟我改的宏
          </Button>
        )}
        <Popconfirm title='换成目前最高的那套？现在写的会被盖掉' onConfirm={恢复}>
          <Button size='small' disabled={!!进度}>
            换回最高的那套
          </Button>
        </Popconfirm>
        <Popconfirm title='不要这份改动了？删了不能恢复' onConfirm={删除}>
          <Button size='small' type='text' danger disabled={!!进度}>
            不改了
          </Button>
        </Popconfirm>
        <span className={styles.说明}>{进度 ?? 不能模拟}</span>
      </Space>
      {(错误 || 读取错误) && <Alert type='error' showIcon message={错误 || 读取错误} />}
      {上次 && !进度 && (
        <Alert
          type={!没变 ? 'info' : !上次.结果.成立 ? 'error' : 上次.采用 ? 'success' : 'warning'}
          showIcon
          message={
            (没变 ? '' : '之后又改过，这是改之前打的：') +
            (上次.结果.成立
              ? `${上次.结果.秒伤} DPS，和当前循环比${比(上次.结果.秒伤, 上次.结果.基准秒伤)}` +
                (上次.之前最高
                  ? `，和之前最高的 ${上次.之前最高} 比${比(上次.结果.秒伤, 上次.之前最高)}`
                  : '')
              : `打不成循环：${上次.结果.原因}`)
          }
          description={
            <>
              <div>
                {上次.采用
                  ? '已经换成最高的一套，下次「接着算」从它往上改。'
                  : 上次.结果.成立
                    ? '没有更高，「接着算」还是从最高的那套开始。你改的留着，可以继续改。'
                    : '这份改动还留着，可以继续改。'}
              </div>
              {上次.结果.辅助
                .filter((项) => 项.文本)
                .map((项) => (
                  <div key={项.id}>
                    {项.名称}按了 {项.用法.length} 次
                    {归并用法(项.用法).map(([串, 次]) => (
                      <div key={串}>
                        {次} 次放出：{串}
                      </div>
                    ))}
                    <用法列表 用法={项.用法} />
                  </div>
                ))}
              {没变 && 上次.结果.按键.length > 0 && 操作(上次.结果)}
            </>
          }
        />
      )}
    </div>
  )
}
