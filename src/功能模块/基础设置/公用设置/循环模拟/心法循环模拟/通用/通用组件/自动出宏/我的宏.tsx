import React, { useContext, useEffect, useMemo, useRef, useState } from 'react'
import 模拟器上下文 from '@/功能模块/基础设置/公用设置/循环模拟/context'
import { Alert, Button, Checkbox, Input, InputNumber, Segmented, Select, Tooltip } from 'antd'
import { 解析宏 } from '../../宏解释/核心/解析'
import { 基础宏候选 } from '../../宏解释/方案/候选'
import type { 打宏结果, 打宏请求 } from '../../宏解释/方案/打宏'
import type { 基础宏 } from '../../宏解释/方案/类型'
import { 宏字数上限 } from '../../宏解释/方案/类型'
import { 创建宏任务 } from '../../宏解释/工具/运行任务'
import type { 心法说明 } from '../../宏解释/类型'
import { 取线程数 } from '@/工具函数/线程数'
import { 开始打宏, 多线程打宏 } from './打宏任务'
import { 用法列表 } from './index'
import type { 我的宏设置, 出宏设置 } from './存储'
import { 起手手打 } from './分工设置'
import styles from './index.module.less'

/** 找手打时机花多少秒 */
const 找时机秒 = 30

/** 读一个宏，返回里面的技能；写得不对时返回错误 */
const 检查 = (文本: string, 说明: 心法说明): { 技能: string[]; 错误?: string } => {
  if (!文本.trim()) return { 技能: [] }
  try {
    const { 页 } = 解析宏(文本, 说明)
    if (页.length > 1) return { 技能: [], 错误: '一个框里只放一个宏，不要写 #page' }
    if (页[0].语句.some((行) => 行.命令 === 'mcast'))
      return { 技能: [], 错误: '这里不支持 /mcast，请直接写技能' }
    const 技能 = [...new Set(页[0].语句.flatMap((行) => ('技能' in 行 ? [行.技能] : [])))]
    if (文本.trim().length > 宏字数上限) return { 技能, 错误: `超过 ${宏字数上限} 字` }
    return { 技能 }
  } catch (错误) {
    return { 技能: [], 错误: (错误 as Error).message }
  }
}

/** 填好的部分；什么都没填时返回 undefined */
export const 取基础宏 = (我的宏: 我的宏设置): 基础宏 | undefined => {
  const { 分体态, 起手, 主, 体态 } = 我的宏
  // 没选过，或者选的技能已经不在起手宏里：默认按到第一行的技能
  const 技能列 = 起手.split('\n').flatMap((行) => 行.trim().match(/[^\s\]]+$/) ?? [])
  const 按到 =
    typeof 我的宏.按到 === 'number' || 技能列.includes(我的宏.按到) ? 我的宏.按到 : 技能列[0]
  const 有主 = 分体态 ? Object.values(体态).some((文本) => 文本.trim()) : !!主.trim()
  if (!有主) return undefined
  return {
    ...(起手.trim() ? { 起手, 按到 } : {}),
    ...(分体态 ? { 体态 } : { 主 }),
  }
}

interface 我的宏属性 {
  心法: string
  设置: 出宏设置
  更改: (新: Partial<出宏设置> | ((旧: 出宏设置) => Partial<出宏设置>)) => void
  请求: Omit<打宏请求, '候选' | '秒'>
  /** 当前循环的秒伤，没有循环时不比 */
  有循环: boolean
  常用技能: string[]
  disabled: boolean
  放进模拟器: (序列: string[]) => void
}

