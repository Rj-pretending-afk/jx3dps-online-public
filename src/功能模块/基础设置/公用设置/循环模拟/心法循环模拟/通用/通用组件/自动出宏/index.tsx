import React, { useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import {
  Alert,
  Button,
  Checkbox,
  Drawer,
  InputNumber,
  Popconfirm,
  Progress,
  Segmented,
  Select,
  Space,
  Tag,
  Tooltip,
  message,
} from 'antd'
import { useSelector } from 'react-redux'
import type { RootState } from '@/store'
import { 取线程数, 存线程数, 满核心 } from '@/工具函数/线程数'
import { use心法数据 } from '@/心法模块/心法上下文'
import CycleSimulatorContext from '../../../../context'
import { 循环内容键 } from '../../../../use撤销循环'
import { 生成实际技能序列, 获取实际技能数据 } from '../../通用函数'
import { 创建宏存储 } from '../../宏解释/工具/配置存储'
import { 取辅助宏, 对照方式, 收敛轮数, 已达标 } from '../../宏解释/方案/运行方案'
import type { 任务状态, 方案记录, 结束原因 } from '../../宏解释/方案/运行方案'
import { 循环技能名 } from '../../宏解释/方案/分工'
import { 宏字数上限 } from '../../宏解释/方案/类型'
import type { 手打时机说明, 插入说明, 方案存档, 方案类型, 方案结果 } from '../../宏解释/方案/类型'
import { 开始出宏, 停止出宏, 时长文字, 取记录存储, 订阅出宏, 读取出宏 } from './出宏任务'
import { 创建设置存储, 补全设置, 规则版本 } from './存储'
import type { 出宏档案, 出宏设置 } from './存储'
import 分工设置, { 取有效辅助宏 } from './分工设置'
import Buff清单 from './Buff清单'
import 我的宏, { 取基础宏 } from './我的宏'
import { 开始打宏 } from './打宏任务'
import 改宏 from './改宏'
import { 停止改宏, 取草稿存储, 模拟改宏, 订阅改宏, 读取改宏 } from './改宏任务'
import { 结果候选 } from '../../宏解释/方案/候选'
import styles from './index.module.less'

const 类型表: { 类型: 方案类型; 名称: string; 说明: string }[] = [
  { 类型: '一键', 名称: '1 键宏', 说明: '起手宏之外，全程只按一个宏' },
  {
    类型: '二键',
    名称: '2 键宏',
    说明: '起手宏之外再配两个宏；有双体态的，每个体态 1～2 个',
  },
  {
    类型: '伪一键',
    名称: '伪一键宏',
    说明: '两个体态的动作条，在同一个格子各放一个宏，游戏随体态自动切换，手上仍只按一个键',
  },
  {
    类型: '多段',
    名称: '多段宏',
    说明: '起手宏 + 循环宏，再按爆发、长 CD 技能和 Buff 状态加 1～3 个宏，加了没有提升就不加',
  },
]
const 时间选项 = [
  { label: '1 分钟', value: 60 },
  { label: '2 分钟', value: 120 },
  { label: '5 分钟', value: 300 },
  { label: '15 分钟', value: 900 },
  { label: '30 分钟', value: 1800 },
  { label: '不限时', value: 0 },
]
const 结束文字: Record<结束原因, string> = {
  达标: '已经不低于当前循环的 DPS，不用再算',
  到时: '时间到了，还可以接着算',
  收敛: `连续 ${收敛轮数} 轮没有更好的，先停了`,
  停止: '手动停止，还可以接着算',
  失败: '',
}
/** 短指纹，用来认出「同一条循环、同一套配装和设置」 */
const 指纹 = (文本: string) => {
  let 甲 = 0xdeadbeef
  let 乙 = 0x41c6ce57
  for (let i = 0; i < 文本.length; i++) {
    const 码 = 文本.charCodeAt(i)
    甲 = Math.imul(甲 ^ 码, 2654435761)
    乙 = Math.imul(乙 ^ 码, 1597334677)
  }
  return (甲 >>> 0).toString(36) + (乙 >>> 0).toString(36)
}
const 圈号 = ['①', '②', '③', '④', '⑤', '⑥']

/** 起手宏不算键，不编号 */
const 键号 = ({ 按键 }: 方案结果, 键: number) =>
  按键[键]?.名称 === '起手宏' ? '起手宏' : 圈号[按键[0]?.名称 === '起手宏' ? 键 - 1 : 键]

/** 宏条件说成人话，给手打的人看 */
const 条件说法 = (条件: string) =>
  条件
    .split('&')
    .map((项) => {
      const [, 目标, 类, 名, 比, 值] =
        项.match(
          /^(t?)(nobuff|bufftime|buff|last_skill|skill_notin_cd)[:=]([^<>=]+)([<>=]?)(.*)$/,
        ) ?? []
      if (!类) {
        const [, 充能, 数名, 符, 数] = 项.match(/^(skill_energy:)?([^<>=]+)([<>=])(.*)$/) ?? []
        if (!数名) return 项
        const 量 = 符 === '<' ? `少于 ${数}` : 符 === '>' ? `多于 ${数}` : `是 ${数}`
        return 充能 ? `「${数名}」可用次数${量}` : `${数名}${量}`
      }
      const 谁 = 目标 ? '目标' : '自己'
      const 数 = 比 === '<' ? `少于 ${值}` : 比 === '>' ? `多于 ${值}` : 值
      if (类 === 'last_skill') return `刚放完「${名}」`
      if (类 === 'skill_notin_cd') return `「${名}」好了`
      if (类 === 'nobuff') return `${谁}身上没有「${名}」`
      if (类 === 'bufftime') return `${谁}身上的「${名}」剩余${数} 秒`
      return 比 ? `${谁}身上的「${名}」${数} 层` : `${谁}身上有「${名}」`
    })
    .join('，而且')

const 晚按文字 = ({ 晚按 }: 方案结果) =>
  晚按 && (
    <span className={styles.说明}>
      每次都晚按：
      {晚按.map(({ 秒, 秒伤 }) => `${秒} 秒 ${秒伤 ? `${秒伤} DPS` : '宏会卡住'}`).join('，')}
    </span>
  )
const 时机说法 = ({ 前, 前次, 后, 后次, 增益, 次数 }: 手打时机说明) =>
  [
    前.length ? `前面固定是 ${前.join(' → ')}（${前次}/${次数} 次）` : '前面没有固定搭配',
    后.length ? `后面固定接 ${后.join(' → ')}（${后次}/${次数} 次）` : '后面没有固定搭配',
    增益.length ? `按完多出 ${增益.join('、')}` : '',
  ]
    .filter(Boolean)
    .join('；')

/** 什么时候换哪个宏，一句一条 */
const 换宏说明 = (结果: 方案结果) => {
  const { 段 = [], 按键 } = 结果
  if (!段.length) return []
  const 末 = 段[段.length - 1]
  const 号 = (键: number) => 键号(结果, 键)
  const 句: string[] = []
  if (段.length > 1) {
    const { 直到, 遍 = 1, 次数 } = 段[0]
    const 时机 = 直到 ? `放出${遍 > 1 ? `第 ${遍} 次` : ''}「${直到}」` : `放够 ${次数} 个技能`
    句.push(`开打先按起手宏，${时机}后换 ${号(末.键)}，之后不再按起手宏`)
  }
  for (const { 键, 条件, 技能 } of 末.规则 ?? []) {
    if (条件) {
      const 名 = 条件.slice(条件.indexOf(':') + 1)
      if (条件.startsWith('skill_notin_cd:')) 句.push(`「${名}」好了就按 ${号(键)}`)
      else {
        const 谁 = 条件.startsWith('tbuff:') ? '目标' : '自己'
        句.push(`${谁}身上有「${名}」时按 ${号(键)}，没有时按 ${号(末.键)}`)
      }
    } else 句.push(`放出「${技能}」后${键 === 末.键 ? '换回' : '按'} ${号(键)}`)
  }
  按键.forEach(({ 页 }, 键) => {
    if (页[0].体态 !== undefined && 页.length < 按键[末.键].页.length)
      句.push(`${号(键)} 只用在 ${页[0].页名} 动作条，另一个动作条照样按 ${号(末.键)}`)
  })
  return [...new Set(句)]
}

const 复制 = async (文本: string) => {
  try {
    await navigator.clipboard.writeText(文本)
    message.success('已复制')
  } catch {
    message.error('复制失败，请手动选中文字复制')
  }
}

const 变化文字 = (结果: 方案结果) => {
  const 差 = 结果.秒伤 - 结果.基准秒伤
  const 比 = (差 / 结果.基准秒伤) * 100
  if (Math.abs(比) < 0.005) return { 文字: 'DPS 没有变化', 色: '#389e0d' }
  return 差 < 0
    ? { 文字: `降低 ${-差} DPS（-${(-比).toFixed(2)}%）`, 色: 比 < -5 ? '#cf1322' : '#d46b08' }
    : { 文字: `提高 ${差} DPS（+${比.toFixed(2)}%）`, 色: '#389e0d' }
}

function 宏文本({ 标题, 文本 }: { 标题: string; 文本: string }) {
  return (
    <div className={styles.宏}>
      <div className={styles.宏头}>
        <span className={styles.宏名}>{标题}</span>
        <span className={styles.说明}>
          {文本.length}/{宏字数上限} 字
        </span>
        <Button size='small' onClick={() => 复制(文本)}>
          复制
        </Button>
      </div>
      <pre className={styles.文本}>{文本}</pre>
    </div>
  )
}

const 时刻 = (秒: number) => {
  const 整 = Math.max(0, Math.floor(秒))
  return `${Math.floor(整 / 60)}:${String(整 % 60).padStart(2, '0')}`
}

export function 用法列表({ 用法 }: { 用法: 插入说明[] }) {
  return (
    <div className={styles.次序}>
      {用法.map((项, i) => (
        <Tooltip key={i} title={项.技能.join(' → ')}>
          <Tag>
            {时刻(项.时间)}
            {项.技能.length > 1 ? ` ×${项.技能.length}` : ''}
          </Tag>
        </Tooltip>
      ))}
    </div>
  )
}

const 次数文字 = ({ 次数, 应放 }: { 次数: number; 应放: number }) =>
  次数 < 应放 ? `放出 ${次数}/${应放} 次，其余没赶上` : `${次数} 次`

interface 自动出宏属性 {
  open: boolean
  模拟信息: any
  onClose: () => void
}

export default function 自动出宏({ open, 模拟信息, onClose }: 自动出宏属性) {
  const 上下文 = useContext(CycleSimulatorContext)
  const { cycle } = 上下文
  const 心法 = use心法数据()
  const 数据 = useSelector((state: RootState) => state.data)
  const 宏存储 = useMemo(() => 创建宏存储(心法.名称), [心法.名称])

  const 设置存储 = useMemo(() => 创建设置存储(心法.名称), [心法.名称])
  const [设置, 设置设置] = useState<出宏设置>(() => 补全设置(设置存储.读取().设置))
  const { 类型: 选中, 预算秒, 宏间调息, 用未核对增益 } = 设置
  const 更改 = (新: Partial<出宏设置> | ((旧: 出宏设置) => Partial<出宏设置>)) =>
    设置设置((旧) => ({ ...旧, ...(typeof 新 === 'function' ? 新(旧) : 新) }))
  const [看对照, 设置看对照] = useState<Partial<Record<方案类型, boolean>>>({})
  const [查看键, 设置查看键] = useState<string>()

  const 记录存储 = 取记录存储(心法.名称)
  const 档案列 = useSyncExternalStore(记录存储.订阅, 记录存储.读取)
  const { 运行, 错误 } = useSyncExternalStore(订阅出宏, () => 读取出宏(心法.名称))
  const 运行中 = !!运行
  const 草稿存储 = 取草稿存储(心法.名称)
  useSyncExternalStore(草稿存储.订阅, 草稿存储.读取)
  const 改宏态 = useSyncExternalStore(订阅改宏, () => 读取改宏(心法.名称))

  useEffect(() => {
    try {
      设置存储.保存({ 设置 })
    } catch {
      // 存不下就只保留在当前页面
    }
  }, [设置存储, 设置])

  const 技能列 = useMemo(() => 循环技能名(生成实际技能序列(cycle ?? [])), [cycle])
  /** 自带的循环和当前循环里用到的技能 */
  const 常用技能 = useMemo(
    () => [
      ...new Set([
        ...(心法.计算循环 ?? []).flatMap((项) => 循环技能名(项.技能序列 ?? [])),
        ...技能列,
      ]),
    ],
    [心法, 技能列],
  )
  const 辅助宏 = 取有效辅助宏(设置, 技能列)
  const 手打技能 = 设置.手打技能.filter((技能) => 技能列.includes(技能))
  const 对照名 = 对照方式(辅助宏) === '爆发' ? '爆发宏' : '橙武宏'
  const 基础宏 = 设置.从我的宏改 ? 取基础宏(设置.我的宏) : undefined
  const 不用增益 = [...设置.不用增益].sort()
  const 手打影响 = Object.fromEntries(
    手打技能.flatMap((技能) => (设置.手打影响[技能] ? [[技能, 设置.手打影响[技能]]] : [])),
  )
  const 起手含手打 = 设置.起手含手打 && 手打技能.length > 0
  const 设置键 = JSON.stringify([
    规则版本,
    手打技能,
    辅助宏,
    宏间调息,
    用未核对增益,
    基础宏,
    // 没排除时和以前的记录同一个键，能接着算
    ...(不用增益.length ? [不用增益] : []),
    ...(Object.keys(手打影响).length ? [手打影响] : []),
    ...(起手含手打 ? ['起手含手打'] : []),
  ])
  const [在放, 设置在放] = useState(false)

  /** 用自己的宏生成循环，不需要现成的循环 */
  const 打宏参数 = useMemo(() => {
    if (!模拟信息?.模拟参数) return undefined
    const { 测试循环: _忽略, ...参数 } = 模拟信息.模拟参数
    return {
      心法: 心法.名称,
      参数,
      循环: [],
      状态: { data: 数据 },
      评分: {
        奇穴数据: 上下文.奇穴信息,
        秘籍信息: 上下文.秘籍信息,
        增益启用: 上下文.增益启用,
      },
      宏间调息,
    }
  }, [
    模拟信息?.模拟参数,
    心法.名称,
    数据,
    上下文.奇穴信息,
    上下文.秘籍信息,
    上下文.增益启用,
    宏间调息,
  ])
  const 可运行 = !!模拟信息?.模拟参数 && cycle?.length >= 2 && 模拟信息?.循环执行结果 !== '异常'

  // 影响 DPS 的东西都算进指纹：参数、奇穴秘籍、装备、增益
  const 请求 = useMemo(() => {
    if (!可运行) return undefined
    const { 测试循环: _忽略, ...参数 } = 模拟信息.模拟参数
    return {
      心法: 心法.名称,
      参数,
      循环: 生成实际技能序列(cycle),
      评分: {
        奇穴数据: 上下文.奇穴信息,
        秘籍信息: 上下文.秘籍信息,
        增益启用: 上下文.增益启用,
      },
    }
  }, [
    可运行,
    模拟信息?.模拟参数,
    心法.名称,
    cycle,
    上下文.奇穴信息,
    上下文.秘籍信息,
    上下文.增益启用,
  ])
  const 列增益参数 = useMemo(
    () => 请求 && { ...请求, 状态: { data: 数据 }, 宏间调息: false },
    [请求, 数据],
  )
  const 当前键 = useMemo(
    () =>
      请求
        ? 指纹(
            JSON.stringify([
              请求,
              设置键,
              数据.装备信息,
              数据.角色基础属性,
              数据.增益数据,
              数据.当前输出计算目标名称,
              数据.特殊配置,
            ]),
          )
        : '',
    [请求, 设置键, 数据],
  )
  const 有档 = 档案列.some((项) => 项.键 === 当前键)
  const 显示键 =
    (查看键 && 档案列.some((项) => 项.键 === 查看键) ? 查看键 : undefined) ??
    运行?.键 ??
    (有档 ? 当前键 : 档案列[0]?.键)
  const 显示档案 = 档案列.find((项) => 项.键 === 显示键)
  const 显示运行 = 运行?.键 === 显示键 ? 运行 : undefined

  const 取出宏请求 = () =>
    structuredClone({
      ...请求!,
      状态: { data: 数据 },
      宏间调息,
      用未核对增益,
      不用增益,
      手打影响,
      起手含手打,
      手打技能,
      辅助宏,
      基础宏,
    })
  const 开始 = () => {
    if (运行中 || 改宏态.在跑 || !请求 || !选中.length) return
    设置查看键(undefined)
    void 开始出宏({
      请求: 取出宏请求(),
      档案: {
        键: 当前键,
        循环键: 循环内容键(cycle),
        设置键,
        循环: structuredClone(
          cycle.map(({ 技能名称, 额外信息 }) => ({ 技能名称, 额外信息: 额外信息 || undefined })),
        ),
      },
      类型列: 类型表.map((项) => 项.类型).filter((类型) => 选中.includes(类型)),
      限时秒: 预算秒,
      线程数: 取线程数(设置.线程数),
    })
  }

  const 换循环 = (循环: 出宏档案['循环'], 说法: string) => {
    const 新: typeof cycle = []
    for (const { 技能名称, 额外信息 } of 循环) {
      const 基础 = 模拟信息?.技能基础数据?.find(
        (项: { 技能名称?: string }) => 项.技能名称 === 技能名称,
      )
      if (!基础) {
        message.error(`当前心法找不到技能「${技能名称}」，没有放回`)
        return
      }
      新.push({ ...基础, 额外信息 })
    }
    上下文.setCycle(新)
    message.success(说法 + '，可按 Ctrl+Z 撤销')
  }
  const 放进模拟器 = (序列: string[]) =>
    换循环(
      序列.map((编码) => {
        const { 实际技能名称, 额外信息 } = 获取实际技能数据(编码)
        return { 技能名称: 实际技能名称, 额外信息: 额外信息 || undefined }
      }),
      '已换成宏打出来的循环',
    )
  /** 照算出来的宏再打一遍，把打出的循环放进模拟器 */
  const 放结果循环 = async (结果: 方案结果) => {
    if (!请求) return
    设置在放(true)
    try {
      const { 序列 } = await 开始打宏(
        structuredClone({
          ...请求,
          状态: { data: 数据 },
          宏间调息,
          手打技能,
          起手含手打,
          // 看的可能是不带爆发宏（或橙武宏）的那套
          辅助宏: 辅助宏.filter((宏) => 结果.辅助.some((项) => 项.id === 宏.id)),
          候选: 结果候选(结果),
        }),
      )
      放进模拟器(序列)
    } catch (异常) {
      message.error(异常 instanceof Error ? 异常.message : '生成循环失败')
    } finally {
      设置在放(false)
    }
  }

  const 删记录 = (键: string) => {
    try {
      记录存储.保存(记录存储.读取().filter((项) => 项.键 !== 键))
      草稿存储.删(键)
      设置查看键(undefined)
    } catch (异常) {
      message.error(异常 instanceof Error ? 异常.message : '删除失败')
    }
  }

  const 存入宏栏 = (类型名: string, 结果: 方案结果) => {
    try {
      const 图标 = 模拟信息?.技能基础数据?.find((项: { 图标?: string }) => 项.图标)?.图标 || ''
      const 存 = (名称: string, 文本: string, 翻页: boolean) => {
        const id = 宏存储.新增(图标)
        const 宏 = 宏存储.读取().宏.find((项) => 项.id === id)!
        宏存储.更新({
          ...宏,
          名称,
          编辑: { 模式: 翻页 ? '翻页' : '单页', 单页: 翻页 ? '' : 文本, 翻页: 翻页 ? 文本 : '' },
        })
      }
      结果.按键.forEach((键, i) => {
        // 只配了一个体态的，另一个动作条的同一格放循环宏
        const 循环页 = 结果.段 ? 结果.按键[结果.段[结果.段.length - 1].键].页 : 键.页
        const 页列 =
          键.页[0].体态 === undefined
            ? 键.页
            : 循环页.map((页) => 键.页.find((项) => 项.体态 === 页.体态) ?? 页)
        const 翻页 = 页列.length > 1
        const 文本 = 翻页
          ? 页列.map((页) => `#page ${页.页名}\n${页.文本}`).join('\n')
          : 键.页[0].文本
        存(类型名 + (键.名称 ? ` ${键.名称}` : 结果.按键.length > 1 ? ` ${i + 1}` : ''), 文本, 翻页)
      })
      for (const 项 of 结果.辅助) if (项.文本) 存(项.名称 || '辅助宏', 项.文本, false)
      message.success('已存到宏栏')
    } catch (异常) {
      message.error(异常 instanceof Error ? 异常.message : '保存失败')
    }
  }

  /** 正在算的用实时状态，其余用存下来的记录 */
  const 取态 = (类型: 方案类型) => {
    const 取 = (位: '主' | '对照'): { 记录?: 方案记录; 态?: 任务状态 } => {
      const 态 = 显示运行?.各[类型]?.[位]
      return { 记录: 态?.记录 ?? 显示档案?.各[类型]?.[位], 态 }
    }
    return { 主: 取('主'), 对照: 取('对照') }
  }

  const 渲染进度 = (记录?: 方案记录, 态?: 任务状态, 前缀 = '') => {
    if (!记录 || (!态 && !记录.轮次) || 记录.结束 === '失败') return null
    const 在算 = !!态?.计算中
    const 限时 = 显示运行?.限时秒
    return (
      <div className={styles.进度}>
        {在算 && !!限时 && (
          <Progress
            percent={Math.min(99, Math.round((态!.本次秒 / 限时) * 100))}
            status='active'
            size='small'
          />
        )}
        <span className={styles.说明}>
          {前缀}
          {在算
            ? [
                态!.说明,
                态!.眼下秒伤 ? `这轮最好 ${态!.眼下秒伤}` : '',
                !限时 && 态!.无提升 ? `连续 ${态!.无提升}/${收敛轮数} 轮没有提升` : '',
              ]
                .filter(Boolean)
                .join(' · ') + ' · '
            : 记录.结束 && 结束文字[记录.结束]
              ? 结束文字[记录.结束] + ' · '
              : ''}
          共算 {记录.轮次} 轮，{时长文字(记录.用时秒)}
          {记录.提升.length > 1 && (
            <Tooltip
              title={记录.提升.map((项) => (
                <div key={项.时刻}>
                  {new Date(项.时刻).toLocaleString('zh-CN', { hour12: false })}　{项.秒伤}
                </div>
              ))}
            >
              <span>
                {' '}
                · 提升 {记录.提升.length - 1} 次（{记录.提升[0].秒伤} →{' '}
                {记录.提升[记录.提升.length - 1].秒伤}）
              </span>
            </Tooltip>
          )}
        </span>
      </div>
    )
  }

  const 渲染操作 = (名称: string, 结果: 方案结果) => (
    <Space wrap>
      <Button size='small' onClick={() => 存入宏栏(名称, 结果)}>
        存到宏栏
      </Button>
      {显示键 === 当前键 && (
        <Tooltip title='把当前循环换成这个宏实际打出来的循环，可以撤销'>
          <Button size='small' loading={在放} disabled={运行中} onClick={() => 放结果循环(结果)}>
            放进循环模拟器
          </Button>
        </Tooltip>
      )}
    </Space>
  )

  /** 算出来的宏上自己改的一份 */
  const 渲染改宏 = (名称: string, 类型: 方案类型, 对照: boolean, 最好: 方案结果) => {
    if (!最好.存档 || !显示键) return null
    const 草稿 = 草稿存储.找(显示键, 类型, 对照)
    const 做 = (事: () => void) => {
      try {
        事()
      } catch (异常) {
        message.error(异常 instanceof Error ? 异常.message : '没有存下来')
      }
    }
    const 存 = (存档: 方案存档, 模拟 = 草稿?.模拟) =>
      做(() => 草稿存储.存({ 键: 显示键, 类型, 对照, 存档, 更新时间: Date.now(), 模拟 }))
    const 从最好 = () =>
      做(() =>
        草稿存储.存({
          键: 显示键,
          类型,
          对照,
          存档: structuredClone(最好.存档!),
          更新时间: Date.now(),
        }),
      )
    if (!草稿)
      return (
        <Tooltip title='在这套宏上自己改，每打一个字就存，再模拟一遍看 DPS'>
          <Button size='small' onClick={从最好}>
            改这套宏
          </Button>
        </Tooltip>
      )
    const 是它 = (项?: { 键: string; 类型: 方案类型; 对照: boolean }) =>
      !!项 && 项.键 === 显示键 && 项.类型 === 类型 && 项.对照 === 对照
    return (
      <改宏
        心法={心法.名称}
        参数={打宏参数?.参数 ?? {}}
        草稿={草稿}
        最好={最好}
        辅助宏={取辅助宏(辅助宏, 对照) ?? []}
        进度={是它(改宏态.在跑) ? 改宏态.在跑!.说明 : undefined}
        错误={是它(改宏态.出错) ? 改宏态.出错!.错误 : undefined}
        不能模拟={
          显示键 !== 当前键
            ? '循环、设置或配装和这条记录不一样，换回去才能模拟'
            : 运行中
              ? '正在计算，算完或停止后就能模拟'
              : 改宏态.在跑
                ? '正在模拟另一份'
                : undefined
        }
        更改={(存档) => 存(存档)}
        模拟={() => void 模拟改宏({ 请求: 取出宏请求(), 键: 显示键, 类型, 对照, 底: 最好 })}
        停止={() => 停止改宏(心法.名称)}
        恢复={从最好}
        删除={() => 做(() => 草稿存储.删(显示键, 类型, 对照))}
        操作={(结果) => 渲染操作(`${名称} 我改的`, 结果)}
      />
    )
  }

  const 渲染结果 = (名称: string, 结果: 方案结果) => {
    if (!结果.成立)
      return <Alert type='error' showIcon message='无法生成' description={结果.原因} />
    const 变化 = 变化文字(结果)
    const 一键 = 取态('一键').主.记录?.最好
    const 需手动 = 结果.跳过技能.filter((技能) => 技能 !== '触发橙武')
    const 主键数 = 结果.按键.filter((键) => 键.名称 !== '起手宏').length
    const 可加键 = ['二键', '多段'].includes(结果.类型)
    const 白加键 = 可加键 && 主键数 > 1 && 一键?.成立 && 一键.秒伤 >= 结果.秒伤
    const 没加键 = 可加键 && 主键数 === 1 && !!结果.段
    const 换法 = 换宏说明(结果)
    return (
      <>
        <div className={styles.数据}>
          <span className={styles.秒伤}>{结果.秒伤}</span>
          <span style={{ color: 变化.色, fontWeight: 500 }}>{变化.文字}</span>
          {结果.改过 && <Tag color='blue'>从你改的宏来的</Tag>}
          <Tooltip title='宏打出来的技能，和当前循环按先后顺序对得上的个数'>
            <span className={styles.说明}>
              {结果.完全一致
                ? '技能次序与当前循环完全一致'
                : `对上 ${结果.一致技能数}/${结果.目标技能数} 个技能`}
            </span>
          </Tooltip>
        </div>
        {结果.基础 && (
          <span className={styles.说明}>
            你的宏{结果.基础.去条件?.length ? '去掉排除的 Buff 条件后' : '原样'}打是{' '}
            {结果.基础.秒伤} DPS，改完
            {结果.秒伤 >= 结果.基础.秒伤 ? '提高' : '降低'}{' '}
            {((Math.abs(结果.秒伤 - 结果.基础.秒伤) / 结果.基础.秒伤) * 100).toFixed(1)}%
            {结果.基础.去掉.length > 0 &&
              `。${结果.基础.去掉.join('、')} 不用自己放（当前循环里没有，或已设成自动），从宏里去掉了`}
            {!!结果.基础.去条件?.length && `。去掉的条件：${结果.基础.去条件.join('、')}`}
          </span>
        )}
        {白加键 && (
          <Alert type='info' showIcon message='多加的键没有带来提升，这次直接用 1 键宏就好。' />
        )}
        {结果.来自 && (
          <Alert
            type='info'
            showIcon
            message={`单独算的没有${类型表.find((项) => 项.类型 === 结果.来自)?.名称}高，这里直接用它；接着算会在它上面往上改。`}
          />
        )}
        {没加键 && !结果.来自 && (
          <Alert
            type='info'
            showIcon
            message='试过按爆发技能和 Buff 再加宏，暂时没有更高的，所以只写了一个循环宏。'
          />
        )}
        {换法.length > 0 && (
          <div className={styles.辅助宏}>
            <span>怎么按</span>
            {换法.map((句) => (
              <div key={句}>{句}</div>
            ))}
          </div>
        )}
        <div className={styles.宏列}>
          {结果.按键.map((键, i) =>
            键.页.map((页) => (
              <宏文本
                key={`${i}-${页.体态 ?? ''}`}
                标题={
                  主键数 === 1 && 键.名称 !== '起手宏'
                    ? 页.页名
                      ? `${页.页名} 动作条`
                      : 结果.按键.length > 1
                        ? '循环宏'
                        : 结果.辅助.length
                          ? '主宏'
                          : '宏'
                    : 键.名称 === '起手宏'
                      ? '起手宏（只在开打时用一次，不算键）'
                      : `${键号(结果, i)} ${键.名称 ?? `宏 ${i + 1}`}${页.页名 ? ` · ${页.页名} 动作条` : ''}`
                }
                文本={页.文本}
              />
            )),
          )}
        </div>
        {结果.按法.length > 1 && (
          <div>
            <div className={styles.说明}>
              {结果.段
                ? `照这样按，实际换宏的先后（共 ${结果.按法.length - 1} 次，数字是放了几个技能，悬停看技能）`
                : `按键次序（共切换 ${结果.按法.length - 1} 次，数字是放出几个技能后换键，悬停看技能）`}
            </div>
            <div className={styles.次序}>
              {结果.按法.map((段, i) => (
                <Tooltip key={i} title={段.技能.join(' → ')}>
                  <Tag>
                    {键号(结果, 段.键)} ×{段.技能.length}
                  </Tag>
                </Tooltip>
              ))}
            </div>
          </div>
        )}
        {结果.辅助.map((项) => (
          <div key={项.id} className={styles.辅助宏}>
            {项.文本 && 项.应放 ? (
              <>
                <宏文本 标题={`${项.名称 || '辅助宏'}（${次数文字(项)}）`} 文本={项.文本} />
                <span className={styles.说明}>
                  {项.个数 !== undefined
                    ? `${项.条件 ? `${条件说法(项.条件)}时` : '好了就'}换成它，按住放完 ${项.个数} 个技能，再换回主宏。晚点按也行。下面是模拟里按的时间，悬停看技能：`
                    : 项.id === '橙武'
                      ? '橙武特效一触发就换成它，特效消失后换回主宏。下面是当前循环里触发的时间：'
                      : '到这些时间换成它，放完标出的技能数再换回主宏，悬停看技能：'}
                </span>
                <用法列表 用法={项.用法} />
                {项.时机 && <div className={styles.说明}>当前循环里：{时机说法(项.时机)}</div>}
                {项.个数 !== undefined && !结果.手打.length && 晚按文字(结果)}
              </>
            ) : (
              <span className={styles.说明}>{项.名称}：循环里没有归它放的技能</span>
            )}
          </div>
        ))}
        {结果.手打.length > 0 && (
          <div className={styles.辅助宏}>
            <span>手打技能（已计入 DPS）</span>
            {晚按文字(结果)}
            {结果.手打.map((项) => (
              <div key={项.技能}>
                <span className={styles.说明}>
                  {项.技能}：{项.条件 === undefined ? 次数文字(项) : `${项.次数} 次`}
                </span>
                {项.条件 !== undefined && (
                  <div>{项.条件 ? `${条件说法(项.条件)}时按` : '好了就按'}</div>
                )}
                {项.跟着变 !== undefined && (
                  <div>
                    {项.跟着变
                      ? '宏会跟着它变：按了它，才打后面那段'
                      : 项.影响 !== '会'
                        ? '宏不看它，照平时的次序打'
                        : 项.时机?.有专属增益
                          ? '你选了「会变」，但还没找到跟着它变的写法，可以接着算'
                          : '你选了「会变」，但它没给宏能判断的 Buff，只能用 2 键或多段宏在按它之后换宏'}
                  </div>
                )}
                {项.时机 && <div className={styles.说明}>当前循环里：{时机说法(项.时机)}</div>}
                <用法列表 用法={项.用法} />
              </div>
            ))}
          </div>
        )}
        {结果.建议.length > 0 && (
          <div className={styles.分工行}>
            <Tooltip title='把这个技能从现在的宏里拿掉、改成自己按，估算的提升；重新生成后宏会跟着重调'>
              <span className={styles.说明}>改成手打大约能提高：</span>
            </Tooltip>
            {结果.建议.map((项) => (
              <Button
                key={项.技能}
                size='small'
                disabled={运行中 || 设置.手打技能.includes(项.技能)}
                onClick={() => 更改({ 手打技能: [...设置.手打技能, 项.技能] })}
              >
                {项.技能}（按 {项.次数} 次）+{((项.提升 / 结果.基准秒伤) * 100).toFixed(1)}%
              </Button>
            ))}
          </div>
        )}
        {需手动.length > 0 && (
          <div className={styles.说明}>
            {需手动.join('、')} 不在宏里，要自己手动做，DPS 按当前循环里的时间计入。
          </div>
        )}
        {渲染操作(名称, 结果)}
      </>
    )
  }

  const 循环已变化 = !!显示档案 && 显示档案.循环键 !== 循环内容键(cycle)
  const 其他已变化 = !!显示档案 && !循环已变化 && !!当前键 && 显示键 !== 当前键
  const 当前档案 = 档案列.find((项) => 项.键 === 当前键)
  /** 追平了，或者这个心法根本出不了这种宏 */
  const 算到头 = (记录?: 方案记录) =>
    已达标(记录?.最好) || (记录?.结束 === '失败' && 记录.最好?.试算次数 === 0)
  const 全部达标 =
    选中.some((类型) => 已达标(当前档案?.各[类型]?.主?.最好)) &&
    选中.every((类型) => {
      const 项 = 当前档案?.各[类型]
      return 算到头(项?.主) && (!项?.对照 || 算到头(项.对照))
    })
  const 档案名 = (项: 出宏档案) => {
    const 最高 = Math.max(
      0,
      ...Object.values(项.各).flatMap((各) =>
        [各?.主?.最好, 各?.对照?.最好].map((结果) => (结果?.成立 ? 结果.秒伤 : 0)),
      ),
    )
    const 时间 = new Date(项.更新时间).toLocaleString('zh-CN', {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    return `${时间} · ${项.循环.length} 个技能 · ${最高 ? `最好 ${最高}` : '还没有能用的宏'}${项.键 === 当前键 ? '（当前循环）' : ''}`
  }

  return (
    <Drawer
      title='按当前循环出宏'
      extra={
        <Button size='small' onClick={onClose}>
          缩小
        </Button>
      }
      open={open}
      width='min(760px, 100vw)'
      // 不盖住后面的页面，点别处也不关；收起后计算照常进行，由悬浮窗显示进度
      mask={false}
      keyboard={false}
      onClose={onClose}
    >
      <div className={styles.容器}>
        <Alert
          type='info'
          showIcon
          message='照着当前循环自动写宏，再用模拟器把宏从头打一遍，和当前循环比 DPS。'
          description={`每个宏不超过 ${宏字数上限} 字，只用宏规则里有的条件。同一条循环再算会接着上次最好的宏往上找，更差的自动丢掉。算出来的宏都能自己改，模拟出来更高的话，下次就从你那套往上算。某种宏追平当前循环的 DPS 就停，其余的继续。`}
        />
        <Space wrap>
          <Checkbox.Group
            disabled={运行中}
            value={选中}
            onChange={(值) => 更改({ 类型: 值 as 方案类型[] })}
            options={类型表.map((项) => ({
              value: 项.类型,
              label: <Tooltip title={项.说明}>{项.名称}</Tooltip>,
            }))}
          />
        </Space>
        <Space wrap>
          <Tooltip
            title={`每种宏各算这么久。不限时会一直算，直到追平当前循环，或连续 ${收敛轮数} 轮没有提升`}
          >
            <span>计算时间</span>
          </Tooltip>
          <Segmented
            size='small'
            options={时间选项}
            value={预算秒}
            disabled={运行中}
            onChange={(值) => 更改({ 预算秒: Number(值) })}
          />
          <InputNumber
            size='small'
            min={1}
            max={1440}
            precision={0}
            disabled={运行中}
            aria-label='自己填计算时间'
            placeholder='自己填'
            suffix='分钟'
            className={styles.分钟}
            value={预算秒 ? 预算秒 / 60 : null}
            onChange={(值) => 值 && 更改({ 预算秒: 值 * 60 })}
          />
          <Tooltip
            title={`这台电脑一共 ${满核心} 个线程，默认全用上。边算边玩游戏觉得卡的话可以调小`}
          >
            <span>并行线程</span>
          </Tooltip>
          <InputNumber
            size='small'
            min={1}
            max={满核心}
            precision={0}
            disabled={运行中}
            aria-label='并行线程'
            className={styles.分钟}
            value={取线程数(设置.线程数)}
            onChange={(值) => 值 && 更改({ 线程数: 存线程数(值) })}
          />
          <Tooltip title='换到另一个宏时，要等 1 秒公共调息才能放技能（伪一键宏换动作条时也算）'>
            <Checkbox
              checked={宏间调息}
              disabled={运行中}
              onChange={(e) => 更改({ 宏间调息: e.target.checked })}
            >
              计入宏之间的 1 秒调息
            </Checkbox>
          </Tooltip>
          <Tooltip title='宏按 Buff 名称判断。默认只用已经和游戏核对过名称的 Buff；勾上后条件更多、DPS 可能更高，但要先在游戏里确认这些 Buff 名称有效'>
            <Checkbox
              checked={用未核对增益}
              disabled={运行中}
              onChange={(e) => 更改({ 用未核对增益: e.target.checked })}
            >
              也用没核对过名称的 Buff
            </Checkbox>
          </Tooltip>
        </Space>
        {打宏参数 && (
          <我的宏
            心法={心法.名称}
            设置={设置}
            更改={更改}
            请求={打宏参数}
            有循环={cycle?.length > 0}
            常用技能={常用技能}
            disabled={运行中}
            放进模拟器={放进模拟器}
          />
        )}
        <Buff清单 设置={设置} 更改={更改} 请求={列增益参数} open={open} disabled={运行中} />
        <分工设置 设置={设置} 更改={更改} 技能列={技能列} disabled={运行中} />
        <Space>
          {运行中 ? (
            <Button danger onClick={() => 停止出宏(心法.名称)}>
              停止
            </Button>
          ) : (
            <Button
              type='primary'
              disabled={!可运行 || !选中.length || 全部达标 || !!改宏态.在跑}
              onClick={开始}
            >
              {全部达标 ? '已经追平，不用再算' : 有档 ? '接着算' : '开始生成'}
            </Button>
          )}
          <span className={styles.说明}>
            {运行中
              ? '停止时，算完的轮次会留下'
              : 可运行
                ? `当前循环 ${cycle.length} 个技能`
                : '需要一条能正常模拟的循环'}
          </span>
        </Space>
        {错误 && <Alert type='error' showIcon message={错误} />}
        {档案列.length > 0 && (
          <div className={styles.分工行}>
            <span className={styles.分工名}>计算记录</span>
            <Select
              size='small'
              className={styles.选择}
              aria-label='计算记录'
              value={显示档案?.键}
              placeholder='选一条以前的记录'
              options={档案列.map((项) => ({ value: 项.键, label: 档案名(项) }))}
              onChange={(键) => 设置查看键(键)}
            />
            {显示档案 && 循环已变化 && (
              <Button size='small' onClick={() => 换循环(显示档案.循环, '已放回这条循环')}>
                放回这条循环
              </Button>
            )}
            {显示档案 && 显示键 !== 运行?.键 && (
              <Popconfirm title='删掉这条记录？删了不能恢复' onConfirm={() => 删记录(显示档案.键)}>
                <Button size='small' type='text' danger>
                  删除
                </Button>
              </Popconfirm>
            )}
          </div>
        )}
        {循环已变化 && (
          <Alert type='warning' showIcon message='下面的宏是另一条循环的，不是模拟器里现在这条。' />
        )}
        {其他已变化 && (
          <Alert
            type='warning'
            showIcon
            message='设置、配装或加速延迟改过，下面是改之前的结果；再算会另存一条记录。'
          />
        )}
        {类型表.map(({ 类型, 名称, 说明 }) => {
          const { 主, 对照 } = 取态(类型)
          if (!主.记录) return null
          const 主结果 = 主.记录.最好
          const 对照结果 = 对照.记录?.最好?.成立 ? 对照.记录.最好 : undefined
          return (
            <div key={类型} className={styles.卡片}>
              <div className={styles.标题}>
                {名称}
                <span className={styles.说明}>{说明}</span>
              </div>
              {渲染进度(主.记录, 主.态, 对照.记录 ? `带${对照名}：` : '')}
              {渲染进度(对照.记录, 对照.态, `不带${对照名}：`)}
              {对照结果 && (
                <div className={styles.分工行}>
                  <Segmented
                    size='small'
                    value={看对照[类型] ? '不带' : '带'}
                    options={[
                      {
                        label: `带${对照名} ${主结果?.成立 ? 主结果.秒伤 : 主结果 ? '无法生成' : '还在算'}`,
                        value: '带',
                      },
                      { label: `不带${对照名} ${对照结果.秒伤}`, value: '不带' },
                    ]}
                    onChange={(值) => 设置看对照((旧) => ({ ...旧, [类型]: 值 === '不带' }))}
                  />
                  {主结果?.成立 && 对照结果.秒伤 >= 主结果.秒伤 && (
                    <span className={styles.说明}>目前单独出{对照名}没有带来提升</span>
                  )}
                </div>
              )}
              {看对照[类型] && 对照结果
                ? 渲染改宏(名称, 类型, true, 对照结果)
                : 主结果 && 渲染改宏(名称, 类型, false, 主结果)}
              {看对照[类型] && 对照结果 ? (
                渲染结果(名称, 对照结果)
              ) : 主结果 && (主结果.成立 || !主.态?.计算中) ? (
                渲染结果(名称, 主结果)
              ) : 主.记录.错误 && !主.态?.计算中 ? (
                <Alert type='error' showIcon message='无法生成' description={主.记录.错误} />
              ) : null}
            </div>
          )
        })}
      </div>
    </Drawer>
  )
}
