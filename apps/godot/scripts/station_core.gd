class_name XiaobeiStationCore
extends RefCounted

## 《一号员》/ Counterburn V1.1 — 小北消防站一日生活、泊松随机出警、成长与六条不可逆代价核心
## 策划 / 发起：Yang ｜ 制作：RichardChow

const SAVE_PATH := "user://no1man_v1_1_career.json"

## 四级时间流速（出警期间强制锁 1.0x，禁用暂停）
const SPEED_PAUSED: float = 0.0
const SPEED_REALTIME: float = 1.0
const SPEED_FAST: float = 4.0
const SPEED_SUPER: float = 12.0

## 一日生活制度时间轴（分钟计：06:00 = 360，22:00 = 1320）
const DAILY_SCHEDULE := [
	{"start_min": 360, "end_min": 390, "id": "morning_drill", "name": "起床 · 集合出操", "focus": "体能", "location": "yard"},
	{"start_min": 390, "end_min": 430, "id": "pt_training", "name": "体能训练（跑步 / 负重）", "focus": "力量/耐力", "location": "yard"},
	{"start_min": 430, "end_min": 460, "id": "housekeeping", "name": "洗漱 · 整理内务", "focus": "内务评分", "location": "dorm"},
	{"start_min": 460, "end_min": 490, "id": "breakfast", "name": "早饭（一楼食堂）", "focus": "体力恢复", "location": "canteen"},
	{"start_min": 490, "end_min": 510, "id": "handover", "name": "交接班 · 车辆器材点检", "focus": "装备完好率", "location": "garage"},
	{"start_min": 510, "end_min": 690, "id": "drill_training", "name": "业务训练（一人两盘水带操 / 六熟悉）", "focus": "熟练度", "location": "yard"},
	{"start_min": 690, "end_min": 720, "id": "theory_study", "name": "业务理论学习（图书角）", "focus": "知识", "location": "library"},
	{"start_min": 720, "end_min": 840, "id": "lunch_rest", "name": "午饭 · 午休", "focus": "体力恢复", "location": "dorm"},
	{"start_min": 840, "end_min": 1020, "id": "afternoon_drill", "name": "下午训练 / 辖区熟悉", "focus": "熟悉度", "location": "yard"},
	{"start_min": 1020, "end_min": 1080, "id": "garage_day", "name": "车场日（擦车 · 晾水带 · 保养）", "focus": "装备完好", "location": "garage"},
	{"start_min": 1080, "end_min": 1140, "id": "dinner", "name": "晚饭", "focus": "体力/心情", "location": "canteen"},
	{"start_min": 1140, "end_min": 1260, "id": "free_time", "name": "自由活动（队内竞技 / 社交 / 队史馆）", "focus": "心理/关系", "location": "rec_room"},
	{"start_min": 1260, "end_min": 1320, "id": "roll_call", "name": "晚点名 · 班务会", "focus": "队内信息", "location": "meeting"},
	{"start_min": 1320, "end_min": 1800, "id": "lights_out", "name": "熄灯就寝（夜间值班待命）", "focus": "睡眠恢复", "location": "dorm"},
]

## 七阶岗位进阶（前 4 阶号员实操，后 3 阶指挥调度）
const CAREER_ROLES := [
	{"tier": 1, "id": "no4_hose", "name": "4 号员（供水与铺设）", "mode": "operator", "desc": "抛撒水带干线、分水器、火场警戒"},
	{"tier": 2, "id": "no2_nozzle", "name": "2 号员（水枪手）", "mode": "operator", "desc": "直流/开花/喷雾切换、烟气冷却、门控"},
	{"tier": 3, "id": "no1_breach", "name": "1 号员（破拆与搜救）", "mode": "operator", "desc": "测温破门、热成像搜救、登高内攻"},
	{"tier": 4, "id": "safety_specialist", "name": "前方专勤（安全员）", "mode": "operator", "desc": "空呼进出场登记、安全哨、撤离信号"},
	{"tier": 5, "id": "truck_leader", "name": "车班长", "mode": "commander", "desc": "车组分工、水带干线规划、串联供水"},
	{"tier": 6, "id": "station_commander", "name": "站指挥员", "mode": "commander", "desc": "到场侦察、战斗部署、增援与撤离决策"},
	{"tier": 7, "id": "district_chief", "name": "区指挥长", "mode": "commander", "desc": "多站联动、跨区调度、分区指挥"},
]

