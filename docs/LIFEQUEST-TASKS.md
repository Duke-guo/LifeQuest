# LifeQuest 优化任务卡

> 周期：一周（三个阶段，可单独叫停）
> 依据：项目自带的 `AGENT.md`（产品宪法）与 `docs/架构与数据设计.md`（数据契约）
> 交付：一份审计报告 + 一套测试 + 三个修复分支

---

## 0. 给 Codex 的开场指令（直接粘贴）

```text
你在维护一个 Electron + Vue3 + TypeScript 的本地优先生活管理应用 LifeQuest。

现在只读、不改：
1. 读 AGENT.md（产品宪法）、docs/架构与数据设计.md（数据契约）
2. 读 src/shared/types.ts、src/main/dataStore.ts、src/main/ipc.ts
3. 按 docs/LIFEQUEST-TASKS.md 的阶段 A，产出 AUDIT.md

不要重构，不要格式化全仓，不要改数据模型，不要加新功能。
等我挑完条目，再进入阶段 B。
```

---

## 1. 这个项目是什么（30 秒）

本地优先的生活管理工具：日记、日历、待办、笔记、活动计划。数据全部是用户可见的普通文件（Markdown + JSON），隐私第一，可导出。

技术栈：Electron + Vue3 + TypeScript + Pinia，构建用 electron-vite / electron-builder。

```
src/main/       主进程：窗口、IPC、文件读写（dataStore.ts 是唯一数据入口）
src/preload/    白名单桥接
src/renderer/   Vue 应用：10 个视图、约 20 个组件、16 个 Pinia store、15 个 utils
src/shared/     共享类型
```

常用命令：`npm run dev` / `npm run build` / `npm run typecheck` / `npm run dist`（便携版）。

数据根目录默认 `LifeQuest-Data/`，可用环境变量 `LIFEQUEST_DATA_ROOT` 覆盖。目录里有 `config/`、`tasks/tasks.json`、`journals/`、`notes/`、`plans/plans.json`、`archive/`。

---

## 2. 现状（先说清楚，省得你走弯路）

- 71 个 `.ts` / `.vue` 文件，**0 个测试文件**，`package.json` 里没有 `test` 脚本，只有一个 `typecheck`。
- 数据是纯文件，带 `schemaVersion`，但**没有迁移测试**。
- 项目有明确的「不做清单」（`AGENT.md` 第 3 节），不要越界。

结论：**现在任何「优化」都无法证明没改坏。所以第一阶段不是改代码，是让它变得可验证。**

---

## 3. 铁律（违反任意一条，整批退回）

1. **不改数据模型**：`schemaVersion` 不动，老数据必须能被新版直接打开。
2. **不碰真实数据**：所有测试与试跑都用 `LIFEQUEST_DATA_ROOT` 指向临时目录，自己造 20 条任务、3 篇日记做冒烟。
3. **不改 `AGENT.md`**，不加它「明确不做」的东西：打卡惩罚、焦虑式倒计时、红点轰炸、排行榜、复杂战斗系统。
4. **不改 UI 文案与视觉**，除非这条目本身就是要修这个。
5. **不引入新依赖**，唯一例外是测试框架（`vitest` + `@vue/test-utils`，版本锁定并在说明里写清楚）。
6. **不全仓格式化、不重排 import、不改无关文件**。每个修复的 diff 要能一眼看完，超过 150 行就得解释。
7. **每个「修复」必须先有一个失败的测试**，修完变绿。没有测试的修复不算数。

---

## 4. 阶段 A：只读审计（2 天）

产出 `AUDIT.md`。规则：

- 20–30 条，按严重度排序（P0 数据损坏/丢失，P1 功能错误，P2 性能/体验，P3 代码味道）。
- 每条**必须**包含六要素，缺一不收：
  ```
  ### F-012 日记写入不是原子操作
  - 位置：src/main/dataStore.ts:142-160
  - 严重度：P1
  - 现象：进程被强杀时，journals/2026-11-10.md 可能只写了一半
  - 复现：1) 启动 dev 2) 打开日记视图 3) 任务管理器结束进程 4) 打开该文件
  - 证据：截图 / 日志片段 / 最小脚本
  - 修复建议：写临时文件 + rename
  - 风险：低（不改 schema）
  - 我会不会合这个修复：会
  ```
- **没有可复现步骤的条目，一律不收**。宁可少写五条，也不要凑数。
- 只扫这四个方向，别乱翻：

