# 《逆火而行：一号员》 / Counterburn: No.1 Man

> **创作者**：策划人 / 发起人 **Yang** · 制作者 **RichardChow**
>
> **「装备比你想象的沉，火场比你想象的暗，你能做的决定比你想象的少。你救不了所有人，但每一次都必须做出正确的那个。」**

一款对标《REPLACED》电影级 2.5D 像素光影与动作手感的**写实消防救援动作与战术指挥模拟游戏**（目标平台：PC Steam / WeGame，支持 macOS Metal 4.0 & Windows Vulkan）。

本作 **v2.0 重制版**将原版《逆火而行》（10Hz 五场区域物理、汇报链迷雾、建筑剖面指挥、双时间轴复盘）与 Yang 最新《一号员》V1.1 策划案（小北消防站一日作息、水带抛撒物理、一线号员控水破拆、七阶晋升与六条不可逆代价）通过 **`[Tab]` 一镜到底无缝推拉镜头**融为一体：把 92% 屏幕彻底还给 2.5D 像素世界，以高冲击 **Fire-Combat（门控试温、脉冲水雾防回燃、重斧破门顿帧、低姿潜行抗滚燃、负重救人）** 取代传统文字按钮面板。

---

## 📦 最新试玩版下载（Demo v0.2 · 免安装即玩）

