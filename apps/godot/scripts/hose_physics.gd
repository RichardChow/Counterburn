class_name HoseThrowPhysics
extends RefCounted

## 《一号员》V1.1 §12.6 真实系统：水带抛撒 4 参数物理与展开三态引擎
## 策划 / 发起：Yang ｜ 制作：RichardChow

## 六类地面阻尼系数与基础打折权重（表 12-1）
const GROUND_PROFILES := {
	"concrete": {"name": "瓷砖 / 水泥地", "friction": 0.6, "kink_base": 0.14, "rebound": 0.38, "note": "滑得远，末端易回卷"},
	"asphalt":  {"name": "沥青路面",      "friction": 0.8, "kink_base": 0.28, "rebound": 0.16, "note": "基准情况，走向大体可控"},
	"gravel":   {"name": "砂石 / 碎石",   "friction": 1.0, "kink_base": 0.34, "rebound": 0.08, "note": "易被石子卡住半途停住"},
	"grass":    {"name": "草地 / 泥地",   "friction": 1.2, "kink_base": 0.56, "rebound": 0.04, "note": "阻力大，带体堆叠打折概率高"},
	"snow_ice": {"name": "积雪 / 结冰",   "friction": 1.4, "kink_base": 0.62, "rebound": 0.25, "note": "滑走与卡住交替，最难预测"},
	"wet_oil":  {"name": "积水 / 油污",   "friction": 0.7, "kink_base": 0.36, "rebound": 0.32, "note": "打滑后方向失控，整盘滑出"},
}

const HOSE_LENGTH_M: float = 20.0 # 单盘标准 65mm 水带 20 米
const KINK_EFFICIENCY_LOSS: float = 0.08 # 每处未整理打折扣 8% 供水效率

var rng := RandomNumberGenerator.new()


func _init() -> void:
	rng.randomize()


## 计算预测弧线（随熟练度与脚踩尾端技巧收窄偏航区间）
func predict_throw_cone(mastery_level: int, foot_anchor: bool) -> float:
	# 基准偏航 ±25°；熟练度每升一级收窄，脚踩尾端压掉大半偏移（~55%）
	var base_deg: float = 25.0
	match mastery_level:
		0: base_deg = 25.0
		1: base_deg = 19.0
		2: base_deg = 12.0
		_: base_deg = 6.5
	if foot_anchor:
		base_deg *= 0.45
	return base_deg


