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
- [x] 独立 Web 火场编辑器 `apps/editor`（`@counterburn/editor`）上线，100% 直连 `@counterburn/sim-core`，支持 JSON 加载/编辑/导出、600s 无干预与多战术模拟、6 项演化曲线与闪燃/30%/40% 红线标注
- [x] 第 3 关三档参数批量验证脚本 `packages/sim-core/scripts/balance-level03.ts` 与平衡报告 `docs/LEVEL03_BALANCE_REPORT.md`
- [x] 物理参数微调校准（标准档无干预闪燃 T+5:36 精确命中 5:30–5:50 基准；盲目直流稳定拿不到 S，科学喷雾+搜索稳定拿 A/S）
- [x] `apps/game` 新增开局 90 秒简化接警单引导层、6 房间同步高亮迷你建筑平面图、时间轴点击预览全房快照与「如果当时」分叉新旧路线四维得分对比
- [x] 补全边界与交互测试（`sim-core` 11/11 + `game` UI 4/4 = 15/15 全绿）并实机浏览器验证

### M2: Three.js 2.5D 电影感垂直切片（《REPLACED》影像语言） 🔲（待 M1 验收后启动）
- [ ] 窄透视四层视差 + 法线贴图精灵 + 闪烁点光 + GLSL 烟火与热成像滤镜（兼顾 GTX 1650 4GB 1080p ≥45–60fps）
- [ ] Web Audio API 三层音频（信息 > 环境 > 情绪）
