class_name No1ManVerticalSlice
extends Node3D

## 《一号员》/ Counterburn V1.1 电影级动画垂直切片总控器
## 完整动画实机闭环（100% REPLACED 2.5D 光影像素 + 真多帧角色动画 + GPU 水柱/蒸汽/浓烟粒子）：
##   1. 小北消防站一日生活（三车库+室外 50m 训练场+10 层训练塔+4×/12× 日常加速+泊松出警）
##   2. 室外训练场「一人两盘水带操」（6 帧甩抛动作 + 3D 红色水带盘沿 4 参数曲线滚动展开！）
##   3. 警铃拉响 · 30s 三车库完整登车演出（滑杆下滑 → 奔向装备架戴头盔 → 拉开车门登车 → 卷帘门升起发车！）
##   4. 起火原因过场 + 60fps 消防员面罩反光火海特写 Shader（对标视频 2471917e）
##   5. 任务 1 北环路草木火（3D 枯草丛/护栏/电线杆/工棚 + 6 帧控水 + GPU 浓烟蒸汽）
##   6. 任务 2 东巷 14 号近景住宅内攻（对标视频 234770f5 + [M] 车载俯视战术终端）→ 红黑不可逆战评档案
## 策划 / 发起：Yang ｜ 制作：RichardChow

signal exit_to_title_requested()
signal open_tactical_terminal_requested()

const StationCoreScript = preload("res://scripts/station_core.gd")
const HosePhysicsScript = preload("res://scripts/hose_physics.gd")
const BrushfireScript = preload("res://scripts/brushfire_grid.gd")
const CauseCGScript = preload("res://scripts/cause_cg_data.gd")
const WorldBuilderScript = preload("res://scripts/no1man_world_builder.gd")
const InteriorAttackScript = preload("res://scripts/no1man_interior_attack.gd")
const VISOR_CG_SHADER = preload("res://shaders/visor_fire_cg.gdshader")

var station = StationCoreScript.new()
var hose_phys = HosePhysicsScript.new()
var brushfire = BrushfireScript.new()
var interior_attack: Node3D

var active: bool = false
var stage: String = "station_life" # station_life | hose_drill | alert_prewarn | alert_turnout | cause_cg | brushfire_op | interior_attack | aar_archive
var daily_speed: float = 1.0
var cjk_theme: Theme

# 宿主共享引用
var host_camera: Camera3D
var host_audio: Variant
var host_textures: Dictionary = {}

# 3D 场景 Rig
var station_rigs: Dictionary = {}
var brushfire_rigs: Dictionary = {}

# 训练场「一人两盘水带连接操」与滚动展开动画状态
var drill_ground_id: String = "asphalt"
var drill_foot_anchor: bool = true
var drill_charging: bool = false
var drill_power: float = 0.78
var drill_power_dir: float = 1.0
var drill_running: bool = false
var drill_timer_s: float = 0.0
var drill_roll_idx: int = 0
var drill_kinks_total: int = 0
var drill_last_throw: Dictionary = {}
var drill_pts_3d: Array[Vector3] = []
var drill_unroll_pts: Array[Vector3] = []
var drill_unrolling: bool = false
var drill_unroll_t: float = 1.0

# 警铃预兆 & 30s 三车库完整登车演出状态
var pending_alarm: Dictionary = {}
var prewarn_left_s: float = 3.0
var turnout_elapsed_s: float = 0.0
var turnout_anim_phase: int = 0 # 0=滑杆, 1=跑向装备架, 2=戴头盔着装, 3=冲向5+1车门, 4=开门登车+卷帘门升起发车!
var turnout_phase_t: float = 0.0
var turnout_geared: bool = false
var turnout_kit_selected: Array[int] = [1, 2, 3]
var truck_rollout_dist: float = 0.0
var shutter_open_ratio: float = 0.0
var cab_door_angle: float = 0.0

# 起火原因过场 & 面罩反光火海特写
var active_cg: Dictionary = {}
var cg_elapsed_s: float = 0.0
var cg_clue_obtained: bool = true

# 草木火阶段状态
var bf_hose_laid: bool = false
var bf_hose_kinks: int = 0
var bf_hose_eff: float = 1.0
var bf_charging: bool = false
var bf_power: float = 0.76
var bf_foot_anchor: bool = true
var bf_sim_acc: float = 0.0

# 战评与提示
var last_aar: Dictionary = {}
var show_roster_modal: bool = false
var status_toast_t: float = 0.0

# HUD 控件
var hud_layer: CanvasLayer
var hud_root: Control
var top_clock_lbl: Label
var top_block_lbl: Label
var top_stats_lbl: Label
var speed_btns: Dictionary = {}
var left_panel: PanelContainer
var left_box: VBoxContainer
var right_panel: PanelContainer
var right_box: VBoxContainer
var bottom_hint_lbl: Label
var toast_lbl: Label
var center_modal: PanelContainer
var center_modal_box: VBoxContainer
var cg_overlay: Control
var visor_cg_rect: ColorRect
var cg_title_lbl: Label
var cg_caption_lbl: Label
var cg_sub_lbl: Label
var cg_clue_lbl: Label
var aar_panel: PanelContainer
var aar_box: VBoxContainer
var prewarn_banner: PanelContainer
var prewarn_lbl: Label
var drill_timer_lbl: Label
var drill_power_lbl: Label
var turnout_timer_lbl: Label
var bf_stats_lbl: Label


