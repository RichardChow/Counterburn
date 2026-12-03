# Active Context — Counterburn（《逆火而行：一号员》）

## 创作者署名（权威基准）
- **策划人 / 发起人**：**Yang**
- **制作者**：**RichardChow**

## 当前焦点与最新交付（Demo v0.2 · v2.0 电影动作重制版）
1. **《逆火而行：一号员》v2.0 电影动作重制版（对标《REPLACED》画质与动作手感，彻底告别文字面板游戏）**：
   - **权威统一设计总纲**：[GDD_v2.0_Unified.md](file:///Users/richardchow/workspace/Counterburn/docs/GDD_v2.0_Unified.md) 与试玩手册 [DEMO_README.md](file:///Users/richardchow/workspace/Counterburn/apps/godot/DEMO_README.md)，通过 `[Tab]` 一镜到底无缝推拉镜头融合原版《逆火而行》10Hz 区域物理/剖面指挥与 Yang V1.1《一号员》小北站日常/登车/水带抛撒/一线号员实操/七阶生涯。
   - **高密做旧像素 PBR 资产与真 3D 舞台**：[build_pixel_pbr_atlas.py](file:///Users/richardchow/workspace/Counterburn/apps/godot/tools/build_pixel_pbr_atlas.py) 生成 16 张做旧铆钉车漆、油渍水泥、镀锌卷帘门、焦黑墙皮/木门法线粗糙度贴图与透明摇曳枯草；[build_v2_replaced_stage.py](file:///Users/richardchow/workspace/Counterburn/apps/godot/tools/build_v2_replaced_stage.py) 与 [build_v1_1_scenes.py](file:///Users/richardchow/workspace/Counterburn/apps/godot/tools/build_v1_1_scenes.py) 构建小北站三车库、可开门转轮 5+1 主战车与东巷 14 号五区无缝横版火场；[build_v1_1_sprites_blender.py](file:///Users/richardchow/workspace/Counterburn/apps/godot/tools/build_v1_1_sprites_blender.py) 渲染 9 套 50 帧写实比例像素消防员序列帧。
   - **零文字面板动作核心**：[replaced_action_slice.gd](file:///Users/richardchow/workspace/Counterburn/apps/godot/scripts/replaced_action_slice.gd) + 五通道程序化消防声学 [audio_engine.gd](file:///Users/richardchow/workspace/Counterburn/apps/godot/scripts/audio_engine.gd)，支持小北站全班 30s 警铃登车、面罩 60fps 像素火海擦切、摸门试温 `[C]` + 脉冲水雾防回燃 `[右键]`、重斧破门 `0.10s` 顿帧 `[F]`、低姿俯蹲 `[Ctrl/S]`、滚燃水枪拉锯、背负老人撤离 `[E]` 与 `[Tab]` 剖面切换。
2. **双平台独立试玩包与 GitHub 发布（`v0.2.0-demo`）**：
   - 导出并验证 macOS Universal (`Counterburn_Demo_v0.2_macOS.dmg`) 与 Windows x64 单文件 (`Counterburn_Demo_v0.2_Win64.zip`)，同步源码、全套设计文档与 GitHub Release。
3. **TypeScript 仿真与工具链完整共存**：`packages/sim-core` + `apps/editor` + `apps/game` 与 `apps/godot` 共用 `data/levels/*.json`。

## 下一步
- R2 阶段：扩充小北消防站三层完整一日作息、水带保龄球/挂钩梯队内切磋小游戏与起火原因逐帧像素 CG 分镜。
- R3 阶段：铺开 1–9 关剥夺式难度战役与七阶完整生涯晋升，并在 `richardpc`（GTX 1650 4GB Vulkan）完成实机帧率验收。

## 阻塞点
- 无。
