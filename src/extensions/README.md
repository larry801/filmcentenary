# 扩展系统

DIY 扩展允许在不修改核心代码的情况下为电影百年添加自定义卡牌和结算效果。

## 目录结构

```
src/extensions/
├── index.ts                 # 统一入口（在此 import 要启用的扩展）
├── types.ts                 # IExtension 接口定义
├── registry.ts              # 注册中心
├── README.md
└── ex_Name/                 # 扩展目录（按此命名）
    ├── index.ts             # 定义 IExtension 并调用 registerExtension()
    ├── cards.ts             # （可选）卡牌数据
    └── effects.ts           # （可选）卡牌效果
```

## 添加扩展

1. 在 `src/extensions/` 下创建 `ex_MyCards/`，包含 `index.ts`、`cards.ts`、`effects.ts`：

```typescript
import { IExtension } from "../types";
import { registerExtension } from "../registry";
import { myCards } from "./cards";
import { myEffects } from "./effects";

const myExtension: IExtension = {
    id: "my_cards",           // 唯一标识
    name: "我的自定义卡牌",    // checkbox 旁显示的名称
    version: "1.0.0",
    cards: myCards,           // 卡牌数据
    effects: myEffects,       // 卡牌效果
    // 不需要写 isEnabled：玩家勾选 → G.enabledExtensions 含 "my_cards" → 自动启用
};

registerExtension(myExtension);
export default myExtension;
```

2. 在 `src/extensions/index.ts` 加一行 `import './ex_MyCards';`。
3. 重启游戏，创建对局时展开「自定义选项」即可看到 checkbox。

无需修改 `types/setup.ts`（`IG`）、无需添加 boolean 开关字段、无需写 `isEnabled`、无需改 `setup-game-mode.tsx`（UI 自动生成 checkbox）。

## IExtension 接口

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 是 | 唯一标识，如 `"my_cards"` |
| `name` | `string` | 是 | 显示名称（checkbox 标签） |
| `label` | `{ ch: string, en: string }` | 否 | 中英文标签，不提供则用 `name` |
| `description` | `string` | 否 | 扩展描述 |
| `version` | `string` | 否 | 版本号 |
| `cards` | `Record<string, INormalOrLegendCard>` | 否 | 卡牌数据，key 为完整 ID（如 `"F8001"`） |
| `effects` | `Record<string, ICardEffectDef>` | 否 | 卡牌效果，key 为数字部分（如 `"8001"`） |
| `events` | `Record<string, IEventCard>` | 否 | 事件卡数据 |
| `eventEffects` | `Record<string, IEff>` | 否 | 事件效果 |
| `isEnabled` | `(G: IG) => boolean` | 否 | 自定义启用判断，默认检查 `G.enabledExtensions` |
| `onSetup` | `(G: IG, ctx: Ctx) => void` | 否 | 初始化钩子（setupGameMode 时调用） |

## 注意事项

- 卡牌 ID 不要与现有卡牌冲突，建议使用 7000+ 范围。
- 效果 key 是卡牌 ID 去掉前缀的数字部分：`"F8001"` → `"8001"`，`"S8101"` → `"8101"`。
- 扩展默认不加载，必须在 `src/extensions/index.ts` 显式 import。
- 现有扩展（流派扩、Muki扩等）不受影响，此系统使用独立的 `enabledExtensions` 机制。
- 效果定义中的 `play`/`archive`/`buy` 使用与 `constant/effects.ts` 相同的 `IEff` 格式。
- `AllClassicCards` 查找先于扩展效果查找；卡牌 ID 已存在于 `AllClassicCards` 时扩展效果不会生效。
- 玩家勾选的扩展选项保存在浏览器 localStorage，下次创建对局自动恢复。

## 调试与示例

注册和启用时会在控制台输出日志，例如：

```
[ExtensionRegistry] Registered extension: "my_cards" (我的自定义卡牌)
```

完整示例见 `src/extensions/example/`，不会被自动加载，需手动启用。