static func build_cjk_theme() -> Theme:
	var th := Theme.new()
	var sf := SystemFont.new()
	sf.font_names = PackedStringArray(["PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "SimHei"])
	sf.antialiasing = TextServer.FONT_ANTIALIASING_GRAY
	th.default_font = sf
	th.default_font_size = 13
	return th


func setup(cam: Camera3D, audio_engine: Variant, shared_textures: Dictionary) -> void:
	host_camera = cam
	host_audio = audio_engine
	host_textures = shared_textures
	cjk_theme = build_cjk_theme()

	station_rigs = WorldBuilderScript.build_xiaobei_station_world(self, shared_textures)
	brushfire_rigs = WorldBuilderScript.build_brushfire_world(self, shared_textures)
	station_rigs["root"].visible = false
	brushfire_rigs["root"].visible = false

	# 挂载近景 2 号员住宅内攻场景（直接对标 Yang 视频 234770f5！）
	interior_attack = InteriorAttackScript.new()
	add_child(interior_attack)
	interior_attack.setup(cam, audio_engine, shared_textures)
	if interior_attack.hud_layer != null and interior_attack.hud_layer.get_child_count() > 0:
		(interior_attack.hud_layer.get_child(0) as Control).theme = cjk_theme
	interior_attack.mission_completed.connect(func(rep: Dictionary):
		interior_attack.set_active(false)
		station.commit_aar_report(rep)
		last_aar = rep
		_enter_stage("aar_archive")
	)
	interior_attack.switch_to_tactical_map_requested.connect(func():
		open_tactical_terminal_requested.emit()
	)

	_build_hud()
	set_active(false)


func set_active(is_on: bool) -> void:
	active = is_on
	visible = is_on
	if hud_layer != null:
		hud_layer.visible = is_on
	if is_on:
		_enter_stage("station_life")
	else:
		if station_rigs.has("root"): station_rigs["root"].visible = false
		if brushfire_rigs.has("root"): brushfire_rigs["root"].visible = false
		if interior_attack != null: interior_attack.set_active(false)


func _show_toast(msg: String, dur: float = 3.2) -> void:
	status_toast_t = dur
	if toast_lbl != null:
		toast_lbl.text = msg
		toast_lbl.visible = true


func _reset_garage_animation_props() -> void:
	truck_rollout_dist = 0.0
	shutter_open_ratio = 0.0
	cab_door_angle = 0.0
	if station_rigs.has("hero_truck"):
		var ht: Node3D = station_rigs["hero_truck"]
		ht.position = Vector3(-3.9, 0.0, -0.3)
		ht.rotation_degrees = Vector3(0.0, -72.0, 0.0)
	if station_rigs.get("cab_door_piv") != null:
		(station_rigs["cab_door_piv"] as Node3D).rotation_degrees = Vector3.ZERO
	for sd in station_rigs.get("shutter_doors", []):
		(sd as Node3D).position.y = 0.0


func _enter_stage(new_stage: String) -> void:
	stage = new_stage
	show_roster_modal = false
	var is_interior: bool = new_stage == "interior_attack"
	hud_layer.visible = active and not is_interior
	if interior_attack != null:
		interior_attack.set_active(is_interior, maxf(0.0, turnout_elapsed_s - 30.0))

	station_rigs["root"].visible = new_stage in ["station_life", "hose_drill", "alert_prewarn", "alert_turnout", "aar_archive"]
	brushfire_rigs["root"].visible = new_stage in ["brushfire_op"] or (new_stage == "cause_cg" and str(pending_alarm.get("mission_id", "")) == "brushfire")
	if new_stage == "cause_cg" and not brushfire_rigs["root"].visible:
		station_rigs["root"].visible = true

	cg_overlay.visible = new_stage == "cause_cg"
	aar_panel.visible = new_stage == "aar_archive"
	prewarn_banner.visible = new_stage == "alert_prewarn"
	center_modal.visible = false

	var ff_a: AnimatedSprite3D = station_rigs["player_anim"]

	match new_stage:
		"station_life":
			daily_speed = 1.0
			_reset_garage_animation_props()
			_set_alarm_lights(false)
			ff_a.visible = true
			ff_a.flip_h = false
			ff_a.play("run")
			ff_a.pause()
			ff_a.frame = 0
			ff_a.position = Vector3(-1.4, 0.96, 1.3)
			_clear_drill_meshes()
		"hose_drill":
			daily_speed = 1.0
			_reset_garage_animation_props()
			_set_alarm_lights(false)
			drill_running = false
			drill_timer_s = 0.0
			drill_roll_idx = 0
			drill_kinks_total = 0
			drill_last_throw = {}
			drill_pts_3d.clear()
			drill_unroll_pts.clear()
			drill_unrolling = false
			station_rigs["rolling_coil"].visible = false
			ff_a.visible = true
			ff_a.flip_h = false
			ff_a.play("hose_throw")
			ff_a.pause()
			ff_a.frame = 0
			ff_a.position = Vector3(4.5, 0.96, 0.6)
			_apply_drill_ground_visual()
			_update_cone_preview()
		"alert_prewarn":
			daily_speed = 1.0
			_reset_garage_animation_props()
			prewarn_left_s = float(pending_alarm.get("pre_warning_s", 2.4))
			prewarn_lbl.text = "☎ 值班室电话骤响！通信员小陈起身接听 119 派单……（%.1fs）" % prewarn_left_s
			if host_audio != null:
				host_audio.play_radio_squelch("warning")
		"alert_turnout":
			daily_speed = 1.0
			_reset_garage_animation_props()
			turnout_elapsed_s = 0.0
			turnout_anim_phase = 0 # 从二层沿黄铜滑杆滑下开始！
			turnout_phase_t = 0.0
			turnout_geared = false
			ff_a.visible = true
			ff_a.flip_h = false
			ff_a.position = Vector3(-1.8, 4.4, 0.55) # 对齐黄铜滑杆 X = -7.0 + 5.2 = -1.8!
			ff_a.play("pole_slide")
			_set_alarm_lights(true)
			if host_audio != null:
				host_audio.play_radio_squelch("critical")
			_show_toast("🔔 警铃拉响！沿滑杆冲向装备架着装并登 5+1 泡沫主战车！（30s 硬指标 · 禁暂停）", 4.5)
		"cause_cg":
			_set_alarm_lights(false)
			active_cg = CauseCGScript.get_storyboard(str(pending_alarm.get("cause_cg_id", "cg_brushfire_cigarette")))
			cg_elapsed_s = 0.0
			cg_clue_obtained = true
			visor_cg_rect.visible = false
			if str(pending_alarm.get("mission_id", "")) == "brushfire":
				brushfire.reset(maxf(0.0, turnout_elapsed_s - 30.0))
				_sync_brushfire_visuals(0.016)
		"brushfire_op":
			daily_speed = 1.0
			var delay_s: float = maxf(0.0, turnout_elapsed_s - 30.0)
			brushfire.reset(delay_s)
			bf_hose_laid = false
			bf_hose_kinks = 0
			bf_hose_eff = 1.0
			bf_charging = false
			bf_sim_acc = 0.0
			var bf_a: AnimatedSprite3D = brushfire_rigs["player_anim"]
			bf_a.play("hose_throw")
			bf_a.pause()
			bf_a.frame = 0
			if delay_s > 0.5:
				_show_toast("⚠ 登车延误 %.1fs，草木火已预先蔓延！" % delay_s, 4.0)
			elif cg_clue_obtained:
				_show_toast("🔍 先验线索：火源在西侧路基干草坡，请先铺带再抢占西侧上风位截断东侧工棚火锋！", 4.5)
		"aar_archive":
			_set_alarm_lights(false)
			_rebuild_aar_panel()

	_rebuild_stage_panels()


func _set_alarm_lights(on: bool) -> void:
	if not station_rigs.has("alarm_red"):
		return
	station_rigs["alarm_red"].light_energy = 5.8 if on else 0.0
	station_rigs["alarm_blue"].light_energy = 5.8 if on else 0.0
	station_rigs["headlight_spot"].light_energy = 5.2 if on else 3.2


func _clear_drill_meshes() -> void:
	if station_rigs.has("rolling_coil"):
		station_rigs["rolling_coil"].visible = false
	for k in ["hose_mesh", "cone_mesh"]:
		if station_rigs.has(k):
			var im := (station_rigs[k] as MeshInstance3D).mesh as ImmediateMesh
			if im != null:
				im.clear_surfaces()


func _apply_drill_ground_visual() -> void:
	var ym: StandardMaterial3D = station_rigs["yard_mat"]
	match drill_ground_id:
		"concrete":
			ym.albedo_color = Color(0.28, 0.30, 0.32); ym.roughness = 0.42
		"asphalt":
			ym.albedo_color = Color(0.16, 0.19, 0.23); ym.roughness = 0.58
		"grass":
			ym.albedo_color = Color(0.18, 0.27, 0.14); ym.roughness = 0.94
		"wet_oil":
			ym.albedo_color = Color(0.09, 0.14, 0.19); ym.roughness = 0.14


func _update_cone_preview() -> void:
	var cone_mi: MeshInstance3D = station_rigs["cone_mesh"]
	var im := cone_mi.mesh as ImmediateMesh
	im.clear_surfaces()
	if stage != "hose_drill" or (drill_roll_idx != 0 and drill_roll_idx != 2):
		return
	var mastery: int = station.get_mastery_level("hose")
	var half_deg: float = hose_phys.predict_throw_cone(mastery, drill_foot_anchor)
	var origin_x: float = 4.5 if drill_roll_idx == 0 else 13.5
	var origin := Vector3(origin_x, 0.11, 0.6)
	var r_len: float = 4.5 + drill_power * 5.8
	im.surface_begin(Mesh.PRIMITIVE_TRIANGLES)
	var segs: int = 12
	for i in range(segs):
		var a0: float = deg_to_rad(lerpf(-half_deg, half_deg, float(i) / float(segs)))
		var a1: float = deg_to_rad(lerpf(-half_deg, half_deg, float(i + 1) / float(segs)))
		im.surface_add_vertex(origin)
		im.surface_add_vertex(origin + Vector3(cos(a0) * r_len, 0.0, sin(a0) * r_len))
		im.surface_add_vertex(origin + Vector3(cos(a1) * r_len, 0.0, sin(a1) * r_len))
	im.surface_end()


## 触发真实 6 帧甩抛动作 + 3D 红色水带盘沿 13 点物理曲线滚动展开动画！
func _execute_drill_throw() -> void:
	var mastery: int = station.get_mastery_level("hose")
	var stress_tier: Dictionary = station.get_stress_tier()
	var origin_2d := Vector2(4.5 if drill_roll_idx == 0 else 13.5, 0.6)
	var res: Dictionary = hose_phys.simulate_throw(
		origin_2d, Vector2.RIGHT, drill_power, drill_ground_id, 0.0,
		mastery, drill_foot_anchor, float(station.state["equipment_wear"]), float(stress_tier["hand_shake"])
	)
	drill_last_throw = res
	drill_kinks_total += int(res["kinks"])
	if drill_roll_idx == 0:
		drill_pts_3d.clear()
	drill_unroll_pts.clear()
	for p2 in res["points"]:
		var v2: Vector2 = p2
		var sx: float = origin_2d.x + (v2.x - origin_2d.x) * 0.46
		var sz: float = clampf(0.6 + (v2.y - origin_2d.y) * 0.36, -2.4, 3.6)
		drill_unroll_pts.append(Vector3(sx, 0.12, sz))

	# 启动 6 帧甩抛水带动画 + 0.95s 滚动展开动画！
	var ff_a: AnimatedSprite3D = station_rigs["player_anim"]
	ff_a.play("hose_throw")
	drill_unrolling = true
	drill_unroll_t = 0.0
	station_rigs["rolling_coil"].visible = true

	if host_audio != null:
		host_audio.play_command_confirm()
	drill_roll_idx += 1
	_update_cone_preview()
	_show_toast("第 %d 盘抛撒滚展中：%s（偏航 %.1f° · 打折 %d 处）" % [1 if drill_roll_idx == 1 else 2, str(res["state_label"]), float(res["yaw_deg"]), int(res["kinks"])], 3.5)
	_rebuild_stage_panels()


func _finish_drill_if_ready() -> void:
	var hyd: Dictionary = HosePhysicsScript.evaluate_hydraulics(1.0, 2, 0.0, drill_kinks_total, float(station.state["equipment_wear"]))
	var passed: bool = bool(hyd["adequate"])
	var res: Dictionary = station.record_hose_drill_result(drill_timer_s, passed, drill_kinks_total, false)
	drill_running = false
	var extra: String = " 🏆 刷新小北站队史记录！" if bool(res["beat_station"]) else (" ★ 刷新个人最佳！" if bool(res["beat_personal"]) else "")
	_show_toast("操法完赛 %.1fs · %s（水带熟练度 %s）%s" % [drill_timer_s, str(res["grade"]), str(res["mastery"]), extra], 5.0)
	if host_audio != null:
		host_audio.play_command_confirm()
	_rebuild_stage_panels()


func _launch_mission_after_cg() -> void:
	var mid: String = str(pending_alarm.get("mission_id", "brushfire"))
	if mid == "brushfire":
		_enter_stage("brushfire_op")
	else:
		_enter_stage("interior_attack")


func _unhandled_input(event: InputEvent) -> void:
	if not active or stage == "interior_attack":
		return

	if event is InputEventKey:
		var ke := event as InputEventKey
		if ke.pressed and not ke.echo:
			if stage in ["alert_prewarn", "alert_turnout"] and (ke.keycode == KEY_P or ke.keycode == KEY_ESCAPE):
				station.state["hesitation_count"] = int(station.state["hesitation_count"]) + 1
				_show_toast("⛔ 出警禁止暂停！已计入战评「犹豫 +1」（累计 %d 次）" % int(station.state["hesitation_count"]), 2.6)
				return

			if stage == "hose_drill":
				if ke.keycode == KEY_F:
					drill_foot_anchor = not drill_foot_anchor
					_update_cone_preview()
					_rebuild_stage_panels()
				elif ke.keycode == KEY_R and (drill_roll_idx == 1 or drill_roll_idx == 3):
					var k: int = int(drill_last_throw.get("kinks", 0))
					if k > 0:
						var add_t: float = float(drill_last_throw.get("fix_time_s", 5.0))
						drill_timer_s += add_t
						drill_kinks_total = maxi(0, drill_kinks_total - k)
						drill_last_throw["kinks"] = 0
						_show_toast("已抖带整理打折（耗时 +%.1fs），供水畅通！" % add_t, 2.5)
						_rebuild_stage_panels()
				elif ke.keycode == KEY_E and (drill_roll_idx == 1 or drill_roll_idx == 3):
					if drill_roll_idx == 1:
						drill_roll_idx = 2
						station_rigs["player_anim"].position = Vector3(13.5, 0.96, 0.6)
						station_rigs["player_anim"].play("hose_throw")
						station_rigs["player_anim"].pause()
						station_rigs["player_anim"].frame = 0
						_update_cone_preview()
						_show_toast("第 1 盘接口卡扣到位！冲刺至 20m 线抛撒第 2 盘！", 2.5)
						_rebuild_stage_panels()
					elif drill_roll_idx == 3:
						_finish_drill_if_ready()

			elif stage == "alert_turnout":
				if ke.keycode >= KEY_1 and ke.keycode <= KEY_5:
					var slot: int = int(ke.keycode - KEY_1) + 1
					if slot in turnout_kit_selected: turnout_kit_selected.erase(slot)
					else: turnout_kit_selected.append(slot)
					_rebuild_stage_panels()
				elif ke.keycode == KEY_E:
					_advance_turnout_interactive()

			elif stage == "brushfire_op":
				if ke.keycode == KEY_1 or ke.keycode == KEY_Q:
					brushfire.nozzle_mode = "jet"; _rebuild_stage_panels()
				elif ke.keycode == KEY_2:
					brushfire.nozzle_mode = "cone"; _rebuild_stage_panels()
				elif ke.keycode == KEY_3 or ke.keycode == KEY_E:
					brushfire.nozzle_mode = "spray"; _rebuild_stage_panels()
				elif ke.keycode == KEY_F and not bf_hose_laid:
					bf_foot_anchor = not bf_foot_anchor; _rebuild_stage_panels()

		if ke.keycode == KEY_SPACE:
			if stage == "hose_drill" and (drill_roll_idx == 0 or drill_roll_idx == 2):
				if ke.pressed and not ke.echo:
					if not drill_running: drill_running = true
					drill_charging = true; drill_power = 0.30; drill_power_dir = 1.0
				elif not ke.pressed and drill_charging:
					drill_charging = false
					_execute_drill_throw()
			elif stage == "brushfire_op" and not bf_hose_laid:
				if ke.pressed and not ke.echo:
					bf_charging = true; bf_power = 0.76
				elif not ke.pressed and bf_charging:
					bf_charging = false; _lay_brushfire_hose()

	if stage == "brushfire_op" and bf_hose_laid and event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			brushfire.spraying = mb.pressed


func _advance_turnout_interactive() -> void:
	if turnout_anim_phase < 2:
		turnout_anim_phase = 2
		turnout_phase_t = 0.0
		var ff_a: AnimatedSprite3D = station_rigs["player_anim"]
		ff_a.position = Vector3(-2.4, 0.96, -2.5)
		ff_a.play("don_gear")
	elif turnout_anim_phase == 2:
		turnout_geared = true
		turnout_anim_phase = 3
		turnout_phase_t = 0.0
		var ff_a: AnimatedSprite3D = station_rigs["player_anim"]
		ff_a.flip_h = true
		ff_a.play("run")
		_show_toast("✅ 着装完成！冲向 5+1 泡沫主战车拉开车门登车！", 2.5)
	elif turnout_anim_phase == 3:
		turnout_anim_phase = 4
		turnout_phase_t = 0.0
		_show_toast("🚒 拉开车门登车！卷帘门升起，5+1 主战车出动！", 2.8)
	_rebuild_stage_panels()


func _lay_brushfire_hose() -> void:
	var mastery: int = station.get_mastery_level("hose")
	var stress_tier: Dictionary = station.get_stress_tier()
	var res: Dictionary = hose_phys.simulate_throw(
		Vector2(0.0, 7.5), Vector2.RIGHT, bf_power, "grass", 0.0,
		mastery, bf_foot_anchor, float(station.state["equipment_wear"]), float(stress_tier["hand_shake"])
	)
	bf_hose_kinks = int(res["kinks"])
	var hyd: Dictionary = HosePhysicsScript.evaluate_hydraulics(1.2, 2, 0.0, bf_hose_kinks, float(station.state["equipment_wear"]))
	bf_hose_eff = float(hyd["efficiency"])
	brushfire.attach_hose(bf_hose_eff, bf_hose_kinks)
	bf_hose_laid = true
	(brushfire_rigs["player_anim"] as AnimatedSprite3D).play("nozzle")
	if host_audio != null:
		host_audio.play_command_confirm()
	_show_toast("草地水带铺设完成：%s · 供水效率 %d%%（WASD 抢占西侧上风位，左键按住出水！）" % [str(res["state_label"]), int(round(bf_hose_eff * 100.0))], 4.5)
	_rebuild_stage_panels()


func _process(delta: float) -> void:
	if not active or stage == "interior_attack":
		return

	if status_toast_t > 0.0:
		status_toast_t -= delta
		if status_toast_t <= 0.0 and toast_lbl != null:
			toast_lbl.visible = false

	match stage:
		"station_life": _process_station_life(delta)
		"hose_drill": _process_hose_drill(delta)
		"alert_prewarn":
			prewarn_left_s -= delta
			prewarn_lbl.text = "☎ 值班室电话骤响！通信员小陈起身接听 119 派单……（%.1fs）" % maxf(0.0, prewarn_left_s)
			if prewarn_left_s <= 0.0:
				_enter_stage("alert_turnout")
		"alert_turnout": _process_turnout(delta)
		"cause_cg": _process_cause_cg(delta)
		"brushfire_op": _process_brushfire(delta)

	_update_camera_and_lighting(delta)
	_refresh_top_bar()


func _process_station_life(delta: float) -> void:
	if daily_speed <= 0.0 or show_roster_modal:
		return
	var delta_min: float = delta * 0.5 * daily_speed
	var alarm: Dictionary = station.advance_daily_minutes(delta_min, true)
	if not alarm.is_empty():
		pending_alarm = alarm
		_enter_stage("alert_prewarn")


func _process_hose_drill(delta: float) -> void:
	if drill_running:
		drill_timer_s += delta
	if drill_charging:
		drill_power += delta * 0.85 * drill_power_dir
		if drill_power >= 1.0: drill_power = 1.0; drill_power_dir = -1.0
		elif drill_power <= 0.25: drill_power = 0.25; drill_power_dir = 1.0
		_update_cone_preview()

	# 实时 3D 红色水带盘滚动展开动画！（边滚边拉长水带，盘体半径逐渐缩小！）
	if drill_unrolling and drill_unroll_pts.size() >= 2:
		drill_unroll_t = minf(1.0, drill_unroll_t + delta * 1.15)
		var count_f: float = lerpf(1.0, float(drill_unroll_pts.size() - 1), drill_unroll_t)
		var idx: int = int(floor(count_f))
		var frac: float = count_f - float(idx)
		var live_pts: Array[Vector3] = drill_pts_3d.duplicate()
		for k in range(idx + 1):
			live_pts.append(drill_unroll_pts[k])
		var head_pos: Vector3 = drill_unroll_pts[idx]
		if idx + 1 < drill_unroll_pts.size():
			head_pos = drill_unroll_pts[idx].lerp(drill_unroll_pts[idx + 1], frac)
			live_pts.append(head_pos)
		WorldBuilderScript.update_ribbon_hose(station_rigs["hose_mesh"], live_pts, 0.095)

		var coil: Node3D = station_rigs["rolling_coil"]
		coil.visible = drill_unroll_t < 0.99
		var sc: float = lerpf(1.05, 0.28, drill_unroll_t)
		coil.scale = Vector3(sc, sc, 1.0)
		coil.position = head_pos + Vector3(0.0, 0.28 * sc, 0.0)
		coil.rotation_degrees.z = -drill_unroll_t * 980.0 # 高速滚转展开！

		if drill_unroll_t >= 1.0:
			drill_unrolling = false
			for pt in drill_unroll_pts:
				drill_pts_3d.append(pt)
			WorldBuilderScript.update_ribbon_hose(station_rigs["hose_mesh"], drill_pts_3d, 0.095)

	_refresh_drill_dynamic_labels()


## 完整编排的 30s 三车库登车动画演出（滑杆下滑 → 奔跑穿戴头盔 → 拉开车门登车 → 卷帘门升起发车！）
func _process_turnout(delta: float) -> void:
	turnout_elapsed_s += delta
	turnout_phase_t += delta
	var ff_a: AnimatedSprite3D = station_rigs["player_anim"]
	var ht: Node3D = station_rigs["hero_truck"]
	var door_p: Node3D = station_rigs.get("cab_door_piv")

	match turnout_anim_phase:
		0: # 沿黄铜滑杆从二层急速滑下 (0.85s)
			var u: float = clampf(turnout_phase_t / 0.85, 0.0, 1.0)
			ff_a.position = Vector3(-1.8, lerpf(4.4, 0.96, u * u), 0.55)
			if u >= 1.0:
				turnout_anim_phase = 1
				turnout_phase_t = 0.0
				ff_a.flip_h = true
				ff_a.play("run")
		1: # 奔跑冲向背墙钢制装备架 (0.85s)
			var u: float = clampf(turnout_phase_t / 0.85, 0.0, 1.0)
			ff_a.position = Vector3(-1.8, 0.96, 0.55).lerp(Vector3(-2.4, 0.96, -2.65), u)
			if u >= 1.0:
				turnout_anim_phase = 2
				turnout_phase_t = 0.0
				ff_a.flip_h = false
				ff_a.play("don_gear")
				_rebuild_stage_panels()
		2: # 装备架前穿戴头盔与空呼（6 帧动画，1.1s 或按 [E] 立刻完成）
			ff_a.position = Vector3(-2.4, 0.96, -2.65)
			if turnout_phase_t >= 1.15:
				turnout_geared = true
				turnout_anim_phase = 3
				turnout_phase_t = 0.0
				ff_a.flip_h = true
				ff_a.play("run")
				_rebuild_stage_panels()
		3: # 绕车头全速冲向 5+1 泡沫主战车驾驶室车门 (1.05s)
			var u: float = clampf(turnout_phase_t / 1.05, 0.0, 1.0)
			ff_a.position = Vector3(-2.4, 0.96, -2.65).lerp(Vector3(-2.6, 0.96, 2.05), u)
			if u >= 0.72 and door_p != null:
				cab_door_angle = lerpf(cab_door_angle, -72.0, minf(1.0, delta * 9.0))
				door_p.rotation_degrees.y = cab_door_angle
			if u >= 1.0:
				turnout_anim_phase = 4
				turnout_phase_t = 0.0
				_rebuild_stage_panels()
		4: # 拉门钻入驾驶室 → 关门 → 卷帘门升起 → 车轮旋转大灯扫过湿路面发车！
			if turnout_phase_t < 0.45:
				ff_a.visible = false
				if door_p != null:
					cab_door_angle = lerpf(cab_door_angle, 0.0, minf(1.0, delta * 12.0))
					door_p.rotation_degrees.y = cab_door_angle
			# 卷帘门升起 + 5+1 主战车轰鸣出库！
			shutter_open_ratio = clampf((turnout_phase_t - 0.15) / 1.1, 0.0, 1.0)
			for sd in station_rigs.get("shutter_doors", []):
				(sd as Node3D).position.y = shutter_open_ratio * 3.6
			if turnout_phase_t > 0.55:
				var drive_dt: float = delta * 4.8
				truck_rollout_dist += drive_dt
				var fwd := ht.global_transform.basis.x.normalized()
				ht.position += fwd * drive_dt
				for wp in station_rigs.get("truck_wheels", []):
					(wp as Node3D).rotation_degrees.z -= drive_dt * 125.0
			if turnout_phase_t >= 2.25:
				_enter_stage("cause_cg")
				return

	_refresh_turnout_dynamic_labels()


func _process_cause_cg(delta: float) -> void:
	cg_elapsed_s += delta
	var total_s: float = float(active_cg.get("total_s", 16.0))
	var shots: Array = active_cg.get("shots", [])
	for sh in shots:
		if cg_elapsed_s >= float(sh["start_s"]) and cg_elapsed_s <= float(sh["end_s"]):
			cg_title_lbl.text = "%s  ·  %.1fs / %.0fs" % [str(active_cg["title"]), cg_elapsed_s, total_s]
			cg_caption_lbl.text = str(sh["caption"])
			cg_sub_lbl.text = str(sh["sub"])
			var is_freeze: bool = bool(sh.get("freeze_frame", false))
			cg_clue_lbl.visible = is_freeze
			cg_clue_lbl.text = "🔎 " + str(active_cg.get("clue_text", ""))
			# 后半程直切 60fps 消防员面罩反光火海特写 Shader！（还原视频 2471917e 标志性定格！）
			visor_cg_rect.visible = cg_elapsed_s >= total_s * 0.55
			break
	if cg_elapsed_s >= total_s:
		_launch_mission_after_cg()


func _process_brushfire(delta: float) -> void:
	if bf_hose_laid and brushfire.outcome == "running":
		var mv := Vector2.ZERO
		if Input.is_key_pressed(KEY_W): mv.y -= 1.0
		if Input.is_key_pressed(KEY_S): mv.y += 1.0
		if Input.is_key_pressed(KEY_A): mv.x -= 1.0
		if Input.is_key_pressed(KEY_D): mv.x += 1.0
		var bf_a: AnimatedSprite3D = brushfire_rigs["player_anim"]
		if mv.length() > 0.01:
			brushfire.player_pos += mv.normalized() * 4.5 * delta
			brushfire.player_pos.x = clampf(brushfire.player_pos.x, 0.8, 26.0)
			brushfire.player_pos.y = clampf(brushfire.player_pos.y, 1.0, 14.0)
			if bf_a.animation != "run": bf_a.play("run")
			bf_a.flip_h = mv.x < 0.0
		else:
			if bf_a.animation != "nozzle": bf_a.play("nozzle")
			bf_a.flip_h = false

		if host_camera != null and OS.get_environment("COUNTERBURN_REEL_DIR") == "":
			var mpos := get_viewport().get_mouse_position()
			var ro := host_camera.project_ray_origin(mpos)
			var rd := host_camera.project_ray_normal(mpos)
			if absf(rd.y) > 0.001:
				var t_hit: float = (0.2 - ro.y) / rd.y
				if t_hit > 0.0:
					var wp := ro + rd * t_hit
					var sx: float = clampf((wp.x + 4.8) / 1.48 * 2.5, 0.0, 30.0)
					var sy: float = clampf((wp.z + 3.0) / 1.12 * 2.5, 0.0, 15.0)
					brushfire.aim_world = Vector2(sx, sy)

	bf_sim_acc += minf(delta, 0.2)
	while bf_sim_acc >= BrushfireScript.SIM_DT:
		brushfire.step(BrushfireScript.SIM_DT)
		bf_sim_acc -= BrushfireScript.SIM_DT
		if brushfire.outcome != "running":
			var rep: Dictionary = brushfire.build_aar_summary(turnout_elapsed_s)
			station.commit_aar_report(rep)
			last_aar = rep
			_enter_stage("aar_archive")
			return

	_sync_brushfire_visuals(delta)
	_refresh_brushfire_dynamic_labels()


func _sync_brushfire_visuals(_delta: float) -> void:
	var t := Time.get_ticks_msec() / 1000.0
	brushfire_rigs["siren_red"].rotation_degrees.y = t * 240.0
	brushfire_rigs["siren_blue"].rotation_degrees.y = t * 240.0 + 180.0

	var cell_nodes: Array = brushfire_rigs["cells"]
	var total_fire: float = 0.0
	for i in range(mini(cell_nodes.size(), brushfire.cells.size())):
		var c: Dictionary = brushfire.cells[i]
		var cn: Dictionary = cell_nodes[i]
		var inten: float = float(c["intensity"])
		total_fire += inten
		var fmi: MeshInstance3D = cn["fire_mi"]
		if inten > 0.05:
			fmi.visible = true
			fmi.scale = Vector3(0.85 + inten * 0.85, 0.55 + inten * 1.45, 1.0)
			(cn["fire_mat"] as ShaderMaterial).set_shader_parameter("intensity", clampf(inten * 1.45, 0.1, 1.5))
		else:
			fmi.visible = false

	var fl: OmniLight3D = brushfire_rigs["fire_light"]
	fl.light_energy = clampf(total_fire * 2.1, 1.8, 14.5) + sin(t * 15.0) * 0.6
	(brushfire_rigs["wind_smoke"] as GPUParticles3D).emitting = total_fire > 0.1

	var px: float = -4.8 + (brushfire.player_pos.x / 2.5) * 1.48
	var pz: float = -3.0 + (brushfire.player_pos.y / 2.5) * 1.12
	var ppos := Vector3(px, 0.95, pz)
	brushfire_rigs["player_anim"].position = ppos

	if bf_hose_laid:
		var hpts: Array[Vector3] = [
			Vector3(-8.2, 0.14, 1.6),
			Vector3(lerpf(-8.2, px, 0.36), 0.14, lerpf(1.6, pz, 0.36) + 0.72),
			Vector3(lerpf(-8.2, px, 0.72), 0.14, lerpf(1.6, pz, 0.72) - 0.38),
			Vector3(px, 0.14, pz),
		]
		WorldBuilderScript.update_ribbon_hose(brushfire_rigs["hose_mesh"], hpts, 0.085)
	else:
		WorldBuilderScript.update_ribbon_hose(brushfire_rigs["hose_mesh"], [], 0.085)

	# 高压水柱 Shader 网格 + 撞击点白雾蒸汽粒子！
	var wmi: MeshInstance3D = brushfire_rigs["water_mesh"]
	var wim := wmi.mesh as ImmediateMesh
	wim.clear_surfaces()
	var steam_p: GPUParticles3D = brushfire_rigs["steam_particles"]
	if bf_hose_laid and brushfire.spraying and brushfire.water_remaining_l > 0.0:
		var ax: float = -4.8 + (brushfire.aim_world.x / 2.5) * 1.48
		var az: float = -3.0 + (brushfire.aim_world.y / 2.5) * 1.12
		var p0 := Vector3(px + 0.45, 1.02, pz)
		var p1 := Vector3(ax, 0.55, az)
		var mode_f: float = 0.0 if brushfire.nozzle_mode == "jet" else (1.0 if brushfire.nozzle_mode == "cone" else 2.0)
		(brushfire_rigs["water_mat"] as ShaderMaterial).set_shader_parameter("stream_mode", mode_f)
		var spread_w: float = 0.25 if brushfire.nozzle_mode == "jet" else (0.70 if brushfire.nozzle_mode == "cone" else 1.25)
		wim.surface_begin(Mesh.PRIMITIVE_TRIANGLE_STRIP)
		wim.surface_set_uv(Vector2(0, 0)); wim.surface_add_vertex(p0 + Vector3(0, -0.07, 0))
		wim.surface_set_uv(Vector2(0, 1)); wim.surface_add_vertex(p0 + Vector3(0, 0.07, 0))
		wim.surface_set_uv(Vector2(1, 0)); wim.surface_add_vertex(p1 + Vector3(0, -0.15, -spread_w))
		wim.surface_set_uv(Vector2(1, 1)); wim.surface_add_vertex(p1 + Vector3(0, 0.45, spread_w))
		wim.surface_end()
		steam_p.position = p1 + Vector3(0.0, 0.35, 0.0)
		steam_p.emitting = true
	else:
		steam_p.emitting = false


func _update_camera_and_lighting(delta: float) -> void:
	if host_camera == null:
		return
	var t := Time.get_ticks_msec() / 1000.0
	var want_pos := Vector3(-1.5, 4.6, 20.5)
	var want_look := Vector3(-2.0, 3.0, -1.0)

	match stage:
		"station_life", "aar_archive":
			want_pos = Vector3(-1.5 + sin(t * 0.25) * 0.35, 4.8, 21.5)
			want_look = Vector3(-2.5, 3.0, -1.0)
		"hose_drill":
			# 同框展示左侧甩抛水带的 6 帧消防员 + 右侧沿跑道滚动展开的红色水带盘！
			want_pos = Vector3(8.8, 3.8, 12.8)
			want_look = Vector3(9.2, 0.85, 0.6)
		"alert_prewarn", "alert_turnout":
			# 紧贴三车库正面斜 3/4 电影机位（清晰锐利展现 3 辆车、器材柜、装备架、滑杆、奔跑队员与出库！）
			want_pos = Vector3(-4.2, 2.9, 11.4)
			want_look = Vector3(-4.6, 1.85, -1.2)
			station_rigs["alarm_red"].rotation_degrees.y = t * 320.0
			station_rigs["alarm_blue"].rotation_degrees.y = t * 320.0 + 180.0
		"cause_cg":
			var z_push: float = lerpf(15.5, 10.2, clampf(cg_elapsed_s / maxf(1.0, float(active_cg.get("total_s", 16.0))), 0.0, 1.0))
			want_pos = Vector3(1.5, 3.6, z_push)
			want_look = Vector3(2.0, 1.2, 0.0)
		"brushfire_op":
			want_pos = Vector3(1.6, 4.6, 15.8)
			want_look = Vector3(1.8, 1.2, -0.4)

	host_camera.position = host_camera.position.lerp(want_pos, minf(1.0, delta * 5.0))
	host_camera.look_at(want_look, Vector3.UP)
	# 动态校准景深对焦点，防止近机位虚焦模糊！
	if host_camera.attributes is CameraAttributesPractical:
		var ca := host_camera.attributes as CameraAttributesPractical
		var dist := host_camera.position.distance_to(want_look)
		ca.dof_blur_near_enabled = false
		ca.dof_blur_far_distance = dist + 11.0
		ca.dof_blur_amount = 0.035


# ==============================================================================
# HUD CONSTRUCTION (Unified Crisp CJK SystemFont — Zero Tofu Boxes!)
# ==============================================================================
func _make_panel(border_col: Color, bg_alpha: float = 0.80) -> PanelContainer:
	var p := PanelContainer.new()
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.025, 0.038, 0.056, bg_alpha)
	sb.border_color = border_col
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(4)
	sb.set_content_margin_all(9)
	p.add_theme_stylebox_override("panel", sb)
	return p


func _make_btn(txt: String, cb: Callable, col := Color(0.92, 0.95, 0.99)) -> Button:
	var b := Button.new()
	b.text = txt
	b.add_theme_font_size_override("font_size", 12)
	b.add_theme_color_override("font_color", col)
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.08, 0.12, 0.17, 0.90)
	sb.border_color = Color(0.32, 0.45, 0.58, 0.65)
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(3)
	sb.set_content_margin_all(5)
	b.add_theme_stylebox_override("normal", sb)
	var sbh := sb.duplicate() as StyleBoxFlat
	sbh.bg_color = Color(0.18, 0.24, 0.32, 0.98)
	sbh.border_color = Color(1.0, 0.58, 0.18, 0.95)
	b.add_theme_stylebox_override("hover", sbh)
	b.pressed.connect(cb)
	return b


