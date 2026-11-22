# Tech Context — Counterburn（逆火而行）

## 技术栈
- **语言**：TypeScript 5.x（严格模式，ESM）
- **包管理**：npm workspaces（Node.js 20+ / 当前本机 Node v26.13.0，Windows PowerShell 使用 `npm.cmd`）
- **仿真核心** (`packages/sim-core`)：零外部运行时依赖，使用 Node 原生 `node:test` + `tsx` 或 `tsc` 测试
- **客户端** (`apps/game`)：Vite + React 19 + TypeScript（P0 为 2D Canvas 剖面灰盒，P1 接入 Three.js 2.5D 电影管线）
- **桌面打包（P1/P2 规划）**：Tauri 2 或 Electron + Steamworks/WeGame 原生桥接

## 关键约束
- 性能下限基线：`richardpc` 的 **GTX 1650 4GB**（1080p ≥ 60fps，体积感烟雾/后期开启 ≥ 45fps）
- 烟雾可读性三条硬约束：烟层界面亮线、前景烟透明度 ≤ 30%、烟色随温度与浓度梯度变化
- 物理数值统一口径：任务时钟 `1.0x` 下 1 秒 = 1 现实秒；空呼工作时长按 1:4 映射为 `300s` 任务秒