## 小北消防站车辆编成（按 Yang V1.1 §6.2）
const STATION_VEHICLES := [
	{
		"id": "foam_5_1",
		"name": "5+1 泡沫主战车",
		"water_l": 5000.0,
		"foam_l": 1000.0,
		"unlocked": true,
		"role": "初战主战车 · 常规建筑与草木火",
		"limit": "单车持续供水有限，大流量需接力或找消火栓",
	},
	{
		"id": "foam_10_2",
		"name": "10+2 重型泡沫车",
		"water_l": 10000.0,
		"foam_l": 2000.0,
		"unlocked": true,
		"role": "大面积火灾 · 化工流淌火",
		"limit": "车身重、转弯半径大，老城区窄巷进不去",
	},
	{
		"id": "command_comm",
		"name": "通信指挥车",
		"water_l": 0.0,
		"foam_l": 0.0,
		"unlocked": true,
		"role": "现场指挥 · 通信中继 · 夜间强照明",
		"limit": "无灭火能力，需与主战车协同出动",
	},
]

## 小北消防站 7 位核心 NPC（按 Yang V1.1 §8.1）
const CORE_NPCS := [
	{"id": "yang_chief", "name": "杨站长", "title": "一级指挥员 · 18年", "trait": "严厉偏执安全规程，战评一句话挑出问题", "trust": 20},
	{"id": "wang_squad", "name": "王班长", "title": "一级消防士 · 15年", "trait": "你的带训师傅，水带与内攻老兵，暗藏腰伤", "trust": 45},
	{"id": "li_hao", "name": "李昊（小李）", "title": "二级消防士 · 5年", "trait": "装备狂话痨，熟悉所有器材冷知识", "trust": 50},
	{"id": "deputy_chief", "name": "副站长", "title": "二级指挥员", "trait": "务实协调辖区单位与社会评价", "trust": 35},
	{"id": "instructor", "name": "指导员", "title": "三级指挥员", "trait": "温和心理辅导，高压力时介入谈心", "trust": 40},
	{"id": "lao_zhou", "name": "老周", "title": "特种车 A2 驾驶员", "trait": "沉稳供水与路线专家，好感高解锁最优路线", "trust": 40},
	{"id": "xiao_chen", "name": "小陈", "title": "通信员", "trait": "细致记警情，负责无线电纪律与值班接警", "trust": 45},
]

## 四级熟练度阈值
const MASTERY_NAMES := ["不会", "会做", "熟练", "本能"]

var state: Dictionary = {}
var rng := RandomNumberGenerator.new()


func _init() -> void:
	rng.randomize()
	load_or_create()


