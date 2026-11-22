# Active Context — Counterburn（逆火而行）

## 当前焦点
- **M3-A（第 4 关「六层老住宅」+ 垂直烟囱效应 + 结构坍塌 30–60s 预警 + 多层 2.5D/编辑器通用化）已完成并推送至 `origin/main`**：
  1. **`packages/sim-core` 多层与五场全开通用化**：
     - 新增 `floorIndex`、`isStairwell`、`structuralEnduranceS` 与 `'stairwell' | 'roof_vent'` 开口类型；
     - `SmokeField` 实现**楼梯间烟囱效应**（按 ΔT × 楼层高度以 **6–8 倍水平速率**垂直输运热烟，开放顶层 `roof_vent` 天窗可强力抽排高层积热与降烟层）；
     - `StructureField` 激活并联动 **0.3x `structural_warning` 接管窗口**（承重余量跌破 36% 强制提前 **30–60 秒**发出无线电与 0.3x 慢镜预警，支持撤离 / 高仰角喷雾冷却保结构 / 硬扛）；
     - 彻底移除 `commandSystem` / `fogOfWar` / `takeover` / `scoring` / `simulationRunner` 中的第 3 关硬编码，新增户内反锁防盗门破拆拦截。
  2. **第 4 关数据 `data/levels/level04_apartment.json`（「六层老住宅」，6F / 12 房 / 182.0 m²）**：
     - 2F 201 户真实起火（预制楼板高热坍塌风险）、中心 1F–6F 敞开楼梯井 + 6F 顶层排烟天窗、4F 402 误报、601 反锁防盗门老人 + 602 母子 + 301 床下隐藏儿童，2 车 6 人双进攻面。
  3. **零新增操作界面的多层 2.5D 与编辑器升级**：
     - `CinematicSectionRenderer`（Three.js WebGL2）支持真 6 层楼板、楼梯井斜梯剪影、逐层 1.5m 蓝虚线、结构预警顶板红闪条与动态全景/聚焦取景；
     - `FloorPlanMiniMap` 与 `apps/editor` 自动适配单层平面图（第 3 关）与多层立面拓扑图（第 4 关）；`CommandPanel` 保持原 11 张指令卡，上下文动态绑定破拆门与顶层天窗排烟。
  4. **验证全绿**：**23/23 单测通过**（`sim-core` 15 项 + `game` 8 项），全仓 `typecheck` & `build` 全绿，真实无头 Chrome CDP 截图实查第 4 关 6 层 2.5D 画面与 WebGL2 渲染正常。

## 下一步（等待用户验收 M3-A 后启动 M3-B）
- 启动 **M3-B（消防站值班备勤 + 90 秒多车编成 + 永久减员纪念墙 + 架空衔级成长与本地存档）**：打通第 3 关晋升解锁第 4 关 2 车编成（水罐车 + 排烟/抢险车取舍），并落跨关永久减员与新人补缺机制。

## 阻塞点
- 无。
