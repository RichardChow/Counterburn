extends Node3D

## Counterburn (逆火而行：一号员) — Godot 4 Forward+ REPLACED-Style 2.5D Action & Command Demo v0.2
## Full Loop:
## - Live-3D Atmospheric Title Screen -> Fire Station Duty & Memorial Wall -> 90s Multi-Vehicle Dispatch
## - Direct 3D Click-to-Select Room + ±9° Parallax Drag + Scroll Zoom + Contextual Tactical Coach Hint
## - Level 3 (Single-Story House) & Level 4 (6-Story Apartment Chimney + StructureField + 0.3x Takeover)
## - Active Command Abort + Early Withdraw + 4D Scoreboard + 「如果当时」What-If Checkpoint Rewind & Comparison

const LEVEL_PATHS := [
	"res://data/levels/level03_house.json",
	"res://data/levels/level04_apartment.json",
]

const SimScript = preload("res://scripts/sim_core.gd")
const AudioScript = preload("res://scripts/audio_engine.gd")
const CampaignScript = preload("res://scripts/campaign_core.gd")
const No1ManSliceScript = preload("res://scripts/no1man_slice.gd")
const ReplacedActionScript = preload("res://scripts/replaced_action_slice.gd")
const TacticalMapScript = preload("res://scripts/tactical_map_overlay.gd")

var sim = SimScript.new()
var audio = AudioScript.new()
var campaign = CampaignScript.new()
var v11_slice: Node3D
var v2_action: Node3D
var tactical_map: Control
var career_house_mode: bool = false
var career_turnout_s: float = 24.0
var v11_capture_dir: String = ""
var v11_cap_timer: float = 0.0
var v11_cap_stage: int = 0
var reel_dir: String = ""
var v2_reel_dir: String = ""
var reel_frame: int = 0
var reel_fps_acc: float = 0.0
var reel_total_t: float = 0.0
var reel_phase: int = -1

var active_level_idx: int = 0
var selected_vehicles: Array = ["water_tender"]
var sim_acc: float = 0.0
var sim_speed: float = 0.0
var view_mode: String = "commander" # commander | thermal | truth
var selected_room_id: String = "living_room"
var selected_crew_ids: Array[String] = []
var last_error: String = ""
var drawer_open: bool = true

var show_title_screen: bool = true
var show_station_modal: bool = false
var show_dispatch_card: bool = false
var dispatch_countdown_s: float = 90.0
var mission_settled: bool = false
var last_settlement: Dictionary = {}
var prev_route_snapshot: Dictionary = {} # {branch_s, report}
var _last_radio_count: int = 0

# Scene Roots
var level_world_root: Node3D
var world_env: WorldEnvironment
var camera: Camera3D
var cam_attrs: CameraAttributesPractical
var siren_red_spot: SpotLight3D
var siren_blue_spot: SpotLight3D
var siren_omni: OmniLight3D

# Dynamic Multi-Story Layout Metrics
var truck_x: float = -9.6
var total_section_w: float = 13.0
var floor_count: int = 1
var floor_visual_h: float = 2.8
var total_building_h: float = 2.8
var ceiling_h: float = 2.8

# Camera Rig
var target_yaw_deg: float = 0.0
var current_yaw_deg: float = 0.0
var target_zoom: float = 1.0
var current_zoom: float = 1.0
var camera_preset: String = "overview"
var overview_look := Vector3(-0.65, 1.35, 0.0)
var overview_cam_z: float = 19.2
var current_look := Vector3(-0.65, 1.35, 0.0)
var current_cam_z: float = 19.2
var dragging: bool = false
var drag_start_pos := Vector2.ZERO
var drag_start_yaw: float = 0.0
var drag_moved: bool = false

# Visual Rigs
var room_rigs: Dictionary = {}
var crew_rigs: Dictionary = {}
var victim_rigs: Dictionary = {}
var hose_mesh_inst: MeshInstance3D
var entry_door_mesh: MeshInstance3D

# Shared Pixel PBR Textures
var tex_brick_albedo: Texture2D
var tex_brick_normal: Texture2D
var tex_brick_rough: Texture2D
var tex_interior_albedo: Texture2D
var tex_interior_normal: Texture2D
var tex_interior_rough: Texture2D
var tex_road_albedo: Texture2D
var tex_road_normal: Texture2D
var tex_road_rough: Texture2D
var ff_textures: Dictionary = {}
var victim_textures: Dictionary = {}

# HUD Controls
var hud_layer: CanvasLayer
var hud_title_lbl: Label
var hud_clock_lbl: Label
var hud_burned_lbl: Label
var hud_water_lbl: Label
var hud_victim_lbl: Label
var hud_subtitle_lbl: Label
var hud_hint_lbl: Label
var hud_error_lbl: Label
var hud_drawer_panel: PanelContainer
var hud_crew_box: VBoxContainer
var hud_cmd_target_lbl: Label
var hud_active_cmds_box: VBoxContainer
var hud_room_bar: HBoxContainer
var hud_room_btns: Dictionary = {}
var hud_view_btns: Dictionary = {}
var hud_speed_btns: Dictionary = {}
var hud_level_btns: Array[Button] = []
var hud_station_btn: Button
var hud_toggle_drawer_btn: Button
var hud_audio_btn: Button

# Overlays: Title / Station / Dispatch / Takeover / Scoreboard
var title_overlay: PanelContainer
var station_panel: PanelContainer
var station_content_box: VBoxContainer
var dispatch_panel: PanelContainer
var dispatch_timer_lbl: Label
var dispatch_info_lbl: Label
var dispatch_vehicles_box: VBoxContainer
var dispatch_crew_lbl: Label
var takeover_panel: PanelContainer
var takeover_title_lbl: Label
var takeover_desc_lbl: Label
var takeover_opts_box: VBoxContainer
var score_panel: PanelContainer
var score_body_lbl: Label
var score_branch_box: HBoxContainer

# Automated Demo Verification Capture
var capture_dir: String = ""
var capture_timer: float = 0.0
var capture_stage: int = 0


func _ready() -> void:
	capture_dir = OS.get_environment("COUNTERBURN_CAPTURE_DIR")
	v11_capture_dir = OS.get_environment("COUNTERBURN_V11_CAPTURE_DIR")
	reel_dir = OS.get_environment("COUNTERBURN_REEL_DIR")
	v2_reel_dir = OS.get_environment("COUNTERBURN_V2_REEL_DIR")
	add_child(audio)
	_load_pixel_textures()
	_build_environment_and_camera()
	_build_cinema_hud()
	if hud_layer != null and hud_layer.get_child_count() > 0:
		(hud_layer.get_child(0) as Control).theme = No1ManSliceScript.build_cjk_theme()
	_load_level(0, false)
	_setup_v11_vertical_slice()
	show_title_screen = true
	show_dispatch_card = false
	_refresh_hud()


func _setup_v11_vertical_slice() -> void:
	var shared_tex := {
		"brick_mat": _make_pixel_pbr_mat(tex_brick_albedo, tex_brick_normal, tex_brick_rough, Vector3(2.2, 1.8, 1.0), Color(0.84, 0.78, 0.74), 0.90, 0.04),
		"interior_mat": _make_pixel_pbr_mat(tex_interior_albedo, tex_interior_normal, tex_interior_rough, Vector3(2.0, 1.4, 1.0), Color(0.76, 0.78, 0.80), 0.86, 0.05),
		"road_mat": _make_pixel_pbr_mat(tex_road_albedo, tex_road_normal, tex_road_rough, Vector3(6.0, 2.5, 1.0), Color(0.68, 0.74, 0.82), 0.20, 0.14),
		"ff_idle": ff_textures.get("idle"),
		"ff_run": ff_textures.get("run"),
		"ff_nozzle": ff_textures.get("nozzle"),
	}
	v11_slice = No1ManSliceScript.new()
	add_child(v11_slice)
	v11_slice.setup(camera, audio, shared_tex)
	v11_slice.exit_to_title_requested.connect(func():
		career_house_mode = false
		if level_world_root != null:
			level_world_root.visible = true
		hud_layer.visible = true
		show_title_screen = true
		sim_speed = 0.0
		_refresh_hud()
	)
	v2_action = ReplacedActionScript.new()
	add_child(v2_action)
	v2_action.setup(camera, audio, shared_tex, No1ManSliceScript.build_cjk_theme())
	v2_action.exit_to_title_requested.connect(func():
		if level_world_root != null: level_world_root.visible = true
		hud_layer.visible = true
		show_title_screen = true
		sim_speed = 0.0
		_refresh_hud()
	)
	v2_action.open_blueprint_requested.connect(func():
		v2_action.set_active(false)
		if level_world_root != null: level_world_root.visible = true
		hud_layer.visible = true
		show_title_screen = false; show_dispatch_card = false; show_station_modal = false
		_load_level(0, false); view_mode = "truth"; sim_speed = 1.0
		if tactical_map != null:
			tactical_map.visible = true
			tactical_map.bind_sim(sim, selected_room_id)
		_refresh_hud()
	)
	v11_slice.open_tactical_terminal_requested.connect(func():
		v11_slice.set_active(false)
		if level_world_root != null:
			level_world_root.visible = true
		hud_layer.visible = true
		show_title_screen = false
		show_dispatch_card = false
		show_station_modal = false
		_load_level(0, false)
		view_mode = "truth"
		sim_speed = 1.0
		if tactical_map != null:
			tactical_map.visible = true
			tactical_map.bind_sim(sim, selected_room_id)
		_refresh_hud()
	)


func _enter_v2_replaced_action() -> void:
	career_house_mode = false
	show_title_screen = false
	show_station_modal = false
	show_dispatch_card = false
	score_panel.visible = false
	if tactical_map != null: tactical_map.visible = false
	if level_world_root != null: level_world_root.visible = false
	hud_layer.visible = false
	sim_speed = 0.0
	if v11_slice != null: v11_slice.set_active(false)
	v2_action.set_active(true, "garage")


func _enter_v11_career_slice() -> void:
	career_house_mode = false
	show_title_screen = false
	show_station_modal = false
	show_dispatch_card = false
	score_panel.visible = false
	if tactical_map != null:
		tactical_map.visible = false
	if level_world_root != null:
		level_world_root.visible = false
	hud_layer.visible = false
	sim_speed = 0.0
	v11_slice.set_active(true)


func _load_png(filename: String) -> Texture2D:
	var res_path := "res://assets/textures/" + filename
	if ResourceLoader.exists(res_path):
		var tex := load(res_path)
		if tex is Texture2D:
			return tex
	var abs_path := ProjectSettings.globalize_path(res_path)
	var img := Image.new()
	if img.load(abs_path) == OK:
		return ImageTexture.create_from_image(img)
	return null


func _load_pixel_textures() -> void:
	tex_brick_albedo = _load_png("brick_facade_albedo.png")
	tex_brick_normal = _load_png("brick_facade_normal.png")
	tex_brick_rough = _load_png("brick_facade_roughness.png")
	tex_interior_albedo = _load_png("interior_wall_albedo.png")
	tex_interior_normal = _load_png("interior_wall_normal.png")
	tex_interior_rough = _load_png("interior_wall_roughness.png")
	tex_road_albedo = _load_png("wet_asphalt_albedo.png")
	tex_road_normal = _load_png("wet_asphalt_normal.png")
	tex_road_rough = _load_png("wet_asphalt_roughness.png")
	ff_textures["idle"] = _load_png("ff_idle.png")
	ff_textures["run"] = _load_png("ff_run.png")
	ff_textures["breach"] = _load_png("ff_breach.png")
	ff_textures["hose"] = _load_png("ff_hose.png")
	victim_textures["elder"] = _load_png("victim_elder.png")
	victim_textures["child"] = _load_png("victim_child.png")


func _make_pixel_pbr_mat(albedo: Texture2D, normal: Texture2D, rough: Texture2D, uv_scale := Vector3(1, 1, 1), tint := Color.WHITE, rough_val := 0.85, metallic := 0.05) -> StandardMaterial3D:
	var mat := StandardMaterial3D.new()
	mat.albedo_texture = albedo
	mat.albedo_color = tint
	if normal != null:
		mat.normal_enabled = true
		mat.normal_texture = normal
		mat.normal_scale = 1.45
	if rough != null:
		mat.roughness_texture = rough
	mat.roughness = rough_val
	mat.metallic = metallic
	mat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	mat.uv1_scale = uv_scale
	return mat


func _build_environment_and_camera() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.012, 0.025, 0.048)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.14, 0.28, 0.44)
	env.ambient_light_energy = 0.36
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = 1.12
	env.glow_enabled = true
	env.glow_intensity = 0.72
	env.glow_bloom = 0.24
	env.glow_hdr_threshold = 1.05
	env.glow_blend_mode = Environment.GLOW_BLEND_MODE_SOFTLIGHT
	env.volumetric_fog_enabled = true
	env.volumetric_fog_density = 0.030
	env.volumetric_fog_albedo = Color(0.55, 0.74, 0.90)
	env.volumetric_fog_emission = Color(0.01, 0.022, 0.038)
	env.volumetric_fog_anisotropy = 0.70
	env.volumetric_fog_length = 52.0
	env.ssr_enabled = true
	env.ssr_max_steps = 48
	env.ssr_fade_in = 0.12
	env.ssr_fade_out = 2.0
	env.ssr_depth_tolerance = 0.3
	env.ssao_enabled = true
	env.ssao_intensity = 1.5
	env.adjustment_enabled = true
	env.adjustment_contrast = 1.14
	env.adjustment_saturation = 1.08

	world_env = WorldEnvironment.new()
	world_env.environment = env
	add_child(world_env)

	var moon := DirectionalLight3D.new()
	moon.light_color = Color(0.45, 0.76, 1.0)
	moon.light_energy = 0.62
	moon.light_volumetric_fog_energy = 0.35
	moon.shadow_enabled = true
	moon.shadow_blur = 1.8
	moon.rotation_degrees = Vector3(-42.0, -28.0, 0.0)
	add_child(moon)

	camera = Camera3D.new()
	camera.fov = 27.0
	camera.near = 0.4
	camera.far = 125.0

	cam_attrs = CameraAttributesPractical.new()
	cam_attrs.dof_blur_far_enabled = true
	cam_attrs.dof_blur_far_distance = 24.0
	cam_attrs.dof_blur_far_transition = 9.0
	cam_attrs.dof_blur_near_enabled = true
	cam_attrs.dof_blur_near_distance = 13.5
	cam_attrs.dof_blur_near_transition = 3.5
	cam_attrs.dof_blur_amount = 0.13
	camera.attributes = cam_attrs
	add_child(camera)
	camera.current = true