func create_initial_state(player_name: String = "林川", origin: String = "社招青年") -> Dictionary:
	var npcs_copy: Dictionary = {}
	for n in CORE_NPCS:
		npcs_copy[str(n["id"])] = {
			"name": str(n["name"]),
			"title": str(n["title"]),
			"trust": int(n["trust"]),
			"status": "active",
		}
	return {
		"version": "1.1-vs",
		"player_name": player_name,
		"origin": origin,
		"day": 1,
		"minute_of_day": 360.0, # 06:00
		"season": "winter", # spring | summer | autumn | winter
		"weather": "dry_windy", # clear | dry_windy | rain_snow | storm
		"role_tier": 1, # 1=4号员, 2=2号员, 3=1号员...
		"stamina": 94.0,
		"stamina_cap": 100.0,
		"stress": 12.0, # 0-100: >60 失眠, >75 手抖, >90 解离
		"night_interruptions": 0,
		"sleep_deprived": false,
		"reputation": 70.0,
		"readiness_score": 82.0,
		"equipment_wear": 0.08, # 0.0-1.0, 越高水带抛撒/接口风险越大
		"hesitation_count": 0, # 出警期间按暂停计为“犹豫”
		"physical": {"strength": 42.0, "endurance": 45.0, "agility": 44.0, "coordination": 43.0},
		"skills": {
			"hose": 28.0,      # 0-24 不会, 25-54 会做, 55-84 熟练, 85-100 本能
			"nozzle": 26.0,
			"breach": 20.0,
			"recon": 22.0,
			"scba": 35.0,
		},
		"knowledge": {"combustion": 25.0, "structure": 20.0, "protocol": 30.0},
		"record_board": {
			"two_hose_best_s": 28.4,
			"two_hose_station_record_s": 18.6,
			"two_hose_holder": "王班长",
		},
		"npcs": npcs_copy,
		"irreversible_scars": [], # 六条不可逆代价档案留痕
		"memorial_wall": [
			{"name": "李建国", "date": "2014-08-17", "note": "旧厂区化工槽车复燃抢险"},
		],
		"aar_archive": [],
		"alarms_today": 0,
		"next_scripted_mission_idx": 0, # 垂直切片首日保底串联：0=草木火, 1=居民平房火
		"career_ended": false,
		"career_ending": "",
	}


func load_or_create() -> void:
	if FileAccess.file_exists(SAVE_PATH):
		var f := FileAccess.open(SAVE_PATH, FileAccess.READ)
		if f != null:
			var parsed = JSON.parse_string(f.get_as_text())
			f.close()
			if typeof(parsed) == TYPE_DICTIONARY and parsed.has("minute_of_day"):
				state = parsed
				return
	state = create_initial_state()


func save_state() -> void:
	var f := FileAccess.open(SAVE_PATH, FileAccess.WRITE)
	if f != null:
		f.store_string(JSON.stringify(state, "\t"))
		f.close()


func reset_career() -> void:
	state = create_initial_state()
	save_state()


func get_current_schedule_block() -> Dictionary:
	var m: float = float(state.get("minute_of_day", 360.0))
	for blk in DAILY_SCHEDULE:
		if m >= float(blk["start_min"]) and m < float(blk["end_min"]):
			return blk
	return DAILY_SCHEDULE[DAILY_SCHEDULE.size() - 1]


func format_clock() -> String:
	var total_m: int = int(floor(float(state.get("minute_of_day", 360.0)))) % 1440
	var hh: int = total_m / 60
	var mm: int = total_m % 60
	return "%02d:%02d" % [hh, mm]


func get_mastery_level(skill_id: String) -> int:
	var val: float = float(state.get("skills", {}).get(skill_id, 0.0))
	if val >= 85.0:
		return 3 # 本能
	if val >= 55.0:
		return 2 # 熟练
	if val >= 25.0:
		return 1 # 会做
	return 0 # 不会


func get_mastery_label(skill_id: String) -> String:
	return MASTERY_NAMES[get_mastery_level(skill_id)]


func get_stress_tier() -> Dictionary:
	var s: float = float(state.get("stress", 0.0))
	if s >= 90.0:
		return {"tier": 3, "label": "解离警戒", "hand_shake": 0.35, "delay_s": 0.45, "color": Color(0.95, 0.22, 0.22)}
	if s >= 75.0:
		return {"tier": 2, "label": "手抖应激", "hand_shake": 0.18, "delay_s": 0.15, "color": Color(0.98, 0.56, 0.18)}
	if s >= 60.0:
		return {"tier": 1, "label": "入睡困难", "hand_shake": 0.05, "delay_s": 0.0, "color": Color(0.95, 0.80, 0.28)}
	return {"tier": 0, "label": "状态稳定", "hand_shake": 0.0, "delay_s": 0.0, "color": Color(0.45, 0.86, 0.62)}


