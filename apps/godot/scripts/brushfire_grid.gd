class_name BrushfireGridSim
extends RefCounted

## 《一号员》V1.1 垂直切片任务 1：城乡结合部草木火 10Hz 风场蔓延 & 5+1 泡沫车水力学仿真核
## 策划 / 发起：Yang ｜ 制作：RichardChow

const SIM_DT: float = 0.1
const GRID_W: int = 12
const GRID_H: int = 6
const CELL_SIZE_M: float = 2.5

## 三态射流参数（直流 / 开花 / 喷雾）
const NOZZLE_MODES := {
	"jet":   {"name": "直流", "range_m": 15.0, "radius_m": 1.6, "flow_lps": 6.5, "cool_power": 1.15, "smoke_push": 1.0,  "desc": "射程远、穿透强，易搅乱烟气/吹散余烬"},
	"cone":  {"name": "开花", "range_m": 10.5, "radius_m": 3.0, "flow_lps": 5.2, "cool_power": 1.00, "smoke_push": 0.35, "desc": "均衡覆盖面积，适合压制草木火锋面"},
	"spray": {"name": "喷雾", "range_m": 6.8,  "radius_m": 4.2, "flow_lps": 3.8, "cool_power": 0.88, "smoke_push": 0.05, "desc": "省水防热辐射掩护，有效降温不推火"},
}

var time_s: float = 0.0
var outcome: String = "running" # running | victory | failed
var failure_reason: String = ""

## 环境风场与干湿度（读风核心机制）
var wind_dir: Vector2 = Vector2(1.0, 0.15).normalized() # 默认由西向东偏南吹，逼近右侧临建棚
var wind_speed_mps: float = 6.5
var fuel_moisture: float = 0.18 # 0.1 极干 ~ 0.6 潮湿

## 5+1 泡沫车水罐与供水链状态
var water_remaining_l: float = 5000.0
var foam_remaining_l: float = 1000.0
var hose_connected: bool = false
var hose_efficiency: float = 1.0
var hose_kinks: int = 0
var hose_burst: bool = false

## 号员（玩家）位置与状态
var player_pos: Vector2 = Vector2(2.0, 7.5) # 米制平面坐标
var nozzle_mode: String = "cone"
var spraying: bool = false
var aim_world: Vector2 = Vector2(10.0, 7.5)
var scba_mpa: float = 28.0
var heat_exposure_s: float = 0.0
var downwind_penalty_s: float = 0.0
var shed_integrity: float = 100.0 # 东侧临时建筑安全度（0 即引燃失败）

## 单元格：Array of Dictionary {x, y, fuel, intensity(0..1), wet(0..1), burned(bool), is_shed(bool)}
var cells: Array = []


func reset(turnout_delay_s: float = 0.0, wind_vec: Vector2 = Vector2(1.0, 0.12), wind_mps: float = 6.5, moisture: float = 0.18) -> void:
	time_s = 0.0
	outcome = "running"
	failure_reason = ""
	wind_dir = wind_vec.normalized()
	wind_speed_mps = wind_mps
	fuel_moisture = moisture
	water_remaining_l = 5000.0
	foam_remaining_l = 1000.0
	hose_connected = false
	hose_efficiency = 1.0
	hose_kinks = 0
	hose_burst = false
	player_pos = Vector2(2.5, 7.5)
	nozzle_mode = "cone"
	spraying = false
	scba_mpa = 28.0
	heat_exposure_s = 0.0
	downwind_penalty_s = 0.0
	shed_integrity = 100.0
	cells.clear()

	for gy in range(GRID_H):
		for gx in range(GRID_W):
			var is_shed: bool = gx >= GRID_W - 2 and gy >= 1 and gy <= 4
			cells.append({
				"gx": gx,
				"gy": gy,
				"world": Vector2((float(gx) + 0.5) * CELL_SIZE_M, (float(gy) + 0.5) * CELL_SIZE_M),
				"fuel": 1.0 if not is_shed else 1.4,
				"intensity": 0.0,
				"wet": 0.0,
				"burned": false,
				"is_shed": is_shed,
			})

	# 起火点：路边烟头（偏左中，顺风向右蔓延向临建棚）
	_ignite_cell(3, 2, 0.65)
	_ignite_cell(3, 3, 0.48)
	_ignite_cell(4, 2, 0.35)

	# 如果着装登车超时，火势已预先蔓延对应秒数（Yang V1.1 §3.2 硬代价！）
	var pre_steps: int = int(round(clampf(turnout_delay_s, 0.0, 45.0) / SIM_DT))
	for _i in range(pre_steps):
		_step_fire_only(SIM_DT)