## 模拟单盘水带抛撒：
## power_01: 蓄力 0.2~1.0（>0.92 过猛弹跳）
## aim_dir: 单位水平方向 Vector2
## ground_id: GROUND_PROFILES 键
## slope_deg: 坡度（正=上坡，负=下坡）
## mastery_level: 0不会 / 1会做 / 2熟练 / 3本能
## foot_anchor: 是否使用“脚踩尾端”真实技巧
## equipment_wear: 0.0~1.0 水带老化磨损
## stress_shake: 心理手抖附加误差（0.0~0.35）
func simulate_throw(
	origin: Vector2,
	aim_dir: Vector2,
	power_01: float,
	ground_id: String = "asphalt",
	slope_deg: float = 0.0,
	mastery_level: int = 1,
	foot_anchor: bool = false,
	equipment_wear: float = 0.08,
	stress_shake: float = 0.0
) -> Dictionary:
	var profile: Dictionary = GROUND_PROFILES.get(ground_id, GROUND_PROFILES["asphalt"])
	var friction: float = float(profile["friction"])
	var kink_base: float = float(profile["kink_base"])
	var rebound: float = float(profile["rebound"])

	var dir_n: Vector2 = aim_dir.normalized() if aim_dir.length() > 0.001 else Vector2.RIGHT
	var max_yaw_deg: float = predict_throw_cone(mastery_level, foot_anchor) * (1.0 + equipment_wear * 0.5 + stress_shake)
	var yaw_deg: float = rng.randf_range(-max_yaw_deg, max_yaw_deg)
	var yaw_rad: float = deg_to_rad(yaw_deg)

	# 初速决定理论展距，阻尼与坡度缩短/拉长滑行距离
	var p_clamped: float = clampf(power_01, 0.20, 1.0)
	var over_powered: bool = p_clamped > 0.92
	var slope_factor: float = clampf(1.0 - slope_deg * 0.015, 0.65, 1.25)
	var raw_reach: float = HOSE_LENGTH_M * (0.45 + 0.68 * p_clamped) * (0.85 / maxf(0.45, friction)) * slope_factor
	if over_powered:
		raw_reach *= 0.84 # 抛太猛弹跳回缩
	var reach_m: float = clampf(raw_reach, 7.5, HOSE_LENGTH_M)

	# 计算打折/反卷概率与结果三态
	var kink_score: float = kink_base
	kink_score += 0.22 if over_powered else 0.0
	kink_score += 0.14 if p_clamped < 0.42 else 0.0
	kink_score += equipment_wear * 0.25 + stress_shake * 0.30
	kink_score -= float(mastery_level) * 0.09
	if foot_anchor:
		kink_score -= 0.14
	kink_score = clampf(kink_score, 0.04, 0.92)

	var roll: float = rng.randf()
	var deploy_state: String = "straight" # straight | arc | tangled
	var kink_count: int = 0
	var fix_time_s: float = 0.0
	if roll < kink_score * 0.38:
		deploy_state = "tangled"
		kink_count = rng.randi_range(3, 4)
		fix_time_s = rng.randf_range(8.0, 15.0)
	elif roll < kink_score:
		deploy_state = "arc"
		kink_count = rng.randi_range(1, 3)
		fix_time_s = 5.0
	else:
		deploy_state = "straight"
		kink_count = 0
		fix_time_s = 0.0

	# 生成 12 个展开采样点（供 2.5D 3D 水带网格与 2D 俯视图共享渲染）
	var pts: Array[Vector2] = []
	var base_dir: Vector2 = dir_n.rotated(yaw_rad * 0.55)
	var perp: Vector2 = Vector2(-base_dir.y, base_dir.x)
	var curve_amp: float = 0.35 if deploy_state == "straight" else (1.35 if deploy_state == "arc" else 2.25)
	var curve_sign: float = 1.0 if yaw_deg >= 0.0 else -1.0

	for i in range(13):
		var t: float = float(i) / 12.0
		var along: float = reach_m * t
		# 末端回卷（光滑地面或反卷打结态更明显）
		if t > 0.82 and (rebound > 0.25 or deploy_state == "tangled"):
			along -= (t - 0.82) * reach_m * (0.45 if deploy_state == "tangled" else rebound * 0.6)
		var lateral: float = sin(t * PI * (1.2 if deploy_state == "arc" else 2.4)) * curve_amp * curve_sign * t
		if deploy_state == "tangled" and i >= 6 and i <= 10:
			lateral += cos(float(i) * 2.1) * 0.65
		pts.append(origin + base_dir * along + perp * lateral)

	var end_pos: Vector2 = pts[pts.size() - 1]
	return {
		"state": deploy_state,
		"state_label": "直展（平整可直连）" if deploy_state == "straight" else ("弧展（需抖带整理 ~5s）" if deploy_state == "arc" else "反卷打结（需解结 8–15s）"),
		"ground_name": str(profile["name"]),
		"yaw_deg": snappedf(yaw_deg, 0.1),
		"reach_m": snappedf(reach_m, 0.1),
		"kinks": kink_count,
		"fix_time_s": snappedf(fix_time_s, 0.1),
		"end_pos": end_pos,
		"points": pts,
		"over_powered": over_powered,
	}


## 计算水力学效率与爆带风险（按 Yang V1.1 §12.1 & §12.6）
## pump_mpa: 泵压（低压 1.0 / 中压 2.0 / 高压 4.0）
## hose_rolls: 干线盘数（每盘 20m，中流量摩阻 ~0.03 MPa/盘）
## elevation_m: 垂直高差（每 10m 需 0.1 MPa）
## unresolved_kinks: 未整理的打折数（每处损 8% 效率并憋压）
static func evaluate_hydraulics(pump_mpa: float, hose_rolls: int, elevation_m: float, unresolved_kinks: int, equipment_wear: float = 0.08) -> Dictionary:
	var friction_loss: float = float(hose_rolls) * 0.03
	var elev_loss: float = maxf(0.0, elevation_m) * 0.01
	var kink_eff: float = maxf(0.35, 1.0 - float(unresolved_kinks) * KINK_EFFICIENCY_LOSS)
	var nozzle_mpa: float = maxf(0.0, (pump_mpa - friction_loss - elev_loss) * kink_eff)
	# 打折憋压 + 水带老化导致爆带判定
	var back_pressure: float = pump_mpa + float(unresolved_kinks) * 0.24 + equipment_wear * 0.35
	var burst_risk: float = clampf((back_pressure - 1.55) / 1.2, 0.0, 1.0)
	return {
		"nozzle_mpa": snappedf(nozzle_mpa, 0.02),
		"efficiency": snappedf(kink_eff, 0.02),
		"friction_loss_mpa": snappedf(friction_loss, 0.02),
		"elevation_loss_mpa": snappedf(elev_loss, 0.02),
		"burst_risk": snappedf(burst_risk, 0.02),
		"adequate": nozzle_mpa >= 0.35,
	}
