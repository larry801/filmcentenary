# 模块修正与数据重建

所用压缩包为 `Imperial Elegy 1.1.0-beta.4.vmod`（VASSAL 3.7.26）。其卡槽存在制作错误，以现行 playbook 与印刷牌面为准。以下修正均已写入代码（数据中的 `source` / `correction` 字段），避免静默回归。

## 1. Wilhelm II 是 82 号牌，不是 81 号

模块没有 Wilhelm II 的牌面图片：其 `CardSlot` 指向 `Action Card 81_result.jpg`，与 *Conquest of Central Asia* 重复。存档牌堆位置（该牌在 1870s、Wilhelm II 在 1880s）与 playbook 的 `#81 Conquest of Central Asia` / `#82 Wilhelm II` 一致。`IE_playbook.pdf` 页 25 的 `#82 Wilhelm II` 历史说明确认牌名与主题，但页面上没有该牌的完整卡面或精确效果版式。

重建：82 号，2 CP，mandatory，1880s 入场，效果“将 **Otto von Bismarck**（德国本土牌 `#1`）移出游戏，随后将 Wilhelm II 自身移出游戏”。实现为文字卡（`constant/cards.data.ts`，`correction` 字段），无牌面图片。

## 2. 法国国家目标 22 缺失

模块只有法国目标 17–21 与 23–24，缺少 22——playbook 的 **Peace in Our Time**（3 VP：世界大战未爆发）。`IE_playbook.pdf` 页 38 的“National Goals: France”印有完整目标牌版式：标题“Peace in Our Time”、3 VP、文字“The GW does not occur.”、编号“FR National Goal 22”，据此可视觉核对标题、VP 与规则文字。模块仍无该目标的原始扫描牌面；已在 `constant/goals.ts` 中恢复，计入 49 张总表，按文字目标处理。

## 3. 21 号牌没有牌面图片

`Action Card 21_result.jpg` 重复了 27 号牌（*Foreign Investment*）。真正的 21 号牌 *National Railroad* 缺失；`IE_playbook.pdf` 页 19 的 `#21 National Railroad` 条目提供历史说明，但没有完整卡面。按该说明与印刷牌名重建为 2 CP 事件：“工业 +1；这不计入用于工业化的那张牌”，在 `correction` 字段记录，界面为文字卡。

上述三张重建牌面（A021、A082、NG-22）均没有 VASSAL 模块的原始扫描图；NG-22 的标题/VP/文字已对照 playbook 页 38 的卡牌版式核对，A021 与 A082 只有 playbook 条目/历史说明，精确卡面与效果仍为文字重建，无法与原始牌面逐项视觉比对；若取得授权原图应补核并更新此处记录。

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

## 8. 21 与 82 号没有机器人框

规则 9.2 在部分行动牌 CP 下方印有 2×3 BOT BOX（GE/UK、FR/AU、RU/OT），见 `constant/cards.data.ts` 的 `BOT_BOX`（32 张）。**21** *National Railroad* 与 **82** *Wilhelm II* 的模块槽位缺牌面，也没有可用的原始扫描图，因此其 BOT BOX 是否存在无法从牌面视觉确认；当前保持不在 `BOT_BOX` 中，机器人不会自动打出。21 号槽位里的 27 号牌机器人框（**RU**、**OT**）不得借用。
