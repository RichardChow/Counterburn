class_name ReplacedActionSlice
extends Node3D

## 《逆火而行：一号员》v2.0 — 纯粹《REPLACED》画质与动作交互核心（零文字面板！）
## 深度融合三份文档（v0.2/v0.3 区域物理与剖面指挥 + Yang V1.1 小北站登车与号员实操）：
##   - 92% 纯净 2.39:1 宽银幕电影画面，仅保留左上/左下极简琥珀像素角标 + 世界空间浮动交互牌
##   - 全场景覆盖高密度做旧像素 PBR 贴图（铆钉车漆/油渍水泥/卷帘门/剥落焦墙/透明摇曳枯草）
##   - 四层视差 + 暗色虚焦前景剪影 + 窗棂体积逆光丁达尔光束（暖橙火海 vs 冷青月光对撞）
##   - 救火动作化博弈：门控试温/脉冲水雾防回燃 → 重斧破拆（0.10s 顿帧+震屏+木屑火星）→ 低姿俯蹲躲爆燃 → 水枪对抗滚燃 → 背负老人撤离
##   - 按 [Tab] 一镜到底无缝拉远至整栋 2.5D 区域模型指挥剖面！
## 策划 / 发起：Yang ｜ 制作：RichardChow

signal exit_to_title_requested()
signal open_blueprint_requested()

const FIRE_SHADER = preload("res://shaders/pixel_fire.gdshader")
const WATER_SHADER = preload("res://shaders/water_jet.gdshader")
const SMOKE_SHADER = preload("res://shaders/smoke_layer.gdshader")
const VISOR_CG_SHADER = preload("res://shaders/visor_fire_cg.gdshader")
const WorldBuilderScript = preload("res://scripts/no1man_world_builder.gd")

var active: bool = false
var act: String = "garage" # garage | visor_transition | fireground | aar
var host_camera: Camera3D
var host_audio: Variant
var cjk_theme: Theme

# 3D 根节点与材质库
var garage_root: Node3D
var fireground_root: Node3D
var pbr_mats: Dictionary = {}
var sprite_frames: SpriteFrames

# Act 1：小北消防站夜晚三车库（全班组同屏鲜活在岗 → 警铃同步奔袭登车！）
var garage_alarm_on: bool = false
var garage_turnout_s: float = 0.0
var garage_player_x: float = 0.2
var garage_geared: bool = false
var garage_boarding: bool = false
var garage_rollout_t: float = 0.0
var g_player_anim: AnimatedSprite3D
var g_buddies: Array[AnimatedSprite3D] = []
var g_hero_truck: Node3D
var g_cab_door: Node3D
var g_wheels: Array = []
var g_shutters: Array = []
var g_alarm_r: SpotLight3D
var g_alarm_b: SpotLight3D

# 过场：60fps 面罩反光火海擦切
var visor_t: float = 0.0

# Act 2：东巷 14 号一镜到底横版动作火场
var fg_player_x: float = -7.2
var fg_crouching: bool = false
var fg_carrying_elder: bool = false
var fg_elder_rescued: bool = false
var fg_tool: String = "nozzle_jet" # nozzle_jet | nozzle_spray | axe
var fg_spraying: bool = false
var fg_breach_timer: float = 0.0
var fg_breach_hit_done: bool = false
var fg_hitstop_s: float = 0.0
var fg_cam_shake: float = 0.0
var fg_tactical_overview: bool = false # [Tab] 一镜到底拉远看整栋剖面！

# 真实 10Hz 耦合物理状态（路肩草火 / 入户门回燃压 / 客厅火核与烟层 / 卧室烟毒）
var scba_mpa: float = 28.0
var stamina: float = 96.0
var water_tank_l: float = 5000.0
var brush_fire_hp: float = 1.0
var entry_door_open: bool = false
var entry_door_cooled: float = 0.0 # >=0.45 破除回燃！
var entry_door_temp_checked: bool = false
var backdraft_blast_t: float = 0.0
var living_fire_hp: float = 1.0
var living_temp_c: float = 545.0
var living_smoke_h: float = 1.25 # 米（<1.5m 站立受热，俯蹲安全！）
var bedroom_door_open: bool = false
var elder_fed: float = 0.34

# 火场动态节点
var fg_player_anim: AnimatedSprite3D
var fg_buddy_anim: AnimatedSprite3D
var fg_elder_sp: Sprite3D
var fg_headlamp: SpotLight3D
var fg_entry_door_piv: Node3D
var fg_bed_door_piv: Node3D
var fg_brush_fires: Array[MeshInstance3D] = []
var fg_living_fires: Array[MeshInstance3D] = []
var fg_rollover_fire: MeshInstance3D
var fg_backdraft_fire: MeshInstance3D
var fg_smoke_plane: MeshInstance3D
var fg_water_mi: MeshInstance3D
var fg_water_mat: ShaderMaterial
var fg_hose_mi: MeshInstance3D
var fg_steam_p: GPUParticles3D
var fg_splinter_p: GPUParticles3D
var fg_smoke_p: GPUParticles3D
var fg_grass_tufts: Array[Sprite3D] = []
var fg_fire_light: OmniLight3D
var fg_godray_orange: SpotLight3D

# 极简《REPLACED》无字化角落 HUD + 世界空间交互牌
var hud_layer: CanvasLayer
var hud_canvas: Control
var visor_rect: ColorRect
var world_prompt_anchor: Vector3 = Vector3.ZERO
var world_prompt_text: String = ""
var world_prompt_sub: String = ""
var banner_text: String = ""
var banner_t: float = 0.0
var aar_card: PanelContainer
var aar_vbox: VBoxContainer


static func _load_tex(res_path: String) -> Texture2D:
	if ResourceLoader.exists(res_path):
		var t = load(res_path)
		if t is Texture2D:
			return t
	var img := Image.new()
	if img.load(ProjectSettings.globalize_path(res_path)) == OK:
		return ImageTexture.create_from_image(img)
	return null


func setup(cam: Camera3D, audio_engine: Variant, shared_textures: Dictionary, theme_ref: Theme) -> void:
	host_camera = cam
	host_audio = audio_engine
	cjk_theme = theme_ref
	_build_v2_pbr_library(shared_textures)
	sprite_frames = _build_all_action_frames()
	_build_act1_garage()
	_build_act2_fireground()
	_build_minimalist_replaced_hud()
	set_active(false)


func set_active(is_on: bool, start_act: String = "garage") -> void:
	active = is_on
	visible = is_on
	if hud_layer != null:
		hud_layer.visible = is_on
	if is_on:
		_enter_act(start_act)
	else:
		if garage_root != null: garage_root.visible = false
		if fireground_root != null: fireground_root.visible = false
		if host_audio != null:
			host_audio.set_action_audio_state(false, 0.0, false, 0.0, false)


func _build_v2_pbr_library(shared_textures: Dictionary) -> void:
	pbr_mats["road"] = shared_textures.get("road_mat")
	pbr_mats["brick"] = shared_textures.get("brick_mat")
	for spec in [
		["truck", "truck_metal", Vector3(2.2, 1.4, 1.0), 0.36, 0.42],
		["conc", "garage_conc", Vector3(3.0, 1.6, 1.0), 0.82, 0.06],
		["shutter", "shutter_galv", Vector3(2.5, 2.5, 1.0), 0.42, 0.72],
		["char_wall", "charred_wall", Vector3(2.6, 1.8, 1.0), 0.88, 0.04],
		["char_wood", "wood_charred", Vector3(2.0, 2.0, 1.0), 0.86, 0.05],
	]:
		var m := StandardMaterial3D.new()
		m.albedo_texture = _load_tex("res://assets/textures/v2/%s_albedo.png" % spec[1])
		var ntex := _load_tex("res://assets/textures/v2/%s_normal.png" % spec[1])
		if ntex != null:
			m.normal_enabled = true
			m.normal_texture = ntex
			m.normal_scale = 1.35
		var rtex := _load_tex("res://assets/textures/v2/%s_roughness.png" % spec[1])
		if rtex != null:
			m.roughness_texture = rtex
		m.roughness = float(spec[3])
		m.metallic = float(spec[4])
		m.uv1_scale = spec[2]
		m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
		pbr_mats[str(spec[0])] = m