func _load_level(idx: int, open_dispatch: bool = true) -> void:
	active_level_idx = clampi(idx, 0, LEVEL_PATHS.size() - 1)
	if not sim.load_level_from_json(LEVEL_PATHS[active_level_idx]):
		return

	# Prepare default vehicles respecting current commander rank
	var rank_spec: Dictionary = campaign.get_rank_spec()
	selected_vehicles = ["water_tender"]
	if active_level_idx == 1 and int(rank_spec["max_vehicles"]) >= 2:
		selected_vehicles.append("smoke_vent_truck")

	_rebuild_level_world()

	mission_settled = false
	last_settlement = {}
	prev_route_snapshot = {}
	_last_radio_count = 0
	last_error = ""
	sim_acc = 0.0
	sim_speed = 0.0
	view_mode = "commander"
	camera_preset = "overview"
	target_yaw_deg = 0.0
	target_zoom = 1.0
	show_title_screen = false
	show_station_modal = false
	show_dispatch_card = open_dispatch
	dispatch_countdown_s = 90.0
	score_panel.visible = false

	_refresh_hud()
	_sync_all_visuals(0.016)


func _rebuild_level_world() -> void:
	if level_world_root != null:
		level_world_root.queue_free()
	level_world_root = Node3D.new()
	level_world_root.name = "LevelWorld"
	add_child(level_world_root)

	room_rigs.clear()
	crew_rigs.clear()
	victim_rigs.clear()
	entry_door_mesh = null

	selected_room_id = sim.rooms.keys()[0]
	for rid in sim.rooms.keys():
		if float(sim.rooms[rid]["hrr_kw"]) > 100.0:
			selected_room_id = rid
			break
	selected_crew_ids.clear()
	var ckeys: Array = sim.crew.keys()
	for i in range(min(2, ckeys.size())):
		selected_crew_ids.append(ckeys[i])

	_compute_layout_metrics()
	_build_distant_city_and_skyline()
	_build_wet_asphalt_street()
	_build_level_architecture_and_rooms()
	_build_hero_fire_truck_and_street_props()
	_build_rain_and_ember_particles()
	_build_crew_and_victim_sprites()
	_rebuild_room_bar_buttons()


func _confirm_dispatch() -> void:
	var prep: Dictionary = campaign.prepare_dispatch(selected_vehicles)
	sim.reset(prep["crew"], prep["modifiers"])
	_rebuild_level_world()
	show_dispatch_card = false
	show_title_screen = false
	show_station_modal = false
	mission_settled = false
	last_settlement = {}
	prev_route_snapshot = {}
	sim_speed = 1.0
	audio.play_radio_squelch("warning")
	_refresh_hud()


func _compute_layout_metrics() -> void:
	total_section_w = 1.0
	var max_floor := 0
	for r in sim.rooms.values():
		total_section_w = maxf(total_section_w, float(r["section_x"]) + float(r["section_width"]))
		max_floor = maxi(max_floor, int(r["floor_index"]))
	floor_count = maxi(int(sim.level.get("building", {}).get("floors", 1)), max_floor + 1)
	ceiling_h = float(sim.level.get("building", {}).get("ceilingHeightM", 2.8))
	floor_visual_h = 2.05 if floor_count > 1 else ceiling_h
	total_building_h = float(floor_count) * floor_visual_h
	truck_x = -total_section_w * 0.5 - 3.65

	overview_look = Vector3(-0.65, total_building_h * 0.48 + 0.16, 0.0)
	overview_cam_z = maxf(28.5, total_building_h * 2.55) if floor_count > 1 else maxf(19.2, total_section_w * 1.52)
	current_look = overview_look
	current_cam_z = overview_cam_z


func _build_distant_city_and_skyline() -> void:
	var skyline := Node3D.new()
	level_world_root.add_child(skyline)

	var bldg_mat := StandardMaterial3D.new()
	bldg_mat.albedo_color = Color(0.03, 0.06, 0.10)
	bldg_mat.roughness = 0.9

	var win_warm := StandardMaterial3D.new()
	win_warm.albedo_color = Color(1.0, 0.68, 0.25)
	win_warm.emission_enabled = true
	win_warm.emission = Color(1.0, 0.58, 0.18)
	win_warm.emission_energy_multiplier = 2.6

	var win_cyan := StandardMaterial3D.new()
	win_cyan.albedo_color = Color(0.22, 0.78, 0.98)
	win_cyan.emission_enabled = true
	win_cyan.emission = Color(0.18, 0.72, 0.95)
	win_cyan.emission_energy_multiplier = 2.4

	var neon_red := StandardMaterial3D.new()
	neon_red.albedo_color = Color(1.0, 0.24, 0.12)
	neon_red.emission_enabled = true
	neon_red.emission = Color(1.0, 0.20, 0.08)
	neon_red.emission_energy_multiplier = 4.5

	for s in [
		[-24.0, 5.2, 16.0, -15.0, "cyan"],
		[-17.2, 4.6, 20.5, -17.0, "none"],
		[-11.2, 4.8, 15.0, -14.0, "red"],
		[-5.2, 5.4, 22.0, -18.5, "warm"],
		[1.4, 5.0, 18.5, -16.0, "cyan"],
		[7.6, 4.8, 21.0, -17.5, "red"],
		[14.0, 5.5, 16.5, -15.0, "warm"],
		[20.5, 5.0, 19.0, -16.5, "none"],
	]:
		var bx: float = s[0]
		var bw: float = s[1]
		var bh: float = s[2]
		var bz: float = s[3]
		var neon_t: String = s[4]

		var mi := MeshInstance3D.new()
		var box := BoxMesh.new()
		box.size = Vector3(bw, bh, 3.0)
		mi.mesh = box
		mi.material_override = bldg_mat
		mi.position = Vector3(bx, bh * 0.5 - 1.2, bz)
		skyline.add_child(mi)

		if neon_t != "none":
			var sign_mi := MeshInstance3D.new()
			var sbox := BoxMesh.new()
			sbox.size = Vector3(bw * 0.62, 0.44, 0.18)
			sign_mi.mesh = sbox
			sign_mi.material_override = neon_red if neon_t == "red" else (win_cyan if neon_t == "cyan" else win_warm)
			sign_mi.position = Vector3(bx, bh * 0.72, bz + 1.55)
			skyline.add_child(sign_mi)

		for wy in range(2, int(bh) - 1, 2):
			for wx_i in range(-1, 2):
				var h_val := sin(bx * 11.3 + float(wy) * 5.7 + float(wx_i) * 9.1)
				if h_val > 0.35:
					var wmi := MeshInstance3D.new()
					var wbox := BoxMesh.new()
					wbox.size = Vector3(0.34, 0.44, 0.08)
					wmi.mesh = wbox
					wmi.material_override = win_warm if h_val > 0.72 else win_cyan
					wmi.position = Vector3(bx + float(wx_i) * 1.15, float(wy), bz + 1.54)
					skyline.add_child(wmi)


func _build_wet_asphalt_street() -> void:
	var road_mat := _make_pixel_pbr_mat(tex_road_albedo, tex_road_normal, tex_road_rough, Vector3(14.0, 5.0, 1.0), Color(0.88, 0.94, 1.0), 0.72, 0.16)
	var road := MeshInstance3D.new()
	var plane := PlaneMesh.new()
	plane.size = Vector2(64.0, 22.0)
	road.mesh = plane
	road.material_override = road_mat
	road.position = Vector3(-1.0, 0.0, 3.2)
	level_world_root.add_child(road)

	var curb_mat := _make_pixel_pbr_mat(tex_brick_albedo, tex_brick_normal, tex_brick_rough, Vector3(12.0, 1.0, 1.0), Color(0.42, 0.48, 0.56), 0.75, 0.08)
	var curb := MeshInstance3D.new()
	var cbox := BoxMesh.new()
	cbox.size = Vector3(48.0, 0.16, 4.2)
	curb.mesh = cbox
	curb.material_override = curb_mat
	curb.position = Vector3(0.0, 0.08, -0.6)
	level_world_root.add_child(curb)