func _make_lbl(txt: String, sz: int = 12, col := Color(0.90, 0.94, 0.98)) -> Label:
	var l := Label.new()
	l.text = txt
	l.add_theme_font_size_override("font_size", sz)
	l.add_theme_color_override("font_color", col)
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	return l


func _build_hud() -> void:
	hud_layer = CanvasLayer.new()
	hud_layer.layer = 10
	add_child(hud_layer)

	hud_root = Control.new()
	hud_root.theme = cjk_theme
	hud_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	hud_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud_layer.add_child(hud_root)

	var top_bar := ColorRect.new()
	top_bar.color = Color(0.015, 0.02, 0.03, 0.95)
	top_bar.clip_contents = true
	top_bar.set_anchors_preset(Control.PRESET_TOP_WIDE)
	top_bar.offset_bottom = 46
	hud_root.add_child(top_bar)

	var thb := HBoxContainer.new()
	thb.set_anchors_preset(Control.PRESET_FULL_RECT)
	thb.offset_left = 14; thb.offset_right = -14
	thb.alignment = BoxContainer.ALIGNMENT_CENTER
	thb.add_theme_constant_override("separation", 10)
	top_bar.add_child(thb)

	var brand_l := _make_lbl("《一号员》小北消防站", 14, Color(1.0, 0.56, 0.16))
	brand_l.autowrap_mode = TextServer.AUTOWRAP_OFF
	thb.add_child(brand_l)
	top_clock_lbl = _make_lbl("DAY 01 · 06:00", 13, Color(0.96, 0.98, 1.0))
	top_block_lbl = _make_lbl("起床·集合出操", 12, Color(0.55, 0.88, 1.0))
	top_stats_lbl = _make_lbl("体力 94% | 压力 12 | 水带:会做", 12, Color(0.86, 0.94, 0.82))
	for l in [top_clock_lbl, top_block_lbl, top_stats_lbl]:
		l.autowrap_mode = TextServer.AUTOWRAP_OFF
		thb.add_child(l)

	var sp := Control.new()
	sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	thb.add_child(sp)

	var spd_hb := HBoxContainer.new()
	spd_hb.add_theme_constant_override("separation", 4)
	thb.add_child(spd_hb)
	for sp_it in [["0×暂停", 0.0], ["1×", 1.0], ["4×", 4.0], ["12×", 12.0]]:
		var b := _make_btn(sp_it[0], func():
			if stage in ["alert_prewarn", "alert_turnout", "brushfire_op"]:
				_show_toast("⛔ 出警阶段强制 1× 实时，禁用暂停与调速！", 2.5)
				return
			daily_speed = float(sp_it[1])
			_refresh_top_bar()
		)
		speed_btns[float(sp_it[1])] = b
		spd_hb.add_child(b)

	spd_hb.add_child(_make_btn("⏭ 下一时段", func():
		if stage == "station_life":
			var alarm: Dictionary = station.advance_daily_minutes(45.0, true)
			if not alarm.is_empty():
				pending_alarm = alarm; _enter_stage("alert_prewarn")
			else:
				_show_toast("快进 45 分钟 · 已进入：%s" % str(station.get_current_schedule_block()["name"]), 2.2)
				_rebuild_stage_panels()
	))

	thb.add_child(_make_btn("主菜单", func():
		set_active(false)
		exit_to_title_requested.emit()
	, Color(1.0, 0.72, 0.45)))

	var bot_bar := ColorRect.new()
	bot_bar.color = Color(0.015, 0.02, 0.03, 0.95)
	bot_bar.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	bot_bar.offset_top = -46
	hud_root.add_child(bot_bar)

	var bhb := HBoxContainer.new()
	bhb.set_anchors_preset(Control.PRESET_FULL_RECT)
	bhb.offset_left = 16; bhb.offset_right = -16
	bot_bar.add_child(bhb)
	bottom_hint_lbl = _make_lbl("小北消防站值班中 · 策划/发起：Yang ｜ 制作：RichardChow", 12, Color(0.95, 0.78, 0.42))
	bottom_hint_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bhb.add_child(bottom_hint_lbl)

	# 紧凑型左右悬浮卡（只占顶部约 35% 高度，让下方 3D 消防车、水带滚展与火场全貌清晰展现！）
	left_panel = _make_panel(Color(1.0, 0.48, 0.16, 0.72), 0.76)
	left_panel.set_anchors_preset(Control.PRESET_TOP_LEFT)
	left_panel.offset_left = 14; left_panel.offset_right = 330
	left_panel.offset_top = 56; left_panel.offset_bottom = 380
	hud_root.add_child(left_panel)
	left_box = VBoxContainer.new()
	left_box.add_theme_constant_override("separation", 5)
	left_panel.add_child(left_box)

	right_panel = _make_panel(Color(0.32, 0.76, 1.0, 0.65), 0.76)
	right_panel.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	right_panel.offset_left = -305; right_panel.offset_right = -14
	right_panel.offset_top = 56; right_panel.offset_bottom = 260
	hud_root.add_child(right_panel)
	right_box = VBoxContainer.new()
	right_box.add_theme_constant_override("separation", 5)
	right_panel.add_child(right_box)

	toast_lbl = _make_lbl("", 13, Color(1.0, 0.88, 0.35))
	toast_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	toast_lbl.set_anchors_preset(Control.PRESET_TOP_WIDE)
	toast_lbl.offset_top = 54; toast_lbl.offset_bottom = 80
	toast_lbl.visible = false
	hud_root.add_child(toast_lbl)

	prewarn_banner = _make_panel(Color(1.0, 0.20, 0.14, 0.95), 0.94)
	prewarn_banner.set_anchors_preset(Control.PRESET_CENTER)
	prewarn_banner.offset_left = -320; prewarn_banner.offset_right = 320
	prewarn_banner.offset_top = -48; prewarn_banner.offset_bottom = 48
	prewarn_banner.visible = false
	hud_root.add_child(prewarn_banner)
	prewarn_lbl = _make_lbl("", 16, Color(1.0, 0.82, 0.36))
	prewarn_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	prewarn_banner.add_child(prewarn_lbl)

	center_modal = _make_panel(Color(1.0, 0.62, 0.22, 0.88), 0.94)
	center_modal.set_anchors_preset(Control.PRESET_CENTER)
	center_modal.offset_left = -360; center_modal.offset_right = 360
	center_modal.offset_top = -250; center_modal.offset_bottom = 250
	center_modal.visible = false
	hud_root.add_child(center_modal)
	var cm_sc := ScrollContainer.new()
	center_modal.add_child(cm_sc)
	center_modal_box = VBoxContainer.new()
	center_modal_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	center_modal_box.add_theme_constant_override("separation", 6)
	cm_sc.add_child(center_modal_box)

	# 起火原因过场 + 60fps 消防员面罩反光火海特写全屏 Shader！
	cg_overlay = Control.new()
	cg_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	cg_overlay.visible = false
	hud_root.add_child(cg_overlay)

	visor_cg_rect = ColorRect.new()
	visor_cg_rect.set_anchors_preset(Control.PRESET_FULL_RECT)
	var v_mat := ShaderMaterial.new()
	v_mat.shader = VISOR_CG_SHADER
	visor_cg_rect.material = v_mat
	visor_cg_rect.visible = false
	cg_overlay.add_child(visor_cg_rect)

	var cg_card := _make_panel(Color(1.0, 0.36, 0.12, 0.88), 0.82)
	cg_card.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	cg_card.offset_left = 120; cg_card.offset_right = -120
	cg_card.offset_top = -210; cg_card.offset_bottom = -58
	cg_overlay.add_child(cg_card)

	var cgv := VBoxContainer.new()
	cgv.add_theme_constant_override("separation", 6)
	cg_card.add_child(cgv)
	cg_title_lbl = _make_lbl("火因回溯", 12, Color(1.0, 0.56, 0.22))
	cg_caption_lbl = _make_lbl("", 17, Color(0.98, 0.96, 0.92))
	cg_sub_lbl = _make_lbl("", 13, Color(0.76, 0.84, 0.92))
	cg_clue_lbl = _make_lbl("", 13, Color(0.50, 0.96, 0.72))
	cg_clue_lbl.visible = false
	for l in [cg_title_lbl, cg_caption_lbl, cg_sub_lbl, cg_clue_lbl]:
		cgv.add_child(l)
	cgv.add_child(_make_btn("⏭ 跳过火因过场（省下等待时间，但将丢失先验火点证据！）", func():
		cg_clue_obtained = false
		_launch_mission_after_cg()
	, Color(1.0, 0.68, 0.42)))

	aar_panel = _make_panel(Color(0.92, 0.22, 0.14, 0.95), 0.96)
	aar_panel.set_anchors_preset(Control.PRESET_CENTER)
	aar_panel.offset_left = -360; aar_panel.offset_right = 360
	aar_panel.offset_top = -255; aar_panel.offset_bottom = 255
	aar_panel.visible = false
	hud_root.add_child(aar_panel)
	aar_box = VBoxContainer.new()
	aar_box.add_theme_constant_override("separation", 8)
	aar_panel.add_child(aar_box)