func _apply_pbr_by_material_name(node: Node) -> void:
	if node is MeshInstance3D:
		var mi := node as MeshInstance3D
		if mi.mesh != null and mi.mesh.get_surface_count() > 0:
			var smat := mi.mesh.surface_get_material(0)
			var mname: String = smat.resource_name if smat != null else ""
			if mname in ["TruckRed", "TruckRedDark", "CabinetRed"]:
				mi.material_override = pbr_mats["truck"]
			elif mname in ["GarageConcrete", "GarageWainscot", "MAT_Concrete", "UtilityConcrete"]:
				mi.material_override = pbr_mats["conc"]
			elif mname in ["RollingShutter", "TruckShutter", "MAT_GalvSteel", "GarageSteel"]:
				mi.material_override = pbr_mats["shutter"]
			elif mname in ["MAT_BrickWall"]:
				mi.material_override = pbr_mats["brick"]
			elif mname in ["MAT_CharredWall", "CharredPlaster"]:
				mi.material_override = pbr_mats["char_wall"]
			elif mname in ["MAT_CharredWood", "CharredWood", "DoorFrameWood"]:
				mi.material_override = pbr_mats["char_wood"]
	for ch in node.get_children():
		_apply_pbr_by_material_name(ch)


func _build_all_action_frames() -> SpriteFrames:
	var sf := SpriteFrames.new()
	for sp in [
		["idle", "ff_idle", 4, 5.0, true],
		["run", "ff_run", 8, 12.0, true],
		["pole_slide", "ff_pole_slide", 4, 10.0, true],
		["don_gear", "ff_don_gear", 6, 9.0, false],
		["hose_throw", "ff_hose_throw", 6, 10.0, false],
		["nozzle", "ff_nozzle", 6, 10.0, true],
		["axe_breach", "ff_axe_breach", 6, 12.0, false],
		["crouch", "ff_crouch", 4, 7.0, true],
		["carry", "ff_carry", 6, 8.0, true],
	]:
		var aname: String = str(sp[0])
		sf.add_animation(aname)
		sf.set_animation_speed(aname, float(sp[2 + 1]))
		sf.set_animation_loop(aname, bool(sp[4]))
		for i in range(int(sp[2])):
			var tx := _load_tex("res://assets/textures/v11/%s_%d.png" % [str(sp[1]), i])
			if tx != null:
				sf.add_frame(aname, tx)
	return sf


# ==============================================================================
# ACT 1: 小北消防站夜晚三车库（高密像素 PBR 纹理 + 王班长/老周/小李同屏奔袭登车！）
# ==============================================================================
func _build_act1_garage() -> void:
	garage_root = Node3D.new()
	garage_root.name = "ReplacedGarageAct1"
	add_child(garage_root)

	# 湿润反光地面
	var gnd := MeshInstance3D.new()
	var gbm := BoxMesh.new(); gbm.size = Vector3(54.0, 0.2, 24.0)
	gnd.mesh = gbm; gnd.position = Vector3(-4.0, -0.1, 0.0)
	gnd.material_override = pbr_mats["road"]
	garage_root.add_child(gnd)

	var g_sc: PackedScene = load("res://assets/models/xiaobei_garage_interior.glb")
	if g_sc != null:
		var g_inst := g_sc.instantiate()
		g_inst.position = Vector3(-4.5, 0.0, 0.0)
		_apply_pbr_by_material_name(g_inst)
		garage_root.add_child(g_inst)
		for bi in range(3):
			var sd := g_inst.find_child("ShutterDoor_%d" % bi, true, false)
			if sd != null: g_shutters.append(sd)

	# 三辆满载高密铆钉像素 PBR 漆面的消防车！
	var base_tr: PackedScene = load("res://assets/models/fire_truck.glb")
	var anim_tr: PackedScene = load("res://assets/models/fire_truck_animated.glb")
	for bi in range(2):
		if base_tr != null:
			var ti := base_tr.instantiate()
			ti.position = Vector3(-10.6 + float(bi) * 4.6, 0.0, -0.3)
			ti.rotation_degrees = Vector3(0.0, -72.0, 0.0)
			ti.scale = Vector3(0.88, 0.90, 0.90)
			_apply_pbr_by_material_name(ti)
			garage_root.add_child(ti)

	g_hero_truck = Node3D.new()
	g_hero_truck.position = Vector3(-1.4, 0.0, -0.2)
	g_hero_truck.rotation_degrees = Vector3(0.0, -72.0, 0.0)
	g_hero_truck.scale = Vector3(0.90, 0.92, 0.92)
	garage_root.add_child(g_hero_truck)
	if anim_tr != null:
		var ht := anim_tr.instantiate()
		_apply_pbr_by_material_name(ht)
		g_hero_truck.add_child(ht)
		g_cab_door = ht.find_child("CabDoorPivot", true, false) as Node3D
		for wi in range(4):
			var wp := ht.find_child("WheelPivot_%d" % wi, true, false)
			if wp != null: g_wheels.append(wp)

	# 车头斜切体积雾丁达尔光束 + 红蓝旋转警灯 + 暗色前景钢柱剪影！
	var h_spot := SpotLight3D.new()
	h_spot.position = Vector3(2.85, 1.12, 0.0)
	h_spot.rotation_degrees = Vector3(-10.0, -90.0, 0.0)
	h_spot.light_color = Color(1.0, 0.88, 0.64)
	h_spot.light_energy = 4.6
	h_spot.light_volumetric_fog_energy = 1.25
	h_spot.spot_range = 20.0; h_spot.spot_angle = 28.0
	g_hero_truck.add_child(h_spot)

	g_alarm_r = SpotLight3D.new()
	g_alarm_r.position = Vector3(-1.8, 3.9, 0.5)
	g_alarm_r.light_color = Color(1.0, 0.12, 0.06)
	g_alarm_r.light_volumetric_fog_energy = 1.8
	g_alarm_r.spot_range = 22.0; g_alarm_r.spot_angle = 52.0
	garage_root.add_child(g_alarm_r)

	g_alarm_b = SpotLight3D.new()
	g_alarm_b.position = Vector3(-5.8, 3.9, 0.5)
	g_alarm_b.light_color = Color(0.12, 0.48, 1.0)
	g_alarm_b.light_volumetric_fog_energy = 1.8
	g_alarm_b.spot_range = 22.0; g_alarm_b.spot_angle = 52.0
	garage_root.add_child(g_alarm_b)

	for lx in [-9.5, -4.5, 0.5]:
		var wl := OmniLight3D.new()
		wl.position = Vector3(lx, 4.1, 1.4)
		wl.light_color = Color(1.0, 0.82, 0.56)
		wl.light_energy = 2.5; wl.omni_range = 11.0
		garage_root.add_child(wl)

	# 暗色前景钢梁剪影（REPLACED 景深边框！）
	var fg_beam := MeshInstance3D.new()
	var fbm := BoxMesh.new(); fbm.size = Vector3(0.42, 6.0, 0.42)
	fg_beam.mesh = fbm; fg_beam.position = Vector3(-8.2, 2.5, 4.2)
	var sil_m := StandardMaterial3D.new(); sil_m.albedo_color = Color(0.02, 0.025, 0.035)
	fg_beam.material_override = sil_m
	garage_root.add_child(fg_beam)

	# 主角 + 3 名鲜活同屏队友（王班长、老周、小李）！
	g_player_anim = _spawn_ff(garage_root, Vector3(0.6, 0.96, 1.25), "idle")
	g_buddies.clear()
	for bp in [Vector3(-3.4, 0.96, 1.5), Vector3(-6.8, 0.96, 1.3), Vector3(1.8, 0.96, -1.8)]:
		var ba := _spawn_ff(garage_root, bp, "idle")
		g_buddies.append(ba)


