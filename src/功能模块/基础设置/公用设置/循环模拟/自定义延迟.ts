import { 每秒郭氏帧 } from '@/数据/常量'

/**
 * 循环模拟器的自定义延迟（毫秒）
 * - 模拟器内部的「网络延迟」单位是郭氏帧（1 帧 = 1000/16 = 62.5ms），预设档位 0–4 直接就是帧数
 * - 自定义延迟按毫秒输入，按所属预设档位换算成帧数，所以同一档位内的毫秒数结果相同
 */
export const 最大自定义延迟毫秒 = 1500

const 列表缓存键 = '循环模拟自定义延迟列表'
const 选中缓存键 = '循环模拟自定义延迟'

export const 是合法延迟毫秒 = (值: unknown): 值 is number =>
  typeof 值 === 'number' && Number.isInteger(值) && 值 >= 0 && 值 <= 最大自定义延迟毫秒

/**
 * 按预设档位（见 延迟设定）换算：0 → 0 帧，1-44 → 1 帧，45-74 → 2 帧，75-105 → 3 帧，>105 → 4 帧
 * 档位标签的边界重叠，45、75 归入较高一档；105 归高延迟（超高延迟为 >105）
 */
export const 毫秒转延迟帧 = (毫秒: number) =>
  毫秒 <= 0 ? 0 : 毫秒 < 45 ? 1 : 毫秒 < 75 ? 2 : 毫秒 <= 105 ? 3 : 4

/** 仅用于显示旧循环历史里按 毫秒*16/1000 保存的小数帧 */
export const 延迟帧转毫秒 = (帧: number) => Math.round((帧 * 1000) / 每秒郭氏帧)

/** 下拉框里自定义延迟选项的值，与预设档位（数字）区分 */
export const 自定义延迟选项值 = (毫秒: number) => `ms:${毫秒}`

export const 解析自定义延迟选项值 = (值: unknown): number | undefined => {
  if (typeof 值 !== 'string' || !/^ms:(0|[1-9]\d*)$/.test(值)) return undefined
  const 毫秒 = Number(值.slice(3))
  return 是合法延迟毫秒(毫秒) ? 毫秒 : undefined
}

const 读取 = (键: string) => {
  try {
    return localStorage.getItem(键)
  } catch {
    return null
  }
}

const 写入 = (键: string, 值: string | null) => {
  try {
    if (值 === null) localStorage.removeItem(键)
    else localStorage.setItem(键, 值)
  } catch {
    // 存储不可用时只在本次生效
  }
}

export const 读取自定义延迟列表 = (): number[] => {
  try {
    const 列表 = JSON.parse(读取(列表缓存键) || '[]')
    return Array.isArray(列表)
      ? [...new Set(列表.filter(是合法延迟毫秒))].sort((a, b) => a - b)
      : []
  } catch {
    return []
  }
}

export const 保存自定义延迟列表 = (列表: number[]) => {
  const 结果 = [...new Set(列表.filter(是合法延迟毫秒))].sort((a, b) => a - b)
  写入(列表缓存键, JSON.stringify(结果))
  return 结果
}

/** 上次在模拟器里选中的自定义延迟；选回预设档位时清除 */
export const 读取选中自定义延迟 = (): number | undefined => {
  const 值 = 读取(选中缓存键)
  if (值 === null) return undefined
  const 毫秒 = Number(值)
  return 是合法延迟毫秒(毫秒) ? 毫秒 : undefined
}

export const 保存选中自定义延迟 = (毫秒: number | undefined) =>
  写入(选中缓存键, 毫秒 === undefined ? null : String(毫秒))