func _clear_children(n: Node) -> void:
	for c in n.get_children():
		c.queue_free()


func _refresh_top_bar() -> void:
	var blk: Dictionary = station.get_current_schedule_block()
	var st_tier: Dictionary = station.get_stress_tier()
	top_clock_lbl.text = "DAY %02d · %s" % [int(station.state["day"]), station.format_clock()]
	top_block_lbl.text = str(blk["name"]) if stage == "station_life" else ("警铃出动·禁暂停" if stage in ["alert_prewarn", "alert_turnout", "brushfire_op"] else "操法考核")
	top_stats_lbl.text = "体力 %d/%d | 压力 %d(%s) | 水带:%s" % [
		int(station.state["stamina"]), int(station.state["stamina_cap"]),
		int(station.state["stress"]), str(st_tier["label"]),
		station.get_mastery_label("hose")
	]
	top_stats_lbl.add_theme_color_override("font_color", st_tier["color"])
	for sp_k in speed_btns.keys():
		var b: Button = speed_btns[sp_k]
		var locked: bool = stage in ["alert_prewarn", "alert_turnout", "brushfire_op"]
		b.disabled = locked and float(sp_k) != 1.0
		b.add_theme_color_override("font_color", Color(1.0, 0.65, 0.18) if is_equal_approx(daily_speed, float(sp_k)) else Color(0.85, 0.90, 0.96))


