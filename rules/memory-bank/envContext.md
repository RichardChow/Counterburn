# Environment Context — Counterburn（逆火而行）

> 家庭网络与 Tailscale IP 的唯一权威来源为 `B:\workspace\.shared-knowledge\home-network.md`，本文件不复制易过期 IP。

## 多机开发分工
| 节点 | 硬件 | 工作目录 | 职责 |
|---|---|---|---|
| **richardMac** | Apple M4 / 24GB | `~/workspace/Counterburn` | 主力开发、Git bare 中心（`~/repos/counterburn.git`）、ComfyUI/Blender 2.5D 素材生成 |
| **richardpc** | Windows / GTX 1650 4GB | `B:\workspace\Counterburn` | P0 项目初始化、Windows/Steam/WeGame 打包验证、中低配显卡性能下限压测（目标 ≥45–60fps） |
| **vm1** | ESXi Linux VM | `/home/pzhou/workspace/Counterburn` | 运行 `packages/sim-core` 无头脚本做批量蒙特卡洛参数调优 |

## 同步约定
- 严禁将大体积未压缩素材或本地密钥入库 Git；
- 跨机切换前先更新 `activeContext.md` 与 `progress.md` 并推送 `main`。