# ==============================================================================
# ACT 2: 东巷 14 号连贯横版动作火场（摇曳逆光荒草 + 回燃门控重斧顿帧 + 窗棂丁达尔火光 + 背负救人！）
# ==============================================================================
func _build_act2_fireground() -> void:
	fireground_root = Node3D.new()
	fireground_root.name = "ReplacedFiregroundAct2"
	add_child(fireground_root)

	# 湿润柏油长街（SSR 真实倒影火光与红蓝警灯！）
	var road := MeshInstance3D.new()
	var rbm := BoxMesh.new(); rbm.size = Vector3(64.0, 0.2, 24.0)
	road.mesh = rbm; road.position = Vector3(3.0, -0.1, 0.0)
	road.material_override = pbr_mats["road"]
	fireground_root.add_child(road)

	var fg_sc: PackedScene = load("res://assets/models/replaced_fireground.glb")
	if fg_sc != null:
		var fg_inst := fg_sc.instantiate()
		_apply_pbr_by_material_name(fg_inst)
		fireground_root.add_child(fg_inst)
		fg_entry_door_piv = fg_inst.find_child("EntryDoorPivot", true, false) as Node3D
		fg_bed_door_piv = fg_inst.find_child("BedroomDoorPivot", true, false) as Node3D

	# 左侧停靠 5+1 泡沫主战车 + 红蓝旋转爆闪体积光！
	var anim_tr: PackedScene = load("res://assets/models/fire_truck_animated.glb")
	if anim_tr != null:
		var tr := anim_tr.instantiate()
		tr.position = Vector3(-9.8, 0.0, 1.2)
		tr.rotation_degrees = Vector3(0.0, 8.0, 0.0)
		tr.scale = Vector3(0.94, 0.94, 0.94)
		_apply_pbr_by_material_name(tr)
		fireground_root.add_child(tr)

	var sr := SpotLight3D.new()
	sr.position = Vector3(-7.6, 2.9, 1.4); sr.light_color = Color(1.0, 0.10, 0.06)
	sr.light_energy = 6.5; sr.light_volumetric_fog_energy = 1.6; sr.spot_range = 20.0
	fireground_root.add_child(sr)

	var sb := SpotLight3D.new()
	sb.position = Vector3(-7.6, 2.9, 0.8); sb.light_color = Color(0.12, 0.48, 1.0)
	sb.light_energy = 6.5; sb.light_volumetric_fog_energy = 1.6; sb.spot_range = 20.0
	fireground_root.add_child(sb)

	# 52 丛带透明锯齿轮廓的像素枯草（REPLACED 00:04 逆光摇曳荒草！）
	var grass_tex := _load_tex("res://assets/textures/v2/pixel_grass_tuft.png")
	fg_grass_tufts.clear()
	var rng := RandomNumberGenerator.new(); rng.seed = 202611
	for i in range(52):
		var gs := Sprite3D.new()
		gs.texture = grass_tex
		gs.pixel_size = rng.randf_range(0.015, 0.024)
		gs.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
		gs.shaded = true
		gs.alpha_cut = SpriteBase3D.ALPHA_CUT_DISCARD
		gs.position = Vector3(rng.randf_range(-5.2, 2.3), 0.52, rng.randf_range(-2.6, 1.3))
		fireground_root.add_child(gs)
		fg_grass_tufts.append(gs)

	# 路肩草木火簇 + 客厅沙发主火 + 顶棚滚燃火舌 + 破门回燃爆燃火球！
	fg_brush_fires.clear()
	for bx in [-2.8, -1.5, -0.3, 0.9]:
		var fq := _make_fire_quad(Vector2(2.0, 2.2), Vector3(bx, 1.15, -0.6), 1.15)
		fireground_root.add_child(fq)
		fg_brush_fires.append(fq)

	fg_living_fires.clear()
	for lx in [9.4, 10.6, 11.8]:
		var lfq := _make_fire_quad(Vector2(2.5, 2.8), Vector3(lx, 1.55, -1.1), 1.35)
		fireground_root.add_child(lfq)
		fg_living_fires.append(lfq)

	fg_rollover_fire = _make_fire_quad(Vector2(5.8, 1.35), Vector3(9.6, 3.35, -0.4), 1.1)
	fg_rollover_fire.rotation_degrees = Vector3(0.0, 0.0, 180.0) # 贴顶翻滚火舌！
	fireground_root.add_child(fg_rollover_fire)

	fg_backdraft_fire = _make_fire_quad(Vector2(3.8, 2.8), Vector3(2.2, 1.65, -0.2), 0.0)
	fg_backdraft_fire.visible = false
	fireground_root.add_child(fg_backdraft_fire)

	# 客厅上层烟气界面层（严守第一版文档 §8.1：清晰烟层亮线 z_smoke！）
	fg_smoke_plane = MeshInstance3D.new()
	var sqm := QuadMesh.new(); sqm.size = Vector2(8.2, 3.6)
	fg_smoke_plane.mesh = sqm
	var smat := ShaderMaterial.new(); smat.shader = SMOKE_SHADER
	smat.set_shader_parameter("smoke_height_ratio", 0.45)
	smat.set_shader_parameter("smoke_temp_c", 545.0)
	fg_smoke_plane.material_override = smat
	fg_smoke_plane.position = Vector3(10.0, 2.05, 0.35)
	fireground_root.add_child(fg_smoke_plane)

	# 《REPLACED》灵魂光影：客厅后窗暖橙火光体积丁达尔光束 vs 主卧后窗冷青月光体积丁达尔光束！
	# 注意：Godot SpotLight3D 默认朝 -Z，必须旋转 Y=180° 才能从后窗外(Z=-5.2)穿过窗棂朝镜头(+Z)投射条纹体积光柱！
	fg_godray_orange = SpotLight3D.new()
	fg_godray_orange.position = Vector3(10.0, 3.3, -5.2)
	fg_godray_orange.rotation_degrees = Vector3(-16.0, 180.0, 0.0)
	fg_godray_orange.light_color = Color(1.0, 0.48, 0.12)
	fg_godray_orange.light_energy = 14.0
	fg_godray_orange.light_volumetric_fog_energy = 3.6
	fg_godray_orange.spot_range = 18.0; fg_godray_orange.spot_angle = 38.0
	fg_godray_orange.shadow_enabled = true
	fireground_root.add_child(fg_godray_orange)

	var godray_cyan := SpotLight3D.new()
	godray_cyan.position = Vector3(17.5, 3.5, -5.2)
	godray_cyan.rotation_degrees = Vector3(-18.0, 172.0, 0.0)
	godray_cyan.light_color = Color(0.32, 0.76, 1.0)
	godray_cyan.light_energy = 5.2
	godray_cyan.light_volumetric_fog_energy = 1.35
	godray_cyan.spot_range = 17.0; godray_cyan.spot_angle = 36.0
	godray_cyan.shadow_enabled = true
	fireground_root.add_child(godray_cyan)

	# 室内冷蓝环境轮廓补光（确保浓烟暗室中角色剪影与破损家具层次分明！）
	var bedroom_fill := OmniLight3D.new()
	bedroom_fill.position = Vector3(16.8, 2.4, 1.8)
	bedroom_fill.light_color = Color(0.34, 0.62, 0.92)
	bedroom_fill.light_energy = 2.8; bedroom_fill.omni_range = 9.5
	fireground_root.add_child(bedroom_fill)

	fg_fire_light = OmniLight3D.new()
	fg_fire_light.position = Vector3(10.2, 2.0, 0.0)
	fg_fire_light.light_color = Color(1.0, 0.42, 0.08)
	fg_fire_light.light_energy = 7.2
	fg_fire_light.omni_range = 14.0
	fireground_root.add_child(fg_fire_light)

	var street_lamp := SpotLight3D.new()
	street_lamp.position = Vector3(-5.2, 5.8, 0.6)
	street_lamp.rotation_degrees = Vector3(-75.0, 0.0, 0.0)
	street_lamp.light_color = Color(1.0, 0.76, 0.44)
	street_lamp.light_energy = 6.5; street_lamp.light_volumetric_fog_energy = 1.5
	street_lamp.spot_range = 14.0; street_lamp.spot_angle = 48.0
	fireground_root.add_child(street_lamp)

	# 主角 1 号员 + 搭档王班长（双人内攻编组！）+ 主卧被困 78 岁王大爷！
	fg_player_anim = _spawn_ff(fireground_root, Vector3(-6.8, 1.02, 0.35), "idle")
	fg_buddy_anim = _spawn_ff(fireground_root, Vector3(-8.1, 1.02, -0.25), "idle")

	fg_elder_sp = Sprite3D.new()
	fg_elder_sp.texture = _load_tex("res://assets/textures/victim_elder.png")
	fg_elder_sp.pixel_size = 0.014
	fg_elder_sp.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	fg_elder_sp.shaded = true
	fg_elder_sp.position = Vector3(16.8, 0.95, -0.5)
	fireground_root.add_child(fg_elder_sp)

	fg_headlamp = SpotLight3D.new()
	fg_headlamp.light_color = Color(0.95, 0.97, 1.0)
	fg_headlamp.light_energy = 5.2; fg_headlamp.light_volumetric_fog_energy = 1.6
	fg_headlamp.spot_range = 9.5; fg_headlamp.spot_angle = 25.0
	fg_headlamp.rotation_degrees = Vector3(4.0, -90.0, 0.0)
	fireground_root.add_child(fg_headlamp)

	# 水枪射流 + 拖地加压水带 + 像素白雾蒸汽 / 破门木屑火星 / 门缝倒吸黑烟粒子！
	fg_water_mi = MeshInstance3D.new(); fg_water_mi.mesh = ImmediateMesh.new()
	fg_water_mat = ShaderMaterial.new(); fg_water_mat.shader = WATER_SHADER
	fg_water_mi.material_override = fg_water_mat
	fireground_root.add_child(fg_water_mi)

	fg_hose_mi = MeshInstance3D.new(); fg_hose_mi.mesh = ImmediateMesh.new()
	var hm := StandardMaterial3D.new(); hm.albedo_color = Color(0.84, 0.18, 0.12); hm.roughness = 0.55
	fg_hose_mi.material_override = hm
	fireground_root.add_child(fg_hose_mi)

	fg_steam_p = _make_puff_particles(Color(0.86, 0.92, 0.96, 0.45), 70, 1.25)
	fg_steam_p.emitting = false
	fireground_root.add_child(fg_steam_p)

	fg_smoke_p = _make_puff_particles(Color(0.08, 0.09, 0.11, 0.78), 55, 2.6)
	fg_smoke_p.position = Vector3(3.15, 2.15, 0.2)
	fg_smoke_p.emitting = true
	fireground_root.add_child(fg_smoke_p)

	fg_splinter_p = GPUParticles3D.new()
	fg_splinter_p.amount = 48; fg_splinter_p.lifetime = 0.65; fg_splinter_p.one_shot = true; fg_splinter_p.explosiveness = 0.95
	fg_splinter_p.emitting = false
	var spm := ParticleProcessMaterial.new()
	spm.direction = Vector3(1.0, 0.6, 0.0); spm.spread = 68.0
	spm.initial_velocity_min = 4.5; spm.initial_velocity_max = 9.5; spm.gravity = Vector3(0.0, -14.0, 0.0)
	fg_splinter_p.process_material = spm
	var sbox := BoxMesh.new(); sbox.size = Vector3(0.08, 0.05, 0.05)
	var sm_spark := StandardMaterial3D.new()
	sm_spark.albedo_color = Color(1.0, 0.72, 0.22); sm_spark.emission_enabled = true
	sm_spark.emission = Color(1.0, 0.52, 0.10); sm_spark.emission_energy_multiplier = 4.5
	sbox.material = sm_spark
	fg_splinter_p.draw_pass_1 = sbox
	fireground_root.add_child(fg_splinter_p)


