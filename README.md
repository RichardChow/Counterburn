# 逆火而行 / Counterburn（《一号员》系列策划）

> **创作者**：策划人 / 发起人 **Yang** · 制作者 **RichardChow**
>
> **你是火场外那个不能冲进去的人。你只能看见别人告诉你的东西，然后用有限的车辆、有限的人、有限的水，做出不可撤回的决定。**

2D/2.5D 横版像素写实消防救援模拟与指挥游戏（目标平台：PC Steam / WeGame）。

---

## 核心文档与参考资料

- [docs/《一号员》消防员模拟经营游戏策划案.docx](docs/《一号员》消防员模拟经营游戏策划案.docx) — **策划人 Yang 最新 V1.1 完整策划案（小北消防站一日生活、七阶岗位进阶、水带抛撒物理、火场区域模型与生涯养成）**
- [docs/《一号员》消防员模拟经营游戏提案.pptx](docs/《一号员》消防员模拟经营游戏提案.pptx) — **策划人 Yang V1.1 策划提案 PPT**
- `docs/*.mp4`（4 支参考 Demo 视频，共 ~10.3 MB）— 策划人 Yang 提供的画面/玩法参考视频
- [docs/GDD_v0.3.md](docs/GDD_v0.3.md) — **指挥层核心玩法与校准物理基准设计文档（v0.3）**
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — **系统架构、五场耦合模型、Truth/Perceived 双状态层与多机开发规范**
- [rules/memory-bank/index.md](rules/memory-bank/index.md) — 跨设备/跨 Agent 共享项目上下文（遵循 `.shared-knowledge` 规范）
- `逆火而行_消防救援指挥游戏设计文档.docx` — 早期概念设计文档 v0.2（历史归档）

---

## 技术栈（全栈 TypeScript Monorepo）

| 目录 | 职责 | 技术 |
|---|---|---|
| `packages/sim-core` | 独立、零渲染依赖、确定性 **10 Hz 五场耦合区域模型**仿真核、汇报链迷雾投影、指令卡状态机、0.3x 接管触发器、四维评分与复盘快照 | Pure TypeScript（Node / Browser / Linux VM 通用） |
| `apps/game` | P0 第 3 关「单层民房」可玩灰盒原型（后续演进为 Three.js 2.5D 电影感渲染 + React 战术指挥 HUD + 双线复盘轴） | Vite + React + TypeScript + Canvas/Three.js |
| `data/levels/` | 数据驱动关卡配置（含精确物理与几何基准） | JSON Schema |
| *(P1 规划)* `apps/editor` | 独立 Web 火场编辑器与曲线调参台（直接复用 `sim-core`） | Vite + React + TypeScript |
| *(P1/P2 规划)* `desktop/` | Windows / macOS 原生桌面端封装与 Steamworks / WeGame 桥接 | Tauri 2 / Electron |

---

## 快速开始（richardpc / richardMac 通用）

前置要求：Node.js 20+（推荐 v22/v26）。

```bash
# 1. 安装工作区依赖（Windows PowerShell 请用 npm.cmd）
npm install

# 2. 运行 sim-core 单元测试（验证第 3 关物理曲线、闪燃、空呼、水渍与评分）
npm test

# 3. 启动 P0 第 3 关「单层民房」灰盒原型
npm run dev
```

---

## 多机协作约定

- **主力开发与美术/序列帧生成**：`richardMac`（Apple M4 / 24GB，Git 中心 `~/repos/counterburn.git`）
- **Windows 实机性能下限基线 & 发行打包**：`richardpc`（GTX 1650 4GB，目标 ≥60fps / 体积雾 ≥45fps）
- **无头批量调参（蒙特卡洛胜率验证）**：`vm1`（Linux，直接运行 `packages/sim-core`）
