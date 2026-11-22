# Active Context — Counterburn（逆火而行）

## 当前焦点
- **M3（M3-A + M3-B 全套系统扩展里程碑）已完成并推送至 `origin/main`**：
  1. **M3-A（多层仿真与第 4 关）**：`sim-core` 垂直烟囱效应（6–8 倍）+ 楼顶天窗强排烟 + `StructureField` 30–60s 坍塌预警与 `0.3x structural_warning` 接管 + 第 4 关 `level04_apartment.json`（6F/12 房/182m²）+ Three.js 2.5D 多层剖面与火场编辑器多层支持，严守「任务内零新增操作界面」红线。
  2. **M3-B（消防站备勤 + 多车编成 + 永久纪念墙 + 架空衔级）**：
     - `packages/sim-core/src/campaign/campaign.ts`：纯函数战役与车辆编成引擎（架空三级指挥衔级：1 车 4 人 → 2 车 6 人 → 3 车 8 人，零数值膨胀；4 型车辆真实战术效应：水罐车 / 排烟车 +35% 排烟与 -30% 开窗耗时 / 抢险车 -25% 破拆防盗门 / 举高车；辖区并发警情质询；牺牲队员永久刻入纪念墙并由低经验新兵补缺）；
     - `apps/game` 落地阶段一 `StationDutyModal`（班组疲劳/轻伤/轮休、当班语录、纪念墙、近期战评归档）、阶段二 `DispatchBriefingModal` 90 秒多车编成交互与 `localStorage` 持久化存档。
  3. **全套验证全绿**：**25/25 单测通过**（`sim-core` 16 项 + `game` 9 项），全仓 `typecheck` & `build` 全绿，无头 Chrome CDP 实机验证消防站备勤、90 秒多车编成与 6 层 2.5D WebGL2 渲染零报错。

## 下一步（等待用户验收 M3 后进入 M4 或扩展更多关卡）
- 可视需求进入 **M4（1–9 关内容量产：第 1/2 关户外教学、第 5–9 关高层/地库/危化 BLEVE/客机/综合体分权指挥 + Tauri/Electron 桌面端打包与 Steam/WeGame 准备）**，或切回 `richardpc`（GTX 1650 4GB）执行 M2+M3 实机帧率验收。

## 阻塞点
- 无。
