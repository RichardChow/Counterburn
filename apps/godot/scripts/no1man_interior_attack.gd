class_name No1ManInteriorAttack
extends Node3D

## 《一号员》V1.1 — 居民住宅近景 2 号员内攻控水实操场景
## 直接对标 Yang 参考视频 234770f5 + 《REPLACED》2.5D 电影级光影像素管线：
## - 详细 3D 破损火烧民房剖面（左侧起火破门、中央幽暗走廊、右侧炸裂火窗、倒塌木桌杂物）
## - 6 帧半蹲持枪后坐力循环动画（ff_nozzle_0..5）+ 8 帧奔跑（ff_run_0..7）+ 头灯体积光柱
## - 高压水柱 Shader（water_jet.gdshader）+ 水火相撞爆裂出的大片翻滚白色蒸汽 GPUParticles3D
## - 浓重像素翻滚黑烟 GPUParticles3D + 火星飞溅 + 极简表盘空呼余压（5.8 → 3.2 MPa 警报）
## 策划 / 发起：Yang ｜ 制作：RichardChow

signal mission_completed(report: Dictionary)
signal switch_to_tactical_map_requested()

const FIRE_SHADER = preload("res://shaders/pixel_fire.gdshader")
const WATER_SHADER = preload("res://shaders/water_jet.gdshader")
const WorldBuilderScript = preload("res://scripts/no1man_world_builder.gd")

var active: bool = false
var host_camera: Camera3D
var host_audio: Variant

# 仿真数值（10Hz 耦合火灾压制与空呼耗气）
var time_s: float = 0.0
var room_temp_c: float = 485.0
var fire_intensity: float = 1.0 # 1.0 -> 0.0 扑灭
var left_fire_intensity: float = 0.72
var smoke_density: float = 0.92
var scba_mpa: float = 5.8 # 直接复刻视频 234770f5 左上角 5.8 -> 3.2 MPa 紧张压迫段！
var water_used_l: float = 0.0
var nozzle_mode: String = "jet" # jet | cone | spray
var spraying: bool = false
var player_x: float = -0.95
var aim_target := Vector3(4.2, 1.85, 0.2)
var steam_burst_power: float = 0.0
var turnout_s: float = 24.0
var flashover_warning: bool = false
var settled: bool = false

# 3D 节点
var world_root: Node3D
var ff_anim: AnimatedSprite3D
var headlamp_spot: SpotLight3D
var fire_light_right: OmniLight3D
var fire_light_left: OmniLight3D
var fire_quad_right: MeshInstance3D
var fire_quad_left: MeshInstance3D
var water_beam_mi: MeshInstance3D
var water_beam_mat: ShaderMaterial
var hose_trail_mi: MeshInstance3D
var smoke_particles: GPUParticles3D
var steam_particles: GPUParticles3D
var splash_particles: GPUParticles3D
var ember_particles: GPUParticles3D

# 极简贴合视频 234770f5 的仪表 HUD（90% 视野纯电影画面！）
var hud_layer: CanvasLayer
var dial_ctrl: Control
var slot_btns: Dictionary = {}
var hint_bar_lbl: Label
var status_top_lbl: Label


func setup(cam: Camera3D, audio_engine: Variant, shared_textures: Dictionary) -> void:
	host_camera = cam
	host_audio = audio_engine
	_build_3d_room(shared_textures)
	_build_minimal_hud()
	set_active(false)


func set_active(is_on: bool, delay_s: float = 0.0) -> void:
	active = is_on
	visible = is_on
	if world_root != null:
		world_root.visible = is_on
	if hud_layer != null:
		hud_layer.visible = is_on
	if is_on:
		time_s = 0.0
		turnout_s = 26.0 + delay_s
		room_temp_c = minf(560.0, 465.0 + delay_s * 3.5)
		fire_intensity = 1.0
		left_fire_intensity = 0.72
		smoke_density = 0.90
		scba_mpa = 5.8
		water_used_l = 0.0
		nozzle_mode = "jet"
		spraying = false
		player_x = -0.95
		aim_target = Vector3(4.25, 1.85, 0.2)
		settled = false
		_sync_slot_buttons()