func _rebuild_stage_panels() -> void:
	_clear_children(left_box)
	_clear_children(right_box)
	left_panel.visible = stage in ["station_life", "hose_drill", "alert_turnout", "brushfire_op"]
	right_panel.visible = stage in ["station_life", "hose_drill", "alert_turnout", "brushfire_op"]

	match stage:
		"station_life":
			var lam: float = station.compute_poisson_lambda_per_hour()
			left_box.add_child(_make_lbl("小北消防站 · 一日生活制度", 14, Color(1.0, 0.62, 0.22)))
			left_box.add_child(_make_lbl("泊松出警 λ = %.2f 起/小时（冬·干燥大风）" % lam, 11, Color(1.0, 0.76, 0.42)))
			left_box.add_child(_make_btn("🎯 训练场：一人两盘水带操（滚动抛撒物理）", func(): _enter_stage("hose_drill"), Color(1.0, 0.82, 0.34)))
			left_box.add_child(_make_btn("🔧 车场日保养（磨损 -12%，耗时 30m）", func():
				var al: Dictionary = station.advance_daily_minutes(30.0, true)
				station.state["equipment_wear"] = maxf(0.0, float(station.state["equipment_wear"]) - 0.12)
				if not al.is_empty(): pending_alarm = al; _enter_stage("alert_prewarn")
				else: _show_toast("已完成 5+1 车点检与晾水带！"); _rebuild_stage_panels()
			))
			left_box.add_child(_make_btn("📋 队内记录板 / 7 位 NPC / 队史馆档案", func(): _open_station_roster_modal()))
			left_box.add_child(HSeparator.new())
			left_box.add_child(_make_btn("🔔 触发警铃 · 任务 1：北环路草木火（4+2号员）", func():
				pending_alarm = station.trigger_alarm_payload("brushfire"); _enter_stage("alert_prewarn")
			, Color(1.0, 0.65, 0.25)))
			left_box.add_child(_make_btn("🔥 触发警铃 · 任务 2：东巷 14 号住宅内攻", func():
				pending_alarm = station.trigger_alarm_payload("residential_house"); _enter_stage("alert_prewarn")
			, Color(1.0, 0.48, 0.32)))

			right_box.add_child(_make_lbl("个人履历 · %s（%s）" % [str(station.state["player_name"]), str(station.state["origin"])], 13, Color(0.55, 0.88, 1.0)))
			right_box.add_child(_make_lbl("当前岗位：1 阶 · 4 号员（水带干线）", 12, Color(1.0, 0.82, 0.38)))
			right_box.add_child(_make_lbl("车库记录板：全站 %s %.1fs ｜ 个人 %.1fs" % [
				str(station.state["record_board"]["two_hose_holder"]),
				float(station.state["record_board"]["two_hose_station_record_s"]),
				float(station.state["record_board"]["two_hose_best_s"]),
			], 11, Color(0.82, 0.94, 0.84)))
			right_box.add_child(_make_lbl("不可逆档案留痕：%d 条 ｜ 战备评级 %d" % [
				station.state["irreversible_scars"].size(), int(station.state["readiness_score"])
			], 11, Color(1.0, 0.56, 0.48)))
			bottom_hint_lbl.text = "小北消防站日常段：可自由 4×/12× 加速与水带操法；警铃响后将播放滑杆登车并锁死 1× 实时！ ｜ 策划/发起：Yang · 制作：RichardChow"

		"hose_drill":
			left_box.add_child(_make_lbl("室外 50m 训练场 · 一人两盘水带操", 14, Color(1.0, 0.62, 0.22)))
			left_box.add_child(_make_lbl("考核：优秀 ≤19.0s ｜ 及格 ≤25.0s", 11, Color(0.68, 0.92, 1.0)))
			var g_hb := GridContainer.new()
			g_hb.columns = 2
			left_box.add_child(g_hb)
			for gkey in ["concrete", "asphalt", "grass", "wet_oil"]:
				var gp: Dictionary = HosePhysicsScript.GROUND_PROFILES[gkey]
				g_hb.add_child(_make_btn("%s (%.1f)" % [str(gp["name"]).substr(0, 4), float(gp["friction"])], func():
					drill_ground_id = gkey; _apply_drill_ground_visual(); _rebuild_stage_panels()
				, Color(1.0, 0.78, 0.30) if drill_ground_id == gkey else Color(0.84, 0.90, 0.96)))

			left_box.add_child(_make_btn("🦶 脚踩尾端 [F]：%s（偏航 -55%%）" % ("已启用 ✅" if drill_foot_anchor else "未启用"), func():
				drill_foot_anchor = not drill_foot_anchor; _update_cone_preview(); _rebuild_stage_panels()
			, Color(0.52, 0.96, 0.68) if drill_foot_anchor else Color(0.90, 0.86, 0.75)))

			if drill_roll_idx == 0 or drill_roll_idx == 2:
				left_box.add_child(_make_btn("🔴 蓄力抛撒滚动展开第 %d 盘 [空格]" % (1 if drill_roll_idx == 0 else 2), func():
					if not drill_running: drill_running = true
					drill_power = 0.78; _execute_drill_throw()
				, Color(1.0, 0.80, 0.32)))
			else:
				if int(drill_last_throw.get("kinks", 0)) > 0:
					left_box.add_child(_make_btn("〰 抖带整理打折 [R] (+%.1fs)" % float(drill_last_throw.get("fix_time_s", 5.0)), func():
						drill_timer_s += float(drill_last_throw.get("fix_time_s", 5.0))
						drill_kinks_total = maxi(0, drill_kinks_total - int(drill_last_throw.get("kinks", 0)))
						drill_last_throw["kinks"] = 0; _rebuild_stage_panels()
					, Color(1.0, 0.68, 0.28)))
				left_box.add_child(_make_btn("🔗 接口卡扣到位 / 推进 [E]", func():
					if drill_roll_idx == 1:
						drill_roll_idx = 2
						station_rigs["player_anim"].position = Vector3(13.5, 0.96, 0.6)
						_update_cone_preview(); _rebuild_stage_panels()
					else:
						_finish_drill_if_ready()
				, Color(0.45, 0.95, 0.68)))
			left_box.add_child(_make_btn("↩ 返回小北消防站", func(): _enter_stage("station_life")))

			drill_timer_lbl = _make_lbl("计时：%.1fs" % drill_timer_s, 18, Color(1.0, 0.82, 0.34))
			right_box.add_child(drill_timer_lbl)
			drill_power_lbl = _make_lbl("蓄力：78%%", 11, Color(0.65, 0.90, 1.0))
			right_box.add_child(drill_power_lbl)
			var hyd_now: Dictionary = HosePhysicsScript.evaluate_hydraulics(1.0, 2, 0.0, drill_kinks_total, float(station.state["equipment_wear"]))
			right_box.add_child(_make_lbl("偏航容差：±%.1f° ｜ 打折 %d 处\n水枪压力：%.2f MPa ｜ 爆带风险 %d%%" % [
				hose_phys.predict_throw_cone(station.get_mastery_level("hose"), drill_foot_anchor),
				drill_kinks_total, float(hyd_now["nozzle_mpa"]), int(float(hyd_now["burst_risk"]) * 100.0)
			], 11))
			bottom_hint_lbl.text = "操作：[F] 脚踩尾端 · 按住 [空格] 蓄力甩出红色水带盘滚动展开 · [R] 抖带 · [E] 卡扣连接"

		"alert_turnout":
			var phase_labels := ["① 沿黄铜滑杆急速滑下...", "② 冲刺前往钢制装备架...", "③ 穿戴战斗服与头盔空呼...", "④ 绕车头拉开车门登 5+1 车...", "⑤ 卷帘门升起 · 5+1 主战车出库！"]
			left_box.add_child(_make_lbl("🔔 01 警铃响起 · 30 秒着装登车", 14, Color(1.0, 0.36, 0.22)))
			left_box.add_child(_make_lbl(str(pending_alarm.get("title", "")), 12, Color(1.0, 0.84, 0.36)))
			left_box.add_child(_make_lbl("当前动作：%s" % phase_labels[mini(turnout_anim_phase, 4)], 12, Color(0.55, 0.94, 0.72)))
			var kit_names := ["1:65mm水带", "2:多功能水枪", "3:空呼背架", "4:腰斧", "5:热成像"]
			var kh := GridContainer.new()
			kh.columns = 2
			left_box.add_child(kh)
			for ki in range(5):
				var slot: int = ki + 1
				var on_k: bool = slot in turnout_kit_selected
				kh.add_child(_make_btn(("✅ " if on_k else "☐ ") + kit_names[ki], func():
					if slot in turnout_kit_selected: turnout_kit_selected.erase(slot)
					else: turnout_kit_selected.append(slot)
					_rebuild_stage_panels()
				, Color(0.55, 0.96, 0.70) if on_k else Color(0.75, 0.80, 0.86)))
			left_box.add_child(_make_btn("⚡ [E] 加速推进着装/登车出动", func(): _advance_turnout_interactive(), Color(1.0, 0.80, 0.28)))

			turnout_timer_lbl = _make_lbl("倒计时：30.0s", 20, Color(1.0, 0.42, 0.24))
			right_box.add_child(turnout_timer_lbl)
			right_box.add_child(_make_lbl("30 秒硬指标，超时记“延误”并放大到场火势。\n出警段禁用暂停（按 P/Esc 计入犹豫）。", 11, Color(0.95, 0.78, 0.68)))
			bottom_hint_lbl.text = "01 警铃 · 着装登车 ｜ [1-5] 器材直选 ｜ [E] 加速登车 ｜ 卷帘门升起后即刻发车"

		"brushfire_op":
			left_box.add_child(_make_lbl("任务 1 · 北环路城乡结合部草木火", 14, Color(1.0, 0.56, 0.18)))
			if not bf_hose_laid:
				left_box.add_child(_make_lbl("① 4 号员：草地阻尼 1.2 高打折率，抛撒水带接分水器！", 12, Color(1.0, 0.84, 0.42)))
				left_box.add_child(_make_btn("🦶 脚踩尾端 [F]：%s" % ("已启用 ✅" if bf_foot_anchor else "未启用"), func():
					bf_foot_anchor = not bf_foot_anchor; _rebuild_stage_panels()
				))
				left_box.add_child(_make_btn("🔴 抛撒草地水带并供水 [空格]", func(): bf_power = 0.76; _lay_brushfire_hose(), Color(1.0, 0.78, 0.30)))
			else:
				left_box.add_child(_make_lbl("② 2 号员：占西侧上风位，保住东侧木工棚！", 12, Color(0.55, 0.94, 0.72)))
				var nh := HBoxContainer.new()
				left_box.add_child(nh)
				for m_it in [["1:直流", "jet"], ["2:开花", "cone"], ["3:喷雾", "spray"]]:
					nh.add_child(_make_btn(m_it[0], func(): brushfire.nozzle_mode = m_it[1]; _rebuild_stage_panels(), Color(1.0, 0.78, 0.28) if brushfire.nozzle_mode == m_it[1] else Color(0.84, 0.90, 0.96)))
				left_box.add_child(_make_btn("💧 切换连续出水（或按住左键瞄准）", func(): brushfire.spraying = not brushfire.spraying, Color(0.45, 0.88, 1.0)))

			bf_stats_lbl = _make_lbl("", 12, Color(0.95, 0.94, 0.88))
			right_box.add_child(bf_stats_lbl)
			_refresh_brushfire_dynamic_labels()
			bottom_hint_lbl.text = "草木火实操：[WASD] 抢占西侧上风位 · [鼠标左键] 瞄准火锋高压出水 · [1/2/3] 直流/开花/喷雾"