| 方向 | 找什么 | 重点文件 |
|---|---|---|
| A1 数据安全（最高优先） | 写入是否原子（临时文件 + rename）、断电/强杀半截文件、并发写、路径拼接（中文/空格）、权限失败、备份与恢复 | `src/main/dataStore.ts`、`src/main/ipc.ts` |
| A2 数据契约 | `schemaVersion` 迁移路径、未知字段是否被丢、JSON 解析失败、损坏文件降级、跨版本兼容 | `dataStore.ts`、`src/shared/types.ts`、`docs/架构与数据设计.md` |
| A3 时间与日期 | 时区、跨天边界、夏令时、deadline 计算、周/月边界、日记文件名 | `utils/schedule.ts`、`utils/deadline.ts`、`utils/frontmatter.ts` |
| A4 性能 | 启动到可交互时间、上千条笔记/日记时列表渲染、全量文件扫描、内存占用 | `stores/journalIndex.ts`、`stores/notes.ts`、`views/*` |

- 每条都要回答一句：**「如果我是维护者，我会不会合这个修复」**。答「不会」的，删掉。

---

## 5. 阶段 B：补测试（2 天）

目标不是覆盖率数字，是**让后续改动有对错标准**。

1. 接入 `vitest`，加 `npm test`，要求 ≤ 10 秒、离线可跑。
2. 先测纯函数（不需要 electron）：
   - `renderer/src/utils/frontmatter.ts`（front matter 解析/序列化）
   - `renderer/src/utils/schedule.ts`（排期展开）
   - `renderer/src/utils/deadline.ts`（截止计算）
   - `shared/types.ts` 里的类型守卫
3. 再测数据层：把 `src/main/dataStore.ts` 里**与 fs 无关的纯逻辑**（比如 schema 校验、迁移、默认值合并）抽成独立函数。**只抽取，不改行为**，抽取本身也要有测试保护。
4. 用例数 ≥ 30，测试名带编号，能对上 `AUDIT.md`，例如：
   `F-012 写入中途失败时原文件不被破坏`
5. 写一份 `TEST-PLAN.md`：怎么跑、覆盖了哪些行为、哪些故意没测（以及为什么）。

---

## 6. 阶段 C：定点修复（2 天）

- 只做我挑的 3 条，不要自作主张多做。
- 一条一个分支：`fix/F-012-atomic-write`。
- 每条的顺序固定：**写失败测试（红）→ 改代码 → 测试变绿 → `npm run typecheck` → `npm run build`**。
- 修完在 `AUDIT.md` 对应条目上标注「已修复 @ 分支名」。

---

## 7. 交付物

1. `AUDIT.md`（阶段 A）
2. `TEST-PLAN.md` + `npm test` 可运行（阶段 B）
3. 三个分支的 patch：`git format-patch main..fix/xxx`，或直接开 PR
4. `SMOKE.md`：你手动点过的 10 个动作 + 截图（重点：新建日记、改任务、切赛季、导出、重启后数据还在）
5. 一段 200 字说明：做了什么、没做什么、哪条最有价值、哪条你没把握

---

## 8. 验收方式（提前告诉你，按这个准备）

1. 我用**自己的真实数据**启动新版：任务、日记、笔记一条不少，日历视图正常。
2. 跑 `npm run typecheck`、`npm run build`、`npm test`，全绿。
3. 从 `AUDIT.md` 里随机抽 2 条，要求当场复现。
4. 看每条修复的 diff：超过 150 行要解释为什么。
5. 关掉网络，应用仍能正常启动与读写（本地优先）。

---

## 9. 常见坑

1. **直接对 Electron 的 `fs` 写测试**：会变成 mock 地狱。把纯逻辑抽出来测，`fs` 只留薄薄一层。
2. **测试断言「现在的行为」**：先问「这个行为对不对」。错的就断成对的，并说明这是修 bug。
3. **顺手跑了 prettier/eslint --fix 全仓**：diff 立刻炸，一律退回。
4. **忘了 `LIFEQUEST_DATA_ROOT`**：测试会写进你的真实数据目录，这是最严重的事故。
5. **改了 `schemaVersion` 却没写迁移**：直接退回，不给第二次机会。
6. **把「代码味道」当 P0**：P0 只能是数据损坏或丢失。

---

## 10. 明确不做

- 不做 UI 重设计、不做动画、不做主题
- 不做新功能（哪怕觉得很好）
- 不做数据同步、不做云、不做 AI 总结
- 不做依赖升级大扫除
- 不重写 store 架构

以上任意一条出现在你的交付里，都会被退回，且不解释第二次。

---

## 11. 卡住了怎么办

先自己试 20 分钟，把「试了什么、看到什么、卡在哪」写清楚再问。不要猜着往下改——这个项目里，猜错的代价是用户的数据。
