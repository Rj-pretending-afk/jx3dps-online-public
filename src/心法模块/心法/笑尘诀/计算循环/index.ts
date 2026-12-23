import type { 循环数据 } from '@/@types/循环'

/**
 * @name 用于计算的循环数据
 * 该数据可以通过JCL分析器进行获取，也可以自己根据实际情况编写
 */

import 紫武苍狂 from './紫武苍狂.json'
import 橙武苍狂 from './橙武苍狂.json'
import 武学助手 from './武学助手.json'
import 潜龙紫武 from './潜龙紫武.json'
import 潜龙紫武五段 from './潜龙紫武五段.json'
import 橙武潜龙二段 from './橙武潜龙二段.json'
import 橙武潜龙五段六亢 from './橙武潜龙五段六亢.json'
import 橙武潜龙五段五亢 from './橙武潜龙五段五亢.json'

const 计算循环: 循环数据[] = [
  紫武苍狂,
  潜龙紫武,
  潜龙紫武五段,
  武学助手,
  橙武苍狂,
  橙武潜龙二段,
  橙武潜龙五段六亢,
  橙武潜龙五段五亢,
] as 循环数据[]

export default 计算循环