export default function 我的宏({
  心法,
  设置,
  更改,
  请求,
  有循环,
  常用技能,
  disabled,
  放进模拟器,
}: 我的宏属性) {
  const { 我的宏 } = 设置
  const 改 = (新: Partial<我的宏设置>) => 更改({ 我的宏: { ...我的宏, ...新 } })
  const [说明, 设置说明] = useState<心法说明>()
  const [错误, 设置错误] = useState('')
  const [结果, 设置结果] = useState<打宏结果>()
  const [在打, 设置在打] = useState(false)
  const { 起手Buff配置, 更新起手Buff配置 } = useContext(模拟器上下文)
  /** 刚加了起手Buff，等模拟参数更新后自动再打一遍 */
  const 待重打 = useRef(false)

  const 参数文本 = JSON.stringify(请求.参数)
  useEffect(() => {
    let 有效 = true
    const 任务 = 创建宏任务({ 类型: '说明', 心法, 参数: JSON.parse(参数文本) })
    任务.结果
      .then((回复) => {
        if (!有效) return
        设置说明(回复.说明)
        if (!回复.说明?.翻页体态)
          更改((旧) => (旧.我的宏.分体态 ? { 我的宏: { ...旧.我的宏, 分体态: false } } : {}))
      })
      .catch((异常: Error) => {
        if (有效) 设置错误(异常.message)
      })
    return () => {
      有效 = false
      任务.取消()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 更改每次渲染都是新的，只会用到最新设置
  }, [心法, 参数文本])

  // 宏、配装或循环改了，之前打出来的就不算数了
  const 宏文本 = JSON.stringify([我的宏, 设置.起手含手打, 参数文本])
  useEffect(() => 设置结果(undefined), [宏文本])

  const 页名列 = 说明?.翻页体态 ? Object.keys(说明.翻页体态) : []
  const 分体态 = 我的宏.分体态 && 页名列.length > 0
  const 起手检查 = useMemo(
    () => (说明 ? 检查(我的宏.起手, 说明) : { 技能: [] as string[], 错误: undefined }),
    [我的宏.起手, 说明],
  )
  const 按技能 = typeof 我的宏.按到 === 'string'
  const 按到 =
    按技能 && !起手检查.技能.includes(我的宏.按到 as string) ? 起手检查.技能[0] : 我的宏.按到

  const 框 = (键: string, 名称: string, 文本: string, 更新: (文本: string) => void) => {
    const 问题 = 说明 ? 检查(文本, 说明).错误 : undefined
    return (
      <div key={键} className={styles.宏}>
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
          placeholder={说明?.示例}
          disabled={disabled}
          status={问题 ? 'error' : undefined}
          value={文本}
          onChange={(e) => 更新(e.target.value)}
        />
        {问题 && <div className={styles.宏错误}>{问题}</div>}
      </div>
    )
  }

  const 基础 = 取基础宏({ ...我的宏, 分体态, 按到 })
  const 全部文本 = [
    我的宏.起手,
    ...(分体态 ? 页名列.map((页名) => 我的宏.体态[页名] ?? '') : [我的宏.主]),
  ]
  const 主宏技能 = 说明 ? 全部文本.slice(1).flatMap((文本) => 检查(文本, 说明).技能) : []
  /** 腰坠，加上常用、但主宏里没写的技能 */
  const 默认手打 = (说明?.技能 ?? []).filter(
    (技能) => 技能 === '特效腰坠' || (常用技能.includes(技能) && !主宏技能.includes(技能)),
  )
  const 手打 = 我的宏.手打?.filter((技能) => 说明?.技能.includes(技能)) ?? 默认手打
  const 有错 = !!说明 && 全部文本.some((文本) => 检查(文本, 说明).错误)

  const 打 = async () => {
    if (!说明 || !基础) return
    设置在打(true)
    设置错误('')
    设置结果(undefined)
    try {
      const 打宏参数 = {
        ...请求,
        起手含手打: 设置.起手含手打 && !!基础.起手?.trim(),
        候选: 基础宏候选(基础, 分体态 ? 说明.翻页体态 : undefined),
        秒: 我的宏.秒,
      }
      设置结果(
        手打.length
          ? await 多线程打宏(
              { ...打宏参数, 找手打: { 技能: 手打, 预算毫秒: 找时机秒 * 1000 } },
              取线程数(设置.线程数),
            )
          : await 开始打宏(打宏参数),
      )
    } catch (异常) {
      设置错误(异常 instanceof Error ? 异常.message : '生成循环失败')
    } finally {
      设置在打(false)
    }
  }

  useEffect(() => {
    if (!待重打.current) return
    待重打.current = false
    打()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在模拟参数更新后重打一次
  }, [参数文本])
  const 缺浮空 = 心法 === '凌海诀' && !起手Buff配置?.浮游天地
  const 奇穴: string[] = 请求.参数.奇穴 ?? []
  const 浮空起手 = () => {
    待重打.current = true
    const 浮空: typeof 起手Buff配置 = { ...起手Buff配置 }
    // 游仙和抟空要点了奇穴，浮游时才会有
    for (const 名称 of ['浮游天地', ...['游仙', '抟空'].filter((项) => 奇穴.includes(项))])
      // 开打前 1 秒刚浮空
      浮空[名称] ??= { 名称, 类型: '自身', 层数: 1, 获得时间: -16 }
    更新起手Buff配置(浮空)
  }

  return (
    <div className={styles.分工}>
      <div className={styles.分工行}>
        <span className={styles.分工名}>我的宏</span>
        {页名列.length > 0 && (
          <Segmented
            size='small'
            disabled={disabled}
            value={分体态 ? '分' : '不分'}
            options={[
              { label: '每个动作条各一个宏', value: '分' },
              { label: '只有一个宏', value: '不分' },
            ]}
            onChange={(值) => 改({ 分体态: 值 === '分' })}
          />
        )}
        <span className={styles.说明}>
          把你平时用的宏贴进来，可以看它会打出什么循环，也可以让出宏从它开始改
        </span>
      </div>
      <div className={styles.宏列}>
        {框('起手', '起手宏（可以不填）', 我的宏.起手, (起手) => 改({ 起手 }))}
        {分体态
          ? 页名列.map((页名) =>
              框(页名, `${页名} 动作条`, 我的宏.体态[页名] ?? '', (文本) =>
                改({ 体态: { ...我的宏.体态, [页名]: 文本 } }),
              ),
            )
          : 框('主', '主宏', 我的宏.主, (主) => 改({ 主 }))}
      </div>
      {!!我的宏.起手.trim() && (
        <div className={styles.分工行}>
          <span>起手宏按到</span>
          <Select
            size='small'
            className={styles.名称}
            aria-label='起手宏按到'
            disabled={disabled}
            value={按技能 ? 按到 : 0}
            options={[
              ...起手检查.技能.map((技能) => ({ value: 技能, label: `放出 ${技能}` })),
              { value: 0, label: '放够几个技能' },
            ]}
            onChange={(值) => 改({ 按到: typeof 值 === 'string' ? 值 : 8 })}
          />
          {!按技能 && (
            <InputNumber
              size='small'
              min={1}
              max={100}
              precision={0}
              aria-label='起手宏放几个技能'
              disabled={disabled}
              value={我的宏.按到 as number}
              onChange={(值) => 值 && 改({ 按到: 值 })}
            />
          )}
          <span>，然后换主宏</span>
        </div>
      )}
      <div className={styles.分工行}>
        <Tooltip title='你的宏原样不动，自动找这些技能插在什么时候 DPS 最高。没有好处的不会按。清空就只按宏'>
          <span>自己手打</span>
        </Tooltip>
        <Select
          mode='multiple'
          size='small'
          allowClear
          className={styles.选择}
          placeholder='不选就只按宏'
          aria-label='我的宏手打技能'
          disabled={disabled || 在打 || !说明}
          options={(说明?.技能 ?? []).map((技能) => ({ value: 技能, label: 技能 }))}
          value={手打}
          onChange={(值) => 改({ 手打: 值 })}
        />
        {我的宏.手打 && (
          <Button
            size='small'
            type='link'
            disabled={disabled || 在打}
            onClick={() => 改({ 手打: undefined })}
          >
            恢复默认
          </Button>
        )}
      </div>
      {手打.length > 0 && !!我的宏.起手.trim() && (
        <起手手打 设置={设置} 更改={更改} disabled={disabled || 在打} />
      )}
      <div className={styles.分工行}>
        <Button size='small' loading={在打} disabled={!基础 || !说明 || 有错} onClick={打}>
          用我的宏生成循环
        </Button>
        <InputNumber
          size='small'
          min={10}
          max={900}
          precision={0}
          suffix='秒'
          className={styles.名称}
          aria-label='生成多少秒的循环'
          value={我的宏.秒}
          onChange={(值) => 值 && 改({ 秒: 值 })}
        />
        <Tooltip title='出宏时不从零找，而是在你的宏上改条件、换次序。每个动作条各一个宏时，2 键、伪一键和多段宏从它们开始改；只有一个宏时，1 键、2 键和多段宏从它开始改'>
          <Checkbox
            checked={设置.从我的宏改}
            disabled={disabled}
            onChange={(e) => 更改({ 从我的宏改: e.target.checked })}
          >
            出宏时从我的宏开始改
          </Checkbox>
        </Tooltip>
      </div>
      {在打 && 手打.length > 0 && (
        <span className={styles.说明}>正在试手打的时机，约 {找时机秒} 秒</span>
      )}
      {错误 && <Alert type='error' showIcon message={错误} />}
      {结果 && (
        <Alert
          type={结果.卡住 || 结果.没换主宏 ? 'warning' : 'success'}
          showIcon
          message={`${Math.round(结果.战斗时间)} 秒放了 ${结果.序列.length} 个技能，${结果.秒伤} DPS`}
          description={
            <>
              {结果.卡住 && <div>打到后面超过 10 秒放不出技能，循环在那里断了。</div>}
              {结果.没换主宏 && (
                <div>
                  起手宏一直没放出「{按到}」，所以没换到主宏。
                  {缺浮空
                    ? '现在是从地面、没有浮空的状态开打的。'
                    : '请检查这一行的条件，或者开打前的「起手Buff」。'}
                  {心法 === '凌海诀' &&
                    !奇穴.includes('抟空') &&
                    '当前奇穴没点抟空，浮游后的海运南冥不给梦悠，起手很难叠出风驰。'}
                  {缺浮空 && (
                    <Button size='small' type='link' onClick={浮空起手}>
                      加上浮空起手再打一遍
                    </Button>
                  )}
                </div>
              )}
              <div>
                按模拟器里的奇穴打：{奇穴.join('、')}
                。导入循环会换成那条循环的奇穴，要改请点「奇穴」。
              </div>
              {结果.手打 && (
                <>
                  <div>
                    只按宏 {结果.手打.只按宏秒伤} DPS，加上手打{' '}
                    {(结果.秒伤 / 结果.手打.只按宏秒伤 - 1 >= 0 ? '+' : '') +
                      ((结果.秒伤 / 结果.手打.只按宏秒伤 - 1) * 100).toFixed(2)}
                    %。下面是每次手打的时间：
                  </div>
                  {结果.手打.用法
                    .filter((项) => 项.用法.length)
                    .map((项) => (
                      <div key={项.技能}>
                        {项.技能} {项.用法.length} 次
                        <用法列表 用法={项.用法} />
                      </div>
                    ))}
                  {结果.手打.规律.length > 0 && (
                    <div>
                      不想看时间的话，照这个规律按有 {结果.手打.规律秒伤} DPS（条件写法和宏一样）：
                      <pre className={styles.文本}>
                        {结果.手打.规律
                          .map((项) => `${项.条件 || '能放就放'} → ${项.技能}`)
                          .join('\n')}
                      </pre>
                    </div>
                  )}
                  {结果.手打.用法.some((项) => !项.用法.length) && (
                    <div>
                      按了也不会更高，所以没按：
                      {结果.手打.用法
                        .filter((项) => !项.用法.length)
                        .map((项) => 项.技能)
                        .join('、')}
                      {结果.手打.用法.some((项) => 项.技能 === '特效腰坠' && !项.用法.length) &&
                        '（特效腰坠要先在配装里换上才有伤害）'}
                    </div>
                  )}
                </>
              )}
            </>
          }
          action={
            <Button size='small' type='primary' onClick={() => 放进模拟器(结果.序列)}>
              {有循环 ? '换掉当前循环' : '放进循环模拟器'}
            </Button>
          }
        />
      )}
    </div>
  )
}
