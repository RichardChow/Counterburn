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

### M1: 第 3 关灰盒平衡与独立 Web 火场编辑器 🔲
- [ ] 3 轮蒙特卡洛参数调优（`vm1` 无头运行）
- [ ] `apps/editor` 可视化火场编辑器上线

### M2: Three.js 2.5D 电影感垂直切片（《REPLACED》影像语言） 🔲
- [ ] 窄透视四层视差 + 法线贴图精灵 + 闪烁点光 + GLSL 烟火与热成像滤镜
- [ ] 三层音频（信息 > 环境 > 情绪）
