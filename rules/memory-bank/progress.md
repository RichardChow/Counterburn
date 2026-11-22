# Progress — Counterburn（逆火而行）

## 里程碑

### M0: 项目初始化与 P0 仿真/灰盒基线 ✅
- [x] `docs/GDD_v0.3.md`、`docs/ARCHITECTURE.md`、`data/levels/level03_house.json`、`packages/sim-core`、`apps/game` P0 灰盒原型

### M1: 火场编辑器 + 第 3 关数值平衡 + 灰盒核心体验闭环 ✅
- [x] `apps/editor` 独立 Web 火场编辑器、`balance-level03.ts` 三档平衡矩阵与 `docs/LEVEL03_BALANCE_REPORT.md`
- [x] 第 3 关 90 秒接警单、6 房拓扑迷你平面图、时间轴全房快照预览与「如果当时」新旧路线四维对比

### M2: Three.js 2.5D 电影感垂直切片（《REPLACED》影像语言 + 三层音频） ✅
- [x] Three.js WebGL2 2.5D 渲染管线（四层视差、±8° 横摆、3–7Hz 点光、GLSL 烟层/亮线/前景烟≤28%、ACES/Bloom/FLIR 热成像）
- [x] Web Audio API 三层音频（信息 > 环境 > 情绪，自动 Ducking）

### M3-A: 第 4 关「六层老住宅」+ 垂直烟囱效应 + 结构坍塌预警 + 多层 2.5D 通用化 ✅
- [x] `sim-core` 全面多层通用化：`SmokeField` 6–8 倍垂直烟囱效应与楼顶天窗排烟、`StructureField` 30–60s 坍塌预警 + 0.3x `structural_warning` 接管窗口、户内反锁防盗门破拆机制
- [x] 第 4 关 `data/levels/level04_apartment.json`（6 层 / 12 房 / 182 m²）落地并通过物理与科学战术通关测试
- [x] `CinematicSectionRenderer`、`FloorPlanMiniMap`、`CommandPanel`、`apps/editor` 全面支持多层建筑切换，严守「第 3 关后不增新操作界面」红线
- [x] 23/23 单元测试 + 全仓构建 + 真实无头 Chrome 第 4 关 6 层 2.5D WebGL2 截图验证通过

### M3-B: 消防站备勤 + 车辆编成 + 永久减员纪念墙 + 架空衔级成长 🔲（待 M3-A 验收后启动）
- [ ] 消防站值班备勤界面（班组状态/纪念墙/衔级权限）与 90 秒多车编成（水罐/抢险/排烟车）
- [ ] 跨关本地存档、永久牺牲纪念墙与低能力新人补缺闭环
