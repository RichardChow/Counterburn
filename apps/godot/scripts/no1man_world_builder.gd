class_name No1ManWorldBuilder
extends RefCounted

## 《一号员》V1.1 — 高细节 Blender 3D 场景 + REPLACED 电影级光影像素管线构建器
## 彻底告别平盒子与格子地板！直接挂载：
## - xiaobei_garage_interior.glb（三车库器材柜、黄黑警示柱、挂满战斗服头盔的装备架、黄铜滑杆、可升起卷帘门 ShutterDoor_0/1/2）
## - fire_truck_animated.glb（带铰链可开门 CabDoorPivot + 可旋转车轮 WheelPivot_0..3）
## - roadside_brush_scene.glb（3D 枯草丛、灌木、波形公路护栏、水泥电线杆与下垂电线、木结构彩钢顶临建工棚）
## 策划 / 发起：Yang ｜ 制作：RichardChow

const FIRE_SHADER = preload("res://shaders/pixel_fire.gdshader")
const WATER_SHADER = preload("res://shaders/water_jet.gdshader")


static func _make_box(parent: Node3D, sz: Vector3, pos: Vector3, mat: Material, nm: String = "Box") -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.name = nm
	var bm := BoxMesh.new()
	bm.size = sz
	mi.mesh = bm
	mi.material_override = mat
	mi.position = pos
	parent.add_child(mi)
	return mi


