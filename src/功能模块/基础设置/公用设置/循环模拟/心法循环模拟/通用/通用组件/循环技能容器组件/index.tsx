import { App, Tooltip } from 'antd'
import { AlertOutlined, CopyOutlined, DeleteOutlined } from '@ant-design/icons'
import { ReactSortable } from 'react-sortablejs'
import { 循环基础技能数据类型 } from '../../通用框架/类型定义/技能'
import 循环技能显示组件 from '../循环技能显示组件'
import { Buff枚举 } from '../../通用框架/类型定义/Buff'
import styles from './index.module.less'
import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import CycleSimulatorContext from '@/功能模块/基础设置/公用设置/循环模拟/context'
import { 复制循环技能 } from '../../通用函数'
import { use技能拖入, 计算插入位置 } from './技能拖入'
import { 技能伤害映射Context, 计算技能伤害映射 } from './技能伤害'
import { use拖动预览 } from './拖动预览/use拖动预览'
import { 拖动删除区, 拖动预览提示 } from './拖动预览'
import './index.css'

/** 把 从 位置的技能挪到 到 位置之前（两个位置都指挪动前的下标） */
const 移动技能 = <T,>(列表: T[], 从: number, 到: number): T[] => {
  const 结果 = [...列表]
  const [项] = 结果.splice(从, 1)
  结果.splice(到 > 从 ? 到 - 1 : 到, 0, 项)
  return 结果
}

/** 拖动中的循环技能现在排在哪个技能前面（返回那个技能的循环下标；排在本轮最后时返回最后一个技能下标 + 1） */
const 计算拖动目标 = (元素: HTMLElement): number | null => {
  const 下标 = (节点: Element | null) => {
    const 值 = (节点 as HTMLElement | null)?.dataset?.cycleIndex
    return 值 === undefined ? undefined : Number(值)
  }
  let 下一个 = 元素.nextElementSibling
  while (下一个 && 下标(下一个) === undefined) 下一个 = 下一个.nextElementSibling
  if (下一个) return 下标(下一个) as number
  let 上一个 = 元素.previousElementSibling
  while (上一个 && 下标(上一个) === undefined) 上一个 = 上一个.previousElementSibling
  if (上一个) return (下标(上一个) as number) + 1
  return null
}

/** 技能栏按钮只有图标，按按钮下面的技能名找到对应的技能数据 */
const 查找技能栏技能 = (图标: HTMLElement, 技能基础数据: any[] | undefined) => {
  let 节点: HTMLElement | null = 图标
  let 名称 = ''
  for (let i = 0; i < 6 && 节点; i++) {
    const 文本 = 节点.querySelector?.('.cycle-add-btn-text')
    if (文本) {
      名称 = 文本.textContent?.trim() || ''
      break
    }
    节点 = 节点.parentElement
  }
  if (!名称 || !技能基础数据?.length) return undefined
  return (
    技能基础数据.find((技能) => 技能?.技能名称 === 名称) ||
    技能基础数据.find((技能) => (技能?.技能原始名称 || 技能?.技能名称) === 名称)
  )
}

interface 循环技能容器组件类型 {
  处理循环结果对象: {
    显示循环: any[][]
    完整循环: 循环基础技能数据类型[]
  }
  模拟信息: any
  cycle: 循环基础技能数据类型[]
  setCycle: (e: any[]) => void
  原始Buff数据: Buff枚举
  点击下拉菜单: (data, index) => void
  允许操作列表?: string[]
  复制本轮至最后?: any
  隐藏显示技能?: string[]
  技能高亮?: (e: any, index: number) => boolean
  底部标识?: (e: any, index: number) => React.ReactNode
  背景容器?: (e: any, index: number) => React.ReactNode
  显示组件?: React.ComponentType<any>
  // 战斗曲线面板打开时，技能列表需要向下压缩的高度（px）
  压缩高度?: number
}