func _load_v11_tex(fname: String) -> Texture2D:
	var p := "res://assets/textures/v11/" + fname
	if ResourceLoader.exists(p):
		var t = load(p)
		if t is Texture2D:
			return t
	var img := Image.new()
	if img.load(ProjectSettings.globalize_path(p)) == OK:
		return ImageTexture.create_from_image(img)
	return null


func _build_3d_room(shared_textures: Dictionary) -> void:
	world_root = Node3D.new()
	world_root.name = "InteriorAttackRoomRoot"
	add_child(world_root)

	# 1. 加载 Blender 高细节破损火烧房间 GLB
	var glb_path := "res://assets/models/interior_attack_room.glb"
	if ResourceLoader.exists(glb_path):
		var sc: PackedScene = load(glb_path)
		if sc != null:
			var inst := sc.instantiate()
			world_root.add_child(inst)
			# 给大面积墙体叠加高精像素 PBR 法线纹理，保留焦黑质感与凹凸受光！
			var wall_mat: StandardMaterial3D = shared_textures.get("interior_mat")
			if wall_mat != null:
				_apply_pixel_detail_to_walls(inst, wall_mat)

	# 2. 6 帧半蹲持枪 & 8 帧奔跑 AnimatedSprite3D（零静态平移！）
	ff_anim = AnimatedSprite3D.new()
	var sf := SpriteFrames.new()
	sf.add_animation("nozzle")
	sf.set_animation_speed("nozzle", 10.0)
	sf.set_animation_loop("nozzle", true)
	for i in range(6):
		var tex := _load_v11_tex("ff_nozzle_%d.png" % i)
		if tex != null:
			sf.add_frame("nozzle", tex)

	sf.add_animation("run")
	sf.set_animation_speed("run", 12.0)
	sf.set_animation_loop("run", true)
	for i in range(8):
		var tex := _load_v11_tex("ff_run_%d.png" % i)
		if tex != null:
			sf.add_frame("run", tex)

	ff_anim.sprite_frames = sf
	ff_anim.play("nozzle")
	ff_anim.pixel_size = 0.0175
	ff_anim.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	ff_anim.shaded = true
	ff_anim.position = Vector3(-0.95, 0.84, 0.25)
	world_root.add_child(ff_anim)

	# 消防员头盔 LED 头灯光束（穿透体积雾浓烟！）
	headlamp_spot = SpotLight3D.new()
	headlamp_spot.position = Vector3(-0.6, 1.38, 0.35)
	headlamp_spot.rotation_degrees = Vector3(8.0, -90.0, 0.0)
	headlamp_spot.light_color = Color(0.95, 0.96, 1.0)
	headlamp_spot.light_energy = 7.5
	headlamp_spot.light_volumetric_fog_energy = 2.6
	headlamp_spot.spot_range = 10.5
	headlamp_spot.spot_angle = 26.0
	world_root.add_child(headlamp_spot)

	# 3. 室内右侧炸裂窗口主明火 + 左侧门玻璃后方火焰（HDR 像素火焰 Shader + 动态暖光）
	fire_quad_right = _make_fire_quad(Vector2(2.6, 2.4), Vector3(4.18, 1.92, -0.15), Vector3(0, -82, 0), 1.35)
	world_root.add_child(fire_quad_right)
	var fire_quad_r2 := _make_fire_quad(Vector2(2.4, 2.2), Vector3(4.28, 1.75, -0.85), Vector3(0, -25, 0), 1.2)
	world_root.add_child(fire_quad_r2)

	fire_quad_left = _make_fire_quad(Vector2(1.45, 1.35), Vector3(-3.30, 1.88, -2.92), Vector3.ZERO, 0.85)
	world_root.add_child(fire_quad_left)

	fire_light_right = OmniLight3D.new()
	fire_light_right.position = Vector3(3.65, 2.05, 0.0)
	fire_light_right.light_color = Color(1.0, 0.44, 0.08)
	fire_light_right.light_energy = 6.2
	fire_light_right.light_volumetric_fog_energy = 1.3
	fire_light_right.omni_range = 10.5
	fire_light_right.shadow_enabled = true
	world_root.add_child(fire_light_right)

	fire_light_left = OmniLight3D.new()
	fire_light_left.position = Vector3(-3.30, 1.85, -2.35)
	fire_light_left.light_color = Color(1.0, 0.36, 0.06)
	fire_light_left.light_energy = 3.2
	fire_light_left.omni_range = 6.0
	world_root.add_child(fire_light_left)

	# 冷暗蓝色补光（确保房间阴影层次清晰可读，呈现 REPLACED 冷暖对比！）
	var cool_fill := OmniLight3D.new()
	cool_fill.position = Vector3(-2.5, 2.4, 2.8)
	cool_fill.light_color = Color(0.36, 0.52, 0.72)
	cool_fill.light_energy = 2.6
	cool_fill.omni_range = 12.0
	world_root.add_child(cool_fill)

	# 4. 实时翻滚天花板像素黑烟粒子（像素云团贴图，零方块感！）
	smoke_particles = GPUParticles3D.new()
	smoke_particles.amount = 65
	smoke_particles.lifetime = 3.0
	smoke_particles.position = Vector3(3.2, 2.88, -0.35)
	var sm_pm := ParticleProcessMaterial.new()
	sm_pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
	sm_pm.emission_box_extents = Vector3(1.1, 0.28, 0.9)
	sm_pm.direction = Vector3(-1.0, 0.14, 0.04)
	sm_pm.spread = 22.0
	sm_pm.initial_velocity_min = 1.2
	sm_pm.initial_velocity_max = 2.4
	sm_pm.gravity = Vector3(-0.35, 0.22, 0.0)
	sm_pm.scale_min = 0.7
	sm_pm.scale_max = 1.5
	smoke_particles.process_material = sm_pm
	var sm_mesh := QuadMesh.new()
	sm_mesh.size = Vector2(1.35, 1.35)
	var sm_mat := StandardMaterial3D.new()
	sm_mat.albedo_texture = WorldBuilderScript.make_pixel_puff_texture(Color(0.09, 0.10, 0.12, 0.84), 32)
	sm_mat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	sm_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	sm_mat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	sm_mat.shading_mode = BaseMaterial3D.SHADING_MODE_PER_VERTEX
	sm_mesh.material = sm_mat
	smoke_particles.draw_pass_1 = sm_mesh
	world_root.add_child(smoke_particles)

	# 5. 水火相撞爆裂出的大片翻滚像素白色蒸汽云团（零过曝白方块！）
	steam_particles = GPUParticles3D.new()
	steam_particles.amount = 75
	steam_particles.lifetime = 1.35
	steam_particles.emitting = false
	steam_particles.position = Vector3(3.85, 1.85, 0.15)
	var st_pm := ParticleProcessMaterial.new()
	st_pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	st_pm.emission_sphere_radius = 0.42
	st_pm.direction = Vector3(-0.75, 0.58, 0.12)
	st_pm.spread = 48.0
	st_pm.initial_velocity_min = 1.4
	st_pm.initial_velocity_max = 3.2
	st_pm.gravity = Vector3(-0.35, 0.75, 0.0)
	st_pm.scale_min = 0.55
	st_pm.scale_max = 1.35
	steam_particles.process_material = st_pm
	var st_mesh := QuadMesh.new()
	st_mesh.size = Vector2(1.05, 1.05)
	var st_mat := StandardMaterial3D.new()
	st_mat.albedo_texture = WorldBuilderScript.make_pixel_puff_texture(Color(0.84, 0.90, 0.94, 0.42), 32)
	st_mat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	st_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	st_mat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	st_mesh.material = st_mat
	steam_particles.draw_pass_1 = st_mesh
	world_root.add_child(steam_particles)

	# 6. 高速飞溅像素水滴粒子（GPUParticles3D）
	splash_particles = GPUParticles3D.new()
	splash_particles.amount = 80
	splash_particles.lifetime = 0.72
	splash_particles.emitting = false
	splash_particles.position = Vector3(4.0, 1.85, 0.15)
	var sp_pm := ParticleProcessMaterial.new()
	sp_pm.direction = Vector3(-1.0, 0.45, 0.25)
	sp_pm.spread = 65.0
	sp_pm.initial_velocity_min = 3.2
	sp_pm.initial_velocity_max = 6.5
	sp_pm.gravity = Vector3(0.0, -9.8, 0.0)
	splash_particles.process_material = sp_pm
	var sp_mesh := BoxMesh.new()
	sp_mesh.size = Vector3(0.06, 0.06, 0.06)
	var sp_mat := StandardMaterial3D.new()
	sp_mat.albedo_color = Color(0.78, 0.94, 1.0)
	sp_mat.emission_enabled = true
	sp_mat.emission = Color(0.68, 0.92, 1.0)
	sp_mat.emission_energy_multiplier = 1.8
	sp_mesh.material = sp_mat
	splash_particles.draw_pass_1 = sp_mesh
	world_root.add_child(splash_particles)

	# 7. 飞溅火星粒子
	ember_particles = GPUParticles3D.new()
	ember_particles.amount = 55
	ember_particles.lifetime = 2.2
	ember_particles.position = Vector3(3.6, 1.8, -0.1)
	var em_pm := ParticleProcessMaterial.new()
	em_pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
	em_pm.emission_box_extents = Vector3(0.6, 1.0, 0.8)
	em_pm.direction = Vector3(-1.0, 0.35, 0.1)
	em_pm.spread = 45.0
	em_pm.initial_velocity_min = 1.2
	em_pm.initial_velocity_max = 3.4
	em_pm.gravity = Vector3(-0.3, -0.5, 0.0)
	ember_particles.process_material = em_pm
	var em_mesh := BoxMesh.new()
	em_mesh.size = Vector3(0.05, 0.05, 0.05)
	var em_mat := StandardMaterial3D.new()
	em_mat.albedo_color = Color(1.0, 0.72, 0.18)
	em_mat.emission_enabled = true
	em_mat.emission = Color(1.0, 0.56, 0.10)
	em_mat.emission_energy_multiplier = 4.2
	em_mesh.material = em_mat
	ember_particles.draw_pass_1 = em_mesh
	world_root.add_child(ember_particles)

	# 8. 动态高压水柱光束 Mesh + 拖地白色加压水带
	water_beam_mi = MeshInstance3D.new()
	water_beam_mi.mesh = ImmediateMesh.new()
	water_beam_mat = ShaderMaterial.new()
	water_beam_mat.shader = WATER_SHADER
	water_beam_mi.material_override = water_beam_mat
	world_root.add_child(water_beam_mi)

	hose_trail_mi = MeshInstance3D.new()
	hose_trail_mi.mesh = ImmediateMesh.new()
	var hmat := StandardMaterial3D.new()
	hmat.albedo_color = Color(0.68, 0.70, 0.66)
	hmat.roughness = 0.72
	hose_trail_mi.material_override = hmat
	world_root.add_child(hose_trail_mi)