func _build_level_architecture_and_rooms() -> void:
	var half_w := total_section_w * 0.5
	var wall_depth := 2.4

	var brick_mat := _make_pixel_pbr_mat(tex_brick_albedo, tex_brick_normal, tex_brick_rough, Vector3(1.5, 1.0, 1.0), Color(0.82, 0.88, 0.94), 0.86, 0.04)
	var concrete_mat := _make_pixel_pbr_mat(tex_brick_albedo, tex_brick_normal, tex_brick_rough, Vector3(4.0, 0.4, 1.0), Color(0.45, 0.52, 0.60), 0.88, 0.06)
	var interior_mat_base := _make_pixel_pbr_mat(tex_interior_albedo, tex_interior_normal, tex_interior_rough, Vector3(1.2, 1.0, 1.0), Color(0.86, 0.88, 0.90), 0.88, 0.02)
	var stair_mat_base := _make_pixel_pbr_mat(tex_interior_albedo, tex_interior_normal, tex_interior_rough, Vector3(0.9, 1.0, 1.0), Color(0.62, 0.78, 0.76), 0.86, 0.05)

	if floor_count > 1:
		var shell_mi := MeshInstance3D.new()
		var sbox := BoxMesh.new()
		sbox.size = Vector3(total_section_w + 0.16, total_building_h + 0.1, 1.8)
		shell_mi.mesh = sbox
		shell_mi.material_override = _make_pixel_pbr_mat(tex_brick_albedo, tex_brick_normal, tex_brick_rough, Vector3(3.5, float(floor_count) * 0.9, 1.0), Color(0.36, 0.44, 0.54), 0.90, 0.04)
		shell_mi.position = Vector3(0.0, total_building_h * 0.5 + 0.16, -0.78)
		level_world_root.add_child(shell_mi)

	var neigh_h := maxf(total_building_h + 1.4, 5.6)
	for side_spec in [[-half_w - 10.2, neigh_h, 6.2], [half_w + 4.4, neigh_h - 0.8, 7.6]]:
		var n_mi := MeshInstance3D.new()
		var n_box := BoxMesh.new()
		n_box.size = Vector3(side_spec[2], side_spec[1], 3.4)
		n_mi.mesh = n_box
		n_mi.material_override = _make_pixel_pbr_mat(tex_brick_albedo, tex_brick_normal, tex_brick_rough, Vector3(2.2, 2.5, 1.0), Color(0.34, 0.42, 0.52), 0.88, 0.05)
		n_mi.position = Vector3(side_spec[0], side_spec[1] * 0.5 + 0.12, -1.35)
		level_world_root.add_child(n_mi)

	var roof := MeshInstance3D.new()
	var rbox := BoxMesh.new()
	rbox.size = Vector3(total_section_w + 0.6, 0.34, wall_depth + 0.4)
	roof.mesh = rbox
	roof.material_override = concrete_mat
	roof.position = Vector3(0.0, total_building_h + 0.32, -0.35)
	level_world_root.add_child(roof)

	for px_pos in [-half_w - 0.15, half_w + 0.15]:
		var para := MeshInstance3D.new()
		var pbox := BoxMesh.new()
		pbox.size = Vector3(0.24, 0.58, wall_depth + 0.25)
		para.mesh = pbox
		para.material_override = concrete_mat
		para.position = Vector3(px_pos, total_building_h + 0.72, -0.35)
		level_world_root.add_child(para)

	var tank := MeshInstance3D.new()
	var tbox := BoxMesh.new()
	tbox.size = Vector3(1.45, 1.05, 1.2)
	tank.mesh = tbox
	tank.material_override = concrete_mat
	tank.position = Vector3(half_w - 1.6, total_building_h + 0.98, -0.55)
	level_world_root.add_child(tank)

	for f in range(1, floor_count):
		var slab := MeshInstance3D.new()
		var slb := BoxMesh.new()
		slb.size = Vector3(total_section_w + 0.2, 0.14, wall_depth + 0.15)
		slab.mesh = slb
		slab.material_override = concrete_mat
		slab.position = Vector3(0.0, 0.16 + float(f) * floor_visual_h, -0.35)
		level_world_root.add_child(slab)

	var sofa_scene := load("res://assets/models/prop_living_sofa.glb")
	var bed_scene := load("res://assets/models/prop_bedroom_bed.glb")
	var wardrobe_scene := load("res://assets/models/prop_wardrobe.glb")
	var kitchen_scene := load("res://assets/models/prop_kitchen.glb")
	var fire_shader: Shader = load("res://shaders/pixel_fire.gdshader")
	var smoke_shader: Shader = load("res://shaders/smoke_layer.gdshader")

	var idx := 0
	for rid in sim.rooms.keys():
		idx += 1
		var r: Dictionary = sim.rooms[rid]
		var f_idx: int = int(r["floor_index"])
		var rw: float = float(r["section_width"])
		var rh: float = floor_visual_h
		var fy: float = 0.16 + float(f_idx) * floor_visual_h
		var cx: float = -half_w + float(r["section_x"]) + rw * 0.5
		var cy: float = fy + rh * 0.5
		var is_stair: bool = bool(r["is_stairwell"])

		var back_wall := MeshInstance3D.new()
		var bw_mesh := BoxMesh.new()
		bw_mesh.size = Vector3(rw - 0.04, rh, 0.16)
		back_wall.mesh = bw_mesh
		back_wall.material_override = stair_mat_base if is_stair else interior_mat_base
		back_wall.position = Vector3(cx, cy, -1.45)
		level_world_root.add_child(back_wall)

		var floor_mi := MeshInstance3D.new()
		var fbox := BoxMesh.new()
		fbox.size = Vector3(rw - 0.04, 0.08, wall_depth)
		floor_mi.mesh = fbox
		floor_mi.material_override = concrete_mat
		floor_mi.position = Vector3(cx, fy, -0.35)
		level_world_root.add_child(floor_mi)

		for side_x in [cx - rw * 0.5, cx + rw * 0.5]:
			var div := MeshInstance3D.new()
			var dbox := BoxMesh.new()
			dbox.size = Vector3(0.14, rh, wall_depth)
			div.mesh = dbox
			div.material_override = brick_mat
			div.position = Vector3(side_x, cy, -0.35)
			level_world_root.add_child(div)

		if is_stair:
			var flight := MeshInstance3D.new()
			var flb := BoxMesh.new()
			flb.size = Vector3(rw * 0.85, 0.12, 0.72)
			flight.mesh = flb
			flight.material_override = concrete_mat
			flight.position = Vector3(cx, fy + rh * 0.5, -0.45)
			flight.rotation_degrees = Vector3(0, 0, 28.0)
			level_world_root.add_child(flight)

			var hyd := MeshInstance3D.new()
			var hbox := BoxMesh.new()
			hbox.size = Vector3(0.36, 0.52, 0.14)
			hyd.mesh = hbox
			var hmat := StandardMaterial3D.new()
			hmat.albedo_color = Color(0.75, 0.10, 0.08)
			hmat.emission_enabled = true
			hmat.emission = Color(0.55, 0.06, 0.04)
			hmat.emission_energy_multiplier = 0.45
			hyd.material_override = hmat
			hyd.position = Vector3(cx - rw * 0.30, fy + rh * 0.52, -1.30)
			level_world_root.add_child(hyd)
		else:
			var sy := rh / 2.8
			var prop_inst: Node3D = null
			if (rid == "living_room" or rid == "apt_201") and sofa_scene:
				prop_inst = sofa_scene.instantiate()
				prop_inst.position = Vector3(cx - 0.1, fy + 0.04, -0.55)
			elif (rid == "master_bedroom" or rid == "apt_601" or rid == "apt_301") and bed_scene:
				prop_inst = bed_scene.instantiate()
				prop_inst.position = Vector3(cx - 0.05, fy + 0.04, -0.45)
			elif (rid == "second_bedroom" or rid == "apt_602" or rid == "apt_402") and wardrobe_scene:
				prop_inst = wardrobe_scene.instantiate()
				prop_inst.position = Vector3(cx + 0.35, fy + 0.04, -0.82)
			elif rid == "kitchen" and kitchen_scene:
				prop_inst = kitchen_scene.instantiate()
				prop_inst.position = Vector3(cx, fy + 0.04, -0.80)
			if prop_inst != null:
				prop_inst.scale = Vector3(1.0, sy, 1.0)
				level_world_root.add_child(prop_inst)

		var facade_root := Node3D.new()
		facade_root.position = Vector3(cx, cy, 0.82)
		level_world_root.add_child(facade_root)

		var facade_mat := _make_pixel_pbr_mat(tex_brick_albedo, tex_brick_normal, tex_brick_rough, Vector3(rw * 0.45, 0.85, 1.0), Color(0.85, 0.90, 0.96), 0.86, 0.05)
		facade_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA

		var win_w: float = minf(rw * 0.52, 1.65)
		var win_h: float = rh * 0.48
		var side_w: float = maxf(0.16, (rw - win_w) * 0.5)
		var bot_h: float = rh * 0.32
		var top_h: float = maxf(0.18, rh - win_h - bot_h)

		var facade_mats: Array[StandardMaterial3D] = [facade_mat]
		for seg in [
			[Vector3(0, -rh * 0.5 + bot_h * 0.5, 0), Vector3(rw, bot_h, 0.16)],
			[Vector3(0, rh * 0.5 - top_h * 0.5, 0), Vector3(rw, top_h, 0.16)],
			[Vector3(-rw * 0.5 + side_w * 0.5, -rh * 0.5 + bot_h + win_h * 0.5, 0), Vector3(side_w, win_h, 0.16)],
			[Vector3(rw * 0.5 - side_w * 0.5, -rh * 0.5 + bot_h + win_h * 0.5, 0), Vector3(side_w, win_h, 0.16)],
		]:
			var smi := MeshInstance3D.new()
			var sbox := BoxMesh.new()
			sbox.size = seg[1]
			smi.mesh = sbox
			smi.material_override = facade_mat
			smi.position = seg[0]
			facade_root.add_child(smi)

		var bar_mat := StandardMaterial3D.new()
		bar_mat.albedo_color = Color(0.08, 0.11, 0.15)
		bar_mat.metallic = 0.65
		bar_mat.roughness = 0.55
		bar_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		facade_mats.append(bar_mat)

		var sill := MeshInstance3D.new()
		var sill_box := BoxMesh.new()
		sill_box.size = Vector3(win_w + 0.22, 0.08, 0.26)
		sill.mesh = sill_box
		sill.material_override = bar_mat
		sill.position = Vector3(0, -rh * 0.5 + bot_h, 0.04)
		facade_root.add_child(sill)

		for bi in range(-2, 3):
			var bar := MeshInstance3D.new()
			var bbox := BoxMesh.new()
			bbox.size = Vector3(0.032, win_h, 0.032)
			bar.mesh = bbox
			bar.material_override = bar_mat
			bar.position = Vector3(float(bi) * (win_w * 0.2), -rh * 0.5 + bot_h + win_h * 0.5, 0.03)
			facade_root.add_child(bar)

		var glass_mat := StandardMaterial3D.new()
		glass_mat.albedo_color = Color(0.07, 0.14, 0.22, 0.85)
		glass_mat.roughness = 0.15
		glass_mat.metallic = 0.25
		glass_mat.emission_enabled = true
		glass_mat.emission = Color(1.0, 0.36, 0.05)
		glass_mat.emission_energy_multiplier = 0.0
		glass_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		var glass_mi := MeshInstance3D.new()
		var gplane := QuadMesh.new()
		gplane.size = Vector2(win_w, win_h)
		glass_mi.mesh = gplane
		glass_mi.material_override = glass_mat
		glass_mi.position = Vector3(0, -rh * 0.5 + bot_h + win_h * 0.5, -0.02)
		facade_root.add_child(glass_mi)

		var win_spot: SpotLight3D = null
		if bool(r["exterior_visible"]) and float(r["hrr_kw"]) > 50.0:
			win_spot = SpotLight3D.new()
			win_spot.light_color = Color(1.0, 0.38, 0.08)
			win_spot.light_energy = 11.0
			win_spot.light_volumetric_fog_energy = 4.0
			win_spot.spot_range = 11.0
			win_spot.spot_angle = 44.0
			win_spot.shadow_enabled = true
			win_spot.position = Vector3(cx, fy + rh * 0.55, 0.55)
			win_spot.rotation_degrees = Vector3(-16.0, 0.0, 0.0)
			level_world_root.add_child(win_spot)

			var ext_fog := FogVolume.new()
			ext_fog.size = Vector3(rw * 1.15, 4.4, 2.2)
			ext_fog.position = Vector3(cx + 0.55, fy + rh + 1.1, 1.05)
			var fmat := FogMaterial.new()
			fmat.density = 0.42
			fmat.albedo = Color(0.14, 0.16, 0.20)
			fmat.emission = Color(0.32, 0.10, 0.02)
			fmat.edge_fade = 0.65
			ext_fog.material = fmat
			level_world_root.add_child(ext_fog)

		var flame_mat := ShaderMaterial.new()
		flame_mat.shader = fire_shader
		flame_mat.set_shader_parameter("intensity", 0.0)
		flame_mat.set_shader_parameter("seed", float(idx) * 3.17)
		var flame_mi := MeshInstance3D.new()
		var fl_quad := QuadMesh.new()
		fl_quad.size = Vector2(minf(rw * 0.85, 2.5), rh * 0.88)
		flame_mi.mesh = fl_quad
		flame_mi.material_override = flame_mat
		flame_mi.position = Vector3(cx, fy + rh * 0.44, -0.15)
		flame_mi.visible = false
		level_world_root.add_child(flame_mi)

		var smoke_mat := ShaderMaterial.new()
		smoke_mat.shader = smoke_shader
		smoke_mat.set_shader_parameter("seed", float(idx) * 5.21)
		smoke_mat.set_shader_parameter("danger_height_ratio", SimScript.SMOKE_DANGER_HEIGHT_M / ceiling_h)
		var smoke_mi := MeshInstance3D.new()
		var sm_quad := QuadMesh.new()
		sm_quad.size = Vector2(rw - 0.14, rh - 0.06)
		smoke_mi.mesh = sm_quad
		smoke_mi.material_override = smoke_mat
		smoke_mi.position = Vector3(cx, cy, 0.45)
		smoke_mi.visible = false
		level_world_root.add_child(smoke_mi)

		var water_mat := StandardMaterial3D.new()
		water_mat.albedo_color = Color(0.10, 0.58, 0.72, 0.62)
		water_mat.roughness = 0.06
		water_mat.metallic = 0.45
		water_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		var water_mi := MeshInstance3D.new()
		var wbox := BoxMesh.new()
		wbox.size = Vector3(rw - 0.18, 0.04, 1.8)
		water_mi.mesh = wbox
		water_mi.material_override = water_mat
		water_mi.position = Vector3(cx, fy + 0.05, -0.35)
		water_mi.visible = false
		level_world_root.add_child(water_mi)

		var spray_p := GPUParticles3D.new()
		spray_p.amount = 90
		spray_p.lifetime = 0.45
		spray_p.emitting = false
		var sp_proc := ParticleProcessMaterial.new()
		sp_proc.direction = Vector3(1.0, 0.25, -0.15)
		sp_proc.spread = 22.0
		sp_proc.initial_velocity_min = 4.2
		sp_proc.initial_velocity_max = 6.5
		sp_proc.gravity = Vector3(0, -3.5, 0)
		spray_p.process_material = sp_proc
		var sp_quad := QuadMesh.new()
		sp_quad.size = Vector2(0.09, 0.09)
		var sp_mat := StandardMaterial3D.new()
		sp_mat.albedo_color = Color(0.62, 0.90, 1.0, 0.65)
		sp_mat.emission_enabled = true
		sp_mat.emission = Color(0.45, 0.85, 1.0)
		sp_mat.emission_energy_multiplier = 1.4
		sp_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		sp_mat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
		sp_quad.material = sp_mat
		spray_p.draw_pass_1 = sp_quad
		spray_p.position = Vector3(cx - rw * 0.28, fy + 0.85, 0.15)
		level_world_root.add_child(spray_p)

		var warn_mat := StandardMaterial3D.new()
		warn_mat.albedo_color = Color(1.0, 0.15, 0.12)
		warn_mat.emission_enabled = true
		warn_mat.emission = Color(1.0, 0.12, 0.08)
		warn_mat.emission_energy_multiplier = 3.2
		var warn_bar := MeshInstance3D.new()
		var wb_box := BoxMesh.new()
		wb_box.size = Vector3(rw - 0.14, 0.09, 0.10)
		warn_bar.mesh = wb_box
		warn_bar.material_override = warn_mat
		warn_bar.position = Vector3(cx, fy + rh - 0.10, 0.88)
		warn_bar.visible = false
		level_world_root.add_child(warn_bar)

		var sel_mat := StandardMaterial3D.new()
		sel_mat.albedo_color = Color(0.22, 0.76, 0.98)
		sel_mat.emission_enabled = true
		sel_mat.emission = Color(0.22, 0.76, 0.98)
		sel_mat.emission_energy_multiplier = 2.0
		var sel_bar := MeshInstance3D.new()
		var sbar_box := BoxMesh.new()
		sbar_box.size = Vector3(rw - 0.1, 0.05, 0.06)
		sel_bar.mesh = sbar_box
		sel_bar.material_override = sel_mat
		sel_bar.position = Vector3(cx, fy + rh - 0.03, 0.92)
		sel_bar.visible = false
		level_world_root.add_child(sel_bar)

		var fire_light: OmniLight3D = null
		if float(r["hrr_kw"]) > 50.0 or rid == "living_room" or rid == "apt_201" or rid == "stair_2" or rid == "stair_6":
			fire_light = OmniLight3D.new()
			fire_light.light_color = Color(1.0, 0.40, 0.08)
			fire_light.light_energy = 0.0
			fire_light.light_volumetric_fog_energy = 2.5
			fire_light.omni_range = 8.5
			fire_light.shadow_enabled = (rid == "living_room" or rid == "apt_201")
			fire_light.position = Vector3(cx, fy + rh * 0.42, 0.12)
			level_world_root.add_child(fire_light)

		if rid == "entry_hall" or rid == "entry_lobby":
			var dmat := StandardMaterial3D.new()
			dmat.albedo_color = Color(0.42, 0.12, 0.12)
			dmat.metallic = 0.55
			dmat.roughness = 0.45
			entry_door_mesh = MeshInstance3D.new()
			var dbox := BoxMesh.new()
			dbox.size = Vector3(0.92, rh * 0.74, 0.10)
			entry_door_mesh.mesh = dbox
			entry_door_mesh.material_override = dmat
			entry_door_mesh.position = Vector3(cx - rw * 0.25, fy + rh * 0.37, 0.92)
			level_world_root.add_child(entry_door_mesh)

		room_rigs[rid] = {
			"cx": cx,
			"cy": cy,
			"fy": fy,
			"rw": rw,
			"rh": rh,
			"facade_root": facade_root,
			"facade_mats": facade_mats,
			"glass_mat": glass_mat,
			"cutaway": 0.0,
			"flame_mi": flame_mi,
			"flame_mat": flame_mat,
			"smoke_mi": smoke_mi,
			"smoke_mat": smoke_mat,
			"water_mi": water_mi,
			"spray_p": spray_p,
			"warn_bar": warn_bar,
			"sel_bar": sel_bar,
			"fire_light": fire_light,
			"win_spot": win_spot,
		}


