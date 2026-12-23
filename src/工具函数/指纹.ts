/** 短指纹，用来认出「同一条循环、同一套配装和设置」 */
export const 指纹 = (文本: string) => {
  let 甲 = 0xdeadbeef
  let 乙 = 0x41c6ce57
  for (let i = 0; i < 文本.length; i++) {
    const 码 = 文本.charCodeAt(i)
    甲 = Math.imul(甲 ^ 码, 2654435761)
    乙 = Math.imul(乙 ^ 码, 1597334677)
  }
  return (甲 >>> 0).toString(36) + (乙 >>> 0).toString(36)
}
