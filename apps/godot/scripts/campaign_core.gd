class_name CounterburnCampaign
extends RefCounted

## Persistent Campaign, Fictional Rank Authority, Multi-Vehicle Dispatch & Permanent Memorial Wall
## Mirrors @counterburn/sim-core/campaign/campaign.ts cleanly for Godot 4!

const SAVE_PATH := "user://counterburn_demo_save.json"

const RANKS := [
	{"level": 1, "title": "一级现场指挥员", "insignia": "★", "max_vehicles": 1, "max_crew": 4, "req": "初始执勤衔级"},
	{"level": 2, "title": "二级特勤指挥员", "insignia": "★★", "max_vehicles": 2, "max_crew": 6, "req": "任意关卡胜利 1 次解锁"},
	{"level": 3, "title": "三级总队指挥员", "insignia": "★★★", "max_vehicles": 3, "max_crew": 8, "req": "累计胜利 2 次且零牺牲解锁"},
]

const VEHICLES := [
	{
		"id": "water_tender",
		"name": "1号 水罐主战车",
		"req_rank": 1,
		"crew_slots": 4,
		"summary": "必派主力：提供 4 名作战员与标准主战供水",
		"limitation": "无专用排烟风机与液压重破拆",
	},
	{
		"id": "smoke_vent_truck",
		"name": "2号 排烟消防车",
		"req_rank": 2,
		"crew_slots": 2,
		"summary": "增派 2 人 · 排烟效能 +35%，开窗/天窗耗时 -30%",
		"limitation": "载水量低，需依赖水罐主战车",
	},
	{
		"id": "rescue_truck",
		"name": "3号 抢险救援车",
		"req_rank": 2,
		"crew_slots": 2,
		"summary": "增派 2 人 · 全场防盗门液压破拆耗时 -25%",
		"limitation": "无主战供水能力",
	},
	{
		"id": "aerial_ladder",
		"name": "4号 举高消防车",
		"req_rank": 3,
		"crew_slots": 2,
		"summary": "增派 2 人 · 外窗破拆耗时 -35%，高层外围强掩护",
		"limitation": "需三级衔级解锁",
	},
]

var state: Dictionary = {}


func _init() -> void:
	load_or_create()


func create_initial_state() -> Dictionary:
	return {
		"rank_level": 1,
		"roster": [
			{"id": "ff_1", "name": "陈锋", "role": "班长 / 水枪手", "exp": 1.0, "scba": 300.0, "fatigue": 8, "status": "ready", "note": "「进门前先摸门把温度，把兄弟们全须全尾带回来。」", "rookie": false},
			{"id": "ff_2", "name": "周明", "role": "副手 / 搜救", "exp": 0.95, "scba": 300.0, "fatigue": 12, "status": "ready", "note": "「小孩着火时最容易躲进衣柜和床底，搜房绝不能漏死角。」", "rookie": false},
			{"id": "ff_3", "name": "林凯", "role": "破拆 / 供水", "exp": 0.90, "scba": 300.0, "fatigue": 10, "status": "ready", "note": "「液压剪刚点检完，老式防盗门双人上能省四分之一时间。」", "rookie": false},
			{"id": "ff_4", "name": "赵阳", "role": "新兵 / 侦察", "exp": 0.82, "scba": 300.0, "fatigue": 5, "status": "ready", "note": "「第一次值夜班，热成像仪电量满格，随时待命！」", "rookie": false},
			{"id": "ff_5", "name": "沈涛", "role": "二车水枪手", "exp": 0.90, "scba": 300.0, "fatigue": 14, "status": "ready", "note": "「排烟车一到，六层老楼楼梯间的烟囱热就能压下去。」", "rookie": false},
			{"id": "ff_6", "name": "许宁", "role": "二车安全员", "exp": 0.88, "scba": 300.0, "fatigue": 9, "status": "ready", "note": "「我会盯死每个人的空呼表和楼板裂缝，红线绝不松口。」", "rookie": false},
		],
		"memorial_wall": [],
		"history": [],
	}


func load_or_create() -> void:
	if FileAccess.file_exists(SAVE_PATH):
		var f := FileAccess.open(SAVE_PATH, FileAccess.READ)
		if f != null:
			var parsed = JSON.parse_string(f.get_as_text())
			f.close()
			if typeof(parsed) == TYPE_DICTIONARY and parsed.has("roster"):
				state = parsed
				return
	state = create_initial_state()


func save_state() -> void:
	var f := FileAccess.open(SAVE_PATH, FileAccess.WRITE)
	if f != null:
		f.store_string(JSON.stringify(state, "\t"))
		f.close()