前往 **[GitHub Releases (`v0.2.0-demo`)](https://github.com/RichardChow/Counterburn/releases/tag/v0.2.0-demo)** 直接下载对应系统试玩包：

| 平台 | 安装包 | 说明 |
| :--- | :--- | :--- |
| **macOS**（Apple Silicon & Intel 通用） | [`Counterburn_Demo_v0.2_macOS.dmg`](https://github.com/RichardChow/Counterburn/releases/download/v0.2.0-demo/Counterburn_Demo_v0.2_macOS.dmg) | 含 `Counterburn_Demo_macOS.app` 与 `试玩说明.md`（首次打开若遇未签名拦截，见下方试玩手册） |
| **Windows 10/11**（64-bit） | [`Counterburn_Demo_v0.2_Win64.zip`](https://github.com/RichardChow/Counterburn/releases/download/v0.2.0-demo/Counterburn_Demo_v0.2_Win64.zip) | 单文件内嵌资源 `Counterburn_Demo.exe` + `试玩说明.md`，解压双击即玩 |

---

## 📚 项目文档导航（完整设计体系）

| 文档 | 定位与核心内容 |
| :--- | :--- |
| **[docs/GDD_v2.0_Unified.md](docs/GDD_v2.0_Unified.md)** | **【当前主纲】v2.0 电影动作重制与三版融合总纲**：零文字面板铁律、一套物理两层镜头七阶生涯、四大 Fire-Combat 动作对抗机制、《REPLACED》四条画质硬标准与重制路线图 |
| **[apps/godot/DEMO_README.md](apps/godot/DEMO_README.md)** | **【试玩必读】Demo v0.2 试玩与操作手册**：三大可玩入口详解、完整键位表、门控防回燃与内攻救人通关要领、macOS/Windows 运行说明与导出指南 |
| **[docs/《一号员》消防员模拟经营游戏策划案.docx](docs/《一号员》消防员模拟经营游戏策划案.docx)** | **策划人 Yang V1.1 完整策划案**：小北消防站一日作息、泊松随机警铃、七阶岗位进阶、四参数水带抛撒物理、7 名核心队内人物与六条不可逆代价 |
| **[docs/《一号员》消防员模拟经营游戏提案.pptx](docs/《一号员》消防员模拟经营游戏提案.pptx)** | **策划人 Yang V1.1 核心提案演示文稿**（含 `docs/*.mp4` 4 支机制与镜头参考 Demo 视频） |
| **[docs/GDD_v0.3.md](docs/GDD_v0.3.md)** | **指挥层核心玩法与校准物理基准文档（v0.3）**：五场耦合区域模型、汇报链信息迷雾、`0.3×` 危急慢镜接管、四维战评与「如果当时」双时间轴复盘 |
| **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** | **工程架构规范**：Truth / Perceived 双状态层隔离、数据驱动关卡 Schema 与多机协作规范 |
| **[docs/LEVEL03_BALANCE_REPORT.md](docs/LEVEL03_BALANCE_REPORT.md)** | **第 3 关「单层民房」蒙特卡洛数值平衡报告** |
| **[rules/memory-bank/index.md](rules/memory-bank/index.md)** | 跨设备 / 跨 Agent 共享开发上下文与里程碑进度追踪 |

---

## 🎮 Demo v0.2 核心内容与键位速览

启动进入实时 3D 标题界面后，提供 **3 大可玩入口**：

1. **🔥 主推入口：《逆火而行：一号员》v2.0 电影动作重制版（零文字面板 · REPLACED 范式）**
   - **Act 1 · 小北站夜晚三车库**：王班长、老周、小李同屏在岗 → 按 `[E]` 拉响 119 一级火警（强制 `1×` 禁暂停）→ 30 秒硬倒计时内穿戴空呼头盔、拉开车门登 5+1 泡沫主战车，卷帘门升起轰鸣出库；
   - **过场 · 头盔面罩 60fps 像素火海反光擦切**；
   - **Act 2 · 东巷 14 号一镜到底横版火场**：
     - `A / D`（或 `← / →`）：横版移动（喷射直流水柱带真实后坐力，背负老人移速 `-35%`）
     - `Ctrl` 或 `S`：**战术低姿俯蹲**（潜入 `<1.5m` 高温烟层下推进，或闪避破门回燃火浪）
     - `鼠标左键按住` / `[1]`：**高压直流水枪**（远距击碎路肩草火与室内主火核）
     - `鼠标右键按住` / `[2]`：**脉冲开花水雾盾**（破门前冷却锁闭防盗门缝抑制回燃，进屋后向上顶起 `600℃` 顶棚滚燃火舌）
     - `C`：**手背摸门试温**（侦测门后缺氧富集回燃风险）
     - `F` / `[3]`：**双手重斧蓄力破拆**（带 `0.10s` 顿帧 Hit-Stop、震屏与木屑火星粒子；未降温硬破将引发回燃火球！）
     - `E`：触发警铃 / 穿戴空呼 / 登车 / 主卧背负 78 岁王大爷撤回屋外安全区
     - `Tab`：**一镜到底无缝拉远 / 推近**（在《REPLACED》近景搏命机位与整栋 2.5D 建筑剖面指挥机位间丝滑切换）
     - `M`：呼出 / 关闭 **车载蓝图战术终端**
     - `Esc`：关闭终端或返回主标题
2. **📋 V1.1 小北消防站日常经营与水带操训练台（制度沙盒）**
   - 体验 `06:00–22:00` 消防站一日作息（`0×/1×/4×/12×` 调速）、泊松分布随机警铃打断、**4 参数真实水带抛撒物理操法**（步幅定锚收窄仰角、水泥/草地/碎石 6 种地面滚动与 `-8%` 折弯水损）及路肩草木火蔓延演练。
3. **🏢 指挥沙盘直通车（第 3 关「单层民房」 & 第 4 关「六层老住宅」）**
   - 体验 90 秒多车接警编成、汇报链信息迷雾、6 层垂直烟囱效应、楼顶排烟天窗、`StructureField` 楼板坍塌 `0.3×` 慢动作接管与「如果当时」历史分叉重演。

---

## 🛠 仓库架构（Godot 4.7 Forward+ 主客户端 + TypeScript 仿真工具链）

| 目录 | 职责 | 技术栈 |
| :--- | :--- | :--- |
| **`apps/godot/`** | **PC 主客户端（Demo v0.2 本体）**：2.5D 电影级像素渲染（原生 `VolumetricFog` 丁达尔体积光、`SSR` 湿柏油路倒影、光学浅景深、高密做旧像素 PBR 材质、9 套多帧写实比例像素动作、GLSL 像素火/水柱/面罩反光 Shader、五通道程序化消防声学）+ v2.0 动作核心与 V1.1/v0.3 全模块 | **Godot 4.7 Forward+**（GDScript 2.0 + Blender 5.3 无头资产管线 + Python PBR 工坊） |
| `packages/sim-core/` | 零渲染依赖的确定性 **10Hz 五场耦合区域模型**参考核、汇报链迷雾投影、指令卡状态机与四维评分单元测试 | Pure TypeScript（Vitest 16 单测） |
| `apps/editor/` | 独立 Web 火场拓扑编辑器与物理曲线调参台 | Vite + React + TypeScript |
| `apps/game/` | 早期 Web 2.5D 指挥原型与双时间轴复盘验证端 | Vite + React + Three.js |
| `data/levels/` | 跨端共用的数据驱动火场关卡配置（`level03_house.json`、`level04_apartment.json`） | JSON |

---

## 🚀 本地开发与源码运行

### 1. 运行 Godot 4.7 主客户端（推荐）

前置要求：**Godot Engine 4.4+（推荐 4.7 Forward+）**。

```bash
# 直接实机运行《逆火而行：一号员》主客户端
godot --path apps/godot

# 在 Godot 编辑器中打开工程
godot --editor --path apps/godot

# 运行 V1.1 核心物理与消防站制度无头单元测试
godot --headless --path apps/godot --script res://tools/test_v1_1_cores.gd
```

*(可选)* 重新生成程序化做旧像素 PBR 贴图、Blender 3D 场景与多帧角色序列帧：
```bash
python3 apps/godot/tools/build_pixel_pbr_atlas.py
blender --background --python apps/godot/tools/build_v2_replaced_stage.py
blender --background --python apps/godot/tools/build_v1_1_sprites_blender.py
godot --headless --path apps/godot --import
```

### 2. 运行 TypeScript 仿真核与关卡编辑器

前置要求：Node.js 20+。

```bash
npm install
npm test          # 运行 sim-core 与前端全部单元测试
npm run dev       # 启动 Web 原型 / 编辑器
```

---

## 🖥 多机协作约定

- **主力开发与 3D/像素资产管线**：`richardMac`（Apple M4 / Metal 4.0）
- **Windows 性能基线与发行验证**：`richardpc`（GTX 1650 4GB Vulkan，目标 ≥60fps / 体积雾 ≥45fps）
- **无头蒙特卡洛数值平衡压测**：`vm1`（Linux Node.js 运行 `packages/sim-core`）