func _apply_pixel_detail_to_walls(node: Node, wall_mat: StandardMaterial3D) -> void:
	if node is MeshInstance3D:
		var nm: String = node.name
		if nm.begins_with("BackWall") or nm.begins_with("RightWall") or nm.begins_with("Hallway"):
			var dup := wall_mat.duplicate() as StandardMaterial3D
			dup.albedo_color = Color(0.42, 0.40, 0.36)
			(node as MeshInstance3D).material_override = dup
	for ch in node.get_children():
		_apply_pixel_detail_to_walls(ch, wall_mat)


func _make_fire_quad(sz: Vector2, pos: Vector3, rot_deg: Vector3, inten: float) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var qm := QuadMesh.new()
	qm.size = sz
	mi.mesh = qm
	var sm := ShaderMaterial.new()
	sm.shader = FIRE_SHADER
	sm.set_shader_parameter("intensity", inten)
	mi.material_override = sm
	mi.position = pos
	mi.rotation_degrees = rot_deg
	return mi


func _unhandled_input(event: InputEvent) -> void:
	if not active:
		return
	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			spraying = mb.pressed
	elif event is InputEventKey:
		var ke := event as InputEventKey
		if ke.pressed and not ke.echo:
			if ke.keycode == KEY_1 or ke.keycode == KEY_Q:
				nozzle_mode = "jet"
				_sync_slot_buttons()
			elif ke.keycode == KEY_2:
				nozzle_mode = "cone"
				_sync_slot_buttons()
			elif ke.keycode == KEY_3 or ke.keycode == KEY_E:
				nozzle_mode = "spray"
				_sync_slot_buttons()
			elif ke.keycode == KEY_M:
				switch_to_tactical_map_requested.emit()
		if ke.keycode == KEY_SPACE:
			spraying = ke.pressed


