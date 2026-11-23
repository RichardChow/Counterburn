class_name CounterburnSim
extends RefCounted

## Deterministic 10 Hz Five-Field Coupled Fire Simulation Engine (Godot 4 Demo v0.1)
## Directly loads shared JSON levels from ../../data/levels/
## Includes: Level 3 & 4 multi-story chimney + StructureField + 0.3x Takeover +
## Vehicle Tactical Modifiers + Abort/Withdraw + What-If Checkpoint Rewind & Smart Tactical Hints!

const SIM_DT: float = 0.1
const AMBIENT_TEMP_C: float = 22.0
const FLASHOVER_TEMP_C: float = 600.0
const SMOKE_DANGER_HEIGHT_M: float = 1.5
const SCBA_AUTO_ABORT_RATIO: float = 0.25
const CHECKPOINT_INTERVAL_S: float = 15.0

var level: Dictionary = {}
var time_s: float = 0.0
var outcome: String = "running" # running | victory | failed
var failure_reason: String = ""

var rooms: Dictionary = {}
var openings: Dictionary = {}
var crew: Dictionary = {}
var victims: Dictionary = {}
var active_commands: Array = []
var radio_queue: Array = []
var delivered_radio: Array = []
var perceived_rooms: Dictionary = {}
var false_report_cleared: bool = false
var active_takeover: Dictionary = {}
var _triggered_takeovers: Dictionary = {}

# Vehicle modifiers from Stage 2 Multi-Vehicle Dispatch
var breach_mult: float = 1.0
var vent_mult: float = 1.0
var vent_power: float = 1.0

# What-If Replay Checkpoints (every 15s)
var checkpoints: Array = [] # Array of {time_s, snap}
var _next_checkpoint_s: float = 0.0

var _cmd_seq: int = 0
var _radio_seq: int = 0
var _all_rescued_time_s: float = -1.0
var _all_extinguished_time_s: float = -1.0


func load_level_from_json(abs_or_res_path: String) -> bool:
	var file := FileAccess.open(abs_or_res_path, FileAccess.READ)
	if file == null:
		push_error("CounterburnSim: Failed to open level JSON at %s" % abs_or_res_path)
		return false
	var parsed = JSON.parse_string(file.get_as_text())
	file.close()
	if typeof(parsed) != TYPE_DICTIONARY:
		return false
	level = parsed
	reset()
	return true


