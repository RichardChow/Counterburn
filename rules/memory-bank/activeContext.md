# Active Context — Counterburn（逆火而行）

## 当前焦点
- **M2（Three.js WebGL2 2.5D 电影感渲染管线 + Web Audio 三层音频框架）已完成**（在 `richardMac` Apple M4 / 24GB 上实现、实机验证并推送至本地 bare 仓 `origin/main`）：
  1. **Three.js (WebGL2) 2.5D 电影感剖面渲染器**（`apps/game/src/renderer/`）：零侵入替换 `CrossSectionView` 2D Canvas，严格保持 `sim-core` 与 React HUD 接口不变。包含《REPLACED》暖橙/青蓝强色温对撞、FOV 30° 固定侧视窄透视 + 拖拽/滑块 **±8° 水平横摆**与**全景抽屉/单房聚焦**、**四层 Z 轴视差（0.3 远景夜城 / 0.7 法线砖墙与家具剪影 / 1.0 玩法判定层 / 1.4 前景梁柱与飘烟）**、每火房 **3–7 Hz 闪烁点光源（上限 ≤4 盏）**、单 DrawCall `InstancedMesh` 180 火星粒子、自定义 **GLSL 体积感烟层 + 界面亮线 + 温度变色 + 前景烟透明度硬上限 `≤0.28`（<30%）**、以及 `ACESFilmicToneMapping` + 半分辨率可选 `UnrealBloomPass` + 暖橙/青蓝 Split-Tone & **FLIR 铁红热成像 `ShaderPass`**，右上角内置实时 `WebGL2 · FPS · DrawCall` 监控条。
  2. **Web Audio API 三层音频框架**（`apps/game/src/audio/AudioEngine.ts`）：纯程序化合成（零大体积二进制音频包），严守 **信息层（无线电静噪/空呼低压警报/0.3x 接管/违规拦截）> 环境层（火声/爆裂/喷雾水汽/破拆）> 情绪层（低频紧张合成器）**，信息音触发时自动对环境与情绪总线 Ducking（-6.9dB / -13.1dB）。
  3. **全套验证通过**：**18/18 单测全绿**（`sim-core` 11 项 + `game` UI/Audio/GLSL 7 项），全仓 `typecheck` & `build` 全绿，真实无头 Chrome 完成 `apps/game`（含 Three.js WebGL 渲染路径）与 `apps/editor` 生产包加载验证。

## 下一步
1. 在 `richardpc`（**Windows / GTX 1650 4GB**）拉取 `origin/main`，实机检验 1080p 帧率（目标 ≥45–60fps，可对比 Bloom 开/关与 DrawCall 数据）及视觉可读性；
2. 确认 M2 验收后启动 **M3 系统扩展**（消防站备勤、车辆编成、多关机制如 6 层老住宅烟囱效应与坍塌预警、永久减员纪念墙与衔级成长）。

## 阻塞点
- 无。