const 循环技能容器组件: React.FC<循环技能容器组件类型> = (props) => {
  const { modal } = App.useApp()
  const { 更新循环技能拖拽中, 设置待插入位置, 显示技能伤害, 日志伤害列表 } =
    useContext(CycleSimulatorContext)

  const {
    处理循环结果对象,
    模拟信息,
    cycle,
    setCycle,
    原始Buff数据,
    点击下拉菜单,
    允许操作列表,
    复制本轮至最后: 复制本轮至最后函数,
    隐藏显示技能 = [],
    技能高亮,
    底部标识,
    背景容器,
    显示组件: CustomDisplay = 循环技能显示组件,
    压缩高度 = 0,
  } = props

  const [buff覆盖数据, 更新buff覆盖数据] = useState<number[]>([])
  const [buff覆盖索引, 更新buff覆盖索引] = useState<number>(0)

  // —— 从下方技能栏拖入技能 ——
  const 容器 = useRef<HTMLDivElement>(null)
  const { 拖拽源, 清除拖拽源 } = use技能拖入()
  const [插入指示, 设置插入指示] = useState<{
    left: number
    top: number
    height: number
  } | null>(null)

  // —— 拖动时实时预估秒伤 ——
  const 预览 = use拖动预览(模拟信息)
  const 技能栏预览中 = useRef(false)
  const 技能栏预览位置 = useRef<number | null>(null)

  const 结束技能栏预览 = () => {
    if (!技能栏预览中.current) return
    技能栏预览中.current = false
    技能栏预览位置.current = null
    预览.结束()
  }

  const 处理拖入 = (事件: React.DragEvent<HTMLDivElement>, 放下: boolean) => {
    const 源 = 拖拽源()
    if (!源 || !容器.current) return
    事件.preventDefault()
    事件.dataTransfer.dropEffect = 'copy'
    const 结果 = 计算插入位置(容器.current, 事件.clientX, 事件.clientY, cycle?.length || 0)
    if (!放下) {
      设置插入指示(结果.指示)
      if (!技能栏预览中.current) 技能栏预览中.current = 预览.开始()
      if (技能栏预览中.current && 技能栏预览位置.current !== 结果.位置) {
        技能栏预览位置.current = 结果.位置
        const 技能 = 查找技能栏技能(源, 模拟信息?.技能基础数据)
        const 列表 = [...(cycle || [])]
        if (技能) 列表.splice(结果.位置, 0, 技能)
        预览.请求(技能 ? 列表 : null, `插入${技能?.技能名称 || ''}`)
      }
      return
    }
    设置插入指示(null)
    结束技能栏预览()
    清除拖拽源()
    设置待插入位置?.(结果.位置)
    // 交给技能按钮自己的点击逻辑添加（保留各心法的禁用判断、段数弹窗等）
    源.click()
  }

  // —— 技能图标上的实时伤害 ——
  const 技能伤害映射 = useMemo(
    () =>
      显示技能伤害
        ? 计算技能伤害映射((处理循环结果对象?.显示循环 || []).flat(), 日志伤害列表 || [])
        : null,
    [显示技能伤害, 处理循环结果对象, 日志伤害列表],
  )

  // 拖动取消（Esc / 拖到页面外）时也收起预览
  useEffect(() => {
    const 结束 = () => window.setTimeout(结束技能栏预览, 0)
    document.addEventListener('dragend', 结束)
    return () => document.removeEventListener('dragend', 结束)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // —— 循环内拖动：实时预估 + 拖出到删除区 ——
  const 拖动源索引 = useRef<number | null>(null)
  const 拖动目标 = useRef<number | null>(null)
  const 删除命中 = useRef(false)
  const [循环内拖动中, 设置循环内拖动中] = useState(false)
  const [悬停删除区, 设置悬停删除区] = useState(false)

  const 预览拖动位置 = () => {
    const 源 = 拖动源索引.current
    const 到 = 拖动目标.current
    if (源 === null || 到 === null || 到 === 源 || 到 === 源 + 1) {
      预览.请求(null, '移动')
      return
    }
    预览.请求(移动技能(cycle || [], 源, 到), `移到第 ${到 > 源 ? 到 : 到 + 1} 个`)
  }

  const 开始循环内拖动 = (事件: any) => {
    更新循环技能拖拽中(true)
    const 索引 = Number(事件?.item?.dataset?.cycleIndex)
    拖动源索引.current = Number.isFinite(索引) ? 索引 : null
    拖动目标.current = null
    删除命中.current = false
    设置循环内拖动中(true)
    预览.开始()
  }

  const 循环内拖动变化 = (事件: any) => {
    if (!事件?.item) return
    拖动目标.current = 计算拖动目标(事件.item)
    if (!删除命中.current) 预览拖动位置()
  }

  const 结束循环内拖动 = () => {
    更新循环技能拖拽中(false)
    设置循环内拖动中(false)
    设置悬停删除区(false)
    预览.结束()
    const 源 = 拖动源索引.current
    拖动源索引.current = null
    if (删除命中.current && 源 !== null) {
      删除命中.current = false
      删除循环技能(源)
    }
  }

  const 拖拽更新循环 = (newList, type) => {
    // 拖到删除区时，由拖动结束统一删除，不再按拖动中的位置重排
    if (删除命中.current) return
    if (type == '轮次内') {
      // ReactSortable 在 choose/unchoose/update 时都会触发 setList，
      // 其中 choose/unchoose 只翻转 chosen 标志、不改变顺序；
      // 这里按 index 是否仍升序判断是否真正发生了重排，避免一次拖拽触发多次模拟器重跑
      let 是否重排 = false
      for (let i = 1; i < newList.length; i++) {
        if (newList[i]?.index < newList[i - 1]?.index) {
          是否重排 = true
          break
        }
      }
      if (!是否重排) {
        return
      }
      // 首先获取被替换轮次的第一个元素的index索引
      const minIndex = newList.reduce(function (min, obj) {
        return Math.min(min, obj.index)
      }, Infinity)
      // 获取最大的索引，判断拖拽生效范围
      const maxIndex = newList.reduce(function (min, obj) {
        return Math.max(min, obj.index)
      }, Number.NEGATIVE_INFINITY)
      // 将数组哪索引范围内跌元素替换为新的数组元素
      const newCycle = cycle.map((item, index) => {
        if (index < minIndex || index > maxIndex) {
          return { ...item }
        } else {
          return newList[index - minIndex]
        }
      })
      // 更新循环
      setCycle(newCycle)
    } else if (type === '整个轮次拖拽') {
      const res: 循环基础技能数据类型[] = []
      newList.forEach((item) => {
        item.forEach((a) => {
          if (a.技能名称) {
            const 当前技能数据 = 模拟信息?.技能基础数据?.find((b) => b?.技能名称 === a.技能名称)
            if (当前技能数据) {
              res.push({ ...当前技能数据, 额外信息: a.额外信息 })
            }
          }
        })
      })
      setCycle(res)
    }
  }

  // 从循环内删除技能
  const 删除循环技能 = (index) => {
    const newCycle = [...(cycle || [])]
    newCycle.splice(index, 1)
    setCycle(newCycle)
  }

  const 删除后续全部技能 = (index) => {
    const newCycle = [...(cycle || [])]
    newCycle.splice(index + 1, newCycle.length - index + 1)
    setCycle(newCycle)
  }

  // 删除本轮后全部循环
  const 删除本轮后全部循环 = (轮次) => {
    modal.confirm({
      title: '确认删除本轮后全部循环吗？',
      onOk() {
        // 获取最大的索引，判断生效范围
        const maxIndex = 轮次.reduce(function (min, obj) {
          return Math.max(min, obj.index)
        }, Number.NEGATIVE_INFINITY)
        // 将数组哪索引范围内跌元素替换为新的数组元素
        const newCycle = cycle.filter((item, index) => {
          return index <= maxIndex
        })
        // 更新循环
        setCycle(newCycle)
      },
    })
  }

  // 复制本轮到最后
  const 复制本轮至最后 = (轮次) => {
    const 复制轮次 = 轮次.map(复制循环技能)
    if (复制本轮至最后函数) {
      复制本轮至最后函数(复制轮次)
    } else {
      let newCycle: 循环基础技能数据类型[] = []
      newCycle = [...(cycle || [])].concat(复制轮次)
      setCycle(newCycle)
    }
  }

  // 删除本轮次
  const 删除本轮次 = (轮次) => {
    const minIndex = 轮次.reduce(function (min, obj) {
      return Math.min(min, obj.index)
    }, Infinity)
    // 获取最大的索引，判断拖拽生效范围
    const maxIndex = 轮次.reduce(function (min, obj) {
      return Math.max(min, obj.index)
    }, Number.NEGATIVE_INFINITY)
    // 将数组哪索引范围内跌元素替换为新的数组元素
    const newCycle = cycle.filter((item, index) => {
      return index < minIndex || index > maxIndex
    })
    // 更新循环
    setCycle(newCycle)
  }

  const 修改技能信息 = (技能信息) => {
    const newCycle = cycle.map((item, index) => {
      if (index === 技能信息.index) {
        return { ...技能信息 }
      } else {
        return item
      }
    })
    setCycle(newCycle)
  }

  const 找到上一个实际技能 = (索引) => {
    const 新索引 = 索引 - 1
    let 前一个技能 = cycle?.[新索引]
    if (!前一个技能) {
      return null
    }
    const 找到当前技能释放记录 = 模拟信息?.技能释放记录?.[新索引]
    return {
      ...前一个技能,
      ...找到当前技能释放记录,
    }
    // if (['换行', '触发橙武', '特效腰坠', '弱点击破']?.includes(前一个技能?.技能名称)) {
    //   return 找到上一个实际技能(索引 - 2)
    // } else {
    //   return 前一个技能
    // }
  }

  return (
    <技能伤害映射Context.Provider value={技能伤害映射}>
      <拖动预览提示 预览={预览.预览} />
      <拖动删除区
        显示={循环内拖动中}
        悬停={悬停删除区}
        进入={() => {
          设置悬停删除区(true)
          const 源 = 拖动源索引.current
          if (源 !== null) {
            const 列表 = [...(cycle || [])]
            const [被删] = 列表.splice(源, 1)
            预览.请求(列表, `删除${被删?.技能名称 || ''}`)
          }
        }}
        离开={() => {
          设置悬停删除区(false)
          预览拖动位置()
        }}
        放下={() => {
          删除命中.current = true
          设置悬停删除区(false)
        }}
      />
      <div
        ref={容器}
        className={styles.wrap}
        style={
          压缩高度 > 0
            ? {
                maxHeight: `calc(100vh - 396px - ${压缩高度}px)`,
                minHeight: '100px',
              }
            : undefined
        }
        onDragOver={(e) => 处理拖入(e, false)}
        onDragLeave={(e) => {
          if (!容器.current?.contains(e.relatedTarget as Node)) {
            设置插入指示(null)
            结束技能栏预览()
          }
        }}
        onDrop={(e) => 处理拖入(e, true)}
      >
        {插入指示 ? (
          <div
            className={styles.insertIndicator}
            style={{ left: 插入指示.left, top: 插入指示.top, height: 插入指示.height }}
          />
        ) : null}
        {处理循环结果对象?.显示循环?.length ? (
          (处理循环结果对象?.显示循环 || []).map((轮次, index) => {
            return 轮次?.length ? (
              <div className={`${styles.settingTurn}`} key={`${index}`}>
                <ReactSortable
                  list={轮次.map((i) =>
                    Object.assign(i, { id: `${i?.技能名称}_${index}_${i?.index}` }),
                  )}
                  setList={(e) => {
                    拖拽更新循环(e, '轮次内')
                  }}
                  className={styles.settingTurnDrop}
                  animation={150}
                  draggable={'.cycle-simulator-setting-skill-drag'}
                  onStart={开始循环内拖动}
                  onChange={循环内拖动变化}
                  onEnd={结束循环内拖动}
                >
                  {(轮次 || []).map((item) => {
                    let 前一个技能 = 找到上一个实际技能(item?.index)
                    return (
                      <CustomDisplay
                        技能={item as any}
                        前一个技能={前一个技能 as any}
                        模拟信息={模拟信息 as any}
                        删除循环技能={删除循环技能}
                        key={`${item?.技能名称}_${index}_${item?.index}`}
                        buff覆盖数据={buff覆盖数据}
                        buff覆盖索引={buff覆盖索引}
                        原始Buff数据={原始Buff数据}
                        允许操作列表={允许操作列表}
                        隐藏显示技能={隐藏显示技能}
                        技能高亮={技能高亮}
                        底部标识={底部标识}
                        背景容器={背景容器}
                        更新buff覆盖数据={(e, 索引) => {
                          更新buff覆盖数据(e)
                          更新buff覆盖索引(索引)
                        }}
                        点击下拉菜单={(e) => {
                          if (e?.key === '删除后续') {
                            删除后续全部技能(item?.index)
                          } else {
                            点击下拉菜单(e, item?.index)
                          }
                        }}
                        修改技能信息={修改技能信息}
                      />
                    )
                  })}
                  <div className={styles.operate}>
                    <Tooltip title='删除本轮后全部循环'>
                      <AlertOutlined
                        className={styles.operateBtn}
                        style={{ color: '#FF0000' }}
                        onClick={() => 删除本轮后全部循环(轮次)}
                      />
                    </Tooltip>
                    <Tooltip title='复制并添加到最后'>
                      <CopyOutlined
                        className={styles.operateBtn}
                        onClick={() => 复制本轮至最后(轮次)}
                      />
                    </Tooltip>
                    <Tooltip title='删除此轮'>
                      <DeleteOutlined
                        className={styles.operateBtn}
                        onClick={() => 删除本轮次(轮次)}
                      />
                    </Tooltip>
                  </div>
                </ReactSortable>
              </div>
            ) : (
              <div />
            )
          })
        ) : (
          <p className={styles.settingTip}>请点击或拖动下方技能按钮生成模拟技能序列</p>
        )}
      </div>
    </技能伤害映射Context.Provider>
  )
}

export default 循环技能容器组件