func reset(custom_crew: Array = [], modifiers: Dictionary = {}) -> void:
	time_s = 0.0
	outcome = "running"
	failure_reason = ""
	rooms.clear()
	openings.clear()
	crew.clear()
	victims.clear()
	active_commands.clear()
	radio_queue.clear()
	delivered_radio.clear()
	perceived_rooms.clear()
	false_report_cleared = false
	active_takeover = {}
	_triggered_takeovers.clear()
	checkpoints.clear()
	_next_checkpoint_s = 15.0
	_cmd_seq = 0
	_radio_seq = 0
	_all_rescued_time_s = -1.0
	_all_extinguished_time_s = -1.0

	breach_mult = float(modifiers.get("breach_mult", 1.0))
	vent_mult = float(modifiers.get("vent_mult", 1.0))
	vent_power = float(modifiers.get("vent_power", 1.0))

	var ceiling_h: float = float(level.get("building", {}).get("ceilingHeightM", 2.8))
	var false_id: String = str(level.get("dispatch", {}).get("falseReportRoomId", ""))

	for r in level.get("rooms", []):
		var rid: String = str(r["id"])
		var has_fire: bool = r.has("fireSource") and r["fireSource"] != null
		var fs: Dictionary = r.get("fireSource", {}) if has_fire else {}
		var endurance_s: float = float(r.get("structuralEnduranceS", 0.0))
		rooms[rid] = {
			"id": rid,
			"name": str(r["name"]),
			"section_x": float(r["sectionX"]),
			"section_width": float(r["sectionWidth"]),
			"floor_index": int(r.get("floorIndex", 0)),
			"is_stairwell": bool(r.get("isStairwell", false)),
			"area_m2": float(r["areaM2"]),
			"ceiling_h": ceiling_h,
			"exterior_visible": bool(r.get("exteriorVisible", false)),
			"hrr_kw": float(fs.get("initialHrrKw", 0.0)),
			"max_hrr_kw": float(r["maxHrrKw"]),
			"alpha": float(fs.get("alphaKwPerS2", 0.012)),
			"fire_time_s": float(fs.get("initialFireTimeS", 0.0)),
			"fuel_kg": float(r["initialFuelKg"]),
			"burned_m2": float(fs.get("initialBurnedAreaM2", 0.0)),
			"smoke_temp_c": float(r["initialSmokeTempC"]),
			"smoke_height_m": float(r["initialSmokeHeightM"]),
			"co_ppm": float(r["initialCoPpm"]),
			"standing_water_l": 0.0,
			"water_depth_mm": 0.0,
			"flashover": false,
			"searched": false,
			"overhauled": false,
			"active_nozzle": "",
			"struct_endurance_s": endurance_s,
			"struct_integrity": 1.0,
			"collapse_warning": false,
			"collapsed": false,
		}
		var vis := "exterior_cue" if bool(r.get("exteriorVisible", false)) else "unknown"
		perceived_rooms[rid] = {
			"visibility": vis,
			"suspected_fire": rid == false_id,
			"smoke_temp_c": null,
			"smoke_height_m": null,
			"hrr_kw": null,
		}

	for op in level.get("openings", []):
		var oid: String = str(op["id"])
		openings[oid] = {
			"id": oid,
			"name": str(op["name"]),
			"type": str(op["type"]),
			"from_room": str(op["fromRoomId"]),
			"to_room": str(op["toRoomId"]),
			"area_m2": float(op["areaM2"]),
			"status": str(op["initialState"]),
			"breach_duration_s": float(op["breachDurationS"]),
		}

	var crew_source: Array = custom_crew if not custom_crew.is_empty() else level.get("dispatch", {}).get("availableCrew", [])
	for c in crew_source:
		var cid: String = str(c["id"])
		var cap: float = float(c["scbaCapacityS"])
		crew[cid] = {
			"id": cid,
			"name": str(c["name"]),
			"role": str(c["role"]),
			"experience": float(c["experience"]),
			"location": "exterior",
			"scba_s": cap,
			"scba_cap": cap,
			"heat_stress": 0.0,
			"cmd_id": "",
			"status": "ready",
		}

	for v in level.get("victims", []):
		var vid: String = str(v["id"])
		victims[vid] = {
			"id": vid,
			"name": str(v["name"]),
			"room_id": str(v["roomId"]),
			"fed": float(v["initialFed"]),
			"vuln": float(v["fedVulnerability"]),
			"hidden": bool(v.get("hidden", false)),
			"discovered": false,
			"status": "trapped",
		}

	_enqueue_radio(0.0, "119 指挥中心", str(level.get("dispatch", {}).get("falseReportMessage", "首车到场，请迅速侦察破拆！")), "warning")
	_save_checkpoint()


func _save_checkpoint() -> void:
	checkpoints.append({
		"time_s": int(round(time_s)),
		"snap": {
			"time_s": time_s,
			"rooms": rooms.duplicate(true),
			"openings": openings.duplicate(true),
			"crew": crew.duplicate(true),
			"victims": victims.duplicate(true),
			"active_commands": active_commands.duplicate(true),
			"perceived_rooms": perceived_rooms.duplicate(true),
			"false_report_cleared": false_report_cleared,
			"_triggered_takeovers": _triggered_takeovers.duplicate(true),
			"_all_rescued_time_s": _all_rescued_time_s,
			"_all_extinguished_time_s": _all_extinguished_time_s,
		},
	})
	if checkpoints.size() > 24:
		checkpoints.pop_front()


func branch_from_time(target_time_s: int) -> bool:
	for cp in checkpoints:
		if int(cp["time_s"]) == target_time_s:
			var s: Dictionary = cp["snap"]
			time_s = float(s["time_s"])
			rooms = s["rooms"].duplicate(true)
			openings = s["openings"].duplicate(true)
			crew = s["crew"].duplicate(true)
			victims = s["victims"].duplicate(true)
			active_commands = s["active_commands"].duplicate(true)
			perceived_rooms = s["perceived_rooms"].duplicate(true)
			false_report_cleared = bool(s["false_report_cleared"])
			_triggered_takeovers = s["_triggered_takeovers"].duplicate(true)
			_all_rescued_time_s = float(s["_all_rescued_time_s"])
			_all_extinguished_time_s = float(s["_all_extinguished_time_s"])
			active_takeover = {}
			outcome = "running"
			failure_reason = ""
			_next_checkpoint_s = time_s + CHECKPOINT_INTERVAL_S
			_enqueue_radio(0.2, "复盘分叉", "已回到 T+%02d:%02d「如果当时」节点！试试不同的战术决策！" % [target_time_s / 60, target_time_s % 60], "warning")
			return true
	return false