func _spawn_ff(parent: Node3D, pos: Vector3, anim: String) -> AnimatedSprite3D:
	var a := AnimatedSprite3D.new()
	a.sprite_frames = sprite_frames
	a.play(anim)
	a.pixel_size = 0.0195
	a.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	a.shaded = true
	a.position = pos
	parent.add_child(a)
	return a


func _make_fire_quad(sz: Vector2, pos: Vector3, inten: float) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var qm := QuadMesh.new(); qm.size = sz
	mi.mesh = qm
	var sm := ShaderMaterial.new(); sm.shader = FIRE_SHADER
	sm.set_shader_parameter("intensity", inten)
	sm.set_shader_parameter("seed", pos.x * 1.37)
	mi.material_override = sm
	mi.position = pos
	return mi


func _make_puff_particles(col: Color, amt: int, life: float) -> GPUParticles3D:
	var p := GPUParticles3D.new()
	p.amount = amt; p.lifetime = life
	var pm := ParticleProcessMaterial.new()
	pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	pm.emission_sphere_radius = 0.45
	pm.direction = Vector3(-0.3, 0.85, 0.0); pm.spread = 45.0
	pm.initial_velocity_min = 1.1; pm.initial_velocity_max = 2.6
	pm.gravity = Vector3(-0.2, 0.55, 0.0)
	pm.scale_min = 0.65; pm.scale_max = 1.45
	p.process_material = pm
	var qm := QuadMesh.new(); qm.size = Vector2(1.15, 1.15)
	var m := StandardMaterial3D.new()
	m.albedo_texture = WorldBuilderScript.make_pixel_puff_texture(col, 32)
	m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	qm.material = m
	p.draw_pass_1 = qm
	return p


func _enter_act(new_act: String) -> void:
	act = new_act
	garage_root.visible = (new_act == "garage")
	fireground_root.visible = (new_act in ["fireground", "aar"])
	visor_rect.visible = (new_act == "visor_transition")
	aar_card.visible = (new_act == "aar")

	match new_act:
		"garage":
			garage_alarm_on = false
			garage_turnout_s = 0.0
			garage_player_x = 0.6
			garage_geared = false
			garage_boarding = false
			garage_rollout_t = 0.0
			g_hero_truck.position = Vector3(-1.4, 0.0, -0.2)
			if g_cab_door != null: g_cab_door.rotation_degrees = Vector3.ZERO
			for sd in g_shutters: (sd as Node3D).position.y = 0.0
			g_alarm_r.light_energy = 0.0; g_alarm_b.light_energy = 0.0
			g_player_anim.visible = true; g_player_anim.position = Vector3(0.6, 0.96, 1.25); g_player_anim.play("idle")
			var bpos := [Vector3(-3.4, 0.96, 1.5), Vector3(-6.8, 0.96, 1.3), Vector3(1.8, 0.96, -1.8)]
			for i in range(g_buddies.size()):
				g_buddies[i].visible = true; g_buddies[i].position = bpos[i]; g_buddies[i].play("idle")
			_flash_banner("小北消防站 · 夜班待命   [A/D] 走动   [E] 拉响出警演练 / 接警", 3.5)
		"visor_transition":
			visor_t = 0.0
			if host_audio != null:
				host_audio.set_action_audio_state(false, 0.0, false, 0.6, false)
		"fireground":
			fg_player_x = -6.8
			fg_crouching = false
			fg_carrying_elder = false
			fg_elder_rescued = false
			fg_tool = "nozzle_jet"
			fg_spraying = false
			fg_breach_timer = 0.0
			fg_tactical_overview = false
			scba_mpa = 28.0; stamina = 96.0; water_tank_l = 5000.0
			brush_fire_hp = 1.0
			entry_door_open = false; entry_door_cooled = 0.0; entry_door_temp_checked = false; backdraft_blast_t = 0.0
			living_fire_hp = 1.0; living_temp_c = 545.0; living_smoke_h = 1.25
			bedroom_door_open = false; elder_fed = 0.34
			if fg_entry_door_piv != null: fg_entry_door_piv.rotation_degrees = Vector3.ZERO
			if fg_bed_door_piv != null: fg_bed_door_piv.rotation_degrees = Vector3.ZERO
			fg_elder_sp.visible = true
			_flash_banner("东巷 14 号 · 民房火灾   [1] 直流  [2] 喷雾盾  [3/F] 重斧破拆  [Ctrl] 低姿俯蹲  [Tab] 剖面战术镜", 4.5)
		"aar":
			if host_audio != null:
				host_audio.set_action_audio_state(false, 0.0, false, 0.0, false)
			_rebuild_aar_card()


func _flash_banner(txt: String, dur: float = 3.0) -> void:
	banner_text = txt
	banner_t = dur