func _cell_idx(gx: int, gy: int) -> int:
	return gy * GRID_W + gx


func _ignite_cell(gx: int, gy: int, level: float) -> void:
	if gx < 0 or gx >= GRID_W or gy < 0 or gy >= GRID_H:
		return
	var c: Dictionary = cells[_cell_idx(gx, gy)]
	c["intensity"] = maxf(float(c["intensity"]), level)


func attach_hose(efficiency: float, unresolved_kinks: int) -> void:
	hose_connected = true
	hose_efficiency = clampf(efficiency, 0.35, 1.0)
	hose_kinks = unresolved_kinks


func is_player_upwind() -> bool:
	var fire_center := get_fire_centroid()
	var to_fire: Vector2 = (fire_center - player_pos)
	if to_fire.length() < 0.2:
		return false
	# 玩家站在火的上风侧 <=> 玩家到火的向量与风向同向（点积 > 0.2）
	return to_fire.normalized().dot(wind_dir) > 0.20


func get_fire_centroid() -> Vector2:
	var sum_p := Vector2.ZERO
	var sum_w: float = 0.0
	for c in cells:
		var inten: float = float(c["intensity"])
		if inten > 0.05:
			sum_p += Vector2(c["world"]) * inten
			sum_w += inten
	if sum_w <= 0.001:
		return Vector2(10.0, 7.5)
	return sum_p / sum_w


func get_active_fire_ratio() -> float:
	var total: float = 0.0
	for c in cells:
		total += float(c["intensity"])
	return total / float(GRID_W * GRID_H)


func step(dt: float = SIM_DT) -> void:
	if outcome != "running":
		return
	time_s += dt
	_step_fire_only(dt)

	# 检查玩家站位：站下风侧吃热烟与压力
	if not is_player_upwind() and get_active_fire_ratio() > 0.01:
		downwind_penalty_s += dt
		heat_exposure_s += dt * 0.85

	# 射水灭火判定
	if spraying and hose_connected and not hose_burst and water_remaining_l > 0.0:
		var spec: Dictionary = NOZZLE_MODES.get(nozzle_mode, NOZZLE_MODES["cone"])
		var eff_range: float = float(spec["range_m"]) * hose_efficiency
		# 侧风削弱有效射程（Yang V1.1 §4.2）
		var aim_vec: Vector2 = aim_world - player_pos
		var aim_dist: float = aim_vec.length()
		var aim_dir: Vector2 = aim_vec.normalized() if aim_dist > 0.01 else Vector2.RIGHT
		var cross_wind: float = absf(aim_dir.cross(wind_dir))
		eff_range *= (1.0 - cross_wind * 0.18)

		var flow: float = float(spec["flow_lps"]) * hose_efficiency
		water_remaining_l = maxf(0.0, water_remaining_l - flow * dt)

		var hit_point: Vector2 = player_pos + aim_dir * minf(aim_dist, eff_range)
		var rad: float = float(spec["radius_m"])
		var cool: float = float(spec["cool_power"]) * hose_efficiency

		for c in cells:
			var dist: float = Vector2(c["world"]).distance_to(hit_point)
			if dist <= rad:
				var falloff: float = 1.0 - (dist / (rad + 0.01)) * 0.55
				c["wet"] = minf(1.0, float(c["wet"]) + 0.42 * dt * falloff)
				c["intensity"] = maxf(0.0, float(c["intensity"]) - 0.55 * cool * dt * falloff)

	# 胜负判定
	var max_inten: float = 0.0
	var shed_burning: float = 0.0
	for c in cells:
		var inten: float = float(c["intensity"])
		if inten > max_inten:
			max_inten = inten
		if bool(c["is_shed"]) and inten > 0.15:
			shed_burning += inten

	if shed_burning > 0.0:
		shed_integrity = maxf(0.0, shed_integrity - shed_burning * 3.2 * dt)

	if shed_integrity <= 0.0:
		outcome = "failed"
		failure_reason = "火锋突破防火隔离线，东侧临时建筑已全面引燃！"
	elif water_remaining_l <= 0.0 and max_inten > 0.12:
		outcome = "failed"
		failure_reason = "5+1 泡沫车 5000L 载水耗尽且火势未控，现场失守！"
	elif max_inten < 0.03 and time_s > 2.0:
		outcome = "victory"


