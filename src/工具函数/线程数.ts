/** 这台电脑能同时跑的线程数 */
export const 满核心 = Math.max(1, navigator.hardwareConcurrency || 4)

/** 设置里 0 表示满核心，换电脑后也跟着变 */
export const 取线程数 = (设置: number) => (设置 > 0 ? Math.min(满核心, Math.round(设置)) : 满核心)
/** 填到最大就存成 0（满核心） */
export const 存线程数 = (线程数: number) => (线程数 >= 满核心 ? 0 : Math.max(1, 线程数))
