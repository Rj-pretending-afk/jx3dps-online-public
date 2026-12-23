import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Spin } from 'antd'
import { CloseOutlined } from '@ant-design/icons'
import { 模拟器加载表 } from '../批量合并循环/加载模拟器'
import { 生成实际技能序列 } from '../../通用函数'
import { 技能按钮点击区, 找按钮容器, 解析技能名 } from '../技能栏DOM'
import type { Buff变动, 查看结果 } from './计算'
import type { 查看回复, 查看请求 } from './worker'
import styles from './index.module.less'

const 查看中类 = 'cycle-buff-picking'

interface 弹窗状态 {
  技能: string
  图标?: string
  左: number
  上: number
  /** 卡片放在按钮上方 */
  朝上: boolean
  加载中: boolean
  结果?: 查看结果
  错误?: string
}

interface 属性 {
  心法: string
  技能基础数据?: any[]
  模拟信息: any
  cycle: any[]
  查看中: boolean
  设置查看中: (值: boolean) => void
}

/**
 * 点下方技能栏按钮，看这个技能放出来会给哪些 Buff、持续几秒。
 * 「查 Buff」模式下点按钮只看不加；平时按住 Shift 点也可以。
 */
export default function 技能Buff查看({
  心法,
  技能基础数据,
  模拟信息,
  cycle,
  查看中,
  设置查看中,
}: 属性) {
  const [弹窗, 设置弹窗] = useState<弹窗状态 | null>(null)
  const 线程 = useRef<Worker | null>(null)
  const 编号 = useRef(0)
  const 最新 = useRef({ 心法, 技能基础数据, 模拟信息, cycle })
  最新.current = { 心法, 技能基础数据, 模拟信息, cycle }
  const 弹窗开着 = useRef(false)
  弹窗开着.current = !!弹窗

  useEffect(
    () => () => {
      线程.current?.terminate()
      线程.current = null
    },
    [],
  )

  // 循环或配置变了，旧结果就不准了
  useEffect(() => 设置弹窗(null), [cycle, 模拟信息?.模拟参数])

  const 查看 = (技能: string, 容器: HTMLElement) => {
    const { 心法: 当前心法, 技能基础数据: 基础, 模拟信息: 信息, cycle: 循环 } = 最新.current
    const 框 = 容器.getBoundingClientRect()
    const 宽 = 320
    const 朝上 = window.innerHeight - 框.bottom < 260 && 框.top > window.innerHeight - 框.bottom
    const 状态: 弹窗状态 = {
      技能,
      图标: 基础?.find((项) => 项?.技能名称 === 技能)?.图标,
      左: Math.max(8, Math.min(window.innerWidth - 宽 - 8, 框.left + 框.width / 2 - 宽 / 2)),
      上: 朝上
        ? Math.min(window.innerHeight - 8, 框.top - 6)
        : Math.max(8, Math.min(window.innerHeight - 120, 框.bottom + 6)),
      朝上,
      加载中: true,
    }
    if (!信息?.模拟参数 || !模拟器加载表[当前心法]) {
      设置弹窗({ ...状态, 加载中: false, 错误: '这个心法暂时不能查看（需要先有一次正常的模拟）' })
      return
    }
    const { 测试循环: _忽略, ...基础参数 } = 信息.模拟参数
    let 参数: Record<string, any>
    try {
      参数 = structuredClone(基础参数)
    } catch {
      设置弹窗({ ...状态, 加载中: false, 错误: '这个心法的模拟参数不能放到后台计算' })
      return
    }
    设置弹窗(状态)
    if (!线程.current) {
      线程.current = new Worker(new URL('./worker.ts', import.meta.url))
    }
    const 本次 = ++编号.current
    线程.current.onmessage = ({ data }: MessageEvent<查看回复>) => {
      if (data.编号 !== 编号.current) return
      设置弹窗((旧) =>
        旧 && 旧.技能 === 技能 ? { ...旧, 加载中: false, 结果: data.结果, 错误: data.错误 } : 旧,
      )
    }
    线程.current.postMessage({
      编号: 本次,
      心法: 当前心法,
      基础参数: 参数,
      序列: 生成实际技能序列(循环 || []),
      技能,
    } as 查看请求)
  }

  // 拦截技能栏点击：查看模式下所有点击，平时只拦 Shift + 点击
  useEffect(() => {
    if (查看中) document.body.classList.add(查看中类)
    const 点击 = (事件: MouseEvent) => {
      if (!查看中 && !事件.shiftKey) return
      const 目标 = 事件.target as HTMLElement | null
      if (!目标?.closest?.(技能按钮点击区)) return
      const 容器 = 找按钮容器(目标)
      if (!容器) return
      事件.preventDefault()
      事件.stopPropagation()
      const 名 = 解析技能名(容器, 最新.current.技能基础数据)
      if (名) 查看(名, 容器)
    }
    const 拖动 = (事件: DragEvent) => {
      if (查看中 && (事件.target as HTMLElement | null)?.closest?.(技能按钮点击区))
        事件.preventDefault()
    }
    const 按键 = (事件: KeyboardEvent) => {
      if (事件.key !== 'Escape') return
      if (弹窗开着.current) {
        事件.stopPropagation()
        设置弹窗(null)
      } else if (查看中) {
        事件.stopPropagation()
        设置查看中(false)
      }
    }
    document.addEventListener('click', 点击, true)
    document.addEventListener('dragstart', 拖动, true)
    document.addEventListener('keydown', 按键, true)
    return () => {
      document.body.classList.remove(查看中类)
      document.removeEventListener('click', 点击, true)
      document.removeEventListener('dragstart', 拖动, true)
      document.removeEventListener('keydown', 按键, true)
    }
  }, [查看中, 设置查看中])

  // 点卡片外面关掉（点技能按钮会换成新的那个）
  useEffect(() => {
    if (!弹窗) return
    const 按下 = (事件: MouseEvent) => {
      const 目标 = 事件.target as HTMLElement | null
      if (目标?.closest?.('.' + styles.卡片) || 目标?.closest?.(技能按钮点击区)) return
      设置弹窗(null)
    }
    document.addEventListener('mousedown', 按下, true)
    return () => document.removeEventListener('mousedown', 按下, true)
  }, [弹窗])

  // 查看模式没有提示条（会挡住技能栏）：头部按钮变成「完成查看」，技能按钮有虚线框
  if (!弹窗) return null
  return createPortal(
    <>
      {弹窗 ? (
        <div
          className={styles.卡片}
          style={{
            left: 弹窗.左,
            top: 弹窗.上,
            transform: 弹窗.朝上 ? 'translateY(-100%)' : undefined,
          }}
          role='dialog'
          aria-label={`${弹窗.技能} 的 Buff`}
        >
          <div className={styles.标题}>
            {弹窗.图标 ? <img src={弹窗.图标} alt='' /> : null}
            <span>{弹窗.技能}</span>
            <CloseOutlined className={styles.关闭} onClick={() => 设置弹窗(null)} />
          </div>
          {弹窗.加载中 ? (
            <div className={styles.加载}>
              <Spin size='small' /> 模拟中…
            </div>
          ) : 弹窗.错误 ? (
            <div className={styles.错误}>{弹窗.错误}</div>
          ) : 弹窗.结果 ? (
            <结果内容 结果={弹窗.结果} />
          ) : null}
        </div>
      ) : null}
    </>,
    document.body,
  )
}