## 泊松过程强度函数 λ(t) = λ0 * k时段 * k季节 * k天气 * k辖区 (单位：起/小时)
func compute_poisson_lambda_per_hour(district_factor: float = 1.1) -> float:
	var lambda0: float = 0.38 # 垂直切片偏向聚焦火灾（日均 2-3 起节拍）
	var hour: float = fmod(float(state.get("minute_of_day", 360.0)) / 60.0, 24.0)
	var k_time: float = 1.0
	if hour < 6.0:
		k_time = 0.6
	elif hour < 12.0:
		k_time = 0.8
	elif hour < 18.0:
		k_time = 1.0
	else:
		k_time = 1.3

	var season: String = str(state.get("season", "winter"))
	var k_season: float = 1.0
	match season:
		"spring": k_season = 1.1
		"summer": k_season = 1.0
		"autumn": k_season = 1.2
		"winter": k_season = 1.4

	var weather: String = str(state.get("weather", "dry_windy"))
	var k_weather: float = 1.0
	match weather:
		"dry_windy": k_weather = 1.6
		"rain_snow": k_weather = 0.8
		"storm": k_weather = 1.2
		_: k_weather = 1.0

	return lambda0 * k_time * k_season * k_weather * district_factor


## 推进日常时间（delta_game_min 为游戏内分钟数），返回是否触发随机警铃事件
func advance_daily_minutes(delta_game_min: float, allow_alarm: bool = true) -> Dictionary:
	var prev_min: float = float(state["minute_of_day"])
	var next_min: float = prev_min + delta_game_min
	var block := get_current_schedule_block()
	var bid: String = str(block["id"])

	# 根据当前作息段自动结算体力、属性与压力
	var hrs: float = delta_game_min / 60.0
	var cap: float = float(state["stamina_cap"])
	match bid:
		"morning_drill", "pt_training":
			state["stamina"] = maxf(10.0, float(state["stamina"]) - 18.0 * hrs)
			state["physical"]["endurance"] = minf(100.0, float(state["physical"]["endurance"]) + 2.4 * hrs)
			state["physical"]["strength"] = minf(100.0, float(state["physical"]["strength"]) + 2.0 * hrs)
		"breakfast", "lunch_rest", "dinner":
			state["stamina"] = minf(cap, float(state["stamina"]) + 26.0 * hrs)
			state["stress"] = maxf(0.0, float(state["stress"]) - 4.0 * hrs)
		"lights_out":
			var recover_mult: float = 0.65 if float(state["stress"]) >= 60.0 else 1.0
			state["stamina"] = minf(cap, float(state["stamina"]) + 22.0 * hrs * recover_mult)
			state["stress"] = maxf(0.0, float(state["stress"]) - 6.0 * hrs)
		"handover", "garage_day":
			state["equipment_wear"] = maxf(0.0, float(state["equipment_wear"]) - 0.12 * hrs)
			state["readiness_score"] = minf(100.0, float(state["readiness_score"]) + 2.5 * hrs)
		"theory_study":
			state["knowledge"]["combustion"] = minf(100.0, float(state["knowledge"]["combustion"]) + 3.0 * hrs)
		"free_time":
			state["stress"] = maxf(0.0, float(state["stress"]) - 9.0 * hrs)
			state["stamina"] = minf(cap, float(state["stamina"]) + 8.0 * hrs)

	# 跨过午夜 / 新一天 06:00 刷新睡眠剥夺结算
	if next_min >= 1800.0: # 次日 06:00
		next_min -= 1440.0
		state["day"] = int(state["day"]) + 1
		state["alarms_today"] = 0
		var n_int: int = int(state["night_interruptions"])
		state["stamina_cap"] = maxf(68.0, 100.0 - float(n_int) * 8.0)
		state["sleep_deprived"] = n_int >= 3
		state["night_interruptions"] = 0
		state["stamina"] = minf(float(state["stamina"]), float(state["stamina_cap"]))

	state["minute_of_day"] = next_min

	# 泊松随机警铃判定：P(alarm) = 1 - exp(-λ * dt_hours)
	if allow_alarm and delta_game_min > 0.0:
		var lam: float = compute_poisson_lambda_per_hour()
		var p_alarm: float = 1.0 - exp(-lam * hrs)
		if rng.randf() < p_alarm:
			return trigger_alarm_payload()
	return {}