func _unhandled_input(event: InputEvent) -> void:
	if not active:
		return
	if event is InputEventKey:
		var ke := event as InputEventKey
		if ke.pressed and not ke.echo:
			if ke.keycode == KEY_ESCAPE:
				set_active(false)
				exit_to_title_requested.emit()
				return
			if act == "garage":
				if ke.keycode == KEY_E:
					_interact_garage()
			elif act == "fireground":
				if ke.keycode == KEY_1: fg_tool = "nozzle_jet"
				elif ke.keycode == KEY_2: fg_tool = "nozzle_spray"
				elif ke.keycode == KEY_3: fg_tool = "axe"
				elif ke.keycode == KEY_Q:
					fg_tool = "nozzle_spray" if fg_tool == "nozzle_jet" else "nozzle_jet"
				elif ke.keycode == KEY_TAB:
					fg_tactical_overview = not fg_tactical_overview
				elif ke.keycode == KEY_M:
					open_blueprint_requested.emit()
				elif ke.keycode == KEY_C and absf(fg_player_x - 2.6) < 1.6 and not entry_door_open:
					entry_door_temp_checked = true
					_flash_banner("🌡 门把滚烫！门缝倒吸黑烟——回燃临界！先用 [右键/2] 脉冲水雾降温再按 [F] 破拆！", 3.8)
				elif ke.keycode == KEY_F:
					_trigger_axe_swing()
				elif ke.keycode == KEY_E:
					_interact_fireground()

	if act == "fireground" and event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			fg_spraying = mb.pressed and not fg_carrying_elder
		elif mb.button_index == MOUSE_BUTTON_RIGHT:
			if mb.pressed and not fg_carrying_elder:
				fg_tool = "nozzle_spray"
				fg_spraying = true
			else:
				fg_spraying = false


func _interact_garage() -> void:
	if not garage_alarm_on:
		garage_alarm_on = true
		if host_audio != null: host_audio.play_radio_squelch("critical")
		_flash_banner("🔔 119 一级火警：东巷 14 号住宅起火被困！全班 30s 着装登车！（禁暂停）", 3.6)
	elif not garage_geared:
		garage_geared = true
		g_player_anim.play("don_gear")
		_flash_banner("🦺 空呼头盔穿戴完毕！冲向 5+1 主战车按 [E] 拉门登车！", 2.6)
	elif not garage_boarding:
		garage_boarding = true
		garage_rollout_t = 0.0
		_flash_banner("🚒 全员登车！卷帘门升起 · 5+1 泡沫主战车轰鸣出库！", 2.8)


func _trigger_axe_swing() -> void:
	if fg_carrying_elder or fg_breach_timer > 0.0:
		return
	fg_tool = "axe"
	fg_spraying = false
	fg_breach_timer = 0.52
	fg_breach_hit_done = false
	fg_player_anim.play("axe_breach")


func _interact_fireground() -> void:
	# 在主卧抱起 78 岁王大爷！
	if not fg_carrying_elder and not fg_elder_rescued and bedroom_door_open and absf(fg_player_x - 16.4) < 1.8:
		fg_carrying_elder = true
		fg_spraying = false
		fg_elder_sp.visible = false
		_flash_banner("🛟 已背起 78 岁王大爷！速度 -35% · 空呼耗气加剧，迅速向左撤出屋外安全区！", 4.0)
		if host_audio != null: host_audio.play_command_confirm()


func _process(delta: float) -> void:
	if not active:
		return
	# 《REPLACED》重击顿帧（Hit-Stop）！
	if fg_hitstop_s > 0.0:
		fg_hitstop_s -= delta
		hud_canvas.queue_redraw()
		return

	if banner_t > 0.0:
		banner_t = maxf(0.0, banner_t - delta)
	fg_cam_shake = maxf(0.0, fg_cam_shake - delta * 2.8)

	match act:
		"garage": _process_garage(delta)
		"visor_transition":
			visor_t += delta
			if visor_t >= 2.6:
				_enter_act("fireground")
		"fireground": _process_fireground(delta)

	hud_canvas.queue_redraw()


func _process_garage(delta: float) -> void:
	var t := Time.get_ticks_msec() / 1000.0
	if garage_alarm_on:
		garage_turnout_s += delta
		g_alarm_r.light_energy = 6.5; g_alarm_b.light_energy = 6.5
		g_alarm_r.rotation_degrees.y = t * 340.0
		g_alarm_b.rotation_degrees.y = t * 340.0 + 180.0
		# 王班长、老周、小李同步全速奔跑登车！（告别单人空荡车库！）
		var targets := [-1.2, -5.8, -0.6]
		for i in range(g_buddies.size()):
			var b: AnimatedSprite3D = g_buddies[i]
			if not b.visible: continue
			var tx: float = targets[i]
			if absf(b.position.x - tx) > 0.25:
				var dir_s: float = signf(tx - b.position.x)
				b.position.x += dir_s * 3.8 * delta
				b.flip_h = dir_s < 0.0
				if b.animation != "run": b.play("run")
			else:
				b.visible = false # 已钻进消防车就位！

	if not garage_boarding:
		var mv: float = 0.0
		if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT): mv -= 1.0
		if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT): mv += 1.0
		if absf(mv) > 0.01:
			garage_player_x = clampf(garage_player_x + mv * 4.4 * delta, -9.5, 2.2)
			g_player_anim.flip_h = mv < 0.0
			if g_player_anim.animation != "run": g_player_anim.play("run")
		elif g_player_anim.animation == "run":
			g_player_anim.play("idle")
		g_player_anim.position.x = garage_player_x

		if not garage_alarm_on:
			world_prompt_anchor = Vector3(garage_player_x, 2.15, 1.25)
			world_prompt_text = "[E] 触发 119 紧急警铃"
			world_prompt_sub = "测试全班组 30s 着装登车"
		elif not garage_geared:
			world_prompt_anchor = Vector3(0.1, 2.25, -2.5)
			world_prompt_text = "[E] 穿戴空呼与头盔"
			world_prompt_sub = "倒计时 %.1fs" % maxf(0.0, 30.0 - garage_turnout_s)
		else:
			world_prompt_anchor = Vector3(-0.8, 2.15, 1.5)
			world_prompt_text = "[E] 拉门登 5+1 主战车"
			world_prompt_sub = "全班已就位 · 立即发车"
	else:
		world_prompt_text = ""
		garage_rollout_t += delta
		if garage_rollout_t < 0.45 and g_cab_door != null:
			g_cab_door.rotation_degrees.y = lerpf(0.0, -72.0, garage_rollout_t / 0.45)
		else:
			g_player_anim.visible = false
			if g_cab_door != null:
				g_cab_door.rotation_degrees.y = lerpf(-72.0, 0.0, clampf((garage_rollout_t - 0.45) / 0.3, 0.0, 1.0))
		var sh_u: float = clampf((garage_rollout_t - 0.2) / 1.0, 0.0, 1.0)
		for sd in g_shutters:
			(sd as Node3D).position.y = sh_u * 3.7
		if garage_rollout_t > 0.65:
			var step_d: float = delta * 5.2
			g_hero_truck.position += g_hero_truck.global_transform.basis.x.normalized() * step_d
			for wp in g_wheels:
				(wp as Node3D).rotation_degrees.z -= step_d * 130.0
		if garage_rollout_t >= 2.2:
			_enter_act("visor_transition")
			return

	if host_audio != null:
		host_audio.set_action_audio_state(false, 0.0, garage_alarm_on and not garage_boarding, 0.85 if garage_boarding else 0.15, false)

	if host_camera != null:
		var want_p := Vector3(lerpf(-2.4, garage_player_x * 0.5 - 1.2, 0.5), 2.55, 10.2)
		host_camera.position = host_camera.position.lerp(want_p, minf(1.0, delta * 5.0))
		host_camera.look_at(Vector3(want_p.x - 0.4, 1.85, -1.2), Vector3.UP)
		_sync_dof(host_camera, 11.5)


