/**
 * 首页按「最后模拟」的循环算 DPS：
 * 循环模拟里每次模拟成功（停 2 秒后）和关掉模拟器时，把当前循环存成一个叫「最后模拟」的自定义循环，
 * 并把首页的计算循环切过去（奇穴、秘籍也跟着用模拟器里的）。首页下拉里随时可以切回别的循环。
 */
import { useEffect, useRef } from 'react'
import { message } from 'antd'
import { useStore } from 'react-redux'
import { useAppDispatch, useAppSelector } from '@/hooks'
import type { 循环技能详情, 循环数据 } from '@/@types/循环'
import type { 选中秘籍信息 } from '@/@types/秘籍'
import { 更新当前自定义循环列表, 更新角色数据 } from '@/store/data'
import { 获取循环配套数据 } from '@/角色/状态'
import { 触发秒伤计算 } from '@/计算模块/计算函数'
import { 每秒郭氏帧 } from '@/数据/常量'
import { 生成实际技能序列 } from '../../通用函数'

export const 最后模拟循环名 = '最后模拟'
const 开关键 = '循环模拟首页跟随最后模拟'

export const 读取跟随最后模拟 = () => {
  try {
    return localStorage.getItem(开关键) !== '0'
  } catch {
    return true
  }
}
export const 保存跟随最后模拟 = (开: boolean) => {
  try {
    localStorage.setItem(开关键, 开 ? '1' : '0')
  } catch {
    // 存储不可用时只在本次生效
  }
}

interface 参数 {
  /** 当前循环（技能对象） */
  技能序列?: any[]
  奇穴信息: string[]
  秘籍信息: 选中秘籍信息
  加速值: number
  网络延迟: number
  起手Buff配置?: any
  额外配置信息?: any
  /** 模拟器面板上的秒伤，变了说明重新模拟过 */
  秒伤: number
  循环模拟: (e: { 奇穴: string[]; 传入加速: number; 传入延迟: number; 更新展示: boolean }) => any
  获取计算循环数据: (日志: any[], 战斗时间?: number) => 循环技能详情[]
}

export const use最后模拟同步首页 = (参数: 参数) => {
  const dispatch = useAppDispatch()
  const store = useStore()
  const 最新 = useRef(参数)
  最新.current = 参数
  /** 上次同步过的内容，避免重复写 */
  const 已同步 = useRef('')
  const 自定义循环列表 = useAppSelector((state) => state.data.自定义循环列表)
  const 列表引用 = useRef(自定义循环列表)
  列表引用.current = 自定义循环列表

  const 同步 = () => {
    const 当前 = 最新.current
    if (!读取跟随最后模拟()) return
    if (!当前.技能序列?.length || !(当前.秒伤 > 0)) return
    const 技能序列名称 = 生成实际技能序列(当前.技能序列)
    const 键 = JSON.stringify([
      技能序列名称,
      当前.奇穴信息,
      当前.秘籍信息,
      当前.加速值,
      当前.网络延迟,
      当前.起手Buff配置,
      当前.额外配置信息,
    ])
    if (键 === 已同步.current) return
    let 结果: any
    try {
      结果 = 当前.循环模拟({
        奇穴: [...(当前.奇穴信息 || [])],
        传入加速: 当前.加速值,
        传入延迟: 当前.网络延迟,
        更新展示: false,
      })
    } catch {
      return
    }
    if (结果?.循环执行结果 !== '成功' || !(结果?.当前时间 > 0)) return
    const 战斗秒 = 结果.当前时间 / 每秒郭氏帧
    const 技能详情 = 当前.获取计算循环数据(结果.最终日志, 结果.当前时间)
    if (!技能详情?.length) return

    const 循环: 循环数据 = {
      名称: 最后模拟循环名,
      标题: 最后模拟循环名,
      提供者: '模拟',
      备注: `循环模拟里最后一次模拟的循环（加速 ${当前.加速值}、延迟 ${当前.网络延迟}、${战斗秒.toFixed(1)} 秒），每次模拟后自动更新`,
      类型: '自定义',
      标记: '自定义',
      循环详情: [{ 战斗时间: 战斗秒, 技能详情 }],
      奇穴: [...(当前.奇穴信息 || [])],
      秘籍: 当前.秘籍信息 || {},
      技能序列: 技能序列名称,
      强制加速要求: false,
      额外配置信息: 当前.额外配置信息 || {},
      起手Buff配置: 当前.起手Buff配置 || {},
    } as 循环数据

    const 原列表 = 列表引用.current || []
    const 新列表 = 原列表.some((项) => 项?.名称 === 最后模拟循环名)
      ? 原列表.map((项) => (项.名称 === 最后模拟循环名 ? 循环 : 项))
      : 原列表.concat([循环])
    try {
      dispatch(更新当前自定义循环列表(新列表))
      const { 装备信息, 增益数据, 增益启用, 网络延迟 } = (store.getState() as any).data
      dispatch(
        更新角色数据({
          属性: '循环配置',
          数据: 获取循环配套数据(最后模拟循环名, {
            装备信息,
            增益数据,
            增益启用,
            网络延迟,
            自定义循环列表: 新列表,
          }),
        }),
      )
      dispatch(触发秒伤计算({ 是否更新显示计算结果: true }))
      已同步.current = 键
    } catch {
      message.error('首页没能切到最后模拟的循环')
    }
  }

  // 模拟过（秒伤变了）停 2 秒再同步，拖拽、连点时不反复算
  useEffect(() => {
    if (!(参数.秒伤 > 0)) return
    const 计时 = setTimeout(同步, 2000)
    return () => clearTimeout(计时)
  }, [参数.秒伤, 参数.技能序列])

  // 关掉模拟器时再同步一次
  useEffect(() => () => 同步(), [])
}