## 主动或随机触发一次出警警铃（包含 30% 派单偏差与夜间中断惩罚）
func trigger_alarm_payload(force_mission_type: String = "") -> Dictionary:
	var hour: float = fmod(float(state["minute_of_day"]) / 60.0, 24.0)
	var is_night: bool = hour >= 22.0 or hour < 6.0
	if is_night:
		state["night_interruptions"] = int(state["night_interruptions"]) + 1
		if int(state["night_interruptions"]) >= 3:
			state["sleep_deprived"] = true
	state["alarms_today"] = int(state["alarms_today"]) + 1

	var m_type: String = force_mission_type
	if m_type.is_empty():
		var idx: int = int(state.get("next_scripted_mission_idx", 0))
		m_type = "brushfire" if (idx % 2 == 0) else "residential_house"
		state["next_scripted_mission_idx"] = idx + 1

	var dispatch_biased: bool = rng.randf() < 0.30
	if m_type == "brushfire":
		return {
			"mission_id": "brushfire",
			"tier_label": "二级警情 · 小型露天火灾",
			"title": "城乡结合部 · 北环路旁草木火",
			"dispatch_text": "119 派单：北环路绿化带杂草起火，疑似大风向东侧临建棚蔓延。" + ("（报警人称现场有消火栓——到场需核实）" if dispatch_biased else "（周边无市政消火栓，依赖 5+1 主战车水罐）"),
			"dispatch_biased": dispatch_biased,
			"vehicle_id": "foam_5_1",
			"pre_warning_s": 3.0,
			"turnout_limit_s": 30.0,
			"cause_cg_id": "cg_brushfire_cigarette",
			"is_night": is_night,
		}
	return {
		"mission_id": "residential_house",
		"tier_label": "三级警情 · 居民住宅火灾",
		"title": "老城区平房 · 东巷 14 号住宅起火",
		"dispatch_text": "119 派单：东巷 14 号民房冒黑烟，报警人称疑似卧室内有老人和儿童被困。" + ("（报警人误报起火在厨房）" if dispatch_biased else "（冬季高发：疑似小太阳烤燃衣物）"),
		"dispatch_biased": dispatch_biased,
		"vehicle_id": "foam_5_1",
		"pre_warning_s": 3.0,
		"turnout_limit_s": 30.0,
		"cause_cg_id": "cg_house_heater",
		"is_night": is_night,
	}


## 执行训练场「一人两盘水带连接操」成绩落盘与记录板更新
func record_hose_drill_result(elapsed_s: float, passed: bool, kinks: int, slip_fault: bool) -> Dictionary:
	state["stamina"] = maxf(5.0, float(state["stamina"]) - 12.0)
	state["equipment_wear"] = minf(1.0, float(state["equipment_wear"]) + 0.03)
	var skill_gain: float = 0.0
	var grade: String = "不合格"
	if passed and not slip_fault:
		if elapsed_s <= 19.0 and kinks == 0:
			grade = "优秀（≤19s）"
			skill_gain = 6.5
		elif elapsed_s <= 25.0:
			grade = "及格（≤25s）"
			skill_gain = 4.0
		else:
			grade = "超时（>25s）"
			skill_gain = 2.0
	else:
		grade = "接口松脱判负" if slip_fault else "操法未完成"
		skill_gain = 1.5

	state["skills"]["hose"] = minf(100.0, float(state["skills"]["hose"]) + skill_gain)
	var beat_personal: bool = false
	var beat_station: bool = false
	if passed and not slip_fault and elapsed_s < float(state["record_board"]["two_hose_best_s"]):
		state["record_board"]["two_hose_best_s"] = snappedf(elapsed_s, 0.1)
		beat_personal = true
	if passed and not slip_fault and elapsed_s < float(state["record_board"]["two_hose_station_record_s"]):
		state["record_board"]["two_hose_station_record_s"] = snappedf(elapsed_s, 0.1)
		state["record_board"]["two_hose_holder"] = str(state["player_name"])
		beat_station = true
		state["npcs"]["wang_squad"]["trust"] = mini(100, int(state["npcs"]["wang_squad"]["trust"]) + 6)
	save_state()
	return {
		"grade": grade,
		"skill_gain": skill_gain,
		"new_hose_skill": float(state["skills"]["hose"]),
		"mastery": get_mastery_label("hose"),
		"beat_personal": beat_personal,
		"beat_station": beat_station,
	}


