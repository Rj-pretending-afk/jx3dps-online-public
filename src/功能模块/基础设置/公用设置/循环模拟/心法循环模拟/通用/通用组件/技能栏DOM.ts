/**
 * 下方技能栏按钮的 DOM 约定：各心法的按钮都渲染 <img class="cycle-add-btn"> 和 .cycle-add-btn-text。
 * 「不推迟」标记和「查 Buff」都按这个约定找按钮，不需要改 23 个心法各自的按钮组件。
 */
export const 技能按钮选择器 = 'img.cycle-add-btn'
export const 技能按钮点击区 = '.cycle-add-btn-wrap, .cycle-add-btn-text, ' + 技能按钮选择器

export const 找按钮容器 = (起点: Element | null) => {
  let 节点 = 起点 as HTMLElement | null
  for (let i = 0; i < 6 && 节点; i++) {
    if (节点.querySelector?.('.cycle-add-btn-text') && 节点.querySelector?.(技能按钮选择器))
      return 节点
    节点 = 节点.parentElement
  }
  return null
}

/** 按钮上显示的名字可能是「技能原始名称」，换回模拟序列里用的技能名称 */
export const 解析技能名 = (容器: HTMLElement, 技能基础数据: any[] | undefined) => {
  const 文本 = 容器.querySelector('.cycle-add-btn-text')?.textContent?.trim() || ''
  if (!文本) return ''
  const 技能 =
    技能基础数据?.find((项) => 项?.技能名称 === 文本) ||
    技能基础数据?.find((项) => (项?.技能原始名称 || 项?.技能名称) === 文本)
  return 技能?.技能名称 || 文本
}
