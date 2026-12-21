import { 准备心法模拟 } from './单次模拟'

self.onmessage = async ({ data: { 心法, 参数 } }) => {
  try {
    const 模拟 = await 准备心法模拟(心法)
    self.postMessage({ 结果: 模拟(参数) })
  } catch (错误) {
    self.postMessage({ 错误: 错误 instanceof Error ? 错误.message : String(错误) })
  }
}