func get_tactical_hint() -> String:
	if outcome != "running":
		return "任务已结束，可点「战评」查看四维评分或「如果当时」回溯分叉。"
	if not false_report_cleared:
		return "① 建议先派 1 人「外围热成像」破除误报，同时派 2 人「破拆防盗门」打通入口"
	if not is_entry_open():
		return "② 勾选 2 名队员点击「破拆防盗门」，打开内攻通道（双人破拆提速 28%）"
	# Check if major fire still burning
	for r in rooms.values():
		if float(r["hrr_kw"]) > 150.0:
			return "③ 入口已通！点选「%s」派 2 人执行「喷雾控烟冷却」压制轰燃与水渍" % r["name"]
	# Check undiscovered or unrescued victims
	for v in victims.values():
		if v["status"] != "rescued":
			var rname: String = rooms[v["room_id"]]["name"]
			if bool(v["discovered"]):
				return "④ 已发现 %s！点选「%s」派 2 人执行「双人搬运撤离」" % [v["name"], rname]
			return "④ 火势已受控！点选各卧室/户室派 2 人执行「房间完整搜索」排查被困者"
	return "⑤ 全员已救出！对残火房间执行「清理余火」即可完成任务！"


func is_entry_open() -> bool:
	for op in openings.values():
		if op["from_room"] == "exterior" and op["type"] == "door":
			if op["status"] == "open" or op["status"] == "breached":
				return true
	return false


func is_room_locked_behind_door(room_id: String) -> bool:
	for op in openings.values():
		if op["to_room"] == room_id and op["type"] == "interior_door" and op["status"] == "locked":
			return true
	return false


func find_breachable_door(target_room_id: String) -> Dictionary:
	for op in openings.values():
		if op["from_room"] == "exterior" and op["type"] == "door" and op["status"] == "locked":
			return op
	for op in openings.values():
		if (op["to_room"] == target_room_id or op["from_room"] == target_room_id) and op["status"] == "locked":
			return op
	for op in openings.values():
		if op["status"] == "locked":
			return op
	return {}


func find_ventable_opening(target_room_id: String) -> Dictionary:
	for op in openings.values():
		if (op["to_room"] == target_room_id or op["from_room"] == target_room_id) and (op["type"] == "window" or op["type"] == "roof_vent") and op["status"] == "closed":
			return op
	for op in openings.values():
		if op["type"] == "roof_vent" and op["status"] == "closed":
			return op
	for op in openings.values():
		if op["type"] == "window" and op["status"] == "closed":
			return op
	return {}


func abort_command(cmd_id: String) -> void:
	for i in range(active_commands.size()):
		if active_commands[i]["id"] == cmd_id:
			var cmd: Dictionary = active_commands[i]
			for cid in cmd["crew_ids"]:
				if crew.has(cid):
					crew[cid]["cmd_id"] = ""
					# Aborting interior command costs withdrawal SCBA!
					if crew[cid]["location"] != "exterior":
						crew[cid]["scba_s"] = maxf(0.0, float(crew[cid]["scba_s"]) - 14.0)
						crew[cid]["location"] = "exterior"
			_enqueue_radio(0.6, "现场指挥员", "已中止「%s」，队员消耗 14s 空呼安全撤回。" % cmd["label"], "warning")
			active_commands.remove_at(i)
			return


func withdraw_and_finish() -> void:
	if outcome != "running":
		return
	for v in victims.values():
		if v["status"] != "rescued":
			outcome = "failed"
			failure_reason = "提前收队撤离，但室内仍有被困人员 %s 未救出！" % v["name"]
			return
	for r in rooms.values():
		if float(r["hrr_kw"]) > 30.0:
			outcome = "failed"
			failure_reason = "提前收队撤离，但 %s 明火尚未扑灭！" % r["name"]
			return
	outcome = "victory"