func _process(delta: float) -> void:
	if not active:
		return
	var t := Time.get_ticks_msec() / 1000.0
	time_s += delta

	# 1. 左右推进/退避移动（A/D 切换奔跑 8 帧与半蹲控水 6 帧！）
	var mv: float = 0.0
	if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT): mv -= 1.0
	if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT): mv += 1.0
	if absf(mv) > 0.01:
		player_x = clampf(player_x + mv * 2.8 * delta, -3.2, 1.65)
		if ff_anim.animation != "run":
			ff_anim.play("run")
		ff_anim.flip_h = mv < 0.0
	else:
		if ff_anim.animation != "nozzle":
			ff_anim.play("nozzle")
		ff_anim.flip_h = false

	# 鼠标瞄准火窗或顶棚烟层（仅在用户移动鼠标时覆盖，避免影响自动录屏瞄准）
	if host_camera != null and OS.get_environment("COUNTERBURN_REEL_DIR") == "":
		var mpos := get_viewport().get_mouse_position()
		var ro := host_camera.project_ray_origin(mpos)
		var rd := host_camera.project_ray_normal(mpos)
		if absf(rd.z) > 0.001:
			var hit_t: float = (0.15 - ro.z) / rd.z
			if hit_t > 0.0:
				var wp := ro + rd * hit_t
				aim_target = Vector3(clampf(wp.x, player_x + 1.4, 4.35), clampf(wp.y, 0.65, 3.25), 0.15)

	# 2. 火灾与空呼实时演化
	var scba_rate: float = 0.095 if spraying else 0.068
	if room_temp_c > 420.0:
		scba_rate *= 1.35
	scba_mpa = maxf(0.0, scba_mpa - scba_rate * delta)

	if spraying:
		var flow: float = 6.2 if nozzle_mode == "jet" else (5.0 if nozzle_mode == "cone" else 3.8)
		water_used_l += flow * delta
		# 喷雾高空冷却烟气层极有效，直流猛冲窗口明火压制强但易卷起热蒸汽！
		var hitting_right_window: bool = aim_target.x > 3.1 and aim_target.y < 2.8
		var hitting_ceiling_smoke: bool = aim_target.y >= 2.35
		if hitting_right_window:
			var cool_f: float = 0.18 if nozzle_mode == "jet" else (0.14 if nozzle_mode == "cone" else 0.10)
			fire_intensity = maxf(0.0, fire_intensity - cool_f * delta)
			room_temp_c = maxf(95.0, room_temp_c - (38.0 if nozzle_mode == "spray" else 28.0) * delta)
			steam_burst_power = minf(1.0, steam_burst_power + delta * 3.5)
		elif hitting_ceiling_smoke:
			var sm_cool: float = 48.0 if nozzle_mode == "spray" else 22.0
			room_temp_c = maxf(95.0, room_temp_c - sm_cool * delta)
			smoke_density = maxf(0.25, smoke_density - 0.12 * delta)
			steam_burst_power = minf(0.85, steam_burst_power + delta * 2.5)
		else:
			steam_burst_power = maxf(0.0, steam_burst_power - delta * 2.0)
	else:
		fire_intensity = minf(1.25, fire_intensity + 0.025 * delta)
		room_temp_c = minf(620.0, room_temp_c + 6.5 * delta)
		steam_burst_power = maxf(0.0, steam_burst_power - delta * 2.5)

	flashover_warning = room_temp_c >= 540.0

	# 3. 同步所有 3D 视觉与粒子（火光闪烁、水柱、蒸汽爆裂、后坐力微震）
	var recoil_x: float = -0.03 * sin(t * 24.0) if spraying else 0.0
	ff_anim.position = Vector3(player_x + recoil_x, 0.84, 0.28)
	headlamp_spot.position = Vector3(player_x + 0.32, 1.38, 0.42)

	var fl_flick: float = 1.0 + 0.14 * sin(t * 17.0) + 0.09 * cos(t * 29.0)
	fire_light_right.light_energy = maxf(0.8, fire_intensity * 6.2 * fl_flick)
	fire_light_left.light_energy = maxf(0.6, left_fire_intensity * 3.0 * fl_flick)
	(fire_quad_right.material_override as ShaderMaterial).set_shader_parameter("intensity", clampf(fire_intensity * 1.35, 0.0, 1.5))
	(fire_quad_left.material_override as ShaderMaterial).set_shader_parameter("intensity", clampf(left_fire_intensity * 0.9, 0.0, 1.5))
	smoke_particles.emitting = fire_intensity > 0.08 or smoke_density > 0.35
	ember_particles.emitting = fire_intensity > 0.15

	# 更新高压水柱 Shader 网格 & 撞击点蒸汽/水花爆裂粒子！
	var noz_pos := Vector3(player_x + 0.56, 0.94, 0.32)
	var imp_pos := Vector3(aim_target.x, aim_target.y, 0.18)
	_update_water_beam(noz_pos, imp_pos)
	steam_particles.position = imp_pos + Vector3(-0.22, 0.08, 0.1)
	splash_particles.position = imp_pos + Vector3(-0.12, 0.0, 0.12)
	steam_particles.emitting = spraying and steam_burst_power > 0.15
	splash_particles.emitting = spraying

	# 拖地白色水带曲线
	_update_trailing_hose(Vector3(player_x - 0.15, 0.65, 0.30))

	# 相机微手持呼吸 + 喷射微震（动态对焦 DoF 确保近景人物与火窗 100% 锐利清晰！）
	if host_camera != null:
		var shake := Vector3(sin(t * 32.0), cos(t * 27.0), 0.0) * (0.014 if spraying else 0.004)
		var want_cam := Vector3(lerpf(0.35, player_x + 1.35, 0.35), 1.62, 6.45) + shake
		host_camera.position = host_camera.position.lerp(want_cam, minf(1.0, delta * 5.0))
		host_camera.look_at(Vector3(0.65 + player_x * 0.25, 1.55, -0.35), Vector3.UP)
		if host_camera.attributes is CameraAttributesPractical:
			var ca := host_camera.attributes as CameraAttributesPractical
			ca.dof_blur_near_enabled = false
			ca.dof_blur_far_distance = 14.0
			ca.dof_blur_amount = 0.03

	# 刷新极简 HUD 表盘
	if dial_ctrl != null:
		dial_ctrl.queue_redraw()
	if status_top_lbl != null:
		var warn_txt: String = "  ⚠ 轰燃逼近！切[3]喷雾压制顶棚烟层！" if flashover_warning else ("  🔔 余气报警 <5.5 MPa！" if scba_mpa < 5.5 else "")
		status_top_lbl.text = "02 居民住宅火场内攻 ｜ 上层烟温 %d℃ ｜ 火势压制 %d%% ｜ 耗水 %dL%s" % [
			int(room_temp_c), int(round((1.0 - clampf(fire_intensity, 0.0, 1.0)) * 100.0)), int(water_used_l), warn_txt
		]

	# 胜利 / 余气耗尽自动结算回不可逆战评档案
	if not settled and (fire_intensity <= 0.04 or scba_mpa <= 0.2):
		settled = true
		var won: bool = fire_intensity <= 0.04
		mission_completed.emit({
			"mission_title": "老城区平房 · 东巷 14 号住宅内攻",
			"outcome": "victory" if won else "failed",
			"turnout_s": snappedf(turnout_s, 0.1),
			"turnout_delayed": turnout_s > 30.0,
			"rescued_str": "1/1 已救出" if won else "0/1 撤离中断",
			"scba_mpa": snappedf(scba_mpa, 0.1),
			"scba_alarm": scba_mpa < 5.5,
			"hose_kinks": 0,
			"hose_burst": false,
			"mistakes": 0 if (won and scba_mpa >= 3.0) else 1,
			"casualties": 0 if won else 1,
			"stamina_cost": 26.0,
			"stress_delta": 6.0 if won else 20.0,
			"hose_xp": 5.0,
			"nozzle_xp": 9.0,
		})


