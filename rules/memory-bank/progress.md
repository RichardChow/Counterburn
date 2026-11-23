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

### M3: 系统扩展与多关战役闭环（M3-A + M3-B） ✅
- [x] **M3-A**：`sim-core` 多层垂直烟囱效应（6–8x）与楼顶天窗排烟、`StructureField` 30–60s 坍塌预警 + `0.3x structural_warning` 接管、第 4 关「六层老住宅」`level04_apartment.json`
- [x] **M3-B**：消防站值班备勤、90 秒多车编成、永久减员纪念墙、架空三级衔级成长与 `localStorage` 存档；25/25 单测全绿

### M3.5: 路线 2 表现层升级 — Godot 4 Forward+ 电影级 2.5D 像素主端 (`apps/godot`) ✅
- [x] 搭建 Godot 4.7 Forward+（Metal 4.0 / Vulkan）主端，与 TS 仓共用 `data/levels/*.json`
- [x] Blender 5.3 真 3D 资产管线（3D 消防车、街景轿车/路灯/锥筒、3D 沙发/床/衣柜/厨具 `.glb`）+ AI 高精像素 PBR 贴图（自动 Sobel 法线 & 水洼粗糙度）+ 写实比例 4 姿态消防员与被困者精灵
- [x] 原生 `VolumetricFog`、红蓝旋转警灯体积光、SSR 湿路面真实倒影、光学 Bokeh 浅景深、破拆火花与水枪水雾粒子、2.39:1 宽银幕极简 HUD
- [x] 完整接入第 3 关「单层民房」与第 4 关「六层老住宅」（垂直烟囱/天窗排烟/结构坍塌 `0.3x` 慢动作接管/四维战评/三层程序化音频），Apple M4 Metal 4.0 实机验收通过并存档截图至 `docs/screenshots/`

### M4: Godot 4 完整战役系统与 1–9 关内容量产 🔲（进行中）
- [ ] Godot 4 接入消防站备勤 / 多车编成 / 永久纪念墙 / 双时间轴复盘分叉
- [ ] 第 1–2 关户外教学 + 第 5–9 关机制组合（高层供水/地库失联/危化 BLEVE/客机破拆/综合体分权指挥）
- [ ] macOS / Windows 原生一键导出与 `richardpc` GTX 1650 4GB Vulkan 实机压测