func issue_command(cmd_type: String, target_room_id: String, crew_ids: Array) -> Dictionary:
	if outcome != "running":
		return {"ok": false, "error": "任务已结束"}
	if crew_ids.is_empty():
		return {"ok": false, "error": "请先勾选执行队员"}

	for cid in crew_ids:
		if not crew.has(cid):
			return {"ok": false, "error": "无效队员"}
		if crew[cid]["cmd_id"] != "":
			return {"ok": false, "error": "%s 正在执行任务中" % crew[cid]["name"]}

	var interior_types := ["attack_fog", "attack_direct", "search_room", "overhaul", "rescue_carry", "rescue_drag"]
	if interior_types.has(cmd_type):
		if crew_ids.size() < 2:
			return {"ok": false, "error": "安全红线：严禁单人内攻！内攻指令必须至少指派 2 名队员。"}
		if not is_entry_open():
			return {"ok": false, "error": "建筑入口防盗门尚未破拆，请先执行「破拆防盗门」。"}
		if is_room_locked_behind_door(target_room_id):
			return {"ok": false, "error": "%s 防盗门反锁，需先破拆该户防盗门！" % rooms[target_room_id]["name"]}

	var dur: float = 20.0
	var label: String = cmd_type
	var target_opening_id: String = ""

	match cmd_type:
		"recon_thermal":
			dur = 12.0
			label = "外围热成像侦察"
		"recon_informant":
			dur = 18.0
			label = "询问现场知情人"
		"breach_opening":
			var door := find_breachable_door(target_room_id)
			if door.is_empty():
				return {"ok": false, "error": "当前无锁闭防盗门需破拆"}
			if door["from_room"] != "exterior" and crew_ids.size() < 2:
				return {"ok": false, "error": "内攻破拆户门必须 ≥2 人编组！"}
			target_opening_id = door["id"]
			dur = float(door["breach_duration_s"]) * (0.72 if crew_ids.size() >= 2 else 1.0) * breach_mult
			label = "破拆：%s" % door["name"]
		"vent_window":
			var vent := find_ventable_opening(target_room_id)
			if vent.is_empty():
				return {"ok": false, "error": "外窗/排烟天窗均已开启"}
			target_opening_id = vent["id"]
			dur = float(vent["breach_duration_s"]) * vent_mult
			label = ("开启：" if vent["type"] == "roof_vent" else "破窗：") + str(vent["name"])
		"attack_fog":
			dur = 40.0
			label = "喷雾控烟冷却 (%s)" % rooms[target_room_id]["name"]
		"attack_direct":
			dur = 40.0
			label = "直流强攻灭火 (%s)" % rooms[target_room_id]["name"]
		"search_room":
			dur = 32.0
			label = "房间完整搜索 (%s)" % rooms[target_room_id]["name"]
		"rescue_carry":
			dur = 42.0
			label = "双人搬运撤离 (%s)" % rooms[target_room_id]["name"]
		"overhaul":
			dur = 28.0
			label = "清理余火 (%s)" % rooms[target_room_id]["name"]
		"swap_scba":
			dur = 24.0
			label = "室外更换空呼气瓶"

	_cmd_seq += 1
	var cmd_id := "cmd_%d" % _cmd_seq
	var cmd := {
		"id": cmd_id,
		"type": cmd_type,
		"label": label,
		"target_room": target_room_id,
		"target_opening": target_opening_id,
		"crew_ids": crew_ids.duplicate(),
		"elapsed_s": 0.0,
		"duration_s": maxf(4.0, dur),
	}
	active_commands.append(cmd)

	for cid in crew_ids:
		crew[cid]["cmd_id"] = cmd_id
		if interior_types.has(cmd_type):
			crew[cid]["location"] = target_room_id
			perceived_rooms[target_room_id]["visibility"] = "live"
		elif cmd_type == "swap_scba":
			crew[cid]["location"] = "exterior"

	_enqueue_radio(1.2, crew[crew_ids[0]]["name"], "收到！开始执行「%s」！" % label, "info")
	return {"ok": true, "cmd_id": cmd_id}


func resolve_takeover(option_id: String) -> void:
	if active_takeover.is_empty():
		return
	var rid: String = str(active_takeover.get("room_id", ""))
	if option_id == "withdraw_now":
		for c in crew.values():
			if c["location"] == rid:
				c["location"] = "exterior"
				c["cmd_id"] = ""
		_enqueue_radio(0.4, "现场指挥员", "紧急指令：%s 全体队员立刻撤出避险！" % rooms.get(rid, {}).get("name", ""), "critical")
	elif option_id == "fog_pulse":
		if rooms.has(rid):
			rooms[rid]["smoke_temp_c"] = maxf(180.0, float(rooms[rid]["smoke_temp_c"]) - 145.0)
			rooms[rid]["standing_water_l"] += 22.0
		_enqueue_radio(0.4, "水枪班", "脉冲点射降温完成！顶部烟温骤降，暂时压住轰燃！", "warning")
	active_takeover = {}