func _process_fireground(delta: float) -> void:
	var t := Time.get_ticks_msec() / 1000.0

	# 1. 52 丛透明像素枯草随 6.5m/s 夜风摇曳！
	for i in range(fg_grass_tufts.size()):
		fg_grass_tufts[i].rotation_degrees.z = sin(t * 3.8 + float(i) * 0.7) * 6.5 - 4.0

	# 2. 破拆重斧动作帧与 0.10s 顿帧判定！
	if fg_breach_timer > 0.0:
		fg_breach_timer -= delta
		if not fg_breach_hit_done and fg_breach_timer <= 0.24:
			fg_breach_hit_done = true
			_resolve_axe_breach_impact()

	# 3. 移动、低姿俯蹲、后坐力与门锁阻挡！
	fg_crouching = (Input.is_key_pressed(KEY_CTRL) or Input.is_key_pressed(KEY_S)) and not fg_carrying_elder and fg_breach_timer <= 0.0
	var mv: float = 0.0
	if fg_breach_timer <= 0.0:
		if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT): mv -= 1.0
		if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT): mv += 1.0

	var max_x: float = 2.65 if not entry_door_open else (13.65 if not bedroom_door_open else 19.2)
	var spd: float = 2.55 if fg_carrying_elder else (1.85 if fg_crouching else (2.4 if fg_spraying else 4.35))
	var recoil_push: float = (-0.55 * delta) if (fg_spraying and fg_tool == "nozzle_jet" and not fg_crouching) else 0.0
	fg_player_x = clampf(fg_player_x + mv * spd * delta + recoil_push, -8.5, max_x)

	# 角色动画状态机切换
	if fg_breach_timer <= 0.0:
		if fg_carrying_elder:
			if fg_player_anim.animation != "carry": fg_player_anim.play("carry")
			if absf(mv) < 0.01: fg_player_anim.pause()
			else: fg_player_anim.play()
			fg_player_anim.flip_h = mv < 0.0
		elif fg_crouching:
			if fg_player_anim.animation != "crouch": fg_player_anim.play("crouch")
			fg_player_anim.flip_h = false
		elif fg_spraying:
			if fg_player_anim.animation != "nozzle": fg_player_anim.play("nozzle")
			fg_player_anim.flip_h = false
		elif absf(mv) > 0.01:
			if fg_player_anim.animation != "run": fg_player_anim.play("run")
			fg_player_anim.flip_h = mv < 0.0
		else:
			if fg_player_anim.animation != "idle": fg_player_anim.play("idle")

	var py: float = 1.02 if fg_player_x < 3.0 else 1.24 # 踏上东巷 14 号台阶！
	fg_player_anim.position = Vector3(fg_player_x, py, 0.35)
	fg_headlamp.position = Vector3(fg_player_x + (0.25 if not fg_player_anim.flip_h else -0.25), py + 0.48, 0.45)

	# 搭档王班长双人跟随协同（守住内攻 ≥2 人安全铁律！）
	var buddy_target_x: float = fg_player_x - 1.45
	if absf(fg_buddy_anim.position.x - buddy_target_x) > 0.25:
		var bd: float = signf(buddy_target_x - fg_buddy_anim.position.x)
		fg_buddy_anim.position.x += bd * 3.7 * delta
		fg_buddy_anim.flip_h = bd < 0.0
		if fg_buddy_anim.animation != "run": fg_buddy_anim.play("run")
	else:
		if fg_buddy_anim.animation != "idle": fg_buddy_anim.play("idle")
	fg_buddy_anim.position.y = 1.02 if fg_buddy_anim.position.x < 3.0 else 1.24

	# 4. 水枪射流对抗草火、门缝冷却与客厅滚燃火魔！
	var steam_lvl: float = 0.0
	var wf_im := fg_water_mi.mesh as ImmediateMesh
	wf_im.clear_surfaces()
	if fg_spraying and water_tank_l > 0.0:
		var is_spray: bool = (fg_tool == "nozzle_spray")
		water_tank_l = maxf(0.0, water_tank_l - (3.8 if is_spray else 6.4) * delta)
		var p0 := Vector3(fg_player_x + 0.52, py + 0.08, 0.36)
		var reach: float = 5.4 if is_spray else 8.2
		var p1 := Vector3(fg_player_x + reach, py + (0.95 if is_spray else 0.32), -0.25)
		fg_water_mat.set_shader_parameter("stream_mode", 2.0 if is_spray else 0.0)
		fg_water_mat.set_shader_parameter("active_strength", 1.25)
		var w1: float = 1.25 if is_spray else 0.32
		wf_im.surface_begin(Mesh.PRIMITIVE_TRIANGLE_STRIP)
		wf_im.surface_set_uv(Vector2(0, 0)); wf_im.surface_add_vertex(p0 + Vector3(0, -0.06, 0))
		wf_im.surface_set_uv(Vector2(0, 1)); wf_im.surface_add_vertex(p0 + Vector3(0, 0.06, 0))
		wf_im.surface_set_uv(Vector2(1, 0)); wf_im.surface_add_vertex(p1 + Vector3(0, -w1 * 0.5, 0))
		wf_im.surface_set_uv(Vector2(1, 1)); wf_im.surface_add_vertex(p1 + Vector3(0, w1, 0))
		wf_im.surface_end()

		# 判定命中路肩草火 vs 锁闭入户门冷却 vs 客厅火核/滚燃！
		if fg_player_x < 1.5 and brush_fire_hp > 0.0:
			brush_fire_hp = maxf(0.0, brush_fire_hp - 0.52 * delta)
			fg_steam_p.position = Vector3(minf(1.2, fg_player_x + 3.8), 1.1, -0.4)
			steam_lvl = 0.85
		elif not entry_door_open and absf(fg_player_x - 1.5) < 2.4 and is_spray:
			entry_door_cooled = minf(1.0, entry_door_cooled + 0.55 * delta)
			fg_steam_p.position = Vector3(3.1, 2.0, 0.1)
			steam_lvl = 0.65
		elif entry_door_open and fg_player_x > 3.2 and living_fire_hp > 0.0:
			var d_fire: float = 0.19 if not is_spray else 0.14
			living_fire_hp = maxf(0.0, living_fire_hp - d_fire * delta)
			living_temp_c = maxf(95.0, living_temp_c - (68.0 if is_spray else 35.0) * delta)
			living_smoke_h = minf(2.65, living_smoke_h + (0.28 if is_spray else 0.08) * delta)
			fg_steam_p.position = Vector3(minf(11.5, fg_player_x + 4.2), 1.85, -0.5)
			steam_lvl = 1.0
	fg_steam_p.emitting = steam_lvl > 0.1

	# 5. 回燃冲击波、客厅烟层热伤与空呼耗气！
	if backdraft_blast_t > 0.0:
		backdraft_blast_t = maxf(0.0, backdraft_blast_t - delta)
		fg_backdraft_fire.visible = true
		(fg_backdraft_fire.material_override as ShaderMaterial).set_shader_parameter("intensity", clampf(backdraft_blast_t * 1.4, 0.0, 1.5))
		if not fg_crouching and absf(fg_player_x - 2.4) < 2.5:
			stamina = maxf(12.0, stamina - 26.0 * delta)
			fg_player_x -= 1.8 * delta
	else:
		fg_backdraft_fire.visible = false

	# 站在客厅 <1.5m 热烟层下不俯蹲将持续掉体力！
	if fg_player_x > 5.6 and fg_player_x < 14.2 and living_smoke_h < 1.55 and not fg_crouching and living_fire_hp > 0.15:
		stamina = maxf(10.0, stamina - 9.5 * delta)

	var air_drain: float = 0.22 * (1.6 if fg_carrying_elder else (1.25 if fg_spraying else 1.0))
	scba_mpa = maxf(0.0, scba_mpa - air_drain * delta)
	elder_fed = minf(1.0, elder_fed + (0.012 if living_fire_hp > 0.2 else 0.003) * delta)

	# 同步火焰高度、烟层 Shader、水带拖尾与世界空间浮动提示！
	for bf in fg_brush_fires:
		bf.visible = brush_fire_hp > 0.04
		(bf.material_override as ShaderMaterial).set_shader_parameter("intensity", brush_fire_hp * 1.2)
	for lf in fg_living_fires:
		lf.visible = living_fire_hp > 0.04
		(lf.material_override as ShaderMaterial).set_shader_parameter("intensity", living_fire_hp * 1.4)
	fg_rollover_fire.visible = living_temp_c > 380.0 and living_fire_hp > 0.15
	(fg_rollover_fire.material_override as ShaderMaterial).set_shader_parameter("intensity", clampf((living_temp_c - 360.0) / 180.0, 0.0, 1.4))

	var sm_sh := fg_smoke_plane.material_override as ShaderMaterial
	sm_sh.set_shader_parameter("smoke_height_ratio", clampf(living_smoke_h / 3.2, 0.15, 0.92))
	sm_sh.set_shader_parameter("smoke_temp_c", living_temp_c)
	fg_smoke_p.emitting = not entry_door_open or living_fire_hp > 0.15
	fg_fire_light.light_energy = maxf(0.8, living_fire_hp * 7.5 + sin(t * 16.0) * 0.8)
	fg_godray_orange.light_energy = maxf(2.2, living_fire_hp * 11.5)

	# 动态拖地红水带从消防车一路连到主角腰间！
	var hpts: Array[Vector3] = [
		Vector3(-7.6, 0.14, 1.1),
		Vector3(lerpf(-7.6, fg_player_x, 0.35), 0.14, 0.72),
		Vector3(lerpf(-7.6, fg_player_x, 0.72), py - 0.82, 0.48),
		Vector3(fg_player_x - 0.18, py - 0.25, 0.38),
	]
	WorldBuilderScript.update_ribbon_hose(fg_hose_mi, hpts, 0.075)

	_update_fireground_world_prompt()

	# 背着王大爷撤出屋外安全区（X < 1.2）即刻获胜进入红黑战评！
	if fg_carrying_elder and fg_player_x < 1.2:
		fg_elder_rescued = true
		_enter_act("aar")
		return

	if host_audio != null:
		host_audio.set_fire_intensity(maxf(brush_fire_hp * 0.5, living_fire_hp))
		host_audio.set_action_audio_state(fg_spraying, steam_lvl, false, 0.25, scba_mpa < 5.5)

	# 《REPLACED》无缝双尺度电影相机：近景跟拍 vs [Tab] 全楼剖面战术镜！
	if host_camera != null:
		var shk := Vector3(randf_range(-1, 1), randf_range(-1, 1), 0.0) * fg_cam_shake * 0.22
		var want_pos: Vector3
		var want_look: Vector3
		if fg_tactical_overview:
			want_pos = Vector3(6.8, 3.2, 18.8)
			want_look = Vector3(6.8, 2.0, -0.5)
			_sync_dof(host_camera, 19.0)
		else:
			want_pos = Vector3(fg_player_x + 1.85, py + 0.95, 7.65) + shk
			want_look = Vector3(fg_player_x + 2.15, py + 0.65, -0.45)
			_sync_dof(host_camera, 8.2)
		host_camera.position = host_camera.position.lerp(want_pos, minf(1.0, delta * 5.2))
		host_camera.look_at(want_look, Vector3.UP)


