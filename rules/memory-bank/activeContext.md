# Active Context — Counterburn（逆火而行）

## 当前焦点
- **M1 已完成待验收**（在 `richardMac` Apple M4 / 24GB 上完成并推送至本地 bare 仓 `origin/main`）：
  1. 独立 Web 火场编辑器 `apps/editor`（`@counterburn/editor`）上线：100% 复用 `@counterburn/sim-core`，支持编辑房间尺寸/可燃物/α/门窗初态/被困者/S 级基准，一键运行 600s 无干预与典型战术脚本，绘制 HRR / 上层烟温 / 烟层高度 / 过火占比 / 被困者 FED / 积水体积曲线并标出闪燃与 30%/40% 失控红线，支持导出校准 JSON。
  2. 第 3 关三档参数自动化平衡验证 `packages/sim-core/scripts/balance-level03.ts` 落地并生成 `docs/LEVEL03_BALANCE_REPORT.md`：微调烟层热容与直流蒸发率后，标准档无干预闪燃精准落在 **T+5:36 (336s)**（GDD 5:30–5:50 基准正中），盲目直流总积水 ~230.8L 跌出 S 级（82.2 分 A / 激进档 B），轻信厨房误报仅 B（80 分），科学喷雾+完整搜索稳定拿 S（100 分，积水 69.3L）。
  3. `apps/game` 第 3 关灰盒体验打磨完成：新增开局 90 秒简化接警单与出动确认浮层、剖面图旁同步高亮的 6 房间拓扑迷你平面图、双时间轴任意节点点击预览全房快照 + 「如果当时」分叉新旧路线四维得分对比。
  4. 全套测试扩容至 **15/15 通过**（`sim-core` 11 项含复燃/清理/40%失控/遗漏儿童收队失败/25%空呼自动撤离 + `game` 4 项 UI 组件交互测试），并在实机无头浏览器验证 `apps/game` 与 `apps/editor` 渲染零报错。

## 下一步（等待用户验收 M1 后启动 M2）
1. 启动 **M2 视觉垂直切片**：将 `apps/game` 的 `CrossSectionView` 升级为 Three.js (WebGL2) 2.5D 电影感渲染器（暖橙/青蓝对比、±8° 窄透视四层视差、3–7Hz 闪烁火光点光、GLSL 烟层 + 界面亮线 + 前景烟 ≤30% 硬约束 + FLIR 热成像 Pass），保持 `sim-core` 与 React HUD 零侵入；
2. 接入 Web Audio API 三层音频框架（信息层 > 环境层 > 情绪层）；
3. 切回 `richardpc`（GTX 1650 4GB）做 1080p ≥45–60fps 下限性能验收。

## 阻塞点
- 无。