func _step_fire_only(dt: float) -> void:
	var spread_acc: PackedFloat32Array = PackedFloat32Array()
	spread_acc.resize(cells.size())
	var dry_mult: float = clampf(1.35 - fuel_moisture * 1.4, 0.35, 1.45)

	for i in range(cells.size()):
		var c: Dictionary = cells[i]
		var inten: float = float(c["intensity"])
		var fuel: float = float(c["fuel"])
		var wet: float = float(c["wet"])
		if inten > 0.01:
			# 本格成长与燃料消耗
			var grow: float = (0.048 * dry_mult * (1.0 - wet * 0.85)) * dt
			inten = clampf(inten + grow - wet * 0.12 * dt, 0.0, 1.0)
			fuel = maxf(0.0, fuel - inten * 0.012 * dt)
			if fuel <= 0.02:
				inten = maxf(0.0, inten - 0.16 * dt)
				c["burned"] = true
			c["intensity"] = inten
			c["fuel"] = fuel
			c["wet"] = maxf(0.0, wet - inten * 0.06 * dt)

			# 向 8 邻域蔓延（顺风大幅加速，逆风慢；需主火势达 0.32 以上才跳跃引燃下风向草丛）
			if inten > 0.32:
				var gx: int = int(c["gx"])
				var gy: int = int(c["gy"])
				for dy in range(-1, 2):
					for dx in range(-1, 2):
						if dx == 0 and dy == 0:
							continue
						var nx: int = gx + dx
						var ny: int = gy + dy
						if nx < 0 or nx >= GRID_W or ny < 0 or ny >= GRID_H:
							continue
						var step_dir: Vector2 = Vector2(float(dx), float(dy)).normalized()
						var wind_align: float = maxf(0.12, 0.38 + step_dir.dot(wind_dir) * (wind_speed_mps / 6.5))
						var idx_n: int = _cell_idx(nx, ny)
						spread_acc[idx_n] += inten * wind_align * dry_mult * 0.018 * dt

	for i in range(cells.size()):
		var add_v: float = spread_acc[i]
		if add_v > 0.0:
			var nc: Dictionary = cells[i]
			if float(nc["fuel"]) > 0.05 and float(nc["wet"]) < 0.75:
				nc["intensity"] = minf(1.0, float(nc["intensity"]) + add_v * (1.0 - float(nc["wet"])))


func build_aar_summary(turnout_s: float) -> Dictionary:
	var burned_cells: int = 0
	for c in cells:
		if bool(c["burned"]) or float(c["intensity"]) > 0.08:
			burned_cells += 1
	var water_used: float = 5000.0 - water_remaining_l
	var mistakes: int = 0
	if turnout_s > 30.0:
		mistakes += 1
	if downwind_penalty_s > 8.0:
		mistakes += 1
	if hose_kinks > 0:
		mistakes += 1
	return {
		"mission_title": "城乡结合部 · 北环路草木火",
		"outcome": outcome,
		"turnout_s": snappedf(turnout_s, 0.1),
		"turnout_delayed": turnout_s > 30.0,
		"water_used_l": int(round(water_used)),
		"burned_area_m2": int(round(float(burned_cells) * CELL_SIZE_M * CELL_SIZE_M)),
		"shed_integrity": int(round(shed_integrity)),
		"downwind_s": snappedf(downwind_penalty_s, 0.1),
		"hose_kinks": hose_kinks,
		"hose_burst": hose_burst,
		"mistakes": mistakes,
		"casualties": 0 if outcome == "victory" else 0,
		"stamina_cost": 18.0 + downwind_penalty_s * 0.4,
		"stress_delta": 4.0 if outcome == "victory" else 16.0,
		"hose_xp": 6.0 if hose_kinks == 0 else 3.0,
		"nozzle_xp": 6.0 if downwind_penalty_s < 5.0 else 3.0,
	}