func step() -> void:
	if outcome != "running":
		return
	time_s += SIM_DT

	if time_s >= _next_checkpoint_s:
		_save_checkpoint()
		_next_checkpoint_s += CHECKPOINT_INTERVAL_S

	for r in rooms.values():
		r["active_nozzle"] = ""

	var completed: Array = []
	for cmd in active_commands:
		cmd["elapsed_s"] += SIM_DT
		var r_id: String = cmd["target_room"]
		if cmd["type"] == "attack_fog" and rooms.has(r_id):
			rooms[r_id]["active_nozzle"] = "fog"
			rooms[r_id]["standing_water_l"] += 3.2 * SIM_DT
			rooms[r_id]["smoke_temp_c"] = max(AMBIENT_TEMP_C + 10.0, float(rooms[r_id]["smoke_temp_c"]) - 15.0 * SIM_DT)
			rooms[r_id]["hrr_kw"] = max(0.0, float(rooms[r_id]["hrr_kw"]) - 58.0 * SIM_DT)
		elif cmd["type"] == "attack_direct" and rooms.has(r_id):
			rooms[r_id]["active_nozzle"] = "direct"
			rooms[r_id]["standing_water_l"] += 6.5 * SIM_DT
			rooms[r_id]["smoke_temp_c"] = max(AMBIENT_TEMP_C + 15.0, float(rooms[r_id]["smoke_temp_c"]) - 8.5 * SIM_DT)
			rooms[r_id]["hrr_kw"] = max(0.0, float(rooms[r_id]["hrr_kw"]) - 130.0 * SIM_DT)

		if cmd["elapsed_s"] >= cmd["duration_s"]:
			completed.append(cmd)

	for cmd in completed:
		_complete_command(cmd)
		active_commands.erase(cmd)

	var total_burned: float = 0.0
	var collapse_enabled: bool = bool(level.get("building", {}).get("collapseEnabled", false))

	for r in rooms.values():
		if float(r["hrr_kw"]) > 12.0 and float(r["fuel_kg"]) > 0.2:
			r["fire_time_s"] += SIM_DT
			var growth: float = float(r["alpha"]) * 2.0 * float(r["fire_time_s"]) * 0.22 * SIM_DT
			if r["active_nozzle"] == "":
				r["hrr_kw"] = min(float(r["max_hrr_kw"]), float(r["hrr_kw"]) + growth)
			var burn_rate: float = (float(r["hrr_kw"]) / 20000.0) * SIM_DT
			r["fuel_kg"] = max(0.0, float(r["fuel_kg"]) - burn_rate)
			r["burned_m2"] = min(float(r["area_m2"]), float(r["burned_m2"]) + (float(r["hrr_kw"]) / 36000.0) * SIM_DT)

		var target_temp: float = AMBIENT_TEMP_C + float(r["hrr_kw"]) * 0.24
		if r["active_nozzle"] == "":
			r["smoke_temp_c"] = lerpf(float(r["smoke_temp_c"]), target_temp, 0.008)
		r["flashover"] = float(r["smoke_temp_c"]) >= FLASHOVER_TEMP_C

		if float(r["smoke_temp_c"]) >= 540.0 and not _triggered_takeovers.has("fo_" + r["id"]):
			for c in crew.values():
				if c["location"] == r["id"]:
					_triggered_takeovers["fo_" + r["id"]] = true
					active_takeover = {
						"id": "fo_" + r["id"],
						"kind": "flashover_imminent",
						"room_id": r["id"],
						"title": "⚠ 0.3x 紧急接管 · %s 即将轰燃（%d℃）！" % [r["name"], int(r["smoke_temp_c"])],
						"desc": "顶部烟层已泛起暗红滚燃，内攻队员正暴露在极度危险中！立即下达不可撤回决策：",
						"options": [
							{"id": "fog_pulse", "label": "脉冲喷雾压制顶层烟温（-145℃ / +22L 积水）"},
							{"id": "withdraw_now", "label": "全体内攻班组紧急撤出避险（零伤亡保底）"},
						],
					}
					break

		if collapse_enabled and float(r["struct_endurance_s"]) > 0.0 and not bool(r["collapsed"]):
			if float(r["smoke_temp_c"]) >= 280.0:
				var dmg_rate: float = (float(r["smoke_temp_c"]) - 240.0) / 360.0
				r["struct_integrity"] = maxf(0.0, float(r["struct_integrity"]) - (dmg_rate / float(r["struct_endurance_s"])) * SIM_DT)
				if float(r["struct_integrity"]) <= 0.35 and not bool(r["collapse_warning"]):
					r["collapse_warning"] = true
					_enqueue_radio(0.5, "安全观察员", "⚠ 紧急预警：%s 预制楼板出现剧烈裂缝，30–60 秒内有局部坍塌风险！" % r["name"], "critical")
					if not _triggered_takeovers.has("st_" + r["id"]):
						_triggered_takeovers["st_" + r["id"]] = true
						active_takeover = {
							"id": "st_" + r["id"],
							"kind": "structural_warning",
							"room_id": r["id"],
							"title": "⚠ 0.3x 结构坍塌预警 · %s 预制板剧烈异响！" % r["name"],
							"desc": "高温炙烤导致预制楼板承载力急剧下降，立即决定是否撤出该区域内攻人员：",
							"options": [
								{"id": "withdraw_now", "label": "立即撤出该层全部内攻人员（推荐保命）"},
								{"id": "fog_pulse", "label": "强行点射降温继续作业（承担坍塌伤亡风险）"},
							],
						}
				if float(r["struct_integrity"]) <= 0.0:
					r["collapsed"] = true
					for c in crew.values():
						if c["location"] == r["id"]:
							c["status"] = "down"
							c["cmd_id"] = ""
					_enqueue_radio(0.2, "安全观察员", "✖ %s 发生局部楼板坍塌！" % r["name"], "critical")

		var descent: float = (float(r["hrr_kw"]) / 48000.0) * SIM_DT
		if r["active_nozzle"] == "fog":
			r["smoke_height_m"] = min(float(r["ceiling_h"]) - 0.15, float(r["smoke_height_m"]) + 0.038 * SIM_DT)
		else:
			r["smoke_height_m"] = max(0.35, float(r["smoke_height_m"]) - descent)

		r["water_depth_mm"] = float(r["standing_water_l"]) / max(1.0, float(r["area_m2"]))
		total_burned += float(r["burned_m2"])

	var roof_vent_open := false
	for op in openings.values():
		if op["type"] == "roof_vent" and (op["status"] == "open" or op["status"] == "breached"):
			roof_vent_open = true

	for op in openings.values():
		if op["status"] == "open" or op["status"] == "ajar" or op["status"] == "breached":
			var a_id: String = op["from_room"]
			var b_id: String = op["to_room"]
			if a_id == "exterior" and rooms.has(b_id):
				var cool_boost: float = (0.048 if op["type"] == "roof_vent" else 0.024) * vent_power
				rooms[b_id]["smoke_height_m"] = min(float(rooms[b_id]["ceiling_h"]) - 0.15, float(rooms[b_id]["smoke_height_m"]) + cool_boost * SIM_DT)
				if op["type"] == "roof_vent":
					rooms[b_id]["smoke_temp_c"] = maxf(45.0, float(rooms[b_id]["smoke_temp_c"]) - 9.5 * vent_power * SIM_DT)
			elif rooms.has(a_id) and rooms.has(b_id):
				if op["type"] == "stairwell":
					var up_rate: float = 0.015 if roof_vent_open else 0.045
					if float(rooms[a_id]["smoke_temp_c"]) > float(rooms[b_id]["smoke_temp_c"]):
						rooms[b_id]["smoke_temp_c"] = lerpf(float(rooms[b_id]["smoke_temp_c"]), float(rooms[a_id]["smoke_temp_c"]) * 0.94, up_rate)
						rooms[b_id]["smoke_height_m"] = maxf(0.45, float(rooms[b_id]["smoke_height_m"]) - (0.008 if not roof_vent_open else 0.0) * SIM_DT)
				else:
					var factor: float = 0.014 if op["status"] == "open" else 0.006
					var avg_t: float = (float(rooms[a_id]["smoke_temp_c"]) + float(rooms[b_id]["smoke_temp_c"])) * 0.5
					rooms[a_id]["smoke_temp_c"] = lerpf(float(rooms[a_id]["smoke_temp_c"]), avg_t, factor)
					rooms[b_id]["smoke_temp_c"] = lerpf(float(rooms[b_id]["smoke_temp_c"]), avg_t, factor)

	for c in crew.values():
		if c["status"] == "down":
			continue
		if c["location"] != "exterior":
			c["scba_s"] = max(0.0, float(c["scba_s"]) - SIM_DT * 1.15)
			var rm: Dictionary = rooms[c["location"]]
			perceived_rooms[c["location"]]["visibility"] = "live"
			perceived_rooms[c["location"]]["smoke_temp_c"] = rm["smoke_temp_c"]
			perceived_rooms[c["location"]]["smoke_height_m"] = rm["smoke_height_m"]
			perceived_rooms[c["location"]]["hrr_kw"] = rm["hrr_kw"]
			if float(c["scba_s"]) / float(c["scba_cap"]) <= SCBA_AUTO_ABORT_RATIO:
				c["location"] = "exterior"
				c["cmd_id"] = ""
				_enqueue_radio(0.5, c["name"], "空呼报警 ≤25%！触发安全红线自动撤出室外！", "critical")

	for v in victims.values():
		if v["status"] == "rescued" or v["status"] == "dead":
			continue
		var rm: Dictionary = rooms[v["room_id"]]
		var hazard: float = max(0.0, (float(rm["smoke_temp_c"]) - 65.0) / 85000.0) * float(v["vuln"])
		if float(rm["smoke_height_m"]) < SMOKE_DANGER_HEIGHT_M:
			hazard *= 1.8
		v["fed"] = min(1.0, float(v["fed"]) + hazard * SIM_DT)
		if float(v["fed"]) >= 0.75:
			v["status"] = "critical"
		if float(v["fed"]) >= 1.0:
			v["status"] = "dead"
			outcome = "failed"
			failure_reason = "%s 吸入过量有毒高温烟气遇难" % v["name"]

	for msg in radio_queue:
		if not msg["delivered"] and time_s >= float(msg["deliver_at"]):
			msg["delivered"] = true
			delivered_radio.append(msg)

	var total_area: float = float(level.get("building", {}).get("totalAreaM2", 67.5))
	if total_burned / total_area >= 0.40:
		outcome = "failed"
		failure_reason = "建筑过火面积达到 40%，火势失控！"
		return

	var all_rescued := true
	for v in victims.values():
		if v["status"] != "rescued":
			all_rescued = false
	if all_rescued and _all_rescued_time_s < 0.0:
		_all_rescued_time_s = time_s

	var any_fire := false
	for r in rooms.values():
		if float(r["hrr_kw"]) > 20.0:
			any_fire = true
	if not any_fire and _all_extinguished_time_s < 0.0:
		_all_extinguished_time_s = time_s

	if all_rescued and not any_fire:
		outcome = "victory"