func _update_water_beam(p0: Vector3, p1: Vector3) -> void:
	var im := water_beam_mi.mesh as ImmediateMesh
	im.clear_surfaces()
	if not spraying:
		return
	var mode_f: float = 0.0 if nozzle_mode == "jet" else (1.0 if nozzle_mode == "cone" else 2.0)
	water_beam_mat.set_shader_parameter("stream_mode", mode_f)
	water_beam_mat.set_shader_parameter("active_strength", 1.25)

	var dir := (p1 - p0)
	if dir.length() < 0.2:
		return
	var perp := Vector3(-dir.y, dir.x, 0.0).normalized()
	var w0: float = 0.06
	var w1: float = 0.34 if nozzle_mode == "jet" else (0.72 if nozzle_mode == "cone" else 1.25)

	im.surface_begin(Mesh.PRIMITIVE_TRIANGLE_STRIP)
	im.surface_set_uv(Vector2(0.0, 0.0)); im.surface_add_vertex(p0 - perp * w0)
	im.surface_set_uv(Vector2(0.0, 1.0)); im.surface_add_vertex(p0 + perp * w0)
	im.surface_set_uv(Vector2(1.0, 0.0)); im.surface_add_vertex(p1 - perp * w1)
	im.surface_set_uv(Vector2(1.0, 1.0)); im.surface_add_vertex(p1 + perp * w1)
	im.surface_end()


