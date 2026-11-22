# 《逆火而行》系统架构设计（v0.3）

## 1. 架构原则

1. **仿真与渲染彻底解耦**：`packages/sim-core` 不引入任何 DOM、Canvas、Three.js 或浏览器 API，可无缝运行于浏览器、Node 单元测试与 `vm1` 无头蒙特卡洛脚本。
2. **确定性 10 Hz 步进**：仿真固定步长 `DT = 0.1 s`（10 Hz），禁用非受控 `Math.random()`（使用可种子化的 PRNG），确保相同初始配置 + 相同指令队列必然复现完全一致的火场演化。
3. **TruthState vs PerceivedState 严格隔离**：
   - `TruthState`：物理引擎唯一真相，用于计算五场耦合、判定成败、生成复盘时间轴与热成像/上帝视角调试；
   - `PerceivedState`：指挥员唯一能看到的态势投影，经过「外部可见性规则 + 内攻视野 + 2–5 秒无线电延迟队列 + 报警人/知情人误报覆写」生成。
4. **快照优先的可倒放架构**：每 1 秒自动采样紧凑 `ReplayKeyframe`（房间 HRR/烟温/烟高/积水、过火面积、人员状态），并记录每一条玩家指令与关键事件，支持零延迟拖拽回放与从任意时间点发起「如果当时」分叉仿真。

---

## 2. Monorepo 目录结构

```text
Counterburn/
├── docs/
│   ├── GDD_v0.3.md              # 权威设计文档
│   └── ARCHITECTURE.md          # 本文件
├── rules/memory-bank/           # 跨设备/跨 Agent 共享记忆
├── data/levels/
│   └── level03_house.json       # 关卡数据（房间、开口、可燃物、被困者、评分基准）
├── packages/
│   └── sim-core/                # 纯 TypeScript 10Hz 仿真核心
│       ├── src/
│       │   ├── types.ts         # 全量数据结构契约
│       │   ├── constants.ts     # 物理与规则常量
│       │   ├── physics/         # fireField / smokeField / structureField / humanField / waterField
│       │   ├── command/         # commandSystem / fogOfWar / takeover
│       │   ├── scoring/         # scoring & replay analyzer
│       │   └── engine.ts        # SimulationEngine 主循环与快照/分叉控制
│       └── tests/               # Node 原生测试套件
└── apps/
    └── game/                    # Vite + React + TypeScript 客户端（P0 灰盒 → P1 Three.js 2.5D）
```

---

## 3. 五场耦合数据流（每个 0.1s Tick 执行顺序）

```text
[边界条件输入：开口状态 / 射流流量与形态 / 人员位置与行动]
        │
        ▼
  1. WaterField    ──计算蒸发吸热 Q_cool 与积水径流──┐
        │                                            ▼
  2. FireField     ◀─受 Q_cool、氧供、燃料制约─ 更新 HRR、过火面积、闪燃/复燃状态
        │ 输出热释放 Q_fire 与烟气产率
        ▼
  3. SmokeField    ──更新上层烟温 T_upper、烟层界面高度 z_smoke、CO ppm、能见度 & 跨房间烟气蔓延
        │ 输出热通量与 CO
        ├──▶ 4. StructureField ──累积承重构件热损伤，提前 30–60s 触发异响/坍塌预警
        └──▶ 5. HumanField     ──累积被困者 FED、消防员空呼消耗与热负荷
        │
        ▼
  6. CommandSystem & Takeover ──推进指令进度、检查 25% 空呼自动撤离、触发 0.3x 接管窗口
        │
        ▼
  7. FogOfWar Projection      ──将 TruthState 经延迟队列投影为 PerceivedState
        │
        ▼
  8. ReplaySampler & FailureCheck ──记录时间轴关键帧，检测失败与胜利条件
```

---

## 4. P0 → P1 渲染演进路径

- **P0（当前实现）**：`apps/game` 使用高可读性 HTML5 2D 剖面画布直接绑定 `PerceivedState` / `TruthState`（可一键切换指挥员视角、热成像模式与上帝调试视角），重点验证：
  - 烟层界面线（`z_smoke`）与 1.5m 警戒线的视觉传达；
  - 汇报链延迟（2–5s）与「误报起火点」带来的信息焦虑；
  - 指令卡（时间锁定、内攻 ≥2 人拦截、取消惩罚）与 0.3x 接管慢镜窗口；
  - 双时间轴复盘与「如果当时」分叉推演。
- **P1（Three.js 2.5D 电影管线）**：
  - 用 Three.js 替换 `CrossSectionView` 的 2D Canvas，保持 `sim-core` 和 React HUD **零修改**；
  - 窄透视相机（FOV 28°–35°，±8° 水平微摆）+ 4 层 Z 深度（0.3 / 0.7 / 1.0 / 1.4）；
  - 场景与角色精灵配备 Diffuse + Normal + Roughness 贴图，每个火点挂载 3–7 Hz 噪声点光；
  - 自定义 GLSL 片元着色器渲染局部体积感烟层（上沿受天花板限制、下沿精确对齐 `z_smoke` 亮线、前景烟 alpha 硬截断 ≤ 0.30）；
  - 后期管线：`ACESFilmicToneMapping` + 选择性 `UnrealBloom` + 暖橙/青蓝 LUT + 可切换热成像 Pass。

---

## 5. 多机协同工作流

1. **Git 同步**：在 `richardMac` 建立 `~/repos/counterburn.git` bare 仓库，`richardpc` 与 `richardMac` 均通过 Tailscale SSH 同步 `main` 分支。
2. **验证硬规则**（遵循 `.shared-knowledge/pitfalls.md`）：
   - 任何仿真改动必须通过真实模块导入运行 `npm test`，禁止只做静态类型检查；
   - 新增可视化改动需在 `richardpc`（GTX 1650 4GB）验证帧率与显存占用，防止在 M4 上流畅而在中低配 Windows PC 掉帧。