func _build_hero_fire_truck_and_street_props() -> void:
	var truck_scene := load("res://assets/models/fire_truck.glb")
	if truck_scene:
		var truck: Node3D = truck_scene.instantiate()
		truck.position = Vector3(truck_x, 0.0, 1.05)
		level_world_root.add_child(truck)

	siren_red_spot = SpotLight3D.new()
	siren_red_spot.light_color = Color(1.0, 0.10, 0.06)
	siren_red_spot.light_energy = 9.0
	siren_red_spot.light_volumetric_fog_energy = 2.6
	siren_red_spot.spot_range = 15.0
	siren_red_spot.spot_angle = 34.0
	siren_red_spot.shadow_enabled = true
	siren_red_spot.position = Vector3(truck_x + 2.1, 2.62, 1.05)
	level_world_root.add_child(siren_red_spot)

	siren_blue_spot = SpotLight3D.new()
	siren_blue_spot.light_color = Color(0.08, 0.58, 1.0)
	siren_blue_spot.light_energy = 9.0
	siren_blue_spot.light_volumetric_fog_energy = 2.6
	siren_blue_spot.spot_range = 15.0
	siren_blue_spot.spot_angle = 34.0
	siren_blue_spot.shadow_enabled = true
	siren_blue_spot.position = Vector3(truck_x + 2.2, 2.62, 1.05)
	level_world_root.add_child(siren_blue_spot)

	siren_omni = OmniLight3D.new()
	siren_omni.light_color = Color(1.0, 0.14, 0.10)
	siren_omni.light_energy = 3.0
	siren_omni.light_volumetric_fog_energy = 1.2
	siren_omni.omni_range = 11.0
	siren_omni.position = Vector3(truck_x + 2.15, 2.8, 1.65)
	level_world_root.add_child(siren_omni)

	var head_spot := SpotLight3D.new()
	head_spot.light_color = Color(1.0, 0.86, 0.56)
	head_spot.light_energy = 11.0
	head_spot.light_volumetric_fog_energy = 3.0
	head_spot.spot_range = 12.5
	head_spot.spot_angle = 28.0
	head_spot.shadow_enabled = true
	head_spot.position = Vector3(truck_x + 2.85, 1.02, 1.05)
	head_spot.rotation_degrees = Vector3(-6.0, -90.0, 0.0)
	level_world_root.add_child(head_spot)

	var search_spot := SpotLight3D.new()
	search_spot.light_color = Color(0.75, 0.92, 1.0)
	search_spot.light_energy = 8.5
	search_spot.light_volumetric_fog_energy = 3.4
	search_spot.spot_range = 22.0
	search_spot.spot_angle = 32.0
	search_spot.position = Vector3(truck_x + 2.0, 2.55, 1.35)
	search_spot.rotation_degrees = Vector3(22.0 if floor_count > 1 else 14.0, -68.0, 0.0)
	level_world_root.add_child(search_spot)

	var props_scene := load("res://assets/models/street_props.glb")
	if props_scene:
		var props: Node3D = props_scene.instantiate()
		level_world_root.add_child(props)

	for lx in [-8.0, 7.0]:
		var lamp_spot := SpotLight3D.new()
		lamp_spot.light_color = Color(1.0, 0.68, 0.24)
		lamp_spot.light_energy = 10.5
		lamp_spot.light_volumetric_fog_energy = 3.5
		lamp_spot.spot_range = 11.5
		lamp_spot.spot_angle = 38.0
		lamp_spot.position = Vector3(lx, 5.75, 0.5)
		lamp_spot.rotation_degrees = Vector3(-90.0, 0.0, 0.0)
		level_world_root.add_child(lamp_spot)

	hose_mesh_inst = MeshInstance3D.new()
	var hmat := StandardMaterial3D.new()
	hmat.albedo_color = Color(0.92, 0.72, 0.08)
	hmat.roughness = 0.55
	hose_mesh_inst.material_override = hmat
	level_world_root.add_child(hose_mesh_inst)


func _build_rain_and_ember_particles() -> void:
	var rain := GPUParticles3D.new()
	rain.amount = 650
	rain.lifetime = 1.15
	rain.preprocess = 1.0
	rain.visibility_aabb = AABB(Vector3(-22, -2, -6), Vector3(44, 22, 14))
	var r_proc := ParticleProcessMaterial.new()
	r_proc.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
	r_proc.emission_box_extents = Vector3(18.0, 0.5, 5.5)
	r_proc.direction = Vector3(-0.22, -1.0, 0.0)
	r_proc.spread = 4.0
	r_proc.initial_velocity_min = 12.5
	r_proc.initial_velocity_max = 16.5
	r_proc.gravity = Vector3(0.0, -4.0, 0.0)
	rain.process_material = r_proc
	var r_mesh := QuadMesh.new()
	r_mesh.size = Vector2(0.018, 0.42)
	var r_mat := StandardMaterial3D.new()
	r_mat.albedo_color = Color(0.65, 0.86, 1.0, 0.34)
	r_mat.emission_enabled = true
	r_mat.emission = Color(0.55, 0.78, 0.98)
	r_mat.emission_energy_multiplier = 0.8
	r_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	r_mat.billboard_mode = BaseMaterial3D.BILLBOARD_FIXED_Y
	r_mesh.material = r_mat
	rain.draw_pass_1 = r_mesh
	rain.position = Vector3(-1.0, total_building_h + 6.5, 1.5)
	level_world_root.add_child(rain)

	var embers := GPUParticles3D.new()
	embers.amount = 140
	embers.lifetime = 2.4
	embers.visibility_aabb = AABB(Vector3(-12, 0, -4), Vector3(24, 16, 8))
	var e_proc := ParticleProcessMaterial.new()
	e_proc.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
	e_proc.emission_box_extents = Vector3(2.4, 0.4, 0.8)
	e_proc.direction = Vector3(0.28, 1.0, 0.1)
	e_proc.spread = 28.0
	e_proc.initial_velocity_min = 1.1
	e_proc.initial_velocity_max = 2.6
	e_proc.gravity = Vector3(0.35, 0.4, 0.0)
	embers.process_material = e_proc
	var e_mesh := QuadMesh.new()
	e_mesh.size = Vector2(0.055, 0.055)
	var e_mat := StandardMaterial3D.new()
	e_mat.albedo_color = Color(1.0, 0.65, 0.15)
	e_mat.emission_enabled = true
	e_mat.emission = Color(1.0, 0.55, 0.10)
	e_mat.emission_energy_multiplier = 4.2
	e_mat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	e_mesh.material = e_mat
	embers.draw_pass_1 = e_mesh
	var fire_rig: Dictionary = room_rigs.get(selected_room_id, {})
	embers.position = Vector3(float(fire_rig.get("cx", 0.0)), float(fire_rig.get("fy", 0.2)) + 1.0, 0.65)
	level_world_root.add_child(embers)


func _build_crew_and_victim_sprites() -> void:
	var half_w := total_section_w * 0.5
	var ff_px_size: float = 0.0195 if floor_count > 1 else 0.0225
	var ff_half_h: float = 48.0 * ff_px_size

	var idx := 0
	for cid in sim.crew.keys():
		var c: Dictionary = sim.crew[cid]
		var sp := Sprite3D.new()
		sp.texture = ff_textures.get("idle")
		sp.pixel_size = ff_px_size
		sp.centered = true
		sp.shaded = true
		sp.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
		sp.alpha_cut = SpriteBase3D.ALPHA_CUT_DISCARD
		sp.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
		var start_x: float = -half_w - 0.65 + float(idx) * 0.85
		sp.position = Vector3(start_x, ff_half_h + 0.06, 1.95)
		level_world_root.add_child(sp)

		var headlamp := SpotLight3D.new()
		headlamp.light_color = Color(0.86, 0.96, 1.0)
		headlamp.light_energy = 4.5
		headlamp.light_volumetric_fog_energy = 2.8
		headlamp.spot_range = 6.5
		headlamp.spot_angle = 24.0
		headlamp.position = Vector3(0.32, 0.68, 0.14)
		headlamp.rotation_degrees = Vector3(-8.0, -90.0, 0.0)
		headlamp.visible = false
		sp.add_child(headlamp)

		var sparks := GPUParticles3D.new()
		sparks.amount = 36
		sparks.lifetime = 0.35
		sparks.emitting = false
		var sk_proc := ParticleProcessMaterial.new()
		sk_proc.direction = Vector3(0.6, 0.7, 0.2)
		sk_proc.spread = 45.0
		sk_proc.initial_velocity_min = 2.0
		sk_proc.initial_velocity_max = 4.5
		sk_proc.gravity = Vector3(0, -9.0, 0)
		sparks.process_material = sk_proc
		var sk_quad := QuadMesh.new()
		sk_quad.size = Vector2(0.05, 0.05)
		var sk_mat := StandardMaterial3D.new()
		sk_mat.albedo_color = Color(1.0, 0.9, 0.4)
		sk_mat.emission_enabled = true
		sk_mat.emission = Color(1.0, 0.78, 0.22)
		sk_mat.emission_energy_multiplier = 5.0
		sk_mat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
		sk_quad.material = sk_mat
		sparks.draw_pass_1 = sk_quad
		sparks.position = Vector3(0.55, 0.25, 0.08)
		sp.add_child(sparks)

		var lbl := Label3D.new()
		lbl.text = "%s 100%%" % c["name"]
		lbl.font_size = 24
		lbl.pixel_size = 0.0058
		lbl.modulate = Color(0.62, 0.90, 1.0)
		lbl.outline_size = 8
		lbl.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		lbl.position = Vector3(0.0, ff_half_h + 0.24, 0.10)
		sp.add_child(lbl)

		crew_rigs[cid] = {
			"sprite": sp,
			"headlamp": headlamp,
			"sparks": sparks,
			"label": lbl,
			"base_pos": sp.position,
			"half_h": ff_half_h,
			"idx": idx,
		}
		idx += 1

	var vic_px_size: float = 0.0175 if floor_count > 1 else 0.020
	for vid in sim.victims.keys():
		var v: Dictionary = sim.victims[vid]
		var sp := Sprite3D.new()
		sp.texture = victim_textures.get("child") if bool(v["hidden"]) else victim_textures.get("elder")
		sp.pixel_size = vic_px_size
		sp.shaded = true
		sp.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
		sp.alpha_cut = SpriteBase3D.ALPHA_CUT_DISCARD
		sp.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
		var rrig: Dictionary = room_rigs.get(v["room_id"], {})
		sp.position = Vector3(float(rrig.get("cx", 0.0)) + 0.32, float(rrig.get("fy", 0.16)) + 36.0 * vic_px_size, 0.28)
		sp.visible = false
		level_world_root.add_child(sp)

		var lbl := Label3D.new()
		lbl.text = str(v["name"])
		lbl.font_size = 24
		lbl.pixel_size = 0.0056
		lbl.modulate = Color(1.0, 0.78, 0.24)
		lbl.outline_size = 8
		lbl.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		lbl.position = Vector3(0.0, 0.92, 0.08)
		sp.add_child(lbl)

		victim_rigs[vid] = {"sprite": sp, "label": lbl}