func get_score_report() -> Dictionary:
	var bm: Dictionary = level.get("benchmarks", {})
	var rescue_par: float = float(bm.get("rescueParTimeS", 270.0))
	var ext_par: float = float(bm.get("extinguishParTimeS", 420.0))
	var water_lim: float = float(bm.get("waterRunoffLimitL", 120.0))
	var burn_lim: float = float(bm.get("burnedAreaLimitM2", 18.0))

	var total_water := 0.0
	var total_burned := 0.0
	for r in rooms.values():
		total_water += float(r["standing_water_l"])
		total_burned += float(r["burned_m2"])

	var r_time: float = _all_rescued_time_s if _all_rescued_time_s >= 0.0 else time_s + 120.0
	var e_time: float = _all_extinguished_time_s if _all_extinguished_time_s >= 0.0 else time_s + 120.0

	var s_rescue := int(clampf(100.0 - maxf(0.0, (r_time - rescue_par) * 0.35), 20.0, 100.0))
	var s_ext := int(clampf(100.0 - maxf(0.0, (e_time - ext_par) * 0.28), 20.0, 100.0))
	var s_water := int(clampf(100.0 - maxf(0.0, (total_water - water_lim) * 0.45), 15.0, 100.0))
	var s_loss := int(clampf(100.0 - maxf(0.0, (total_burned - burn_lim) * 3.2), 15.0, 100.0))

	var total := int(round(s_rescue * 0.35 + s_ext * 0.25 + s_water * 0.20 + s_loss * 0.20))
	var rank := "FAIL"
	if outcome == "victory":
		rank = "S" if total >= 90 else ("A" if total >= 80 else ("B" if total >= 68 else "C"))

	return {
		"total": total,
		"rank": rank,
		"rescue": s_rescue,
		"extinguish": s_ext,
		"water": s_water,
		"loss": s_loss,
		"total_water_l": total_water,
		"total_burned_m2": total_burned,
	}


