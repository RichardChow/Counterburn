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
- [x] **M3-A**：`sim-core` 多层垂直烟囱效应（6–8x）与楼顶天窗排烟、`StructureField` 30–60s 坍塌预警 + `0.3x structural_warning` 接管、第 4 关「六层老住宅」`level04_apartment.json`、多层 2.5D 剖面与火场编辑器适配
- [x] **M3-B**：消防站值班备勤（`StationDutyModal`：疲劳/轻伤/轮休/情感语录）、90 秒多车编成（水罐/排烟/抢险/举高车真实战术效应与辖区并发警情提示）、永久减员纪念墙与低能力新兵补缺、架空三级衔级成长（只扩指挥规模不堆数值）与 `localStorage` 本地存档持久化
- [x] 25/25 单元测试 + 全仓构建 + 真实浏览器实测通过，严守「第 3 关后任务内不增新操作界面」红线

### M4: 量产关卡扩展与桌面端发行准备 🔲（待 M3 验收后规划）
- [ ] 第 1–2 关户外教学 + 第 5–9 关机制组合（高层供水/地库失联/危化 BLEVE/客机破拆/综合体分权指挥）
- [ ] Tauri 2 / Electron Windows & macOS 桌面打包与 GTX 1650 实机压测