func _build_cinema_hud() -> void:
	hud_layer = CanvasLayer.new()
	add_child(hud_layer)

	var root := Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud_layer.add_child(root)

	# 2.39:1 TOP & BOTTOM BLACK CINEMA LETTERBOX BARS
	var top_bar := ColorRect.new()
	top_bar.color = Color(0.015, 0.02, 0.03, 0.94)
	top_bar.set_anchors_preset(Control.PRESET_TOP_WIDE)
	top_bar.offset_bottom = 50
	root.add_child(top_bar)

	var bot_bar := ColorRect.new()
	bot_bar.color = Color(0.015, 0.02, 0.03, 0.94)
	bot_bar.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	bot_bar.offset_top = -56
	root.add_child(bot_bar)

	var top_hb := HBoxContainer.new()
	top_hb.set_anchors_preset(Control.PRESET_FULL_RECT)
	top_hb.add_theme_constant_override("separation", 6)
	top_hb.offset_left = 12
	top_hb.offset_right = -12
	top_bar.add_child(top_hb)

	hud_title_lbl = Label.new()
	hud_title_lbl.text = "逆火而行"
	hud_title_lbl.add_theme_color_override("font_color", Color(1.0, 0.54, 0.16))
	hud_title_lbl.add_theme_font_size_override("font_size", 14)
	top_hb.add_child(hud_title_lbl)

	for li in range(2):
		var lb := _make_cinema_btn("第%d关" % (li + 3), func(): _load_level(li, true))
		hud_level_btns.append(lb)
		top_hb.add_child(lb)

	hud_station_btn = _make_cinema_btn("🚒 消防站", func():
		sim_speed = 0.0
		show_station_modal = true
		_refresh_hud()
	)
	hud_station_btn.add_theme_color_override("font_color", Color(1.0, 0.78, 0.34))
	top_hb.add_child(hud_station_btn)

	hud_clock_lbl = _make_hud_label("T+00:00", Color(0.95, 0.97, 1.0))
	hud_burned_lbl = _make_hud_label("过火 5.2%", Color(1.0, 0.72, 0.28))
	hud_water_lbl = _make_hud_label("积水 0L", Color(0.45, 0.85, 1.0))
	hud_victim_lbl = _make_hud_label("救出 0/2", Color(0.95, 0.92, 0.72))
	for l in [hud_clock_lbl, hud_burned_lbl, hud_water_lbl, hud_victim_lbl]:
		top_hb.add_child(l)

	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top_hb.add_child(spacer)

	for sp_item in [["暂停", 0.0], ["1x", 1.0], ["2x", 2.0], ["4x", 4.0]]:
		var b := _make_cinema_btn(sp_item[0], func(): sim_speed = sp_item[1]; _refresh_hud())
		hud_speed_btns[sp_item[1]] = b
		top_hb.add_child(b)

	for vm in [["指挥视野", "commander"], ["热成像", "thermal"], ["剖面透视", "truth"]]:
		var b := _make_cinema_btn(vm[0], func(): view_mode = vm[1]; _refresh_hud())
		hud_view_btns[vm[1]] = b
		top_hb.add_child(b)

	var map_btn := _make_cinema_btn("🗺 战术图 [M]", func():
		if tactical_map != null:
			tactical_map.visible = not tactical_map.visible
			tactical_map.bind_sim(sim, selected_room_id)
	)
	map_btn.add_theme_color_override("font_color", Color(0.50, 0.92, 1.0))
	top_hb.add_child(map_btn)

	top_hb.add_child(_make_cinema_btn("聚焦/全景", func():
		camera_preset = "focus" if camera_preset == "overview" else "overview"
	))

	hud_audio_btn = _make_cinema_btn("🔊", func():
		audio.muted = not audio.muted
		hud_audio_btn.text = "🔇" if audio.muted else "🔊"
	)
	top_hb.add_child(hud_audio_btn)

	top_hb.add_child(_make_cinema_btn("战评", func(): _show_score_modal()))
	var wd_btn := _make_cinema_btn("收队", func():
		sim.withdraw_and_finish()
		_settle_if_finished()
		_show_score_modal()
		_refresh_hud()
	)
	wd_btn.add_theme_color_override("font_color", Color(1.0, 0.48, 0.42))
	top_hb.add_child(wd_btn)

	hud_toggle_drawer_btn = _make_cinema_btn("隐藏指令台 ▸", func():
		drawer_open = not drawer_open
		_refresh_hud()
	)
	top_hb.add_child(hud_toggle_drawer_btn)

	# Bottom Bar
	var bot_hb := HBoxContainer.new()
	bot_hb.set_anchors_preset(Control.PRESET_FULL_RECT)
	bot_hb.offset_left = 14
	bot_hb.offset_right = -14
	bot_hb.add_theme_constant_override("separation", 10)
	bot_bar.add_child(bot_hb)

	hud_subtitle_lbl = Label.new()
	hud_subtitle_lbl.add_theme_color_override("font_color", Color(1.0, 0.78, 0.38))
	hud_subtitle_lbl.add_theme_font_size_override("font_size", 12)
	hud_subtitle_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	hud_subtitle_lbl.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	bot_hb.add_child(hud_subtitle_lbl)

	hud_room_bar = HBoxContainer.new()
	hud_room_bar.add_theme_constant_override("separation", 4)
	bot_hb.add_child(hud_room_bar)

	# Right Translucent Glass Tactical Drawer
	hud_drawer_panel = _make_glass_panel(Color(1.0, 0.45, 0.14, 0.58))
	hud_drawer_panel.set_anchors_preset(Control.PRESET_RIGHT_WIDE)
	hud_drawer_panel.offset_left = -310
	hud_drawer_panel.offset_right = -12
	hud_drawer_panel.offset_top = 60
	hud_drawer_panel.offset_bottom = -66
	root.add_child(hud_drawer_panel)

	var d_scroll := ScrollContainer.new()
	d_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	hud_drawer_panel.add_child(d_scroll)

	var dv := VBoxContainer.new()
	dv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	dv.add_theme_constant_override("separation", 6)
	d_scroll.add_child(dv)

	hud_hint_lbl = Label.new()
	hud_hint_lbl.add_theme_color_override("font_color", Color(0.55, 0.92, 0.72))
	hud_hint_lbl.add_theme_font_size_override("font_size", 11)
	hud_hint_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	dv.add_child(hud_hint_lbl)

	hud_cmd_target_lbl = _make_hud_label("战术指令", Color(1.0, 0.62, 0.22))
	dv.add_child(hud_cmd_target_lbl)

	hud_crew_box = VBoxContainer.new()
	hud_crew_box.add_theme_constant_override("separation", 3)
	dv.add_child(hud_crew_box)

	hud_error_lbl = Label.new()
	hud_error_lbl.add_theme_color_override("font_color", Color(1.0, 0.35, 0.32))
	hud_error_lbl.add_theme_font_size_override("font_size", 11)
	hud_error_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	dv.add_child(hud_error_lbl)

	var cmd_grid := GridContainer.new()
	cmd_grid.columns = 2
	cmd_grid.add_theme_constant_override("h_separation", 5)
	cmd_grid.add_theme_constant_override("v_separation", 5)
	dv.add_child(cmd_grid)

	for cs in [
		["询问知情人 (18s)", "recon_informant"],
		["外围热成像 (12s)", "recon_thermal"],
		["破拆防盗门", "breach_opening"],
		["破窗 / 顶窗排烟", "vent_window"],
		["喷雾控烟冷却", "attack_fog"],
		["直流强攻灭火", "attack_direct"],
		["房间完整搜索", "search_room"],
		["双人搬运撤离", "rescue_carry"],
		["清理余火", "overhaul"],
		["室外换空呼瓶", "swap_scba"],
	]:
		var cb := _make_cinema_btn(cs[0], func(): _on_issue_cmd(cs[1]))
		cb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		cmd_grid.add_child(cb)

	hud_active_cmds_box = VBoxContainer.new()
	hud_active_cmds_box.add_theme_constant_override("separation", 4)
	dv.add_child(hud_active_cmds_box)

	# =========================================================================
	# LIVE-3D ATMOSPHERIC TITLE SCREEN OVERLAY (V1.1 《一号员》 + 指挥沙盘双入口)
	# =========================================================================
	title_overlay = _make_glass_panel(Color(1.0, 0.50, 0.14, 0.82))
	title_overlay.set_anchors_preset(Control.PRESET_CENTER_LEFT)
	title_overlay.offset_left = 44
	title_overlay.offset_right = 568
	title_overlay.offset_top = -238
	title_overlay.offset_bottom = 238
	root.add_child(title_overlay)

	var tv_main := VBoxContainer.new()
	tv_main.add_theme_constant_override("separation", 10)
	title_overlay.add_child(tv_main)

	var t_sub := _make_hud_label("2.5D 电影级像素消防救援动作与指挥模拟 · Demo v0.2（v2.0 重制版）", Color(0.45, 0.84, 1.0))
	tv_main.add_child(t_sub)

	var t_big := Label.new()
	t_big.text = "《一号员》 · 逆火而行  //  COUNTERBURN"
	t_big.add_theme_color_override("font_color", Color(1.0, 0.62, 0.20))
	t_big.add_theme_font_size_override("font_size", 22)
	tv_main.add_child(t_big)

	var t_credit := _make_hud_label("策划 / 发起：Yang   ｜   制作：RichardChow", Color(1.0, 0.82, 0.48))
	tv_main.add_child(t_credit)

	var t_quote := Label.new()
	t_quote.text = "「装备比你想象的沉，火场比你想象的暗，你能做的决定比你想象的少。\n你救不了所有人，但每一次都必须做出正确的那个。」"
	t_quote.add_theme_color_override("font_color", Color(0.86, 0.92, 0.98))
	t_quote.add_theme_font_size_override("font_size", 12)
	t_quote.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	tv_main.add_child(t_quote)

	var b_v2 := _make_cinema_btn("🔥 开始游戏 · 《逆火而行：一号员》v2.0 电影动作重制版（零文字面板 · REPLACED 范式）", func(): _enter_v2_replaced_action())
	b_v2.add_theme_color_override("font_color", Color(1.0, 0.86, 0.32))
	b_v2.add_theme_font_size_override("font_size", 13.5)
	tv_main.add_child(b_v2)

	var b_v11 := _make_cinema_btn("📋 小北消防站日常经营与水带操训练台（V1.1 制度沙盒）", func(): _enter_v11_career_slice())
	b_v11.add_theme_font_size_override("font_size", 12.5)
	tv_main.add_child(b_v11)

	var t_div := _make_hud_label("── 指挥沙盘直通车（复用 10Hz 区域物理核 · 支持 [M] 车载俯视战术图）──", Color(0.58, 0.72, 0.86))
	tv_main.add_child(t_div)

	var b_start3 := _make_cinema_btn("🔥 指挥试玩 · 第 3 关「单层民房」（约 8 分钟）", func(): career_house_mode = false; _load_level(0, true))
	b_start3.add_theme_font_size_override("font_size", 12.5)
	tv_main.add_child(b_start3)

	var b_start4 := _make_cinema_btn("🏢 指挥进阶 · 第 4 关「六层老住宅」（烟囱效应 + 坍塌预警）", func(): career_house_mode = false; _load_level(1, true))
	b_start4.add_theme_font_size_override("font_size", 12.5)
	tv_main.add_child(b_start4)

	var b_station := _make_cinema_btn("🚒 指挥沙盘执勤大厅（班组轮休 / 永久纪念墙）", func():
		show_title_screen = false
		show_station_modal = true
		_refresh_hud()
	)
	tv_main.add_child(b_station)

	var t_ctrl := Label.new()
	t_ctrl.text = "操作：小北站日常可 4×/12× 加速与水带抛撒操法；出警强制 1× 禁暂停；指挥段按 [M] 切车载俯视战术图"
	t_ctrl.add_theme_color_override("font_color", Color(0.62, 0.74, 0.86))
	t_ctrl.add_theme_font_size_override("font_size", 11)
	t_ctrl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	tv_main.add_child(t_ctrl)

	# 车载俯视战术图叠加层（REPLACED 介质化终端 UI）
	tactical_map = TacticalMapScript.new()
	root.add_child(tactical_map)
	tactical_map.room_selected.connect(func(rid: String):
		selected_room_id = rid
		audio.play_command_confirm()
		_refresh_hud()
	)
	tactical_map.quick_order_requested.connect(func(rid: String):
		selected_room_id = rid
		if not sim.is_entry_open():
			_on_issue_cmd("breach_opening")
		elif float(sim.rooms[rid]["hrr_kw"]) > 120.0:
			_on_issue_cmd("attack_fog")
		else:
			_on_issue_cmd("search_room")
	)
	tactical_map.close_requested.connect(func():
		tactical_map.visible = false
	)

	# =========================================================================
	# STAGE 1: FIRE STATION DUTY & PERMANENT MEMORIAL WALL MODAL
	# =========================================================================
	station_panel = _make_glass_panel(Color(0.32, 0.78, 1.0, 0.82))
	station_panel.set_anchors_preset(Control.PRESET_CENTER)
	station_panel.offset_left = -360
	station_panel.offset_right = 360
	station_panel.offset_top = -270
	station_panel.offset_bottom = 270
	station_panel.visible = false
	root.add_child(station_panel)

	var st_scroll := ScrollContainer.new()
	station_panel.add_child(st_scroll)
	station_content_box = VBoxContainer.new()
	station_content_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	station_content_box.add_theme_constant_override("separation", 8)
	st_scroll.add_child(station_content_box)

	# =========================================================================
	# STAGE 2: NON-BLOCKING LEFT-DOCKED 90s MULTI-VEHICLE DISPATCH CARD
	# =========================================================================
	dispatch_panel = _make_glass_panel(Color(1.0, 0.62, 0.16, 0.82))
	dispatch_panel.set_anchors_preset(Control.PRESET_LEFT_WIDE)
	dispatch_panel.offset_left = 16
	dispatch_panel.offset_right = 450
	dispatch_panel.offset_top = 64
	dispatch_panel.offset_bottom = -70
	dispatch_panel.visible = false
	root.add_child(dispatch_panel)

	var dis_scroll := ScrollContainer.new()
	dispatch_panel.add_child(dis_scroll)
	var dis_v := VBoxContainer.new()
	dis_v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	dis_v.add_theme_constant_override("separation", 8)
	dis_scroll.add_child(dis_v)

	dispatch_timer_lbl = _make_hud_label("119 接警出动 · 倒计时 01:30", Color(1.0, 0.68, 0.22))
	dispatch_timer_lbl.add_theme_font_size_override("font_size", 15)
	dis_v.add_child(dispatch_timer_lbl)

	dispatch_info_lbl = Label.new()
	dispatch_info_lbl.add_theme_color_override("font_color", Color(0.88, 0.93, 0.98))
	dispatch_info_lbl.add_theme_font_size_override("font_size", 11.5)
	dispatch_info_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	dis_v.add_child(dispatch_info_lbl)

	dispatch_vehicles_box = VBoxContainer.new()
	dispatch_vehicles_box.add_theme_constant_override("separation", 4)
	dis_v.add_child(dispatch_vehicles_box)

	dispatch_crew_lbl = Label.new()
	dispatch_crew_lbl.add_theme_color_override("font_color", Color(0.68, 0.86, 0.98))
	dispatch_crew_lbl.add_theme_font_size_override("font_size", 11)
	dispatch_crew_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	dis_v.add_child(dispatch_crew_lbl)

	var dis_btns := HBoxContainer.new()
	dis_btns.add_theme_constant_override("separation", 8)
	dis_btns.add_child(_make_cinema_btn("🚒 查看消防站", func():
		show_station_modal = true
		_refresh_hud()
	))
	var confirm_btn := _make_cinema_btn("🔥 确认编成出动 · 接管指挥 (T+00:00)", func(): _confirm_dispatch())
	confirm_btn.add_theme_color_override("font_color", Color(1.0, 0.84, 0.35))
	confirm_btn.add_theme_font_size_override("font_size", 12.5)
	confirm_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	dis_btns.add_child(confirm_btn)
	dis_v.add_child(dis_btns)

	# =========================================================================
	# 0.3x SLOW-MOTION CRISIS TAKEOVER MODAL
	# =========================================================================
	takeover_panel = _make_glass_panel(Color(1.0, 0.22, 0.16, 0.94))
	takeover_panel.set_anchors_preset(Control.PRESET_CENTER)
	takeover_panel.offset_left = -270
	takeover_panel.offset_right = 270
	takeover_panel.offset_top = -130
	takeover_panel.offset_bottom = 130
	takeover_panel.visible = false
	root.add_child(takeover_panel)

	var tkv := VBoxContainer.new()
	tkv.add_theme_constant_override("separation", 8)
	takeover_panel.add_child(tkv)
	takeover_title_lbl = _make_hud_label("", Color(1.0, 0.38, 0.28))
	takeover_title_lbl.add_theme_font_size_override("font_size", 15)
	tkv.add_child(takeover_title_lbl)
	takeover_desc_lbl = Label.new()
	takeover_desc_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	tkv.add_child(takeover_desc_lbl)
	takeover_opts_box = VBoxContainer.new()
	takeover_opts_box.add_theme_constant_override("separation", 6)
	tkv.add_child(takeover_opts_box)

	# =========================================================================
	# 4D SCOREBOARD + STATION SETTLEMENT + 「如果当时」WHAT-IF BRANCHING MODAL
	# =========================================================================
	score_panel = _make_glass_panel(Color(0.28, 0.78, 1.0, 0.88))
	score_panel.set_anchors_preset(Control.PRESET_CENTER)
	score_panel.offset_left = -310
	score_panel.offset_right = 310
	score_panel.offset_top = -220
	score_panel.offset_bottom = 220
	score_panel.visible = false
	root.add_child(score_panel)

	var sv := VBoxContainer.new()
	sv.add_theme_constant_override("separation", 10)
	score_panel.add_child(sv)
	score_body_lbl = Label.new()
	score_body_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	score_body_lbl.add_theme_font_size_override("font_size", 12.5)
	sv.add_child(score_body_lbl)

	var branch_title := _make_hud_label("⏱ 「如果当时」时间轴分叉重演（保留当前成绩作新旧路线对比）：", Color(1.0, 0.76, 0.32))
	sv.add_child(branch_title)
	score_branch_box = HBoxContainer.new()
	score_branch_box.add_theme_constant_override("separation", 6)
	sv.add_child(score_branch_box)

	var s_btns := HBoxContainer.new()
	s_btns.add_theme_constant_override("separation", 8)
	s_btns.add_child(_make_cinema_btn("继续观察", func(): score_panel.visible = false))
	s_btns.add_child(_make_cinema_btn("🚒 回消防站", func():
		score_panel.visible = false
		show_station_modal = true
		_refresh_hud()
	))
	s_btns.add_child(_make_cinema_btn("重打本关", func(): _load_level(active_level_idx, true)))
	s_btns.add_child(_make_cinema_btn("挑战下一关", func(): _load_level((active_level_idx + 1) % LEVEL_PATHS.size(), true)))
	sv.add_child(s_btns)


func _make_glass_panel(border_col: Color) -> PanelContainer:
	var pc := PanelContainer.new()
	var st := StyleBoxFlat.new()
	st.bg_color = Color(0.03, 0.05, 0.08, 0.84)
	st.border_color = border_col
	st.set_border_width_all(1)
	st.set_corner_radius_all(6)
	st.set_content_margin_all(12)
	pc.add_theme_stylebox_override("panel", st)
	return pc


