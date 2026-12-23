import React from 'react'
import { Button, Input, Popconfirm, Tag, message } from 'antd'
import type { 宏套 } from './存储'
import styles from './index.module.less'

const 字数上限 = 128

const 复制 = async (文本: string) => {
  try {
    await navigator.clipboard.writeText(文本)
    message.success('已复制')
  } catch {
    message.error('复制失败，请手动选中文字复制')
  }
}

interface 宏套卡属性 {
  套: 宏套
  /** 用在眼下这条循环上 */
  在用?: boolean
  /** 不给就只能看 */
  更改?: (新: Partial<宏套>) => void
  操作?: React.ReactNode
}

export default function 宏套卡({ 套, 在用, 更改, 操作 }: 宏套卡属性) {
  const 差 = 套.秒伤 && 套.基准秒伤 ? (套.秒伤 / 套.基准秒伤 - 1) * 100 : undefined
  const 改宏 = (序: number, 新: Partial<宏套['宏'][number]>) =>
    更改?.({
      宏: 套.宏.map((旧, i) => (i === 序 ? { ...旧, ...新 } : 旧)),
      ...(新.文本 !== undefined && 套.秒伤 ? { 改过: true } : {}),
    })
  return (
    <div className={styles.卡片}>
      <div className={styles.行}>
        {更改 ? (
          <Input
            size='small'
            className={styles.名称}
            aria-label='这套宏的名称'
            value={套.名称}
            onChange={(e) => 更改({ 名称: e.target.value })}
          />
        ) : (
          <b>{套.名称}</b>
        )}
        {在用 && <Tag color='green'>当前循环用的</Tag>}
        {套.记录 && <Tag>出宏算出来的</Tag>}
        {!!套.秒伤 && (
          <span>
            {套.秒伤} DPS
            {差 !== undefined && `（比循环${差 >= 0 ? '高' : '低'} ${Math.abs(差).toFixed(2)}%）`}
          </span>
        )}
        {套.改过 && <span className={styles.说明}>存进来以后改过，DPS 是改之前的</span>}
        <span className={styles.说明}>
          {new Date(套.更新时间).toLocaleString('zh-CN', {
            month: 'numeric',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          })}
        </span>
      </div>
      {套.按法.length > 0 && (
        <div>
          {套.按法.map((句, i) => (
            <div key={i}>{句}</div>
          ))}
        </div>
      )}
      <div className={styles.宏列}>
        {套.宏.map(({ 名称, 文本 }, 序) => (
          <div key={序} className={styles.宏}>
            <div className={styles.宏头}>
              {更改 ? (
                <Input
                  size='small'
                  variant='borderless'
                  aria-label='宏名称'
                  value={名称}
                  onChange={(e) => 改宏(序, { 名称: e.target.value })}
                />
              ) : (
                <span className={styles.宏名}>{名称}</span>
              )}
              <span className={文本.trim().length > 字数上限 ? styles.超字 : styles.字数}>
                {文本.trim().length}/{字数上限} 字
              </span>
              <Button size='small' disabled={!文本.trim()} onClick={() => 复制(文本.trim())}>
                复制
              </Button>
              {更改 && 套.宏.length > 1 && (
                <Popconfirm
                  title='删掉这个宏？'
                  onConfirm={() => 更改({ 宏: 套.宏.filter((_, i) => i !== 序) })}
                >
                  <Button size='small' type='text' danger aria-label={`删掉${名称}`}>
                    ×
                  </Button>
                </Popconfirm>
              )}
            </div>
            {更改 ? (
              <Input.TextArea
                className={styles.输入}
                variant='borderless'
                autoSize={{ minRows: 4, maxRows: 12 }}
                spellCheck={false}
                aria-label={`${名称} 内容`}
                value={文本}
                onChange={(e) => 改宏(序, { 文本: e.target.value })}
              />
            ) : (
              <pre className={styles.文本}>{文本}</pre>
            )}
          </div>
        ))}
      </div>
      {更改 ? (
        <Input
          size='small'
          aria-label='备注'
          placeholder='备注，比如什么副本用'
          value={套.备注}
          onChange={(e) => 更改({ 备注: e.target.value })}
        />
      ) : (
        套.备注 && <span className={styles.说明}>{套.备注}</span>
      )}
      {操作 && <div className={styles.行}>{操作}</div>}
    </div>
  )
}
