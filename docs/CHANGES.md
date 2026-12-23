# 本地版改动说明 / Local build changes

分支 `feat/sim-drag-preview`，基于官方 `main`（[苍生铸世] 3.0.2）。整理于 2026-12-24。
Branch `feat/sim-drag-preview`, on top of upstream `main` ([苍生铸世] 3.0.2). Compiled 2026-12-24.

更细的功能计划和后续想法见 [plan.md](plan.md)，凌海诀和线上版的差异见 [gap-lhj.md](gap-lhj.md)。
See [plan.md](plan.md) for the detailed plan and ideas, and [gap-lhj.md](gap-lhj.md) for 凌海诀 vs the online version.

## 启动 / Running locally

- 双击 `启动器.bat`：打开一个网页面板，实时显示编译、运行状态和日志。
  Double-click `启动器.bat`: a web panel shows build / run status and logs live.
- 或者 / or: `corepack pnpm run dev`，然后打开 / then open http://localhost:8000/

## 循环编辑 / Rotation editing

| 功能 / Feature                             | 说明 / Notes                                                                                                                                                                                                                                                                        | 提交 / Commits            |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| 撤销 / 重做 / Undo & redo                  | 头部按钮和快捷键，最多 50 步；循环历史面板可回到任意一步。Header buttons and shortcuts, up to 50 steps; a history panel jumps to any step.                                                                                                                                          | 0ec50ca, 1782ebd, 8a6de83 |
| 拖动编辑 / Drag editing                    | 从技能栏拖技能到任意位置；拖出到删除区就删除；拖动时实时预估秒伤；循环图标显示本次伤害。Drag skills from the bar to any slot, drag out to delete, live DPS estimate while dragging, per-cast damage on icons.                                                                       | c6d6afa, 8a6de83          |
| 自定义延迟 / Custom latency                | 可输入毫秒延迟，按预设档位换算成帧。Enter latency in ms; it maps to frames using the preset tiers.                                                                                                                                                                                  | 0cbddfb, 469fb60          |
| 不推迟 / Never delay                       | 技能可标记「不推迟」，每个技能可设最多晚放几秒。Mark skills as "never delay", each with its own max delay.                                                                                                                                                                          | fd88cd7, a7f6624          |
| 查 Buff / Buff lookup                      | 点技能栏按钮看会给哪些 Buff、持续几秒，包括延后获得的 Buff 和奇穴来源。Click a skill-bar button to see the buffs it gives and their duration, including delayed buffs and talent sources.                                                                                           | 9f9440a, 2c4812c          |
| GCD 内位置 / Position inside the GCD       | 不占 GCD 的技能可选贴左（左边技能后 1 帧）、中间、贴右（右边技能放出前 1 帧），右键设置。Off-GCD skills can sit left (1 frame after the left skill), middle, or right (1 frame before the right skill casts); set by right-click.                                                   | 24c63c3                   |
| G 图标 / The G icon                        | G 现在只表示「不占 GCD」，原来「等后一个技能 GCD」的作用去掉；旧循环里的 G 自动当成「贴右」。内置循环秒伤变化在 ±0.3% 内。G now only marks "off the GCD"; its old wait-for-next-GCD effect is gone, and old G entries become "right". Built-in rotation DPS moves by at most ±0.3%. | 49536e2                   |
| 首页跟随 / Main page follows the simulator | 首页 DPS 跟最后一次模拟的循环走（可关）。Main-page DPS follows the last simulated rotation (can be turned off).                                                                                                                                                                     | 170ec99                   |
| 头部换行 / Header wrapping                 | 按钮放不下时换行，不被关闭按钮挡住。Header buttons wrap instead of hiding under the close button.                                                                                                                                                                                   | c4e9434                   |

## ⚡ 循环优化 / Rotation optimizer

| 功能 / Feature                       | 说明 / Notes                                                                                                                                                                                                                                  | 提交 / Commits            |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| 自动优化 / Auto-optimize             | 在当前延迟下自动换技能顺序找更高秒伤，后台悬浮窗显示进度，默认满核心、2 分钟，线程数可调。Searches skill orders for higher DPS at your latency; a floating panel shows progress; all cores and 2 minutes by default, thread count adjustable. | 0cbddfb, 4228d58, 18b2247 |
| 战斗时长 / Fight length              | 可设目标时长：短了截断，长了重复后面的循环段补上。Set a target length: shorter cuts the rotation, longer repeats a later segment.                                                                                                             | 1edec54                   |
| GCD 位置 / GCD position              | 自动给不占 GCD 的技能挑贴左 / 中间 / 贴右，可保留手动设的位置。Picks left / middle / right for off-GCD skills, optionally keeping ones you set by hand.                                                                                       | 76a3018                   |
| 贴宏生成循环 / Rotation from a macro | 粘贴自己的宏生成循环，再按循环优化。Paste your own macro to build a rotation, then optimize it.                                                                                                                                               | 3001c93                   |