func _resolve_axe_breach_impact() -> void:
	# 1. 破拆入户防盗门（含回燃博弈判定！）
	if not entry_door_open and absf(fg_player_x - 2.35) < 1.55:
		entry_door_open = true
		fg_hitstop_s = 0.10 # 《REPLACED》标志性顿帧！
		fg_cam_shake = 1.0
		if fg_entry_door_piv != null:
			fg_entry_door_piv.rotation_degrees.y = 82.0
		fg_splinter_p.position = Vector3(3.25, 1.65, 0.2)
		fg_splinter_p.restart()
		if host_audio != null: host_audio.play_heavy_breach_impact()
		if entry_door_cooled < 0.40:
			# 未做水雾门控冷却 → 触发凶猛回燃火球喷出！
			backdraft_blast_t = 1.45
			if host_audio != null: host_audio.play_backdraft_blast()
			_flash_banner("💥 未冷却直接破门触发回燃爆燃！快按 [Ctrl/S] 低姿俯蹲闪避热浪！", 3.6)
		else:
			_flash_banner("✅ 专业门控破拆成功！水雾已抑制回燃，低姿推进压制客厅滚燃！", 3.4)
	# 2. 破拆主卧房门救人！
	elif entry_door_open and not bedroom_door_open and absf(fg_player_x - 13.35) < 1.55:
		bedroom_door_open = true
		fg_hitstop_s = 0.09
		fg_cam_shake = 0.85
		if fg_bed_door_piv != null:
			fg_bed_door_piv.rotation_degrees.y = 84.0
		fg_splinter_p.position = Vector3(14.2, 1.65, 0.2)
		fg_splinter_p.restart()
		if host_audio != null: host_audio.play_heavy_breach_impact()
		_flash_banner("🚪 主卧门已破开！靠近床边按 [E] 背负 78 岁王大爷撤离！", 3.4)


func _update_fireground_world_prompt() -> void:
	world_prompt_text = ""
	world_prompt_sub = ""
	if fg_carrying_elder:
		world_prompt_anchor = Vector3(fg_player_x, 2.65, 0.35)
		world_prompt_text = "◀ [A] 背负老人撤回屋外安全区"
		world_prompt_sub = "王大爷 FED %.0f%%" % (elder_fed * 100.0)
	elif brush_fire_hp > 0.12 and fg_player_x < 1.2:
		world_prompt_anchor = Vector3(-1.4, 2.25, -0.4)
		world_prompt_text = "[左键按住] 高压水枪扑灭路肩草火"
		world_prompt_sub = "打通入户门阵地"
	elif not entry_door_open and absf(fg_player_x - 2.2) < 2.2:
		world_prompt_anchor = Vector3(3.1, 2.55, 0.2)
		if entry_door_cooled < 0.40:
			world_prompt_text = "[C] 试温   [右键按住] 脉冲水雾防回燃"
			world_prompt_sub = "冷却进度 %d%% · 直接 [F] 破门将引发回燃！" % int(clampf(entry_door_cooled / 0.40, 0.0, 1.0) * 100.0)
		else:
			world_prompt_text = "[F] 重斧破拆防盗门"
			world_prompt_sub = "门体已冷却安全"
	elif entry_door_open and living_fire_hp > 0.18 and fg_player_x > 3.2 and fg_player_x < 12.5:
		world_prompt_anchor = Vector3(9.8, 2.75, -0.4)
		world_prompt_text = "[左键] 直流灭主火  [右键] 水雾顶住滚燃"
		world_prompt_sub = "上层烟温 %d℃ · 烟层 %.1fm（[Ctrl] 俯蹲）" % [int(living_temp_c), living_smoke_h]
	elif entry_door_open and not bedroom_door_open and absf(fg_player_x - 13.2) < 2.0:
		world_prompt_anchor = Vector3(14.1, 2.55, 0.2)
		world_prompt_text = "[F] 重斧破开主卧房门"
		world_prompt_sub = "内有 78 岁老人被困"
	elif bedroom_door_open and not fg_carrying_elder and absf(fg_player_x - 16.4) < 2.2:
		world_prompt_anchor = Vector3(16.8, 2.25, -0.4)
		world_prompt_text = "[E] 背负王大爷撤离火场"
		world_prompt_sub = "FED 中毒剂量 %.0f%%" % (elder_fed * 100.0)


func _sync_dof(cam: Camera3D, focus_d: float) -> void:
	if cam.attributes is CameraAttributesPractical:
		var ca := cam.attributes as CameraAttributesPractical
		ca.dof_blur_near_enabled = true
		ca.dof_blur_near_distance = maxf(2.2, focus_d - 4.2) # 只虚化 Z=+3.8 贴脸暗色前景剪影，保证人物 100% 锐利！
		ca.dof_blur_far_distance = focus_d + 11.0
		ca.dof_blur_amount = 0.045


