# Progress — Counterburn（《逆火而行：一号员》）

## 里程碑

### M0: 项目初始化与 P0 仿真/灰盒基线 ✅
- [x] `docs/GDD_v0.3.md`、`docs/ARCHITECTURE.md`、`data/levels/level03_house.json`、`packages/sim-core`、`apps/game` P0 灰盒原型

### M1: 火场编辑器 + 第 3 关数值平衡 + 灰盒核心体验闭环 ✅
- [x] `apps/editor` 独立 Web 火场编辑器、`balance-level03.ts` 三档平衡矩阵与 `docs/LEVEL03_BALANCE_REPORT.md`
- [x] 第 3 关 90 秒接警单、6 房拓扑迷你平面图、时间轴全房快照预览与「如果当时」新旧路线四维对比

### M2: Three.js 2.5D 电影感垂直切片（《REPLACED》影像语言 + 三层音频） ✅
- [x] Three.js WebGL2 2.5D 渲染管线（四层视差、±8° 横摆、3–7Hz 点光、GLSL 烟层/亮线/前景烟≤28%、ACES/Bloom/FLIR 热成像）
- [x] Web Audio API 三层音频（信息 > 环境 > 情绪，自动 Ducking）

### M3: 系统扩展与多关战役闭环（M3-A + M3-B） ✅
- [x] **M3-A**：`sim-core` 多层垂直烟囱效应（6–8x）与楼顶天窗排烟、`StructureField` 30–60s 坍塌预警 + `0.3x structural_warning` 接管、第 4 关「六层老住宅」`level04_apartment.json`
- [x] **M3-B**：消防站值班备勤、90 秒多车编成、永久减员纪念墙、架空三级衔级成长与 `localStorage` 存档；25/25 单测全绿

### M3.5: Godot 4 Forward+ 电影级 2.5D 像素主端 (`apps/godot`) 与 Demo v0.1 ✅
- [x] 搭建 Godot 4.7 Forward+（Metal 4.0 / Vulkan）主端，与 TS 仓共用 `data/levels/*.json`
- [x] 接入第 3 关「单层民房」与第 4 关「六层老住宅」完整指挥沙盘，发布 GitHub Release `v0.1.0-demo`

### M4 / R1: Yang V1.1 核心系统 + v2.0《REPLACED》零面板电影动作重制版（Demo v0.2） ✅
- [x] 落地小北消防站一日作息核 `station_core.gd`、四参数水带抛撒物理核 `hose_physics.gd`、10Hz 风驱草木火 `brushfire_grid.gd`、车载蓝图终端 `tactical_map_overlay.gd`（无头单测全绿）
- [x] 编写三版融合总纲 `docs/GDD_v2.0_Unified.md` 与试玩手册 `apps/godot/DEMO_README.md`
- [x] 建成高密做旧像素 PBR 贴图库（16 张）+ Blender 5.3 真 3D 车库/动画消防车/东巷 14 号五区无缝横版火场 + 9 套 50 帧写实比例像素动作序列帧
- [x] 完成零文字面板动作核心 `replaced_action_slice.gd`（30s 全班警铃登车、面罩火海擦切、试温/水雾防回燃/重斧破门 `0.10s` 顿帧/低姿俯蹲/背负老人撤离/`[Tab]` 无缝剖面切换）与五通道程序化消防声学
- [x] 导出双平台独立试玩包（`Counterburn_Demo_v0.2_macOS.dmg` & `Counterburn_Demo_v0.2_Win64.zip`）并发布 GitHub Release `v0.2.0-demo`

### R2 / R3: 完整消防站生活、队内竞技与 1–9 关七阶生涯量产 🔲（规划中）
- [ ] 小北消防站三层完整自由探索、水带保龄球/挂钩梯切磋小游戏与起火原因逐帧像素 CG
- [ ] 第 1–2 关户外教学 + 第 5–9 关机制组合与七阶完整晋升生涯
- [ ] `richardpc` GTX 1650 4GB Vulkan 实机帧率压测
