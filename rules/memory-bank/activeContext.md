# Active Context — Counterburn（逆火而行）

## 当前焦点
- **路线 2 落地：Godot 4.7（Forward+ / Apple M4 Metal 4.0 & Windows Vulkan）《REPLACED》风格电影级 2.5D 像素主端 (`apps/godot`) 已建立并完成第 3 关 & 第 4 关可玩垂直切片！**
  1. **真 3D + 高精像素 PBR + 电影光学管线**：
     - Blender 5.3 无头建模脚本 [build_level03_assets.py](file:///Users/richardchow/workspace/Counterburn/apps/godot/tools/build_level03_assets.py) 导出 6 组真 3D `.glb`（红白条纹 3D 消防车含卷帘门/车顶拉梯/警灯架、街景前景轿车/路灯/锥筒、室内 3D 沙发/床/衣柜/厨具）；
     - AI 生成高密度像素风贴图经 [process_textures.py](file:///Users/richardchow/workspace/Counterburn/apps/godot/tools/process_textures.py) 自动生成 Sobel 法线贴图、水洼镜面粗糙度贴图，并通过连通域算法精准提取 4 姿态写实比例像素消防员（待命/奔跑/挥斧破拆/跪姿持枪）与 2 名被困者精灵；
     - Godot 4 Forward+ 开启原生 `VolumetricFog` 体积雾 + `SpotLight3D` 红蓝旋转警灯与窗外火光丁达尔光束 + `SSR` 湿柏油路真实倒影 + `CameraAttributesPractical` 电影浅景深六边形 Bokeh 虚化 + 2.39:1 上下黑边极简复古橙 HUD；
  2. **核心玩法与双关卡直读共用 JSON**：
     - [sim_core.gd](file:///Users/richardchow/workspace/Counterburn/apps/godot/scripts/sim_core.gd) 直读 `data/levels/level03_house.json` 与 `data/levels/level04_apartment.json`，覆盖 10Hz 五场火烟仿真、6 层垂直烟囱效应、楼顶天窗排烟、预制楼板 `StructureField` 坍塌预警、`0.3x` 慢动作自动推近接管窗口、90 秒左侧非遮挡接警单、四维战评与程序化三层音频（[audio_engine.gd](file:///Users/richardchow/workspace/Counterburn/apps/godot/scripts/audio_engine.gd)）；
     - 最新实机渲染截图已存放在项目目录 `docs/screenshots/`（`godot_l3_commander.png`、`godot_l3_cutaway_breach.png`、`godot_l4_sixstory.png`）。
- **现有 TypeScript 仓保持完整共存**：`packages/sim-core`（16 单测）+ `apps/editor`（独立火场编辑器）+ `apps/game`（9 单测）与 `apps/godot` 共用同一份 `data/levels/*.json`。

## 下一步
- 继续在 `apps/godot` 推进：
  1. 补齐消防站备勤界面、多车编成与永久纪念墙存档迁移至 Godot 4；
  2. 扩展第 1–2 关户外教学 + 第 5–9 关完整战役关卡与剩余剥夺机制；
  3. 同步至 `richardpc`（GTX 1650 4GB / Vulkan）实机压测帧率并配置 Godot macOS / Windows 一键导出。

## 阻塞点
- 无。
