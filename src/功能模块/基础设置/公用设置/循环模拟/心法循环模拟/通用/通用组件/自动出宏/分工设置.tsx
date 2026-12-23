import React, { useMemo } from 'react'
import { Button, Checkbox, Input, InputNumber, Segmented, Select, Tooltip } from 'antd'
import { 生成id } from '@/工具函数/本地存储'
import { 分配动作, 找同段 } from '../../宏解释/方案/分工'
import type { 手打影响, 辅助宏设置 } from '../../宏解释/方案/类型'
import type { 出宏设置 } from './存储'
import styles from './index.module.less'

/** 不是玩家按的技能，不能选 */
const 不可选 = ['特效腰坠', '触发橙武']

export const 有橙武 = (技能列: string[]) => 技能列.includes('触发橙武')

export const 段有效 = (项: 辅助宏设置, 总数: number) =>
  项.从 >= 1 && 项.到 >= 项.从 && 项.到 <= 总数

/** 这次生成真正要用的辅助宏：没填好的不算，橙武宏排最前 */
export const 取有效辅助宏 = (设置: 出宏设置, 技能列: string[]): 辅助宏设置[] => [
  ...(设置.橙武宏 && 有橙武(技能列)
    ? [{ id: '橙武', 名称: '橙武宏', 方式: '橙武' as const, 技能: [], 从: 0, 到: 0 }]
    : []),
  ...设置.手打成宏
    .filter(
      (技能) =>
        设置.手打技能.includes(技能) && 技能列.includes(技能) && 设置.手打影响[技能] !== '不会',
    )
    .map((技能) => ({
      id: '爆发·' + 技能,
      名称: 技能 + '爆发宏',
      方式: '爆发' as const,
      技能: [技能],
      从: 0,
      到: 0,
    })),
  ...设置.辅助宏.filter((项) =>
    项.方式 === '技能' ? 项.技能.some((技能) => 技能列.includes(技能)) : 段有效(项, 技能列.length),
  ),
]

/** 起手宏要不要放手打的技能，和主宏分开设 */
export function 起手手打({
  设置,
  更改,
  disabled,
}: Pick<分工设置属性, '设置' | '更改' | 'disabled'>) {
  return (
    <div className={styles.分工行}>
      <Tooltip title='只管起手宏。排除：起手时这些技能也由你自己按。写进起手宏：起手时由宏放，换到主宏以后才由你手打'>
        <span>起手宏里的手打技能</span>
      </Tooltip>
      <Segmented
        size='small'
        disabled={disabled}
        value={设置.起手含手打 ? '写进' : '排除'}
        options={[
          { label: '排除，我自己按', value: '排除' },
          { label: '写进起手宏', value: '写进' },
        ]}
        onChange={(值) => 更改({ 起手含手打: 值 === '写进' })}
      />
    </div>
  )
}

interface 分工设置属性 {
  设置: 出宏设置
  更改: (新: Partial<出宏设置>) => void
  技能列: string[]
  disabled: boolean
}