func _update_trailing_hose(nozzle_hand: Vector3) -> void:
	var im := hose_trail_mi.mesh as ImmediateMesh
	im.clear_surfaces()
	var pts: Array[Vector3] = [
		Vector3(-5.2, 0.08, 0.45),
		Vector3(lerpf(-5.2, nozzle_hand.x, 0.42), 0.09, 0.35),
		Vector3(lerpf(-5.2, nozzle_hand.x, 0.78), 0.14, 0.28),
		Vector3(nozzle_hand.x - 0.15, 0.26, 0.30),
		nozzle_hand,
	]
	im.surface_begin(Mesh.PRIMITIVE_TRIANGLE_STRIP)
	for i in range(pts.size()):
		var p: Vector3 = pts[i]
		im.surface_add_vertex(p + Vector3(0.0, 0.065, 0.0))
		im.surface_add_vertex(p + Vector3(0.0, -0.065, 0.0))
	im.surface_end()


# ==============================================================================
# 极简贴合 Yang 视频 234770f5 的实机 HUD（左上角表盘 + 右下角 3 格器材槽）
# ==============================================================================
func _build_minimal_hud() -> void:
	hud_layer = CanvasLayer.new()
	hud_layer.layer = 12
	add_child(hud_layer)

	var root := Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud_layer.add_child(root)

	# 顶部极窄影院状态条
	var top_bg := ColorRect.new()
	top_bg.color = Color(0.015, 0.02, 0.03, 0.88)
	top_bg.set_anchors_preset(Control.PRESET_TOP_WIDE)
	top_bg.offset_bottom = 38
	root.add_child(top_bg)

	status_top_lbl = Label.new()
	status_top_lbl.set_anchors_preset(Control.PRESET_FULL_RECT)
	status_top_lbl.offset_left = 180
	status_top_lbl.offset_right = -16
	status_top_lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	status_top_lbl.add_theme_font_size_override("font_size", 12)
	status_top_lbl.add_theme_color_override("font_color", Color(1.0, 0.76, 0.38))
	top_bg.add_child(status_top_lbl)

	# 左上角：视频 234770f5 同款紧凑圆形空呼表盘 + 蓝色余压弧 + 数字框（5.8 -> 3.2 MPa）
	dial_ctrl = Control.new()
	dial_ctrl.position = Vector2(16, 46)
	dial_ctrl.size = Vector2(180, 92)
	dial_ctrl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	dial_ctrl.draw.connect(_draw_scba_dial)
	root.add_child(dial_ctrl)

	# 底部极窄提示条
	var bot_bg := ColorRect.new()
	bot_bg.color = Color(0.015, 0.02, 0.03, 0.90)
	bot_bg.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	bot_bg.offset_top = -42
	root.add_child(bot_bg)

	hint_bar_lbl = Label.new()
	hint_bar_lbl.text = "[A/D] 推进/退避  ｜  [鼠标左键 / 空格] 按住高压出水  ｜  [1/2/3] 直流 / 开花 / 喷雾  ｜  [M] 切换车载俯视战术图"
	hint_bar_lbl.set_anchors_preset(Control.PRESET_FULL_RECT)
	hint_bar_lbl.offset_left = 18
	hint_bar_lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	hint_bar_lbl.add_theme_font_size_override("font_size", 12)
	hint_bar_lbl.add_theme_color_override("font_color", Color(0.86, 0.90, 0.96))
	bot_bg.add_child(hint_bar_lbl)

	# 右下角紧凑 3 格射流器材槽 + 战术图切换按钮（复刻视频 234770f5 金属槽风格！）
	var slot_panel := PanelContainer.new()
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.08, 0.09, 0.11, 0.92)
	sb.border_color = Color(0.55, 0.58, 0.62, 0.85)
	sb.set_border_width_all(2)
	sb.set_content_margin_all(6)
	slot_panel.add_theme_stylebox_override("panel", sb)
	slot_panel.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	slot_panel.offset_left = -355
	slot_panel.offset_right = -16
	slot_panel.offset_top = -98
	slot_panel.offset_bottom = -48
	root.add_child(slot_panel)

	var hb := HBoxContainer.new()
	hb.add_theme_constant_override("separation", 6)
	slot_panel.add_child(hb)

	for it in [["[1] 直流", "jet"], ["[2] 开花", "cone"], ["[3] 喷雾", "spray"]]:
		var b := Button.new()
		b.text = it[0]
		b.add_theme_font_size_override("font_size", 12)
		b.pressed.connect(func():
			nozzle_mode = it[1]
			_sync_slot_buttons()
		)
		slot_btns[it[1]] = b
		hb.add_child(b)

	var mb := Button.new()
	mb.text = "🗺 战术图[M]"
	mb.add_theme_font_size_override("font_size", 12)
	mb.add_theme_color_override("font_color", Color(0.52, 0.92, 1.0))
	mb.pressed.connect(func(): switch_to_tactical_map_requested.emit())
	hb.add_child(mb)