func reset_campaign() -> void:
	state = create_initial_state()
	save_state()


func get_rank_spec() -> Dictionary:
	var lv: int = int(state.get("rank_level", 1))
	for r in RANKS:
		if int(r["level"]) == lv:
			return r
	return RANKS[0]


func toggle_rest(crew_id: String) -> void:
	var ready_count := 0
	for m in state["roster"]:
		if m["status"] != "resting":
			ready_count += 1
	for m in state["roster"]:
		if m["id"] == crew_id:
			if m["status"] == "resting":
				m["status"] = "ready"
			elif ready_count > 2:
				m["status"] = "resting"
			break
	save_state()


func prepare_dispatch(selected_vehicles: Array) -> Dictionary:
	var rank := get_rank_spec()
	var max_v: int = int(rank["max_vehicles"])
	var vehicles: Array = ["water_tender"]
	for vid in selected_vehicles:
		if vid != "water_tender" and vehicles.size() < max_v:
			for vspec in VEHICLES:
				if vspec["id"] == vid and int(vspec["req_rank"]) <= int(rank["level"]):
					vehicles.append(vid)
					break

	var crew_slots := 0
	var breach_mult := 1.0
	var vent_mult := 1.0
	var vent_power := 1.0
	for vid in vehicles:
		for vspec in VEHICLES:
			if vspec["id"] == vid:
				crew_slots += int(vspec["crew_slots"])
		if vid == "rescue_truck":
			breach_mult *= 0.75
		elif vid == "smoke_vent_truck":
			vent_mult *= 0.70
			vent_power *= 1.35
		elif vid == "aerial_ladder":
			vent_mult *= 0.65

	var max_crew: int = mini(int(rank["max_crew"]), crew_slots)
	var active_crew: Array = []
	for m in state["roster"]:
		if m["status"] != "resting" and active_crew.size() < max_crew:
			var fat_penalty := 1.0 - (float(m["fatigue"]) / 250.0)
			active_crew.append({
				"id": m["id"],
				"name": m["name"],
				"role": m["role"],
				"experience": maxf(0.65, float(m["exp"]) * fat_penalty),
				"scbaCapacityS": float(m["scba"]) * (0.9 if m["status"] == "light_injury" else 1.0),
			})

	return {
		"vehicles": vehicles,
		"crew": active_crew,
		"modifiers": {
			"breach_mult": breach_mult,
			"vent_mult": vent_mult,
			"vent_power": vent_power,
		},
	}


func settle_mission(level_name: String, outcome: String, report: Dictionary, sim_crew: Dictionary, vehicles: Array) -> Dictionary:
	var old_rank: int = int(state["rank_level"])
	var casualties: Array = []

	for m in state["roster"]:
		var cid: String = m["id"]
		if m["status"] == "resting":
			m["fatigue"] = maxi(0, int(m["fatigue"]) - 35)
			m["status"] = "ready"
			continue
		if sim_crew.has(cid):
			var sc: Dictionary = sim_crew[cid]
			if sc.get("status", "ready") == "down":
				casualties.append(m["name"])
				state["memorial_wall"].append({
					"name": m["name"],
					"role": m["role"],
					"level_name": level_name,
					"cause": "火场内攻牺牲",
				})
				# Replace fallen firefighter with low-experience rookie
				m["name"] = "新兵·%s" % str(randi_range(10, 99))
				m["exp"] = 0.72
				m["fatigue"] = 5
				m["status"] = "ready"
				m["rookie"] = true
				m["note"] = "「接过前辈留下的头盔，我会守住每一条安全红线。」"
			else:
				m["fatigue"] = mini(95, int(m["fatigue"]) + 18)
				if float(sc["scba_s"]) / float(sc["scba_cap"]) < 0.30:
					m["status"] = "light_injury"

	state["history"].append({
		"level_name": level_name,
		"outcome": outcome,
		"rank": str(report["rank"]),
		"score": int(report["total"]),
		"vehicles": vehicles.size(),
		"casualties": casualties.size(),
	})

	# Check Fictional Commander Rank Promotion (Authority expansion only, zero stat bloat!)
	var wins := 0
	for h in state["history"]:
		if h["outcome"] == "victory":
			wins += 1
	if wins >= 2 and state["memorial_wall"].is_empty():
		state["rank_level"] = maxi(int(state["rank_level"]), 3)
	elif wins >= 1:
		state["rank_level"] = maxi(int(state["rank_level"]), 2)

	save_state()
	return {
		"promoted": int(state["rank_level"]) > old_rank,
		"new_rank_title": get_rank_spec()["title"],
		"casualties": casualties,
	}
