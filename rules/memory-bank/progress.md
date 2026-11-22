# Progress — Counterburn（逆火而行）

## 里程碑

### M0: 项目初始化与 P0 仿真/灰盒基线 ✅
- [x] 解读原始 `逆火而行_消防救援指挥游戏设计文档.docx`（v0.2）
- [x] 结合 `.shared-knowledge` 完成多机分工与全栈 TS 架构拍板
- [x] 生成优化后的权威文档 `docs/GDD_v0.3.md` 与 `docs/ARCHITECTURE.md`
- [x] 初始化 `rules/memory-bank/` 跨机记忆库
- [x] 校准并生成第 3 关精确数据 `data/levels/level03_house.json`
- [x] 完成 `packages/sim-core` 10Hz 五场耦合仿真核心与单元测试（6/6 通过）
- [x] 完成 `apps/game` 第 3 关 P0 灰盒界面（剖面图/指令卡/无线电延迟/接管窗口/双时间轴复盘）
- [x] Git 仓库初始化与首次基线提交

### M1: 火场编辑器 + 第 3 关数值平衡 + 灰盒核心体验闭环 ✅
- [x] 独立 Web 火场编辑器 `apps/editor`（`@counterburn/editor`）上线，100% 直连 `@counterburn/sim-core`
- [x] 第 3 关三档参数批量验证脚本 `packages/sim-core/scripts/balance-level03.ts` 与平衡报告 `docs/LEVEL03_BALANCE_REPORT.md`
- [x] 物理参数微调校准（标准档无干预闪燃 T+5:36；盲目直流稳定拿不到 S，科学喷雾+搜索稳定拿 A/S）
- [x] `apps/game` 新增开局 90 秒简化接警单引导层、6 房间同步高亮迷你建筑平面图、时间轴点击预览全房快照与「如果当时」分叉新旧路线四维得分对比
- [x] 补全边界与交互测试（15/15 全绿）并实机浏览器验证

### M2: Three.js 2.5D 电影感垂直切片（《REPLACED》影像语言 + 三层音频） ✅
- [x] Three.js WebGL2 2.5D 电影感渲染器替换 `CrossSectionView`（保持 `sim-core` 与 React HUD 零侵入）
- [x] 窄透视 FOV 30° + ±8° 横摆/聚焦 + 四层 Z 轴视差（0.3 / 0.7 / 1.0 / 1.4）+ 法线砖墙/2.5D 边缘高光消防员精灵
- [x] 3–7Hz 闪烁点光（≤4 盏）+ `InstancedMesh` 火星粒子 + GLSL 体积感烟层/界面亮线/前景烟 ≤28% + ACES/半分辨率 Bloom/FLIR 热成像 Pass
- [x] Web Audio API 三层音频框架（信息层 > 环境层 > 情绪层，带自动 Ducking）
- [x] 18/18 单元测试 + 全仓构建 + 无头 Chrome 实机验证通过（待 `richardpc` GTX 1650 4GB 帧率实测验收）

### M3: 系统扩展与多关机制 🔲
- [ ] 消防站备勤、车辆编成、第 4 关「六层老住宅」（烟囱效应/结构坍塌预警）与衔级成长