export default function 分工设置({ 设置, 更改, 技能列, disabled }: 分工设置属性) {
  const 选项 = useMemo(() => {
    const 次数 = new Map<string, number>()
    for (const 技能 of 技能列) 次数.set(技能, (次数.get(技能) ?? 0) + 1)
    return [...次数]
      .filter(([技能]) => !不可选.includes(技能))
      .map(([技能, 数]) => ({ value: 技能, label: `${技能} ×${数}` }))
  }, [技能列])
  const 有效 = 取有效辅助宏(设置, 技能列)
  const 分工 = 分配动作(技能列, 设置.手打技能, 有效)
  const 改宏 = (id: string, 新: Partial<辅助宏设置>) =>
    更改({ 辅助宏: 设置.辅助宏.map((项) => (项.id === id ? { ...项, ...新 } : 项)) })

  const 说明文字 = (项: 辅助宏设置) => {
    const 序 = 有效.indexOf(项)
    if (项.方式 === '循环段' && !段有效(项, 技能列.length))
      return `请填 1～${技能列.length} 之间的一段，按循环里的先后次序数（换行不算）`
    if (序 < 0) return '先选几个技能'
    const 个数 = 分工.filter((归) => 归 === 序 + 1).length
    const 归它 = 个数 ? `共放 ${个数} 个技能` : '这些技能已经归手打或别的辅助宏了'
    if (项.方式 === '技能') return 归它
    const 段 = 技能列.slice(项.从 - 1, 项.到)
    const 预览 = 段.length > 12 ? [...段.slice(0, 8), '…', ...段.slice(-3)] : 段
    const 处 = 找同段(技能列, 项.从, 项.到).length
    return `${预览.join(' → ')}（${处 > 1 ? `同样的段共 ${处} 处，` : ''}${归它}）`
  }

  return (
    <div className={styles.分工}>
      <div className={styles.分工行}>
        <Tooltip title='这些技能不写进任何宏，由你自己按；DPS 照样计入。出宏时会看它在循环里前后固定搭配什么、给什么 Buff，定出好记的按法，再让宏跟着它变'>
          <span className={styles.分工名}>手打技能</span>
        </Tooltip>
        <Select
          mode='multiple'
          size='small'
          allowClear
          className={styles.选择}
          placeholder='不选就全部写进宏'
          aria-label='手打技能'
          disabled={disabled}
          options={选项}
          value={设置.手打技能}
          onChange={(手打技能) => 更改({ 手打技能 })}
        />
      </div>
      {设置.手打技能.some((技能) => 技能列.includes(技能)) && (
        <起手手打 设置={设置} 更改={更改} disabled={disabled} />
      )}
      {设置.手打技能
        .filter((技能) => 技能列.includes(技能))
        .map((技能) => (
          <div key={技能} className={styles.分工行}>
            <span className={styles.分工名} />
            <Tooltip title='会变：宏等看到它的 Buff（或你放出它）才打后面的爆发，晚点按也接得住。不变：宏不看它的 Buff，照平时的次序打。自动：哪种 DPS 高用哪种'>
              <span>按了「{技能}」循环</span>
            </Tooltip>
            <Segmented
              size='small'
              disabled={disabled}
              value={设置.手打影响[技能] ?? '自动'}
              options={[
                { label: '自动判断', value: '自动' },
                { label: '会变', value: '会' },
                { label: '不变', value: '不会' },
              ]}
              onChange={(值) => {
                const { [技能]: _旧, ...其余 } = 设置.手打影响
                更改({
                  手打影响: 值 === '自动' ? 其余 : { ...其余, [技能]: 值 as 手打影响 },
                })
              }}
            />
            {设置.手打影响[技能] !== '不会' && (
              <Tooltip title='它和后面固定接的爆发写进一个单独的宏：到时机按住这个宏，放完几个技能再换回主宏。会另算一套自己按它的来比 DPS'>
                <Checkbox
                  checked={设置.手打成宏.includes(技能)}
                  disabled={disabled}
                  onChange={(e) =>
                    更改({
                      手打成宏: e.target.checked
                        ? [...设置.手打成宏, 技能]
                        : 设置.手打成宏.filter((项) => 项 !== 技能),
                    })
                  }
                >
                  做成爆发宏
                </Checkbox>
              </Tooltip>
            )}
          </div>
        ))}
      {有橙武(技能列) && (
        <div className={styles.分工行}>
          <span className={styles.分工名}>橙武宏</span>
          <Checkbox
            checked={设置.橙武宏}
            disabled={disabled}
            onChange={(e) => 更改({ 橙武宏: e.target.checked })}
          >
            橙武特效期间换成单独的宏，特效消失后换回主宏
          </Checkbox>
        </div>
      )}
      {设置.辅助宏.map((项) => (
        <div key={项.id} className={styles.辅助宏}>
          <div className={styles.分工行}>
            <Input
              size='small'
              className={styles.名称}
              value={项.名称}
              maxLength={12}
              disabled={disabled}
              aria-label='辅助宏名称'
              onChange={(e) => 改宏(项.id, { 名称: e.target.value })}
            />
            <Segmented
              size='small'
              disabled={disabled}
              value={项.方式}
              options={[
                { label: '代替几个技能', value: '技能' },
                { label: '代替一段循环', value: '循环段' },
              ]}
              onChange={(值) => 改宏(项.id, { 方式: 值 as 辅助宏设置['方式'] })}
            />
            <Button
              size='small'
              type='text'
              danger
              disabled={disabled}
              onClick={() => 更改({ 辅助宏: 设置.辅助宏.filter(({ id }) => id !== 项.id) })}
            >
              删除
            </Button>
          </div>
          {项.方式 === '技能' ? (
            <Select
              mode='multiple'
              size='small'
              allowClear
              className={styles.选择}
              placeholder='选这个宏负责的技能'
              aria-label='辅助宏技能'
              disabled={disabled}
              options={选项}
              value={项.技能}
              onChange={(技能) => 改宏(项.id, { 技能 })}
            />
          ) : (
            <div className={styles.分工行}>
              <span>第</span>
              <InputNumber
                size='small'
                min={1}
                max={技能列.length}
                precision={0}
                disabled={disabled}
                aria-label='从第几个技能'
                value={项.从}
                onChange={(值) => 改宏(项.id, { 从: 值 ?? 1 })}
              />
              <span>到第</span>
              <InputNumber
                size='small'
                min={1}
                max={技能列.length}
                precision={0}
                disabled={disabled}
                aria-label='到第几个技能'
                value={项.到}
                onChange={(值) => 改宏(项.id, { 到: 值 ?? 1 })}
              />
              <span>个技能</span>
            </div>
          )}
          <span className={styles.说明}>{说明文字(项)}</span>
        </div>
      ))}
      <div>
        <Tooltip title='主宏之外再加一个宏，代替循环里的几个技能或一段循环；想加几个都行'>
          <Button
            size='small'
            disabled={disabled}
            onClick={() =>
              更改({
                辅助宏: [
                  ...设置.辅助宏,
                  {
                    id: 生成id(),
                    名称: `辅助宏 ${设置.辅助宏.length + 1}`,
                    方式: '技能',
                    技能: [],
                    从: 1,
                    到: Math.min(10, 技能列.length),
                  },
                ],
              })
            }
          >
            + 加一个辅助宏
          </Button>
        </Tooltip>
      </div>
    </div>
  )
}