## 记录六条不可逆代价之一并即时落盘（不可读档撤销）
func apply_irreversible_cost(category: String, summary: String, severity: float = 1.0) -> void:
	state["irreversible_scars"].append({
		"day": int(state["day"]),
		"clock": format_clock(),
		"category": category, # body | psych | equip | reputation | teammate | time
		"summary": summary,
	})
	match category:
		"body":
			state["stamina_cap"] = maxf(65.0, float(state["stamina_cap"]) - 4.0 * severity)
		"psych":
			state["stress"] = minf(100.0, float(state["stress"]) + 16.0 * severity)
		"equip":
			state["equipment_wear"] = minf(1.0, float(state["equipment_wear"]) + 0.18 * severity)
			state["readiness_score"] = maxf(20.0, float(state["readiness_score"]) - 8.0 * severity)
		"reputation":
			state["reputation"] = maxf(0.0, float(state["reputation"]) - 10.0 * severity)
		"teammate":
			state["npcs"]["wang_squad"]["trust"] = maxi(0, int(state["npcs"]["wang_squad"]["trust"]) - int(round(10.0 * severity)))
	save_state()


## 战评档案结算（严格落盘，不可回滚）
func commit_aar_report(report: Dictionary) -> void:
	var stamina_cost: float = float(report.get("stamina_cost", 24.0))
	var stress_delta: float = float(report.get("stress_delta", 8.0))
	var delayed_turnout: bool = bool(report.get("turnout_delayed", false))
	var hose_burst: bool = bool(report.get("hose_burst", false))
	var scba_alarm: bool = bool(report.get("scba_alarm", false))
	var casualties: int = int(report.get("casualties", 0))

	state["stamina"] = maxf(5.0, float(state["stamina"]) - stamina_cost)
	state["stress"] = clampf(float(state["stress"]) + stress_delta, 0.0, 100.0)
	state["skills"]["hose"] = minf(100.0, float(state["skills"]["hose"]) + float(report.get("hose_xp", 4.0)))
	state["skills"]["nozzle"] = minf(100.0, float(state["skills"]["nozzle"]) + float(report.get("nozzle_xp", 4.0)))

	if delayed_turnout:
		apply_irreversible_cost("reputation", "着装登车超过 30 秒硬指标，记入延误通报", 0.8)
	if hose_burst:
		apply_irreversible_cost("equip", "水带打折超压爆带，战备评级下调", 1.0)
	if scba_alarm:
		apply_irreversible_cost("body", "空呼余气低于 5.5 MPa 延迟撤离，出现吸入性疲劳", 0.6)
	if casualties > 0:
		apply_irreversible_cost("psych", "火场未能救出全部被困人员（伤亡 %d），产生急性应激留痕" % casualties, 1.4)

	var entry: Dictionary = report.duplicate(true)
	entry["day"] = int(state["day"])
	entry["clock"] = format_clock()
	state["aar_archive"].append(entry)
	save_state()