func _rebuild_room_bar_buttons() -> void:
	for ch in hud_room_bar.get_children():
		ch.queue_free()
	hud_room_btns.clear()
	for rid in sim.rooms.keys():
		var short_name: String = str(sim.rooms[rid]["name"]).replace("（火源）", "")
		var rb := _make_cinema_btn(short_name, func():
			selected_room_id = rid
			audio.play_command_confirm()
			_refresh_hud()
		)
		hud_room_btns[rid] = rb
		hud_room_bar.add_child(rb)


func _make_hud_label(txt: String, col: Color) -> Label:
	var l := Label.new()
	l.text = txt
	l.add_theme_color_override("font_color", col)
	l.add_theme_font_size_override("font_size", 12)
	return l


func _make_cinema_btn(txt: String, cb: Callable) -> Button:
	var b := Button.new()
	b.text = txt
	b.add_theme_font_size_override("font_size", 11)
	var st := StyleBoxFlat.new()
	st.bg_color = Color(0.08, 0.12, 0.18, 0.86)
	st.border_color = Color(0.32, 0.48, 0.64, 0.55)
	st.set_border_width_all(1)
	st.set_corner_radius_all(3)
	st.set_content_margin_all(5)
	b.add_theme_stylebox_override("normal", st)
	var hov := st.duplicate()
	hov.border_color = Color(1.0, 0.54, 0.16, 0.95)
	hov.bg_color = Color(0.18, 0.14, 0.10, 0.92)
	b.add_theme_stylebox_override("hover", hov)
	b.pressed.connect(cb)
	return b


func _on_issue_cmd(cmd_type: String) -> void:
	var res: Dictionary = sim.issue_command(cmd_type, selected_room_id, selected_crew_ids)
	if not res["ok"]:
		last_error = str(res.get("error", "指令被拒绝"))
		audio.play_rule_reject()
	else:
		last_error = ""
		audio.play_command_confirm()
	_refresh_hud()


func _settle_if_finished() -> void:
	if mission_settled or sim.outcome == "running":
		return
	mission_settled = true
	var rep: Dictionary = sim.get_score_report()
	last_settlement = campaign.settle_mission(
		str(sim.level.get("name", "")),
		sim.outcome,
		rep,
		sim.crew,
		selected_vehicles
	)
	if career_house_mode and v11_slice != null:
		var min_scba: float = 1.0
		var down_cnt: int = 0
		for sc in sim.crew.values():
			min_scba = minf(min_scba, float(sc["scba_s"]) / maxf(1.0, float(sc["scba_cap"])))
			if str(sc.get("status", "ready")) == "down":
				down_cnt += 1
		var rescued_c: int = 0
		for vv in sim.victims.values():
			if str(vv["status"]) == "rescued":
				rescued_c += 1
		rep["rescued"] = rescued_c
		rep["total_victims"] = sim.victims.size()
		career_house_mode = false
		if level_world_root != null:
			level_world_root.visible = false
		hud_layer.visible = false
		if tactical_map != null:
			tactical_map.visible = false
		v11_slice.receive_house_mission_aar(rep, career_turnout_s, min_scba, down_cnt)


func _show_score_modal() -> void:
	var rep: Dictionary = sim.get_score_report()
	var txt := "【四维战术战评 · 第 %d 关「%s」】\n综合评级：%s （总分 %d / 100）\n• 搜救速度 (35%%)：%d 分   • 灭火速度 (25%%)：%d 分\n• 水渍控制 (20%%)：%d 分（积水 %dL）   • 火灾损失 (20%%)：%d 分（过火 %.1fm²）\n状态：%s" % [
		int(sim.level.get("index", 3)),
		str(sim.level.get("name", "")),
		str(rep["rank"]),
		int(rep["total"]),
		int(rep["rescue"]),
		int(rep["extinguish"]),
		int(rep["water"]),
		int(round(float(rep["total_water_l"]))),
		int(rep["loss"]),
		float(rep["total_burned_m2"]),
		"🏆 全员平安救出并完全扑灭！" if sim.outcome == "victory" else (sim.failure_reason if sim.outcome == "failed" else "任务进行中"),
	]

	if not prev_route_snapshot.is_empty():
		var pr: Dictionary = prev_route_snapshot["report"]
		var diff: int = int(rep["total"]) - int(pr["total"])
		var sign_s := "+%d" % diff if diff >= 0 else "%d" % diff
		txt += "\n\n【「如果当时」分叉对比（自 T+%ds 重演）】\n旧路线：%d 分 [%s]  →  新路线：%d 分 [%s] （变化 %s 分）" % [
			int(prev_route_snapshot["branch_s"]),
			int(pr["total"]),
			str(pr["rank"]),
			int(rep["total"]),
			str(rep["rank"]),
			sign_s,
		]

	if not last_settlement.is_empty():
		if bool(last_settlement.get("promoted", false)):
			txt += "\n\n🎖 衔级晋升！已晋升为「%s」（解锁更大车辆编成权限）！" % str(last_settlement["new_rank_title"])
		var cas: Array = last_settlement.get("casualties", [])
		if not cas.is_empty():
			txt += "\n✝ 永久减员：%s 已刻入消防站纪念墙。" % "、".join(cas)

	score_body_lbl.text = txt

	# Populate What-If Checkpoint Rewind Buttons
	for ch in score_branch_box.get_children():
		ch.queue_free()
	var cps: Array = sim.checkpoints
	var start_idx := maxi(0, cps.size() - 5)
	for i in range(start_idx, cps.size()):
		var t_s: int = int(cps[i]["time_s"])
		var btn := _make_cinema_btn("回到 T+%02d:%02d" % [t_s / 60, t_s % 60], func():
			prev_route_snapshot = {"branch_s": t_s, "report": sim.get_score_report()}
			if sim.branch_from_time(t_s):
				mission_settled = false
				last_settlement = {}
				score_panel.visible = false
				sim_speed = 1.0
				audio.play_radio_squelch("warning")
				_refresh_hud()
		)
		score_branch_box.add_child(btn)

	score_panel.visible = true


func _pick_room_at_screen_pos(screen_pos: Vector2) -> String:
	if camera == null:
		return ""
	var ray_o := camera.project_ray_origin(screen_pos)
	var ray_d := camera.project_ray_normal(screen_pos)
	if absf(ray_d.z) < 0.0001:
		return ""
	# Intersect camera ray with gameplay building front plane (Z = 0.25)
	var t_hit := (0.25 - ray_o.z) / ray_d.z
	if t_hit <= 0.0:
		return ""
	var p := ray_o + ray_d * t_hit
	for rid in room_rigs.keys():
		var rig: Dictionary = room_rigs[rid]
		var half_rw: float = float(rig["rw"]) * 0.5
		var fy: float = float(rig["fy"])
		var rh: float = float(rig["rh"])
		if p.x >= float(rig["cx"]) - half_rw and p.x <= float(rig["cx"]) + half_rw and p.y >= fy and p.y <= fy + rh:
			return rid
	return ""


func _unhandled_input(event: InputEvent) -> void:
	if (v11_slice != null and v11_slice.active) or (v2_action != null and v2_action.active):
		return
	if show_title_screen or show_station_modal:
		return
	if event is InputEventKey:
		var ke := event as InputEventKey
		if ke.pressed and not ke.echo and (ke.keycode == KEY_M or (ke.keycode == KEY_ESCAPE and tactical_map != null and tactical_map.visible)):
			if tactical_map != null:
				tactical_map.visible = not tactical_map.visible
				tactical_map.bind_sim(sim, selected_room_id)
			return
	if tactical_map != null and tactical_map.visible:
		return
	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			if mb.pressed:
				dragging = true
				drag_start_pos = mb.position
				drag_start_yaw = target_yaw_deg
				drag_moved = false
			else:
				dragging = false
				if not drag_moved:
					var hit_rid := _pick_room_at_screen_pos(mb.position)
					if hit_rid != "":
						selected_room_id = hit_rid
						audio.play_command_confirm()
						_refresh_hud()
		elif mb.button_index == MOUSE_BUTTON_WHEEL_UP and mb.pressed:
			target_zoom = clampf(target_zoom * 0.92, 0.50, 1.35)
		elif mb.button_index == MOUSE_BUTTON_WHEEL_DOWN and mb.pressed:
			target_zoom = clampf(target_zoom * 1.08, 0.50, 1.35)
	elif event is InputEventMouseMotion and dragging:
		var mm := event as InputEventMouseMotion
		if mm.position.distance_to(drag_start_pos) > 6.0:
			drag_moved = true
		target_yaw_deg = clampf(drag_start_yaw + (mm.position.x - drag_start_pos.x) * 0.04, -9.0, 9.0)


func _process(delta: float) -> void:
	if v2_reel_dir != "":
		_step_v2_replaced_reel(minf(delta, 0.05))
		return

	# Automated 20-Second Real-Time Animation Video Reel Recorder -> docs/screenshots/v11_animation_preview.mp4
	if reel_dir != "":
		_step_animation_reel_recorder(minf(delta, 0.05))

	# Automated V1.1 Vertical Slice Multi-Stage Screenshot Verification -> docs/screenshots/
	if v11_capture_dir != "":
		v11_cap_timer += delta
		if v11_cap_stage == 0 and v11_cap_timer >= 1.0:
			_save_v11_png("v11_01_title_credits.png")
			_enter_v11_career_slice()
			v11_cap_stage = 1
		elif v11_cap_stage == 1 and v11_cap_timer >= 2.2:
			_save_v11_png("v11_02_xiaobei_station.png")
			v11_slice._enter_stage("hose_drill")
			v11_slice.drill_foot_anchor = true
			v11_slice.drill_power = 0.78
			v11_slice._execute_drill_throw()
			v11_cap_stage = 2
		elif v11_cap_stage == 2 and v11_cap_timer >= 3.4:
			_save_v11_png("v11_03_hose_drill_physics.png")
			v11_slice.pending_alarm = v11_slice.station.trigger_alarm_payload("brushfire")
			v11_slice._enter_stage("alert_turnout")
			v11_cap_stage = 3
		elif v11_cap_stage == 3 and v11_cap_timer >= 4.6:
			_save_v11_png("v11_04_garage_turnout.png")
			v11_slice._enter_stage("brushfire_op")
			v11_slice.bf_power = 0.76
			v11_slice._lay_brushfire_hose()
			v11_slice.brushfire.spraying = true
			v11_slice.brushfire.aim_world = v11_slice.brushfire.get_fire_centroid()
			v11_cap_stage = 4
		elif v11_cap_stage == 4 and v11_cap_timer >= 6.0:
			_save_v11_png("v11_05_brushfire_op.png")
			v11_slice.set_active(false)
			if level_world_root != null:
				level_world_root.visible = true
			hud_layer.visible = true
			show_title_screen = false
			show_dispatch_card = false
			_load_level(0, false)
			view_mode = "truth"
			if tactical_map != null:
				tactical_map.visible = true
				tactical_map.bind_sim(sim, selected_room_id)
			_refresh_hud()
			v11_cap_stage = 5
		elif v11_cap_stage == 5 and v11_cap_timer >= 7.2:
			_save_v11_png("v11_06_tactical_terminal.png")
			get_tree().quit(0)

	if (v11_slice != null and v11_slice.active) or (v2_action != null and v2_action.active):
		return

	if show_dispatch_card and not show_station_modal:
		dispatch_countdown_s = maxf(0.0, dispatch_countdown_s - delta)
		dispatch_timer_lbl.text = "119 接警编成 · 倒计时 %02d:%02d" % [int(dispatch_countdown_s) / 60, int(dispatch_countdown_s) % 60]

	if sim.outcome == "running" and sim_speed > 0.0 and not show_title_screen and not show_dispatch_card and not show_station_modal:
		var eff_speed: float = minf(sim_speed, 0.3) if not sim.active_takeover.is_empty() else sim_speed
		sim_acc += minf(delta, 0.2) * eff_speed
		var stepped := false
		while sim_acc >= SimScript.SIM_DT:
			sim.step()
			sim_acc -= SimScript.SIM_DT
			stepped = true
			if sim.outcome != "running":
				_settle_if_finished()
				_show_score_modal()
				break
		if stepped:
			if sim.delivered_radio.size() > _last_radio_count:
				_last_radio_count = sim.delivered_radio.size()
				var last_msg: Dictionary = sim.delivered_radio[_last_radio_count - 1]
				audio.play_radio_squelch(str(last_msg["severity"]))
			_refresh_hud()

	_sync_all_visuals(delta)

	# Automated Demo Flow Verification Screenshots -> docs/screenshots/
	if capture_dir != "":
		capture_timer += delta
		if capture_stage == 0 and capture_timer >= 1.1:
			_save_viewport_png("demo_01_title.png")
			show_title_screen = false
			show_station_modal = true
			_refresh_hud()
			capture_stage = 1
		elif capture_stage == 1 and capture_timer >= 2.1:
			_save_viewport_png("demo_02_station.png")
			show_station_modal = false
			show_dispatch_card = true
			_refresh_hud()
			capture_stage = 2
		elif capture_stage == 2 and capture_timer >= 3.1:
			_save_viewport_png("demo_03_dispatch.png")
			_confirm_dispatch()
			view_mode = "truth"
			_refresh_hud()
			capture_stage = 3
		elif capture_stage == 3 and capture_timer >= 4.4:
			_save_viewport_png("demo_04_gameplay.png")
			get_tree().quit(0)


func _save_viewport_png(fname: String) -> void:
	var img := get_viewport().get_texture().get_image()
	var full := capture_dir.path_join(fname)
	img.save_png(full)
	print("[Counterburn Demo] Captured: ", full)


func _save_v11_png(fname: String) -> void:
	var img := get_viewport().get_texture().get_image()
	var full := v11_capture_dir.path_join(fname)
	img.save_png(full)
	print("[No.1 Man V1.1] Captured: ", full)