function 结果内容({ 结果 }: { 结果: 查看结果 }) {
  const 自身 = 结果.变动.filter((项) => 项.对象 === '自身')
  const 目标 = 结果.变动.filter((项) => 项.对象 === '目标')
  return (
    <>
      <div className={styles.说明}>
        {结果.位置
          ? `按当前循环第 ${结果.位置} 个（第 ${结果.释放秒.toFixed(2)} 秒）这次释放算`
          : `当前循环里没有这个技能，按接在最后（第 ${结果.释放秒.toFixed(2)} 秒）放一次算`}
        ，奇穴秘籍不同结果会不同。标「奇穴」的是和已选奇穴同名的
        Buff，多半是那个奇穴在这个技能上触发的
      </div>
      {!结果.变动.length ? <div className={styles.空}>这次释放没有带来 Buff 变化</div> : null}
      {自身.length ? <分组 标题='自身' 列表={自身} /> : null}
      {目标.length ? <分组 标题='目标' 列表={目标} /> : null}
    </>
  )
}

const 类型样式: Record<Buff变动['类型'], string> = {
  获得: styles.获得,
  叠层: styles.获得,
  刷新: styles.刷新,
  消耗: styles.消耗,
}

function 分组({ 标题, 列表 }: { 标题: string; 列表: Buff变动[] }) {
  return (
    <div className={styles.分组}>
      <div className={styles.分组标题}>{标题}</div>
      {列表.map((项) => (
        <div key={项.对象 + 项.名称} className={styles.行}>
          {项.图标 ? <img src={项.图标} alt='' /> : <span className={styles.无图标} />}
          <span className={styles.名称}>
            {项.名称}
            {项.奇穴 ? <span className={styles.奇穴}>奇穴</span> : null}
          </span>
          <span className={`${styles.类型} ${类型样式[项.类型]}`}>{项.类型}</span>
          <span className={styles.数值}>
            {项.类型 === '消耗'
              ? 项.层数
                ? `剩 ${项.层数} 层`
                : '没了'
              : [
                  项.延迟秒 ? `${项.延迟秒} 秒后` : '',
                  项.最大层数 && 项.最大层数 > 1 ? `${项.层数}/${项.最大层数} 层` : '',
                  项.持续秒 ? `${项.持续秒} 秒` : '常驻',
                ]
                  .filter(Boolean)
                  .join(' · ')}
          </span>
        </div>
      ))}
    </div>
  )
}