## 出宏和宏库 / Macro generation and library

| 功能 / Feature                         | 说明 / Notes                                                                                                                                                                                                                                                                                                  | 提交 / Commits                              |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| 自动出宏 / Generate macros             | 按当前循环生成 1 键 / 2 键 / 伪一键 / 多段宏，可长时间计算并保存记录。Builds 1-key, 2-key, pseudo one-key and multi-stage macros from the rotation, with long runs and saved history.                                                                                                                         | 9425a5f, 4228d58                            |
| 多段宏 / Multi-stage macros            | 先把循环分成起手 / 爆发 / 持续，按爆发技能和 Buff 换宏；起手宏单独算、只在开打时用一次。Splits the rotation into opener / burst / sustain and switches macros on burst skills and buffs; the opener is computed separately and used once.                                                                     | 9fc6766, 1021acd, 8a5979f, 5d72c44, 92a0e40 |
| 手打技能 / Hand-pressed skills         | 可选几个技能手打，自动找 DPS 最高的时机；宏会跟着手打技能的 Buff 变；可和后面的爆发做成辅助宏，和自己手打比 DPS。Choose skills to press by hand and find their best timing; macros react to their buffs; they can be bundled with the following burst into a helper macro and compared with pressing by hand. | 5701b7b, a07e99a, 022f04d, 7ca5bb5, d4b56b3 |
| 排除 Buff / Excluding buffs            | 出宏可排除某些 Buff，几种宏互相参考。Exclude buffs from conditions; macro kinds learn from each other.                                                                                                                                                                                                        | e16e5e8                                     |
| 自己改宏 / Edit the result             | 算出来的宏能直接改，边写边存，改完重新模拟，更高的接着往上算。Edit a generated macro in place; it autosaves, re-simulates, and keeps climbing from the better one.                                                                                                                                            | f285fb4                                     |
| 宏跟着位置走 / Macros follow positions | 不占 GCD 的技能按贴左 / 中间 / 贴右写进宏，结果里写明对上几次。Off-GCD skills follow their left / middle / right position in macros, and the result says how many casts match.                                                                                                                                | 52165b4, 10f5a8e                            |
| 宏库 / Macro library                   | 循环模拟里按心法存宏，首页能看当前循环用的宏。Save macros per school inside the simulator; the main page shows the macro of the current rotation.                                                                                                                                                             | cf48cbc                                     |
| 奇穴说明 / Talent notes                | 我的宏列出实际用的奇穴；没点抟空时说明起手为什么卡住。"My macro" lists the talents it uses and explains a stuck opener when 抟空 isn't taken.                                                                                                                                                                 | c12d72d                                     |

## 心法和数据修正 / School and data fixes

| 修正 / Fix                         | 说明 / Notes                                                                                                                                                                                                                                     | 提交 / Commits            |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------- |
| 凌海诀浮空 / 凌海诀 airborne rules | 浮游中木落雁归、击水三千、跃潮斩波会折伞落地，落地后不能物化天行；起手有浮游天地时按已浮空开打并带上抟空。木落雁归, 击水三千 and 跃潮斩波 land you while 浮游; no 物化天行 after landing; an opener with 浮游天地 starts airborne and with 抟空. | 59aac85, cb6251c, 2933747 |
| 笑尘诀 / 笑尘诀                    | 补上潜龙循环和技能潜龙勿用，苍龙系数同步线上。Adds the 潜龙 rotation and the 潜龙勿用 skill; 苍龙 coefficients match the live game.                                                                                                              | f7c4126                   |
| 装备数据 / Gear data               | 武器 / 腰坠无双数值同步网页版 3.0.8。Weapon / waist strain values match web version 3.0.8.                                                                                                                                                       | 462327d                   |

## 已知问题 / Known issues

- 分山劲「一段紫武4+4」从导入菜单导入不进来；北傲诀两条橙武循环读不出秒伤。和本地改动无关，线上版行为待对比。
  分山劲's 一段紫武4+4 can't be imported from the menu, and two 北傲诀 橙武 rotations show no DPS. Not caused by local changes; not yet compared with the online version.
- 苍鸾九逐抟空起、进阶十逐循环（凌海诀）战斗时长 672 / 735 秒、秒伤偏低，改动前就是这样。
  凌海诀's 苍鸾九逐抟空起 and 进阶十逐循环 run 672 / 735 s fights with low DPS; this predates the local changes.