func _refresh_drill_dynamic_labels() -> void:
	if is_instance_valid(drill_timer_lbl):
		drill_timer_lbl.text = "操法计时：%.1fs" % drill_timer_s
		drill_timer_lbl.add_theme_color_override("font_color", Color(0.45, 0.96, 0.68) if drill_timer_s <= 19.0 else (Color(1.0, 0.82, 0.34) if drill_timer_s <= 25.0 else Color(1.0, 0.38, 0.32)))
	if is_instance_valid(drill_power_lbl):
		drill_power_lbl.text = "抛撒蓄力：%d%%（最佳 65–88%%）" % int(round(drill_power * 100.0))


func _refresh_turnout_dynamic_labels() -> void:
	if is_instance_valid(turnout_timer_lbl):
		var left: float = 30.0 - turnout_elapsed_s
		turnout_timer_lbl.text = ("倒计时：%.1fs" % left) if left >= 0.0 else ("已延误 +%.1fs！" % absf(left))
		turnout_timer_lbl.add_theme_color_override("font_color", Color(1.0, 0.82, 0.32) if left > 10.0 else Color(1.0, 0.24, 0.20))


func _refresh_brushfire_dynamic_labels() -> void:
	if not is_instance_valid(bf_stats_lbl):
		return
	var upwind: bool = brushfire.is_player_upwind()
	bf_stats_lbl.text = "风向：偏西风 → 东 %.1f m/s\n站位评估：%s\n5+1 车余水：%d / 5000 L\n东侧木工棚安全度：%d%%\n供水效率：%d%%（打折 %d 处）" % [
		brushfire.wind_speed_mps,
		"✅ 上风侧（安全控火）" if upwind else "⚠ 下风吃烟（按 A 退至西侧！）",
		int(brushfire.water_remaining_l),
		int(round(brushfire.shed_integrity)),
		int(round(bf_hose_eff * 100.0)),
		bf_hose_kinks,
	]


