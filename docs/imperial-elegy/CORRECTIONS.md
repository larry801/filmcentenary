# 模块修正、数据核对与补充扫描

所用压缩包为 `Imperial Elegy 1.1.0-beta.4.vmod`（VASSAL 3.7.26）。其卡槽存在制作错误，以现行 playbook 与印刷牌面为准。以下修正均已写入代码（数据中的 `source` / `correction` 字段），避免静默回归。

## 1. Wilhelm II 是 82 号牌，不是 81 号

模块没有 Wilhelm II 的牌面图片：其 `CardSlot` 指向 `Action Card 81_result.jpg`，与 *Conquest of Central Asia* 重复。存档牌堆位置（该牌在 1870s、Wilhelm II 在 1880s）与 playbook 的 `#81 Conquest of Central Asia` / `#82 Wilhelm II` 一致。现已由补充原始扫描 `scripts/imperial-elegy-supplements/action-082.jpg`（发布为 `cards/action-082.jpg`）核对完整卡面：82 号，2 CP，mandatory，1880s 入场，印刷文字为“At the end of this turn remove the German home card Otto von Bismarck from the game. Place this card in front of the German player as a reminder.”。

实现：打出事件后在**本回合结束时**将 **Otto von Bismarck**（德国本土牌 `IE-H-GE-1`）移出游戏；Wilhelm II 自身放在德国玩家面前作为提醒（`powers.GE.reminders` 区域，公开可见），不进入弃牌堆也不移出游戏。模块压缩包仍无该牌面，卡牌数据 `source` 字段记录了补充扫描来源。

## 2. 法国国家目标 22 缺失

模块只有法国目标 17–21 与 23–24，缺少 22。补充原始扫描 `scripts/imperial-elegy-supplements/goal-FR-22.png`（发布为 `cards/goal-FR-22.png`；由提供的 JPEG 无损转为 PNG 以匹配目标牌扩展名）确认其为 **Peace in Our Time**：3 VP，文字“The GW does not occur.”，编号“FR National Goal 22”，与 `IE_playbook.pdf` 页 38 版式一致。已在 `constant/goals.ts` 中恢复并计入 49 张总表，卡牌表中显示原扫描。

## 3. 21 号牌的槽位图像错误

`Action Card 21_result.jpg` 重复了 27 号牌（*Foreign Investment*）。补充原始扫描 `scripts/imperial-elegy-supplements/action-021.jpg`（发布为 `cards/action-021.jpg`）确认 21 号牌 *National Railroad* 的牌面：3 CP 事件，文字“If played into industrialization automatically increase your Industry by 1 during the end phase.”，底部“Cannot be played by OT”，BOT BOX 的 GE/UK/FR/AU/RU 五格亮起、OT 空白。实现为 3 CP 事件：事件模式本身无立即效果，OT 的事件不可打（`POWER_LIST_GATES`）；作为工业化牌打出时，结束阶段自动使工业 +1（受最大工业上限约束），并纳入 BOT BOX（见 §8）。

上述三张牌面均已由补充原始扫描核对并发布；模块压缩包仍缺这些图像，因此扫描源文件保存在 `scripts/imperial-elegy-supplements/`，由提取脚本发布并在 `manifest.json` 记录来源与校验和。实现不再使用文字重建卡面。

## 4. 英国玩家面板

压缩包同时含 `Playerboard UK.jpg` 与 `Playerboard UK.png`；模块选用 **`Playerboard UK.png`**，提取脚本只发布 PNG。

## 5. 年代入场核对

牌按印刷年代入场（不使用模块按图像槽位记录的存档位置，因为 21 号槽位标错）。脚本将存档位置记录到 `data/generated/deck-entry.json` 仅作交叉核对：

| 卡牌 | 入场年代 |
| --- | --- |
| 13–70 | 1850s |
| 71–81 | 1870s |
| 82–91 | 1880s |
| 92–99 | 1890s |
| 100–112 | 1900s |

由此得到规则 10.1 的战役牌堆增长：初始 58 张，随后在 1870s、1880s、1890s、1900s 回合开始各加入 11、10、8、13 张。

## 6. 牌面文字

牌面在模块中为 247×385。OCR 在 5 倍放大下定位并交叉核对，但每张牌的英文正文均对照原图人工复核，不保留 OCR 错字。95 与 112 号确实共用印刷的权利/公民权模板，不是转录错误。

## 7. 国家目标牌池

奥匈有九张国家目标；#31 *Precarious Position* 仅用于 1870 与 1880 剧本（规则 2.4 与 playbook），因此保留在 49 张总表 `GOALS` 中，但不进入 `CAMPAIGN_GOALS`（48 张）与战役抽牌池。

## 8. 21 与 82 号的机器人框

规则 9.2 在部分行动牌 CP 下方印有 2×3 BOT BOX（GE/UK、FR/AU、RU/OT），见 `constant/cards.data.ts` 的 `BOT_BOX`（33 张）。补充原始扫描确认：**21** *National Railroad* 的 GE、UK、FR、AU、RU 五格亮起、OT 空白，故 `BOT_BOX[21] = ["GE", "UK", "FR", "AU", "RU"]`；**82** *Wilhelm II* 没有 BOT BOX，不列入。21 号槽位里的 27 号牌机器人框（**RU**、**OT**）不得借用。机器人按 34.3.4 处理 21 号牌时，直接将其投入工业化（触发其自动工业 +1），不把 3 CP 牌浪费在无立即效果的事件模式上。
