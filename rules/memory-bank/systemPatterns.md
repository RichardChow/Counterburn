# System Patterns — Counterburn（逆火而行）

## 核心架构模式
1. **渲染无关的纯 TS 10Hz 仿真核心** (`packages/sim-core`)：确定性固定步长 `DT = 0.1s`，支持全量快照序列化、复盘回溯与「如果当时」分叉。
2. **TruthState vs PerceivedState 严格分离**：
   - 物理五场耦合只读写 `TruthState`；
   - 渲染与 HUD（除上帝调试/复盘视图外）只读取经 `FogOfWar` 与延迟队列投影出的 `PerceivedState`。
3. **五场耦合顺序**：`WaterField -> FireField -> SmokeField -> StructureField & HumanField -> CommandSystem & Takeover -> FogOfWar -> Scoring`。
4. **数据驱动关卡**：所有房间几何、开口、可燃物、被困者与 S 级评分基准统一由 `data/levels/*.json` 驱动。

## 关键技术决策（2026-11-22 拍板）
- 放弃原 GDD v0.2 的 Unity 2022 LTS + Job/Burst + Spine 60 骨骼方案；
- 采用 **全栈 TypeScript Monorepo**：`sim-core` + `Three.js 2.5D` + `React HUD` + `Web 火场编辑器` + 后续 `Tauri/Electron` 桌面端打包。