static func _make_std_mat(col: Color, rough: float = 0.85, metallic: float = 0.08, emission: Color = Color.BLACK, emit_e: float = 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = col
	m.roughness = rough
	m.metallic = metallic
	if emit_e > 0.0:
		m.emission_enabled = true
		m.emission = emission
		m.emission_energy_multiplier = emit_e
	return m


static func _load_v11_tex(fname: String) -> Texture2D:
	var p := "res://assets/textures/v11/" + fname
	if ResourceLoader.exists(p):
		var t = load(p)
		if t is Texture2D:
			return t
	var img := Image.new()
	if img.load(ProjectSettings.globalize_path(p)) == OK:
		return ImageTexture.create_from_image(img)
	return null


static func build_firefighter_sprite_frames() -> SpriteFrames:
	var sf := SpriteFrames.new()
	var specs := [
		["run", "ff_run", 8, 12.0, true],
		["pole_slide", "ff_pole_slide", 4, 10.0, true],
		["don_gear", "ff_don_gear", 6, 8.0, false],
		["hose_throw", "ff_hose_throw", 6, 9.0, false],
		["nozzle", "ff_nozzle", 6, 10.0, true],
	]
	for sp in specs:
		var anim_name: String = str(sp[0])
		var prefix: String = str(sp[1])
		var count: int = int(sp[2])
		sf.add_animation(anim_name)
		sf.set_animation_speed(anim_name, float(sp[3]))
		sf.set_animation_loop(anim_name, bool(sp[4]))
		for i in range(count):
			var tex := _load_v11_tex("%s_%d.png" % [prefix, i])
			if tex != null:
				sf.add_frame(anim_name, tex)
	return sf


## 生成像素风蓬松云团透明贴图（彻底告别方形烟雾/蒸汽板片！）
static func make_pixel_puff_texture(base_col: Color, sz: int = 32) -> ImageTexture:
	var img := Image.create(sz, sz, false, Image.FORMAT_RGBA8)
	var half: float = float(sz) * 0.5
	for y in range(sz):
		for x in range(sz):
			var nx: float = (float(x) + 0.5 - half) / half
			var ny: float = (float(y) + 0.5 - half) / half
			# 多圆叠加像素云团轮廓
			var d1: float = Vector2(nx, ny).length()
			var d2: float = Vector2(nx - 0.28, ny + 0.14).length() * 1.35
			var d3: float = Vector2(nx + 0.26, ny + 0.10).length() * 1.32
			var d4: float = Vector2(nx + 0.04, ny - 0.24).length() * 1.40
			var d: float = minf(minf(d1, d2), minf(d3, d4))
			if d < 0.86:
				var shade: float = clampf(1.0 - ny * 0.22 - d * 0.28, 0.55, 1.15)
				var a: float = clampf((0.86 - d) * 3.0, 0.0, 1.0) * base_col.a
				# 像素阶梯化边缘
				a = floor(a * 4.0) / 4.0
				img.set_pixel(x, y, Color(base_col.r * shade, base_col.g * shade, base_col.b * shade, a))
			else:
				img.set_pixel(x, y, Color(0, 0, 0, 0))
	return ImageTexture.create_from_image(img)


## 构建 World A：高细节小北消防站三车库（可升降卷帘门 + 可开门 5+1 泡沫主战车）+ 室外 50m 训练场 + 10 层训练塔
static func build_xiaobei_station_world(parent: Node3D, textures: Dictionary) -> Dictionary:
	var rigs: Dictionary = {}
	var root := Node3D.new()
	root.name = "XiaobeiStationWorld"
	parent.add_child(root)
	rigs["root"] = root

	var brick_mat: StandardMaterial3D = textures["brick_mat"]
	var road_mat: StandardMaterial3D = textures["road_mat"]

	# 1. 湿润 SSR 柏油/水泥大地坪
	_make_box(root, Vector3(72.0, 0.2, 28.0), Vector3(4.0, -0.1, 0.0), road_mat, "StationGround")

	# 2. 挂载高细节 Blender 小北消防站三车库（居中于 x = -7.0，覆盖 x = -16.0 .. +2.0）
	var garage_path := "res://assets/models/xiaobei_garage_interior.glb"
	var shutter_doors: Array = []
	if ResourceLoader.exists(garage_path):
		var g_sc: PackedScene = load(garage_path)
		if g_sc != null:
			var g_inst := g_sc.instantiate()
			g_inst.position = Vector3(-7.0, 0.0, 0.0)
			root.add_child(g_inst)
			for bi in range(3):
				var sd := g_inst.find_child("ShutterDoor_%d" % bi, true, false)
				if sd != null:
					shutter_doors.append(sd)
	rigs["shutter_doors"] = shutter_doors

	# 小北站二层/三层建筑上部剪影（宿舍双层床暖光 + 三层队史馆荣誉灯箱）
	_make_box(root, Vector3(18.6, 7.2, 0.4), Vector3(-7.0, 8.7, -4.1), brick_mat, "UpperBackWall")
	_make_box(root, Vector3(18.8, 0.35, 7.8), Vector3(-7.0, 8.5, -0.4), _make_std_mat(Color(0.11, 0.13, 0.16), 0.85), "Floor3Slab")
	_make_box(root, Vector3(19.2, 0.45, 8.2), Vector3(-7.0, 12.2, -0.4), _make_std_mat(Color(0.10, 0.12, 0.15), 0.85), "RoofCap")
	var bunk_mat := _make_std_mat(Color(0.28, 0.34, 0.42), 0.6, 0.4)
	var quilt_mat := _make_std_mat(Color(0.20, 0.38, 0.25), 0.9, 0.0)
	for bi in range(3):
		var bx: float = -12.6 + float(bi) * 3.2
		_make_box(root, Vector3(2.0, 0.14, 1.0), Vector3(bx, 5.8, -2.2), bunk_mat, "BunkBot_%d" % bi)
		_make_box(root, Vector3(2.0, 0.14, 1.0), Vector3(bx, 7.0, -2.2), bunk_mat, "BunkTop_%d" % bi)
		_make_box(root, Vector3(0.62, 0.32, 0.55), Vector3(bx - 0.5, 6.02, -2.2), quilt_mat, "Quilt_%d" % bi)
	var hall_mat := _make_std_mat(Color(0.95, 0.64, 0.22), 0.4, 0.2, Color(1.0, 0.58, 0.18), 1.6)
	_make_box(root, Vector3(3.6, 1.4, 0.15), Vector3(-4.0, 10.2, -3.8), hall_mat, "HonorWall")

	# 3. 三辆消防车并列停放于三车库（最右侧主战 5+1 泡沫车使用带铰链开门与旋转轮的 fire_truck_animated.glb！）
	var anim_truck_path := "res://assets/models/fire_truck_animated.glb"
	var base_truck_path := "res://assets/models/fire_truck.glb"
	var base_truck_sc: PackedScene = load(base_truck_path) if ResourceLoader.exists(base_truck_path) else null
	var anim_truck_sc: PackedScene = load(anim_truck_path) if ResourceLoader.exists(anim_truck_path) else null

	# Bay 0 (x=-13.1) & Bay 1 (x=-8.5): 10+2 重型泡沫车 & 通信指挥车
	for bi in range(2):
		if base_truck_sc != null:
			var t_inst := base_truck_sc.instantiate()
			t_inst.position = Vector3(-13.1 + float(bi) * 4.6, 0.0, -0.4)
			t_inst.rotation_degrees = Vector3(0.0, -72.0, 0.0) # 车头朝前右（对着相机+体积大灯照向车库前方！）
			t_inst.scale = Vector3(0.86, 0.88, 0.88) if bi == 0 else Vector3(0.92, 0.94, 0.92)
			root.add_child(t_inst)

	# Bay 2 (x=-3.9): 主角 5+1 泡沫主战车（可开门 + 可旋转车轮 + 驶出车库！）
	var hero_truck := Node3D.new()
	hero_truck.name = "HeroTruck5_1"
	hero_truck.position = Vector3(-3.9, 0.0, -0.3)
	hero_truck.rotation_degrees = Vector3(0.0, -72.0, 0.0)
	hero_truck.scale = Vector3(0.88, 0.90, 0.90)
	root.add_child(hero_truck)
	var cab_door_piv: Node3D = null
	var wheels: Array = []
	if anim_truck_sc != null:
		var ht := anim_truck_sc.instantiate()
		hero_truck.add_child(ht)
		cab_door_piv = ht.find_child("CabDoorPivot", true, false) as Node3D
		for wi in range(4):
			var wp := ht.find_child("WheelPivot_%d" % wi, true, false)
			if wp != null:
				wheels.append(wp)
	rigs["hero_truck"] = hero_truck
	rigs["cab_door_piv"] = cab_door_piv
	rigs["truck_wheels"] = wheels

	# 主战车双前大灯体积光束（克制电影光束，避免过曝泛白！）
	var head_spot := SpotLight3D.new()
	head_spot.position = Vector3(2.85, 1.15, 0.0)
	head_spot.rotation_degrees = Vector3(-12.0, -90.0, 0.0)
	head_spot.light_color = Color(1.0, 0.90, 0.68)
	head_spot.light_energy = 4.2
	head_spot.light_volumetric_fog_energy = 0.85
	head_spot.spot_range = 18.0
	head_spot.spot_angle = 28.0
	hero_truck.add_child(head_spot)
	rigs["headlight_spot"] = head_spot

	# 车库红蓝旋转体积警灯
	var alarm_red := SpotLight3D.new()
	alarm_red.position = Vector3(-3.9, 3.8, 0.4)
	alarm_red.light_color = Color(1.0, 0.12, 0.06)
	alarm_red.light_energy = 0.0
	alarm_red.light_volumetric_fog_energy = 1.4
	alarm_red.spot_range = 20.0
	alarm_red.spot_angle = 46.0
	root.add_child(alarm_red)
	rigs["alarm_red"] = alarm_red

	var alarm_blue := SpotLight3D.new()
	alarm_blue.position = Vector3(-3.9, 3.8, -0.3)
	alarm_blue.light_color = Color(0.10, 0.42, 1.0)
	alarm_blue.light_energy = 0.0
	alarm_blue.light_volumetric_fog_energy = 1.4
	alarm_blue.spot_range = 20.0
	alarm_blue.spot_angle = 46.0
	root.add_child(alarm_blue)
	rigs["alarm_blue"] = alarm_blue

	# 车库顶部工业暖光（清晰照亮器材柜、装备架挂衣与三辆车细节！）
	for lx in [-12.0, -6.5, -1.5]:
		var bay_l := OmniLight3D.new()
		bay_l.position = Vector3(lx, 4.1, 1.2)
		bay_l.light_color = Color(1.0, 0.84, 0.62)
		bay_l.light_energy = 2.6
		bay_l.omni_range = 11.0
		root.add_child(bay_l)

	var dorm_l := OmniLight3D.new()
	dorm_l.position = Vector3(-9.0, 7.2, -0.8)
	dorm_l.light_color = Color(1.0, 0.76, 0.42)
	dorm_l.light_energy = 3.6
	dorm_l.omni_range = 10.0
	root.add_child(dorm_l)

	# 4. 右侧 50m 室外训练场 + 清晰跑道标线 + 10 层训练塔
	var yard_mat := _make_std_mat(Color(0.22, 0.25, 0.29), 0.52, 0.06)
	_make_box(root, Vector3(24.0, 0.06, 9.2), Vector3(14.5, 0.03, 0.6), yard_mat, "DrillYardPad")
	rigs["yard_mat"] = yard_mat

	var line_mat := _make_std_mat(Color(0.95, 0.76, 0.22), 0.6, 0.0, Color(0.95, 0.70, 0.16), 0.45)
	_make_box(root, Vector3(0.18, 0.04, 7.2), Vector3(4.5, 0.06, 0.6), line_mat, "StartLine")
	_make_box(root, Vector3(0.14, 0.04, 7.2), Vector3(13.5, 0.06, 0.6), line_mat, "MidLine20m")
	_make_box(root, Vector3(0.18, 0.04, 7.2), Vector3(22.5, 0.06, 0.6), line_mat, "FinishLine40m")
	# 跑道边白线
	var white_l := _make_std_mat(Color(0.75, 0.80, 0.85), 0.6, 0.0, Color(0.65, 0.72, 0.80), 0.25)
	_make_box(root, Vector3(21.0, 0.03, 0.12), Vector3(13.5, 0.06, -2.6), white_l, "TrackEdgeBack")
	_make_box(root, Vector3(21.0, 0.03, 0.12), Vector3(13.5, 0.06, 3.8), white_l, "TrackEdgeFront")

	# 红色分水器目标座
	var man_mat := _make_std_mat(Color(0.88, 0.18, 0.12), 0.32, 0.55, Color(1.0, 0.35, 0.12), 0.55)
	_make_box(root, Vector3(0.72, 0.82, 0.72), Vector3(22.5, 0.44, 0.6), man_mat, "DrillManifold")

	# 10 层训练塔（带红窗框与攀登阳台）
	var tower_mat := _make_std_mat(Color(0.18, 0.21, 0.26), 0.82, 0.10)
	var tower_win := _make_std_mat(Color(0.88, 0.24, 0.12), 0.45, 0.15, Color(0.96, 0.36, 0.14), 0.65)
	_make_box(root, Vector3(4.8, 18.0, 4.0), Vector3(21.5, 9.0, -7.2), tower_mat, "TrainingTower10F")
	for fl in range(6):
		_make_box(root, Vector3(1.5, 1.2, 0.22), Vector3(21.5, 2.2 + float(fl) * 2.5, -5.15), tower_win, "TowerWin_%d" % fl)

	# 训练场高杆钠灯（双方向打亮整个 50m 跑道与水带曲线！）
	for fx in [8.5, 18.5]:
		var flp := SpotLight3D.new()
		flp.position = Vector3(fx, 9.8, 5.2)
		flp.rotation_degrees = Vector3(-52.0, 0.0, 0.0)
		flp.light_color = Color(1.0, 0.88, 0.68)
		flp.light_energy = 16.0
		flp.light_volumetric_fog_energy = 1.6
		flp.spot_range = 30.0
		flp.spot_angle = 58.0
		root.add_child(flp)

	# 5. 真正的多帧动画玩家消防员 AnimatedSprite3D + 滚动中的 3D 红色水带盘！
	var ff_anim := AnimatedSprite3D.new()
	ff_anim.sprite_frames = build_firefighter_sprite_frames()
	ff_anim.play("run")
	ff_anim.pixel_size = 0.022
	ff_anim.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	ff_anim.shaded = true
	ff_anim.position = Vector3(-1.8, 0.96, 1.0)
	root.add_child(ff_anim)
	rigs["player_anim"] = ff_anim

	# 滚动抛出的 3D 红色水带盘（带金属接口中心轴，边滚边展开红色水带！）
	var coil_piv := Node3D.new()
	coil_piv.name = "RollingHoseCoil"
	coil_piv.visible = false
	var coil_m := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = 0.28
	cm.bottom_radius = 0.28
	cm.height = 0.14
	coil_m.mesh = cm
	coil_m.rotation_degrees = Vector3(90.0, 0.0, 0.0)
	coil_m.material_override = _make_std_mat(Color(0.88, 0.16, 0.10), 0.42, 0.12, Color(0.75, 0.12, 0.08), 0.3)
	coil_piv.add_child(coil_m)
	var hub_m := MeshInstance3D.new()
	var hm := CylinderMesh.new()
	hm.top_radius = 0.10
	hm.bottom_radius = 0.10
	hm.height = 0.18
	hub_m.mesh = hm
	hub_m.rotation_degrees = Vector3(90.0, 0.0, 0.0)
	hub_m.material_override = _make_std_mat(Color(0.88, 0.72, 0.26), 0.25, 0.88)
	coil_piv.add_child(hub_m)
	root.add_child(coil_piv)
	rigs["rolling_coil"] = coil_piv

	var hose_mi := MeshInstance3D.new()
	hose_mi.mesh = ImmediateMesh.new()
	hose_mi.material_override = _make_std_mat(Color(0.92, 0.20, 0.12), 0.42, 0.10, Color(0.80, 0.16, 0.10), 0.35)
	root.add_child(hose_mi)
	rigs["hose_mesh"] = hose_mi

	var cone_mi := MeshInstance3D.new()
	cone_mi.mesh = ImmediateMesh.new()
	var cone_mat := StandardMaterial3D.new()
	cone_mat.albedo_color = Color(0.28, 0.88, 1.0, 0.34)
	cone_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	cone_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	cone_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	cone_mi.material_override = cone_mat
	root.add_child(cone_mi)
	rigs["cone_mesh"] = cone_mi

	var sun_light := DirectionalLight3D.new()
	sun_light.rotation_degrees = Vector3(-36.0, -28.0, 0.0)
	sun_light.light_color = Color(0.82, 0.88, 1.0)
	sun_light.light_energy = 1.05
	sun_light.shadow_enabled = true
	root.add_child(sun_light)
	rigs["sun_light"] = sun_light

	return rigs


## 构建 World B：高细节北环路城乡结合部草木火（3D 枯草丛+公路护栏+电线杆+木结构工棚+GPU 烟雾水柱蒸汽！）
static func build_brushfire_world(parent: Node3D, textures: Dictionary) -> Dictionary:
	var rigs: Dictionary = {}
	var root := Node3D.new()
	root.name = "BrushfireWorld"
	parent.add_child(root)
	rigs["root"] = root

	var road_mat: StandardMaterial3D = textures["road_mat"]
	_make_box(root, Vector3(70.0, 0.2, 28.0), Vector3(4.0, -0.1, 0.0), road_mat, "NorthRingRoad")

	# 1. 挂载高细节 Blender 路边枯草坡/护栏/电线杆/东侧工棚 GLB（彻底干掉格子地板！）
	var brush_glb := "res://assets/models/roadside_brush_scene.glb"
	if ResourceLoader.exists(brush_glb):
		var b_sc: PackedScene = load(brush_glb)
		if b_sc != null:
			var b_inst := b_sc.instantiate()
			root.add_child(b_inst)

	# 2. 西侧 5+1 泡沫主战车 + 红蓝体积旋转警灯 + 大灯照明草坡
	var truck_res: PackedScene = load("res://assets/models/fire_truck_animated.glb") if ResourceLoader.exists("res://assets/models/fire_truck_animated.glb") else null
	if truck_res != null:
		var t_inst := truck_res.instantiate()
		t_inst.position = Vector3(-9.6, 0.0, 1.6)
		t_inst.rotation_degrees = Vector3(0.0, 12.0, 0.0)
		t_inst.scale = Vector3(0.95, 0.95, 0.95)
		root.add_child(t_inst)

	var b_red := SpotLight3D.new()
	b_red.position = Vector3(-7.6, 3.2, 1.6)
	b_red.light_color = Color(1.0, 0.10, 0.06)
	b_red.light_energy = 11.0
	b_red.light_volumetric_fog_energy = 3.0
	b_red.spot_range = 26.0
	b_red.spot_angle = 48.0
	root.add_child(b_red)
	rigs["siren_red"] = b_red

	var b_blue := SpotLight3D.new()
	b_blue.position = Vector3(-7.6, 3.2, 1.1)
	b_blue.light_color = Color(0.12, 0.45, 1.0)
	b_blue.light_energy = 11.0
	b_blue.light_volumetric_fog_energy = 3.0
	b_blue.spot_range = 26.0
	b_blue.spot_angle = 48.0
	root.add_child(b_blue)
	rigs["siren_blue"] = b_blue

	# 3. 12×6 火焰片元池（悬浮贴合于真实 3D 枯草坡上，不再绘制方块地砖！）
	var cell_nodes: Array = []
	for gy in range(6):
		for gx in range(12):
			var wx: float = -4.8 + float(gx) * 1.48
			var wz: float = -3.0 + float(gy) * 1.12
			var fire_mi := MeshInstance3D.new()
			var fq := QuadMesh.new()
			fq.size = Vector2(2.1, 2.5)
			fire_mi.mesh = fq
			var fmat := ShaderMaterial.new()
			fmat.shader = FIRE_SHADER
			fmat.set_shader_parameter("intensity", 0.0)
			fmat.set_shader_parameter("seed", float(gx * 7 + gy * 13) * 0.37)
			fire_mi.material_override = fmat
			fire_mi.position = Vector3(wx, 1.18, wz)
			fire_mi.visible = false
			root.add_child(fire_mi)
			cell_nodes.append({"fire_mi": fire_mi, "fire_mat": fmat, "pos": Vector3(wx, 0.18, wz)})
	rigs["cells"] = cell_nodes

	# 4. 顺风向右东侧工棚翻滚漂移的 GPU 浓烟 + 水火撞击白色蒸汽云！
	var wind_smoke := GPUParticles3D.new()
	wind_smoke.amount = 75
	wind_smoke.lifetime = 3.0
	wind_smoke.position = Vector3(1.2, 1.6, 0.0)
	var ws_pm := ParticleProcessMaterial.new()
	ws_pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
	ws_pm.emission_box_extents = Vector3(2.8, 0.4, 2.2)
	ws_pm.direction = Vector3(1.0, 0.32, 0.05) # 明确向东侧工棚顺风扑去（读风可读性！）
	ws_pm.spread = 18.0
	ws_pm.initial_velocity_min = 2.4
	ws_pm.initial_velocity_max = 4.6
	ws_pm.gravity = Vector3(0.6, 0.4, 0.0)
	ws_pm.scale_min = 1.0
	ws_pm.scale_max = 2.4
	wind_smoke.process_material = ws_pm
	var ws_mesh := QuadMesh.new()
	ws_mesh.size = Vector2(1.5, 1.5)
	var ws_mat := StandardMaterial3D.new()
	ws_mat.albedo_texture = make_pixel_puff_texture(Color(0.12, 0.13, 0.15, 0.72), 32)
	ws_mat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	ws_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	ws_mat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	ws_mesh.material = ws_mat
	wind_smoke.draw_pass_1 = ws_mesh
	root.add_child(wind_smoke)
	rigs["wind_smoke"] = wind_smoke

	var bf_steam := GPUParticles3D.new()
	bf_steam.amount = 65
	bf_steam.lifetime = 1.2
	bf_steam.emitting = false
	var bs_pm := ParticleProcessMaterial.new()
	bs_pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	bs_pm.emission_sphere_radius = 0.55
	bs_pm.direction = Vector3(0.45, 0.85, 0.0)
	bs_pm.spread = 48.0
	bs_pm.initial_velocity_min = 1.4
	bs_pm.initial_velocity_max = 3.2
	bs_pm.gravity = Vector3(0.5, 0.7, 0.0)
	bf_steam.process_material = bs_pm
	var bs_mesh := QuadMesh.new()
	bs_mesh.size = Vector2(1.15, 1.15)
	var bs_mat := StandardMaterial3D.new()
	bs_mat.albedo_texture = make_pixel_puff_texture(Color(0.84, 0.90, 0.96, 0.52), 32)
	bs_mat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	bs_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	bs_mat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	bs_mesh.material = bs_mat
	bf_steam.draw_pass_1 = bs_mesh
	root.add_child(bf_steam)
	rigs["steam_particles"] = bf_steam

	# 动态火光 + 工棚暖灯 + 蓝暗夜色主光
	var fire_light := OmniLight3D.new()
	fire_light.position = Vector3(1.0, 2.8, 0.4)
	fire_light.light_color = Color(1.0, 0.45, 0.08)
	fire_light.light_energy = 10.5
	fire_light.light_volumetric_fog_energy = 2.6
	fire_light.omni_range = 24.0
	root.add_child(fire_light)
	rigs["fire_light"] = fire_light

	var shed_lamp := OmniLight3D.new()
	shed_lamp.position = Vector3(10.8, 3.5, 1.2)
	shed_lamp.light_color = Color(1.0, 0.78, 0.38)
	shed_lamp.light_energy = 6.2
	shed_lamp.omni_range = 14.0
	root.add_child(shed_lamp)

	var bf_sun := DirectionalLight3D.new()
	bf_sun.rotation_degrees = Vector3(-40.0, -32.0, 0.0)
	bf_sun.light_color = Color(0.52, 0.66, 0.90)
	bf_sun.light_energy = 0.85
	root.add_child(bf_sun)

	# 5. 6 帧半蹲控水 / 8 帧奔跑 AnimatedSprite3D 消防员 + 高压水柱 Shader + 3D 红水带！
	var p_anim := AnimatedSprite3D.new()
	p_anim.sprite_frames = build_firefighter_sprite_frames()
	p_anim.play("nozzle")
	p_anim.pixel_size = 0.022
	p_anim.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	p_anim.shaded = true
	p_anim.position = Vector3(-5.2, 0.95, 0.6)
	root.add_child(p_anim)
	rigs["player_anim"] = p_anim

	var hose_mi := MeshInstance3D.new()
	hose_mi.mesh = ImmediateMesh.new()
	hose_mi.material_override = _make_std_mat(Color(0.90, 0.18, 0.12), 0.42, 0.10)
	root.add_child(hose_mi)
	rigs["hose_mesh"] = hose_mi

	var water_mi := MeshInstance3D.new()
	water_mi.mesh = ImmediateMesh.new()
	var wmat := ShaderMaterial.new()
	wmat.shader = WATER_SHADER
	water_mi.material_override = wmat
	root.add_child(water_mi)
	rigs["water_mesh"] = water_mi
	rigs["water_mat"] = wmat

	return rigs


static func update_ribbon_hose(mi: MeshInstance3D, pts_3d: Array[Vector3], half_w: float = 0.085) -> void:
	var im := mi.mesh as ImmediateMesh
	if im == null:
		return
	im.clear_surfaces()
	if pts_3d.size() < 2:
		return
	im.surface_begin(Mesh.PRIMITIVE_TRIANGLE_STRIP)
	for i in range(pts_3d.size()):
		var p: Vector3 = pts_3d[i]
		var next_p: Vector3 = pts_3d[mini(i + 1, pts_3d.size() - 1)]
		var prev_p: Vector3 = pts_3d[maxi(i - 1, 0)]
		var tang: Vector3 = next_p - prev_p
		tang.y = 0.0
		if tang.length() < 0.001:
			tang = Vector3.RIGHT
		tang = tang.normalized()
		var side := Vector3(-tang.z, 0.0, tang.x) * half_w
		im.surface_set_normal(Vector3.UP)
		im.surface_add_vertex(p + side)
		im.surface_add_vertex(p - side)
	im.surface_end()