# ==============================================================================
# PURE 《REPLACED》 DIEGETIC CORNER HUD (ZERO BIG TEXT PANELS!)
# ==============================================================================
func _build_minimalist_replaced_hud() -> void:
	hud_layer = CanvasLayer.new()
	hud_layer.layer = 15
	add_child(hud_layer)

	hud_canvas = Control.new()
	hud_canvas.theme = cjk_theme
	hud_canvas.set_anchors_preset(Control.PRESET_FULL_RECT)
	hud_canvas.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud_canvas.draw.connect(_draw_replaced_hud)
	hud_layer.add_child(hud_canvas)

	visor_rect = ColorRect.new()
	visor_rect.set_anchors_preset(Control.PRESET_FULL_RECT)
	var vm := ShaderMaterial.new(); vm.shader = VISOR_CG_SHADER
	visor_rect.material = vm
	visor_rect.visible = false
	hud_canvas.add_child(visor_rect)

	# 仅在任务结算瞬间居中弹出极简红黑战评档案
	aar_card = PanelContainer.new()
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.03, 0.035, 0.045, 0.95)
	sb.border_color = Color(0.95, 0.32, 0.14, 0.95)
	sb.set_border_width_all(2)
	sb.set_content_margin_all(18)
	aar_card.add_theme_stylebox_override("panel", sb)
	aar_card.set_anchors_preset(Control.PRESET_CENTER)
	aar_card.offset_left = -330; aar_card.offset_right = 330
	aar_card.offset_top = -210; aar_card.offset_bottom = 210
	aar_card.visible = false
	hud_canvas.add_child(aar_card)
	aar_vbox = VBoxContainer.new()
	aar_vbox.add_theme_constant_override("separation", 10)
	aar_card.add_child(aar_vbox)


func _draw_replaced_hud() -> void:
	var vp: Vector2 = get_viewport().get_visible_rect().size
	if vp.x < 100.0: vp = Vector2(1440, 810)
	var font: Font = cjk_theme.default_font if (cjk_theme != null and cjk_theme.default_font != null) else ThemeDB.fallback_font
	var amber := Color(1.0, 0.48, 0.14, 0.96)
	var amber_dim := Color(1.0, 0.56, 0.22, 0.72)

	# 1. 纯净无按钮 2.39:1 宽银幕上下电影黑边！
	draw_bar(Rect2(0, 0, vp.x, 46))
	draw_bar(Rect2(0, vp.y - 46, vp.x, 46))

	if act == "visor_transition" or act == "aar":
		return

	# 2. 左上角《REPLACED》同款极简琥珀状态角标（空呼格 + 体力格，零废话！）
	var tl := Vector2(26, 62)
	var low_air: bool = scba_mpa < 5.5
	var air_col := Color(1.0, 0.20, 0.16) if low_air else amber
	# 6 格像素气压块
	var segs: int = 6
	var air_ratio: float = clampf(scba_mpa / 28.0, 0.0, 1.0)
	for i in range(segs):
		var on_s: bool = air_ratio >= float(i + 1) / float(segs) - 0.08
		var r := Rect2(tl.x + float(i) * 20.0, tl.y, 16.0, 10.0)
		hud_canvas.draw_rect(r, air_col if on_s else Color(0.18, 0.12, 0.10, 0.65), true)
	hud_canvas.draw_string(font, tl + Vector2(128, 10), "%.1f MPa" % scba_mpa, HORIZONTAL_ALIGNMENT_LEFT, -1, 12, air_col)

	# 细窄体力条
	hud_canvas.draw_rect(Rect2(tl.x, tl.y + 16, 116.0, 4.0), Color(0.16, 0.14, 0.12, 0.65), true)
	hud_canvas.draw_rect(Rect2(tl.x, tl.y + 16, 116.0 * clampf(stamina / 100.0, 0.0, 1.0), 4.0), Color(0.96, 0.78, 0.32), true)

	# 3. 左下角《REPLACED》同款单色复古橙像素器材剪影 + 微型键位标！
	if act == "fireground":
		var bl := Vector2(26, vp.y - 96)
		hud_canvas.draw_rect(Rect2(bl, Vector2(178, 38)), Color(0.04, 0.04, 0.05, 0.78), true)
		hud_canvas.draw_line(bl, bl + Vector2(178, 0), amber, 2.0)
		var tool_txt: String = "NOZZLE · 直流 [1]" if fg_tool == "nozzle_jet" else ("NOZZLE · 水雾盾 [2]" if fg_tool == "nozzle_spray" else "HALLIGAN · 重斧 [3/F]")
		hud_canvas.draw_string(font, bl + Vector2(10, 17), tool_txt, HORIZONTAL_ALIGNMENT_LEFT, -1, 12, amber)
		hud_canvas.draw_string(font, bl + Vector2(10, 32), "水罐 %dL  |  [Tab] 剖面  [M] 蓝图" % int(water_tank_l), HORIZONTAL_ALIGNMENT_LEFT, -1, 10, amber_dim)

	# 4. 世界空间浮动交互牌（完全复刻 replaced_ref_2.png 底部红橙双横线交互牌！）
	if world_prompt_text != "" and host_camera != null and not host_camera.is_position_behind(world_prompt_anchor):
		var sp := host_camera.unproject_position(world_prompt_anchor)
		sp.x = clampf(sp.x, 160.0, vp.x - 160.0)
		sp.y = clampf(sp.y, 90.0, vp.y - 95.0)
		var pw: float = 286.0
		var ph: float = 44.0 if world_prompt_sub != "" else 30.0
		var pr := Rect2(sp.x - pw * 0.5, sp.y - ph * 0.5, pw, ph)
		hud_canvas.draw_rect(pr, Color(0.03, 0.035, 0.045, 0.88), true)
		hud_canvas.draw_line(pr.position, pr.position + Vector2(pw, 0), amber, 2.0)
		hud_canvas.draw_line(Vector2(pr.position.x, pr.end.y), pr.end, amber, 2.0)
		hud_canvas.draw_string(font, Vector2(pr.position.x, pr.position.y + 19), world_prompt_text, HORIZONTAL_ALIGNMENT_CENTER, int(pw), 13, Color(1.0, 0.92, 0.80))
		if world_prompt_sub != "":
			hud_canvas.draw_string(font, Vector2(pr.position.x, pr.position.y + 36), world_prompt_sub, HORIZONTAL_ALIGNMENT_CENTER, int(pw), 10, amber_dim)

	# 5. 极简电影字幕条（底部黑边内居中显示，零遮挡画面！）
	if banner_t > 0.0 and banner_text != "":
		hud_canvas.draw_string(font, Vector2(0, vp.y - 17), banner_text, HORIZONTAL_ALIGNMENT_CENTER, int(vp.x), 13, Color(0.98, 0.84, 0.56))


func draw_bar(r: Rect2) -> void:
	hud_canvas.draw_rect(r, Color(0.01, 0.012, 0.018, 0.98), true)


func _rebuild_aar_card() -> void:
	for c in aar_vbox.get_children(): c.queue_free()
	var l_title := Label.new(); l_title.text = "战评  AFTER-ACTION REVIEW"
	l_title.add_theme_font_size_override("font_size", 20)
	l_title.add_theme_color_override("font_color", Color(1.0, 0.96, 0.92))
	aar_vbox.add_child(l_title)

	var l_sub := Label.new()
	l_sub.text = "东巷 14 号民房内攻搜救  ·  被困老人 1/1 成功背负救出\n登车耗时：%.1fs   ｜   剩余空呼：%.1f MPa   ｜   门控防回燃：%s\n\n记录已写入小北消防站档案 · 后果不可撤回\n策划 / 发起：Yang   ｜   制作：RichardChow" % [
		garage_turnout_s, scba_mpa, "标准脉冲降温破门" if entry_door_cooled >= 0.40 else "硬破遭遇回燃留痕"
	]
	l_sub.add_theme_font_size_override("font_size", 13)
	l_sub.add_theme_color_override("font_color", Color(0.90, 0.84, 0.78))
	aar_vbox.add_child(l_sub)

	var hb := HBoxContainer.new(); hb.add_theme_constant_override("separation", 12)
	aar_vbox.add_child(hb)
	var b1 := Button.new(); b1.text = "↻ 再战一轮（小北站车库出警）"
	b1.pressed.connect(func(): _enter_act("garage"))
	hb.add_child(b1)
	var b2 := Button.new(); b2.text = "↩ 返回主标题"
	b2.pressed.connect(func(): set_active(false); exit_to_title_requested.emit())
	hb.add_child(b2)