## 逐帧录制 18 秒完整实机动画预览（车库滑杆登车出库 → 训练场滚动水带抛撒 → 面罩反光火海特写 → 近景住宅内攻喷水蒸汽 → 草木火实战 → 战术图+战评）
func _step_animation_reel_recorder(dt: float) -> void:
	reel_total_t += dt
	if reel_total_t >= 20.6:
		get_tree().quit(0)
		return
	# Phase 0 (0.0 - 5.6s): 小北站三车库警铃拉响 → 滑杆滑下 → 奔向装备架戴头盔 → 拉门登 5+1 车 → 卷帘门升起发车！
	if reel_phase == -1:
		reel_phase = 0
		_enter_v11_career_slice()
		v11_slice.pending_alarm = v11_slice.station.trigger_alarm_payload("residential_house")
		v11_slice._enter_stage("alert_turnout")
	elif reel_phase == 0 and reel_total_t >= 5.6:
		# Phase 1 (5.6 - 8.6s): 室外训练场 6 帧水带抛撒动作 + 3D 红色水带盘滚动展开！
		reel_phase = 1
		v11_slice._enter_stage("hose_drill")
		v11_slice.drill_running = true
		v11_slice.drill_foot_anchor = true
		v11_slice.drill_power = 0.80
		v11_slice._execute_drill_throw()
	elif reel_phase == 1 and reel_total_t >= 8.6:
		# Phase 2 (8.6 - 11.2s): 60fps 消防员面罩反光火海特写 CG！（复刻 2471917e 标志性定格）
		reel_phase = 2
		v11_slice._enter_stage("cause_cg")
		v11_slice.cg_elapsed_s = 12.0
		v11_slice.visor_cg_rect.visible = true
	elif reel_phase == 2 and reel_total_t >= 11.2:
		# Phase 3 (11.2 - 15.6s): 居民住宅近景 2 号员半蹲控水内攻（6 帧后坐力 + 高压水柱 + 翻滚白雾蒸汽 + 浓烟！）
		reel_phase = 3
		v11_slice._enter_stage("interior_attack")
		v11_slice.interior_attack.spraying = true
		v11_slice.interior_attack.nozzle_mode = "jet"
		v11_slice.interior_attack.aim_target = Vector3(4.2, 1.85, 0.18)
	elif reel_phase == 3 and reel_total_t >= 15.6:
		# Phase 4 (15.6 - 18.6s): 北环路 3D 枯草坡/护栏/电线杆/木工棚草木火控水！
		reel_phase = 4
		v11_slice._enter_stage("brushfire_op")
		v11_slice.bf_power = 0.78
		v11_slice._lay_brushfire_hose()
		v11_slice.brushfire.spraying = true
		v11_slice.brushfire.nozzle_mode = "cone"
		v11_slice.brushfire.aim_world = v11_slice.brushfire.get_fire_centroid()
	elif reel_phase == 3 and reel_total_t >= 13.5:
		v11_slice.interior_attack.nozzle_mode = "spray"
		v11_slice.interior_attack.aim_target = Vector3(3.6, 2.35, 0.18)
	elif reel_phase == 4 and reel_total_t >= 18.6:
		# Phase 5 (18.6 - 20.6s): 红黑不可逆战评档案
		reel_phase = 5
		v11_slice.last_aar = {
			"mission_title": "东巷 14 号居民住宅火灾",
			"outcome": "victory",
			"rescued_str": "1/1 已救出",
			"scba_mpa": 3.2,
			"scba_alarm": true,
			"turnout_s": 22.4,
			"turnout_delayed": false,
			"hose_kinks": 0,
			"mistakes": 0,
			"casualties": 0,
		}
		v11_slice._enter_stage("aar_archive")

	# 按 15fps 均匀抓取连续动画帧（再由 ffmpeg 编码为流畅 MP4！）
	reel_fps_acc += dt
	if reel_fps_acc >= 0.0666:
		reel_fps_acc -= 0.0666
		var img := get_viewport().get_texture().get_image()
		img.save_png(reel_dir.path_join("f_%04d.png" % reel_frame))
		reel_frame += 1


## 逐帧录制 v2.0 《REPLACED》零面板动作重制版一镜到底 21 秒实机演示！
func _step_v2_replaced_reel(dt: float) -> void:
	reel_total_t += dt
	if reel_total_t >= 21.0:
		get_tree().quit(0)
		return

	if reel_phase == -1:
		reel_phase = 0
		_enter_v2_replaced_action()
		v2_action._interact_garage() # 警铃拉响，全班 4 人同步冲刺登车！
	elif reel_phase == 0 and reel_total_t >= 1.6:
		reel_phase = 1
		v2_action._interact_garage() # 穿戴空呼头盔
	elif reel_phase == 1 and reel_total_t >= 2.5:
		reel_phase = 2
		v2_action._interact_garage() # 拉门登车 + 卷帘门升起发车！
	elif reel_phase == 2 and reel_total_t >= 6.4:
		# 进入东巷 14 号连贯横版火场：冲向逆光摇曳草木火并出水压制！
		reel_phase = 3
		if v2_action.act != "fireground":
			v2_action._enter_act("fireground")
		v2_action.fg_player_x = -3.8
		v2_action.fg_tool = "nozzle_jet"
		v2_action.fg_spraying = true
	elif reel_phase == 3 and reel_total_t < 9.4:
		v2_action.fg_player_x = lerpf(-3.8, 1.9, (reel_total_t - 6.4) / 3.0)
	elif reel_phase == 3 and reel_total_t >= 9.4:
		# 抵达锁闭入户防盗门：脉冲水雾降温防回燃！
		reel_phase = 4
		v2_action.fg_player_x = 2.15
		v2_action.fg_tool = "nozzle_spray"
		v2_action.fg_spraying = true
	elif reel_phase == 4 and reel_total_t >= 10.7:
		# 双手重斧蓄力破门（触发 0.10s 顿帧 + 震屏 + 木屑火星）！
		reel_phase = 5
		v2_action.fg_spraying = false
		v2_action._trigger_axe_swing()
	elif reel_phase == 5 and reel_total_t >= 11.7:
		# 闯入客厅窗棂暖橙丁达尔火光区，水雾盾顶住滚燃火舌！
		reel_phase = 6
		v2_action.fg_tool = "nozzle_jet"
		v2_action.fg_spraying = true
	elif reel_phase == 6 and reel_total_t < 15.2:
		v2_action.fg_player_x = lerpf(2.5, 8.2, clampf((reel_total_t - 11.7) / 3.2, 0.0, 1.0))
		if reel_total_t > 13.4:
			v2_action.fg_tool = "nozzle_spray"
	elif reel_phase == 6 and reel_total_t >= 15.2:
		# [Tab] 一镜到底无缝拉远看整栋 2.5D 区域模型指挥剖面（暖橙客厅 vs 冷青主卧）！
		reel_phase = 7
		v2_action.fg_spraying = false
		v2_action.fg_tactical_overview = true
	elif reel_phase == 7 and reel_total_t >= 17.5:
		# 推回近景，重斧破开主卧门并在冷青月光丁达尔光束中背起 78 岁王大爷撤离！
		reel_phase = 8
		v2_action.fg_tactical_overview = false
		v2_action.fg_player_x = 13.4
		v2_action._trigger_axe_swing()
	elif reel_phase == 8 and reel_total_t >= 18.5:
		reel_phase = 9
		v2_action.fg_player_x = 16.4
		v2_action._interact_fireground() # 背负王大爷！
	elif reel_phase == 9:
		v2_action.fg_player_x = lerpf(16.4, 10.5, clampf((reel_total_t - 18.5) / 2.4, 0.0, 1.0))
		v2_action.fg_player_anim.flip_h = true
		if v2_action.fg_player_anim.animation != "carry":
			v2_action.fg_player_anim.play("carry")
		v2_action.fg_player_anim.play()

	reel_fps_acc += dt
	if reel_fps_acc >= 0.0666:
		reel_fps_acc -= 0.0666
		var img := get_viewport().get_texture().get_image()
		img.save_png(v2_reel_dir.path_join("f_%04d.png" % reel_frame))
		reel_frame += 1


func _sync_all_visuals(delta: float) -> void:
	var t := Time.get_ticks_msec() / 1000.0

	current_yaw_deg = lerpf(current_yaw_deg, target_yaw_deg, minf(1.0, delta * 7.5))
	current_zoom = lerpf(current_zoom, target_zoom, minf(1.0, delta * 7.5))
	var focus_id: String = str(sim.active_takeover.get("room_id", selected_room_id)) if not sim.active_takeover.is_empty() else selected_room_id
	var use_focus: bool = (camera_preset == "focus") or (not sim.active_takeover.is_empty())
	var focus_rig: Dictionary = room_rigs.get(focus_id, {})
	var want_look := Vector3(float(focus_rig.get("cx", 0.0)), float(focus_rig.get("cy", 1.4)), 0.0) if use_focus else overview_look
	var want_z := (9.5 if use_focus else overview_cam_z) * current_zoom

	current_look = current_look.lerp(want_look, minf(1.0, delta * 5.0))
	current_cam_z = lerpf(current_cam_z, want_z, minf(1.0, delta * 5.0))

	var breath_x := sin(t * 0.45) * 0.05
	var breath_y := cos(t * 0.32) * 0.04
	var yaw_rad := deg_to_rad(current_yaw_deg)
	camera.position = Vector3(
		current_look.x + breath_x + sin(yaw_rad) * current_cam_z,
		current_look.y + 0.55 + breath_y,
		cos(yaw_rad) * current_cam_z
	)
	camera.look_at(current_look + Vector3(breath_x * 0.3, 0.0, 0.0), Vector3.UP)

	cam_attrs.dof_blur_near_distance = maxf(4.0, current_cam_z - 4.5)
	cam_attrs.dof_blur_far_distance = current_cam_z + 5.5

	var siren_phase := t * 7.2
	var red_on := maxf(0.0, sin(siren_phase))
	var blue_on := maxf(0.0, -sin(siren_phase))
	siren_red_spot.light_energy = 1.2 + red_on * 10.5
	siren_red_spot.rotation_degrees = Vector3(-12.0, -45.0 + sin(t * 4.5) * 55.0, 0.0)
	siren_blue_spot.light_energy = 1.2 + blue_on * 10.5
	siren_blue_spot.rotation_degrees = Vector3(-12.0, -45.0 - cos(t * 4.5) * 55.0, 0.0)
	if red_on >= blue_on:
		siren_omni.light_color = Color(1.0, 0.10, 0.06)
		siren_omni.light_energy = 1.4 + red_on * 3.2
	else:
		siren_omni.light_color = Color(0.08, 0.55, 1.0)
		siren_omni.light_energy = 1.4 + blue_on * 3.2

	if entry_door_mesh != null:
		entry_door_mesh.visible = not sim.is_entry_open()

	var r_idx := 0
	var max_fire_norm := 0.0
	for rid in room_rigs.keys():
		r_idx += 1
		var rig: Dictionary = room_rigs[rid]
		var tr: Dictionary = sim.rooms[rid]
		var pr: Dictionary = sim.perceived_rooms[rid]

		var show_detail: bool = (view_mode == "truth") or (view_mode == "thermal") or (pr["visibility"] == "live") or (pr["visibility"] == "thermal")
		rig["cutaway"] = lerpf(float(rig["cutaway"]), 1.0 if show_detail else 0.0, minf(1.0, delta * 6.0))
		var cut: float = float(rig["cutaway"])

		rig["facade_root"].visible = cut < 0.96
		for fm in rig["facade_mats"]:
			var col: Color = fm.albedo_color
			col.a = clampf(1.0 - cut, 0.0, 1.0)
			fm.albedo_color = col

		var hrr: float = float(tr["hrr_kw"])
		var fire_norm := clampf(hrr / maxf(1200.0, float(tr["max_hrr_kw"])), 0.0, 1.2)
		max_fire_norm = maxf(max_fire_norm, fire_norm)
		var flick := 0.78 + 0.12 * sin(t * 21.5 + float(r_idx) * 1.9) + 0.10 * sin(t * 36.2 + float(r_idx) * 3.1)

		var gmat: StandardMaterial3D = rig["glass_mat"]
		var gcol := gmat.albedo_color
		gcol.a = clampf((1.0 - cut) * 0.85, 0.0, 0.85)
		gmat.albedo_color = gcol
		gmat.emission_energy_multiplier = (2.2 + fire_norm * 5.2) * flick * (1.0 - cut) if (bool(tr["exterior_visible"]) and hrr > 30.0) else 0.0

		if rig["win_spot"] != null:
			rig["win_spot"].light_energy = (5.0 + fire_norm * 14.0) * flick if hrr > 30.0 else 0.0

		rig["sel_bar"].visible = (rid == selected_room_id) and not show_title_screen
		var reveal := cut > 0.06 or show_detail

		rig["flame_mi"].visible = reveal and hrr > 15.0
		if rig["flame_mi"].visible:
			rig["flame_mat"].set_shader_parameter("intensity", maxf(0.25, fire_norm))

		rig["smoke_mi"].visible = reveal
		if rig["smoke_mi"].visible:
			rig["smoke_mat"].set_shader_parameter("smoke_height_ratio", clampf(float(tr["smoke_height_m"]) / ceiling_h, 0.08, 0.98))
			rig["smoke_mat"].set_shader_parameter("smoke_temp_c", float(tr["smoke_temp_c"]))
			rig["smoke_mat"].set_shader_parameter("fire_glow", fire_norm)
			rig["smoke_mat"].set_shader_parameter("thermal_mode", 1.0 if view_mode == "thermal" else 0.0)

		rig["water_mi"].visible = reveal and float(tr["water_depth_mm"]) > 0.15
		rig["spray_p"].emitting = (tr["active_nozzle"] != "")
		rig["warn_bar"].visible = bool(tr["collapse_warning"]) or bool(tr["collapsed"])

		if rig["fire_light"] != null:
			rig["fire_light"].light_energy = (3.5 + fire_norm * 12.0) * flick * (1.0 if reveal else 0.45) if hrr > 15.0 else 0.0

	audio.set_fire_intensity(max_fire_norm)

	var half_w := total_section_w * 0.5
	var hose_end := Vector3(-half_w - 0.3, 0.18, 1.35)
	for cid in crew_rigs.keys():
		var cr: Dictionary = crew_rigs[cid]
		var c: Dictionary = sim.crew[cid]
		var sp: Sprite3D = cr["sprite"]
		var idx: int = cr["idx"]
		var hh: float = cr["half_h"]

		if c["status"] == "down":
			sp.visible = false
			continue
		sp.visible = true

		var active_cmd: Dictionary = {}
		for ac in sim.active_commands:
			if ac["crew_ids"].has(cid):
				active_cmd = ac
				break

		var tgt := Vector3(-half_w - 0.65 + float(idx) * 0.85, hh + 0.06, 1.95)
		if c["location"] == "exterior":
			if not active_cmd.is_empty():
				if active_cmd["type"] == "breach_opening":
					tgt = Vector3(-half_w + 0.15 + float(idx % 2) * 0.52, hh + 0.10, 1.25)
				elif active_cmd["type"] == "vent_window":
					var vr: Dictionary = room_rigs.get(active_cmd["target_room"], {})
					tgt = Vector3(float(vr.get("cx", 0.0)) - 0.35, hh + 0.10, 1.35)
		else:
			var rrig: Dictionary = room_rigs.get(c["location"], {})
			tgt = Vector3(float(rrig.get("cx", 0.0)) - 0.45 + float(idx % 2) * 0.72, float(rrig.get("fy", 0.16)) + hh, 0.15)
			hose_end = Vector3(tgt.x, float(rrig.get("fy", 0.16)) + 0.25, 0.15)

		var prev_pos: Vector3 = cr["base_pos"]
		var base_pos: Vector3 = prev_pos.lerp(tgt, minf(1.0, delta * 4.5))
		cr["base_pos"] = base_pos
		var moving := base_pos.distance_to(tgt) > 0.10
		if abs(tgt.x - prev_pos.x) > 0.01:
			sp.flip_h = (tgt.x < prev_pos.x)

		var pose := "idle"
		var bob_y := sin(t * 2.8 + float(idx)) * 0.012
		var tilt_z := 0.0
		var sparking := false
		if moving:
			pose = "run"
			bob_y = absf(sin(t * 11.0 + float(idx))) * 0.07
		elif not active_cmd.is_empty():
			var ct: String = active_cmd["type"]
			if ct == "breach_opening" or ct == "vent_window":
				pose = "breach"
				tilt_z = sin(t * 9.5 + float(idx)) * 7.5
				sparking = true
			elif ct == "attack_fog" or ct == "attack_direct" or ct == "overhaul":
				pose = "hose"
				bob_y = sin(t * 18.0) * 0.012
			else:
				pose = "run"

		if ff_textures.has(pose) and ff_textures[pose] != null:
			sp.texture = ff_textures[pose]
		sp.position = Vector3(base_pos.x, base_pos.y + bob_y, base_pos.z)
		sp.rotation_degrees = Vector3(0.0, 0.0, tilt_z)
		cr["headlamp"].visible = (c["location"] != "exterior")
		cr["sparks"].emitting = sparking

		var scba_pct := int(round((float(c["scba_s"]) / float(c["scba_cap"])) * 100.0))
		cr["label"].text = "%s %d%%" % [c["name"], scba_pct]
		cr["label"].modulate = Color(1.0, 0.35, 0.25) if scba_pct <= 25 else Color(0.62, 0.90, 1.0)

	for vid in victim_rigs.keys():
		var v: Dictionary = sim.victims[vid]
		var vr: Dictionary = victim_rigs[vid]
		vr["sprite"].visible = v["status"] != "rescued" and (view_mode == "truth" or (view_mode == "thermal" and not bool(v["hidden"])) or bool(v["discovered"]))
		vr["label"].text = "%s\nFED %d%%" % [str(v["name"]).left(3), int(round(float(v["fed"]) * 100.0))]

	_update_hose_mesh(Vector3(truck_x + 0.95, 1.08, 1.55), hose_end)