func _complete_command(cmd: Dictionary) -> void:
	var ctype: String = cmd["type"]
	var r_id: String = cmd["target_room"]
	var lead_name: String = crew[cmd["crew_ids"][0]]["name"]

	for cid in cmd["crew_ids"]:
		crew[cid]["cmd_id"] = ""

	match ctype:
		"recon_thermal":
			false_report_cleared = true
			for rid in perceived_rooms.keys():
				perceived_rooms[rid]["suspected_fire"] = false
				if float(rooms[rid]["hrr_kw"]) > 50.0 or bool(rooms[rid]["exterior_visible"]):
					perceived_rooms[rid]["visibility"] = "thermal"
					perceived_rooms[rid]["smoke_temp_c"] = rooms[rid]["smoke_temp_c"]
					perceived_rooms[rid]["smoke_height_m"] = rooms[rid]["smoke_height_m"]
					perceived_rooms[rid]["hrr_kw"] = rooms[rid]["hrr_kw"]
			_enqueue_radio(1.8, lead_name, "热成像核实完毕！已破除误报，真正高温火源已锁定标记！", "warning")
		"recon_informant":
			var info_msg: String = str(level.get("dispatch", {}).get("informantMessage", "知情人核实：室内共有多名被困人员，务必完整搜索衣柜与床底！"))
			_enqueue_radio(2.0, lead_name, info_msg, "warning")
		"breach_opening":
			var oid: String = cmd["target_opening"]
			if openings.has(oid):
				openings[oid]["status"] = "breached"
				_enqueue_radio(1.5, lead_name, "%s 已强行破开！通道打通！" % openings[oid]["name"], "info")
		"vent_window":
			var oid: String = cmd["target_opening"]
			if openings.has(oid):
				openings[oid]["status"] = "breached"
				_enqueue_radio(1.5, lead_name, "%s 已开启排烟！烟层开始抬升！" % openings[oid]["name"], "info")
		"search_room":
			rooms[r_id]["searched"] = true
			var found_names: Array = []
			for v in victims.values():
				if v["room_id"] == r_id and v["status"] != "rescued":
					v["discovered"] = true
					found_names.append(v["name"])
			if found_names.size() > 0:
				_enqueue_radio(2.0, lead_name, "报告！在%s发现被困人员：%s！请求立即搬运撤离！" % [rooms[r_id]["name"], "、".join(found_names)], "warning")
			else:
				_enqueue_radio(1.8, lead_name, "%s 完整搜索完毕，未发现被困人员。" % rooms[r_id]["name"], "info")
		"rescue_carry":
			var rescued_names: Array = []
			for v in victims.values():
				if v["room_id"] == r_id and bool(v["discovered"]) and v["status"] != "rescued":
					v["status"] = "rescued"
					rescued_names.append(v["name"])
			for cid in cmd["crew_ids"]:
				crew[cid]["location"] = "exterior"
			if rescued_names.size() > 0:
				_enqueue_radio(1.5, lead_name, "已将 %s 安全搬运撤离至室外救护点！" % "、".join(rescued_names), "info")
		"overhaul":
			rooms[r_id]["overhauled"] = true
			rooms[r_id]["hrr_kw"] = 0.0
			_enqueue_radio(1.5, lead_name, "%s 余火清理完毕，无复燃隐患。" % rooms[r_id]["name"], "info")
		"swap_scba":
			for cid in cmd["crew_ids"]:
				crew[cid]["scba_s"] = crew[cid]["scba_cap"]
			_enqueue_radio(1.0, lead_name, "气瓶更换完毕，空呼 100% 就绪！", "info")
		"attack_fog", "attack_direct":
			_enqueue_radio(1.8, lead_name, "%s 灭火压制阶段完成，当前烟温 %d℃，HRR %dkW。" % [rooms[r_id]["name"], int(rooms[r_id]["smoke_temp_c"]), int(rooms[r_id]["hrr_kw"])], "info")


func _enqueue_radio(delay_s: float, sender: String, text: String, severity: String) -> void:
	_radio_seq += 1
	radio_queue.append({
		"id": "r_%d" % _radio_seq,
		"deliver_at": time_s + delay_s,
		"sender": sender,
		"text": text,
		"severity": severity,
		"delivered": false,
	})