func _open_station_roster_modal() -> void:
	show_roster_modal = true
	center_modal.visible = true
	_clear_children(center_modal_box)
	center_modal_box.add_child(_make_lbl("小北消防站 · 队内记录板 / 核心 NPC / 队史馆", 15, Color(1.0, 0.62, 0.22)))
	for n in StationCoreScript.CORE_NPCS:
		var nid: String = str(n["id"])
		center_modal_box.add_child(_make_lbl("• %s（%s）— 信任 %d/100 ｜ %s" % [str(n["name"]), str(n["title"]), int(station.state["npcs"][nid]["trust"]), str(n["trait"])], 11))
	center_modal_box.add_child(HSeparator.new())
	center_modal_box.add_child(_make_lbl("【三楼队史馆 · 烈士名录（无职务，只刻姓名与日期）】", 12, Color(1.0, 0.45, 0.35)))
	for m in station.state["memorial_wall"]:
		center_modal_box.add_child(_make_lbl("  🕯 %s  ·  %s  （%s）" % [str(m["name"]), str(m["date"]), str(m["note"])], 11, Color(0.92, 0.84, 0.76)))
	center_modal_box.add_child(_make_btn("关闭档案返回值班", func(): show_roster_modal = false; center_modal.visible = false))


func _rebuild_aar_panel() -> void:
	_clear_children(aar_box)
	aar_box.add_child(_make_lbl("战评  AFTER-ACTION REVIEW", 20, Color(0.98, 0.96, 0.94)))
	aar_box.add_child(_make_lbl("%s  ·  处置结束  ·  DAY %02d %s" % [
		str(last_aar.get("mission_title", "现场处置")), int(station.state["day"]), station.format_clock()
	], 12, Color(0.70, 0.76, 0.84)))
	aar_box.add_child(HSeparator.new())

	var rows: Array = []
	if last_aar.has("shed_integrity"):
		rows.append(["东侧临建工棚", "%d%% 保全" % int(last_aar["shed_integrity"]), "火锋拦截成功" if str(last_aar["outcome"]) == "victory" else "防火线被突破"])
		rows.append(["5+1 泡沫车耗水", "%d / 5000 L" % int(last_aar["water_used_l"]), "供水控制合理" if int(last_aar["water_used_l"]) < 3000 else "耗水偏高"])
	else:
		rows.append(["被困人员", str(last_aar.get("rescued_str", "1/1 已救出")), "搜救完成" if int(last_aar.get("casualties", 0)) == 0 else "存在人员伤亡"])
		rows.append(["空呼余气", "%.1f MPa" % float(last_aar.get("scba_mpa", 3.2)), "低于撤离阈值，余气报警已触发" if bool(last_aar.get("scba_alarm", false)) else "余气安全撤离"])
	rows.append(["着装登车耗时", "%.1f s" % float(last_aar.get("turnout_s", 22.0)), "达标（≤30s）" if not bool(last_aar.get("turnout_delayed", false)) else "超时延误！已记入档案"])
	rows.append(["水带连接 / 失误", "%d 打折 / %d 失误" % [int(last_aar.get("hose_kinks", 0)), int(last_aar.get("mistakes", 0))], "接口一次到位" if int(last_aar.get("hose_kinks", 0)) == 0 else "打折影响效率"])

	for r in rows:
		var hb := HBoxContainer.new()
		var l1 := _make_lbl(str(r[0]), 13, Color(0.75, 0.80, 0.88)); l1.custom_minimum_size = Vector2(150, 0)
		var l2 := _make_lbl(str(r[1]), 14, Color(1.0, 0.96, 0.90)); l2.custom_minimum_size = Vector2(140, 0)
		var l3 := _make_lbl(str(r[2]), 12, Color(1.0, 0.56, 0.24)); l3.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		hb.add_child(l1); hb.add_child(l2); hb.add_child(l3)
		aar_box.add_child(hb)

	aar_box.add_child(HSeparator.new())
	aar_box.add_child(_make_lbl("记录已写入战评档案 · 后果不可撤回", 14, Color(0.96, 0.24, 0.18)))
	aar_box.add_child(_make_lbl("体力 %d%% ｜ 压力 %d ｜ 不可逆留痕 %d 条 ｜ 策划/发起：Yang · 制作：RichardChow" % [
		int(station.state["stamina"]), int(station.state["stress"]), station.state["irreversible_scars"].size()
	], 11, Color(0.72, 0.78, 0.86)))

	var btn_hb := HBoxContainer.new()
	btn_hb.add_theme_constant_override("separation", 10)
	aar_box.add_child(btn_hb)
	btn_hb.add_child(_make_btn("↩ 返回小北消防站继续值班", func(): _enter_stage("station_life"), Color(0.55, 0.95, 0.72)))
	var next_is_house: bool = last_aar.has("shed_integrity")
	btn_hb.add_child(_make_btn("🔥 下一场警情：%s" % ("东巷 14 号住宅内攻" if next_is_house else "北环路草木火"), func():
		pending_alarm = station.trigger_alarm_payload("residential_house" if next_is_house else "brushfire")
		_enter_stage("alert_prewarn")
	, Color(1.0, 0.76, 0.32)))