func _update_hose_mesh(start_p: Vector3, end_p: Vector3) -> void:
	var im := ImmediateMesh.new()
	im.surface_begin(Mesh.PRIMITIVE_LINE_STRIP)
	var mid1 := Vector3(start_p.x + 0.85, 0.16, start_p.z)
	var mid2 := Vector3(lerpf(mid1.x, end_p.x, 0.5), 0.14, lerpf(mid1.z, end_p.z, 0.5))
	for p in [start_p, mid1, mid2, end_p]:
		im.surface_add_vertex(p)
	im.surface_end()
	hose_mesh_inst.mesh = im


func _rebuild_station_modal_content() -> void:
	for ch in station_content_box.get_children():
		ch.queue_free()

	var rank: Dictionary = campaign.get_rank_spec()
	var head := _make_hud_label("🚒 特勤一中队执勤站 · %s %s（编成上限：%d 车 / %d 人，晋升零数值膨胀）" % [rank["insignia"], rank["title"], int(rank["max_vehicles"]), int(rank["max_crew"])], Color(1.0, 0.68, 0.22))
	head.add_theme_font_size_override("font_size", 14)
	station_content_box.add_child(head)

	var grid := GridContainer.new()
	grid.columns = 2
	grid.add_theme_constant_override("h_separation", 8)
	grid.add_theme_constant_override("v_separation", 6)
	station_content_box.add_child(grid)

	for m in campaign.state["roster"]:
		var card := _make_glass_panel(Color(0.28, 0.44, 0.58, 0.55))
		card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var cv := VBoxContainer.new()
		cv.add_theme_constant_override("separation", 3)
		card.add_child(cv)

		var row := HBoxContainer.new()
		var n_lbl := _make_hud_label("%s · %s" % [m["name"], m["role"]], Color(0.95, 0.97, 1.0))
		n_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(n_lbl)
		var cid: String = str(m["id"])
		var rbtn := _make_cinema_btn("恢复执勤" if m["status"] == "resting" else "安排轮休", func():
			campaign.toggle_rest(cid)
			_refresh_hud()
		)
		row.add_child(rbtn)
		cv.add_child(row)

		var stat_txt := "待命" if m["status"] == "ready" else ("轮休中" if m["status"] == "resting" else "轻伤")
		cv.add_child(_make_hud_label("经验 %d%% · 疲劳 %d%% · 状态：%s" % [int(round(float(m["exp"]) * 100.0)), int(m["fatigue"]), stat_txt], Color(0.58, 0.78, 0.92)))
		var note := Label.new()
		note.text = str(m["note"])
		note.add_theme_color_override("font_color", Color(0.78, 0.84, 0.90))
		note.add_theme_font_size_override("font_size", 10.5)
		note.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		cv.add_child(note)
		grid.add_child(card)

	# Permanent Memorial Wall
	var wall: Array = campaign.state["memorial_wall"]
	var wall_lbl := Label.new()
	wall_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	if wall.is_empty():
		wall_lbl.text = "【消防站纪念墙（永久减员记录）】\n全员平安归建，纪念墙暂无刻名。愿每一次逆火而行都能全员生还。"
		wall_lbl.add_theme_color_override("font_color", Color(0.62, 0.74, 0.82))
	else:
		var wlines: Array[String] = ["【消防站纪念墙（永久减员记录）】"]
		for w in wall:
			wlines.append("✝ %s（%s）— 牺牲于「%s」：%s" % [w["name"], w["role"], w["level_name"], w["cause"]])
		wall_lbl.text = "\n".join(wlines)
		wall_lbl.add_theme_color_override("font_color", Color(1.0, 0.45, 0.42))
	station_content_box.add_child(wall_lbl)

	var foot := HBoxContainer.new()
	foot.add_theme_constant_override("separation", 8)
	foot.add_child(_make_cinema_btn("出动第 3 关「单层民房」", func(): _load_level(0, true)))
	foot.add_child(_make_cinema_btn("出动第 4 关「六层老住宅」", func(): _load_level(1, true)))
	foot.add_child(_make_cinema_btn("重置存档", func(): campaign.reset_campaign(); _refresh_hud()))
	foot.add_child(_make_cinema_btn("关闭", func(): show_station_modal = false; _refresh_hud()))
	station_content_box.add_child(foot)


func _rebuild_dispatch_vehicles() -> void:
	for ch in dispatch_vehicles_box.get_children():
		ch.queue_free()
	var rank: Dictionary = campaign.get_rank_spec()
	var head := _make_hud_label("车辆编成（当前衔级「%s」上限：%d / %d 车）：" % [rank["title"], selected_vehicles.size(), int(rank["max_vehicles"])], Color(0.55, 0.86, 1.0))
	dispatch_vehicles_box.add_child(head)

	for vspec in CampaignScript.VEHICLES:
		var vid: String = str(vspec["id"])
		var unlocked: bool = int(vspec["req_rank"]) <= int(rank["level"])
		var sel := selected_vehicles.has(vid)
		var tag := ("✓ " if sel else "   ") if unlocked else "🔒 "
		var btn := _make_cinema_btn("%s%s（载%d人）— %s" % [tag, vspec["name"], int(vspec["crew_slots"]), vspec["summary"]], func():
			if vid == "water_tender" or not unlocked:
				return
			if selected_vehicles.has(vid):
				selected_vehicles.erase(vid)
			else:
				if selected_vehicles.size() >= int(rank["max_vehicles"]):
					selected_vehicles.pop_back()
				selected_vehicles.append(vid)
			_refresh_hud()
		)
		btn.disabled = not unlocked
		if sel:
			btn.add_theme_color_override("font_color", Color(1.0, 0.78, 0.30))
		dispatch_vehicles_box.add_child(btn)

	var prep: Dictionary = campaign.prepare_dispatch(selected_vehicles)
	var names: Array[String] = []
	for cm in prep["crew"]:
		names.append(str(cm["name"]))
	dispatch_crew_lbl.text = "本次随车出动（%d 人）：%s" % [names.size(), "、".join(names)]


func _refresh_hud() -> void:
	if hud_clock_lbl == null: return
	var rank: Dictionary = campaign.get_rank_spec()
	hud_title_lbl.text = "逆火而行 // 第%d关「%s」" % [int(sim.level.get("index", 3)), str(sim.level.get("name", ""))]
	hud_station_btn.text = "🚒 %s" % rank["title"]

	title_overlay.visible = show_title_screen
	station_panel.visible = show_station_modal
	dispatch_panel.visible = show_dispatch_card and not show_title_screen and not show_station_modal
	hud_drawer_panel.visible = drawer_open and not show_title_screen and not show_dispatch_card and not show_station_modal
	hud_toggle_drawer_btn.text = "隐藏指令台 ▸" if drawer_open else "◂ 战术指令"

	if show_station_modal:
		_rebuild_station_modal_content()
	if dispatch_panel.visible:
		dispatch_info_lbl.text = "第 %d 关「%s」— %s\n报警语音：「%s」\n%s" % [
			int(sim.level.get("index", 3)),
			str(sim.level.get("name", "")),
			str(sim.level.get("subtitle", "")),
			str(sim.level.get("dispatch", {}).get("falseReportMessage", "")),
			str(sim.level.get("description", "")),
		]
		_rebuild_dispatch_vehicles()

	var mins := int(sim.time_s) / 60
	var secs := int(sim.time_s) % 60
	hud_clock_lbl.text = "T+%02d:%02d" % [mins, secs]

	var burned := 0.0
	var water := 0.0
	for r in sim.rooms.values():
		burned += float(r["burned_m2"])
		water += float(r["standing_water_l"])
	var total_area: float = float(sim.level.get("building", {}).get("totalAreaM2", 67.5))
	hud_burned_lbl.text = "过火 %.1f%%" % ((burned / total_area) * 100.0)
	hud_water_lbl.text = "积水 %dL" % int(round(water))

	var rescued := 0
	for v in sim.victims.values():
		if v["status"] == "rescued":
			rescued += 1
	hud_victim_lbl.text = "救出 %d/%d" % [rescued, sim.victims.size()]

	if sim.delivered_radio.size() > 0:
		var last_r: Dictionary = sim.delivered_radio[sim.delivered_radio.size() - 1]
		hud_subtitle_lbl.text = "📻 %s：%s" % [last_r["sender"], last_r["text"]]

	if not sim.active_takeover.is_empty():
		takeover_panel.visible = true
		takeover_title_lbl.text = str(sim.active_takeover["title"])
		takeover_desc_lbl.text = str(sim.active_takeover["desc"])
		for ch in takeover_opts_box.get_children():
			ch.queue_free()
		for opt in sim.active_takeover["options"]:
			var oid: String = str(opt["id"])
			var ob := _make_cinema_btn(str(opt["label"]), func():
				sim.resolve_takeover(oid)
				takeover_panel.visible = false
				audio.play_command_confirm()
				_refresh_hud()
			)
			takeover_opts_box.add_child(ob)
	else:
		takeover_panel.visible = false

	hud_hint_lbl.text = "💡 " + sim.get_tactical_hint()
	hud_cmd_target_lbl.text = "目标：%s (%s)" % [sim.rooms[selected_room_id]["name"], "入口已开" if sim.is_entry_open() else "防盗门锁闭"]
	hud_error_lbl.text = last_error

	for ch in hud_crew_box.get_children():
		ch.queue_free()
	for cid in sim.crew.keys():
		var c: Dictionary = sim.crew[cid]
		var sel := selected_crew_ids.has(cid)
		var busy: bool = c["cmd_id"] != ""
		var scba_pct := int(round((float(c["scba_s"]) / float(c["scba_cap"])) * 100.0))
		var b := _make_cinema_btn("%s%s · %s · 空呼 %d%%" % ["✓ " if sel else "   ", c["name"], "任务中" if busy else "待命", scba_pct], func():
			if selected_crew_ids.has(cid):
				selected_crew_ids.erase(cid)
			else:
				selected_crew_ids.append(cid)
			_refresh_hud()
		)
		if sel:
			b.add_theme_color_override("font_color", Color(1.0, 0.72, 0.25))
		hud_crew_box.add_child(b)

	# Active Command Queue with 1-click Abort!
	for ch in hud_active_cmds_box.get_children():
		ch.queue_free()
	if sim.active_commands.is_empty():
		hud_active_cmds_box.add_child(_make_hud_label("执行队列：空闲（点击建筑房间即可切目标）", Color(0.55, 0.68, 0.80)))
	else:
		for ac in sim.active_commands:
			var row := HBoxContainer.new()
			var lbl := _make_hud_label("• %s (%ds/%ds)" % [ac["label"], int(ac["elapsed_s"]), int(ac["duration_s"])], Color(0.95, 0.82, 0.45))
			lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			row.add_child(lbl)
			var cmd_id: String = str(ac["id"])
			var ab := _make_cinema_btn("中止", func():
				sim.abort_command(cmd_id)
				audio.play_rule_reject()
				_refresh_hud()
			)
			ab.add_theme_color_override("font_color", Color(1.0, 0.45, 0.40))
			row.add_child(ab)
			hud_active_cmds_box.add_child(row)

	for i in range(hud_level_btns.size()):
		hud_level_btns[i].add_theme_color_override("font_color", Color(1.0, 0.65, 0.22) if i == active_level_idx else Color(0.75, 0.85, 0.94))
	for rid in hud_room_btns.keys():
		hud_room_btns[rid].add_theme_color_override("font_color", Color(1.0, 0.65, 0.22) if rid == selected_room_id else Color(0.75, 0.85, 0.94))
	for vm in hud_view_btns.keys():
		hud_view_btns[vm].add_theme_color_override("font_color", Color(1.0, 0.65, 0.22) if vm == view_mode else Color(0.75, 0.85, 0.94))
	for sp_k in hud_speed_btns.keys():
		hud_speed_btns[sp_k].add_theme_color_override("font_color", Color(1.0, 0.65, 0.22) if sp_k == sim_speed else Color(0.75, 0.85, 0.94))