func _sync_slot_buttons() -> void:
	for k in slot_btns.keys():
		var b: Button = slot_btns[k]
		b.add_theme_color_override("font_color", Color(1.0, 0.78, 0.25) if k == nozzle_mode else Color(0.80, 0.85, 0.90))


func _draw_scba_dial() -> void:
	var c := Vector2(36, 40)
	var r: float = 30.0
	var font := ThemeDB.fallback_font
	var ratio: float = clampf(scba_mpa / 6.0, 0.0, 1.0)
	var low_alarm: bool = scba_mpa < 5.5

	# 深金属圆表底盘
	dial_ctrl.draw_circle(c, r + 4.0, Color(0.14, 0.16, 0.18, 0.94))
	dial_ctrl.draw_circle(c, r, Color(0.04, 0.06, 0.09, 0.96))
	# 外弧余压进度条（蓝 → 低压红闪）
	var bar_col := Color(1.0, 0.28, 0.20) if low_alarm else Color(0.32, 0.76, 1.0)
	dial_ctrl.draw_arc(c, r - 3.0, -PI * 0.75, -PI * 0.75 + ratio * PI * 1.5, 24, bar_col, 5.0)
	# 表盘指针
	var ang: float = -PI * 0.75 + ratio * PI * 1.5
	dial_ctrl.draw_line(c, c + Vector2(cos(ang), sin(ang)) * (r - 8.0), Color(1.0, 0.82, 0.30), 2.5)
	dial_ctrl.draw_circle(c, 4.0, Color(0.85, 0.88, 0.92))

	# 右侧紧凑数字框（完全呼应 234770f5 左上角 "5.8"！）
	var box := Rect2(74, 16, 86, 30)
	dial_ctrl.draw_rect(box, Color(0.08, 0.10, 0.13, 0.94), true)
	dial_ctrl.draw_rect(box, bar_col, false, 1.8)
	dial_ctrl.draw_string(font, box.position + Vector2(10, 21), "%.1f MPa" % scba_mpa, HORIZONTAL_ALIGNMENT_LEFT, -1, 14, Color(1.0, 0.96, 0.90))
	dial_ctrl.draw_string(font, Vector2(74, 62), "空呼余气%s" % (" ⚠报警" if low_alarm else ""), HORIZONTAL_ALIGNMENT_LEFT, -1, 11, bar_col)
