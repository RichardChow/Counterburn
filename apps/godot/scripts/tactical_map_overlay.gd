class_name TacticalMapOverlay
extends Control

## 《一号员》/ Counterburn — 车载战术终端俯视平面图叠加层（REPLACED 介质化 UI）
## 半透明深色蓝图叠加于实机 3D 火场之上，还原 30s 决策倒计时 + 左键选房 + 右键快速派令
## 策划 / 发起：Yang ｜ 制作：RichardChow

signal room_selected(room_id: String)
signal quick_order_requested(room_id: String)
signal close_requested()

var sim_ref: Variant = null
var selected_room_id: String = ""
var decision_timer_s: float = 30.0
var _room_rects: Dictionary = {} # room_id -> Rect2
var _close_rect := Rect2()


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	z_index = 50
	visible = false


func bind_sim(sim_obj: Variant, sel_room: String) -> void:
	sim_ref = sim_obj
	selected_room_id = sel_room
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	size = get_viewport_rect().size
	queue_redraw()


func _process(delta: float) -> void:
	if not visible:
		return
	decision_timer_s -= delta
	if decision_timer_s <= 0.0:
		decision_timer_s = 30.0
	queue_redraw()


func _gui_input(event: InputEvent) -> void:
	if not visible:
		return
	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if not mb.pressed:
			return
		if _close_rect.has_point(mb.position):
			close_requested.emit()
			accept_event()
			return
		for rid in _room_rects.keys():
			var rc: Rect2 = _room_rects[rid]
			if rc.has_point(mb.position):
				selected_room_id = str(rid)
				if mb.button_index == MOUSE_BUTTON_LEFT:
					room_selected.emit(selected_room_id)
				elif mb.button_index == MOUSE_BUTTON_RIGHT:
					room_selected.emit(selected_room_id)
					quick_order_requested.emit(selected_room_id)
				queue_redraw()
				accept_event()
				return


func _draw() -> void:
	if sim_ref == null:
		return
	var vp := get_viewport_rect().size
	if vp.x < 100.0:
		vp = Vector2(1440.0, 810.0)
	var font := ThemeDB.fallback_font

	# 半透明复古蓝图终端遮罩（背后仍透出实机 3D 火光与警灯）
	draw_rect(Rect2(Vector2.ZERO, vp), Color(0.02, 0.035, 0.055, 0.80), true)

	# 主战术平板外框
	var margin_x: float = maxf(90.0, vp.x * 0.11)
	var margin_y: float = 72.0
	var board := Rect2(margin_x, margin_y, vp.x - margin_x * 2.0, vp.y - margin_y * 2.0)
	draw_rect(board, Color(0.04, 0.06, 0.09, 0.90), true)
	draw_rect(board, Color(1.0, 0.48, 0.14, 0.85), false, 2.0)

	# 工程网格线
	var step_g: float = 36.0
	var gx: float = board.position.x + step_g
	while gx < board.end.x:
		draw_line(Vector2(gx, board.position.y), Vector2(gx, board.end.y), Color(0.22, 0.36, 0.48, 0.14), 1.0)
		gx += step_g
	var gy: float = board.position.y + step_g
	while gy < board.end.y:
		draw_line(Vector2(board.position.x, gy), Vector2(board.end.x, gy), Color(0.22, 0.36, 0.48, 0.14), 1.0)
		gy += step_g

	# 顶部终端标题条
	draw_string(font, board.position + Vector2(18, 28), "TACTICAL COMMAND TERMINAL  //  车载二维战术平面图", HORIZONTAL_ALIGNMENT_LEFT, -1, 15, Color(1.0, 0.62, 0.22))
	draw_string(font, board.position + Vector2(18, 48), "[左键] 选定户室   [右键] 下达快速内攻/搜救   [M / Esc] 切回 2.5D 实景剖面", HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color(0.68, 0.82, 0.94))

	# 关闭按钮
	_close_rect = Rect2(board.end.x - 134, board.position.y + 12, 118, 28)
	draw_rect(_close_rect, Color(0.22, 0.10, 0.08, 0.92), true)
	draw_rect(_close_rect, Color(1.0, 0.48, 0.20, 0.9), false, 1.5)
	draw_string(font, _close_rect.position + Vector2(14, 19), "✕ 返回 2.5D [M]", HORIZONTAL_ALIGNMENT_LEFT, -1, 12, Color(1.0, 0.86, 0.72))

	# 计算房间布局范围（按 floor_index 分层、section_x 水平排布）
	_room_rects.clear()
	var rooms_dict: Dictionary = sim_ref.rooms
	if rooms_dict.is_empty():
		return
	var min_x: float = 999.0
	var max_x: float = -999.0
	var max_fl: int = 0
	for r in rooms_dict.values():
		var sx: float = float(r["section_x"])
		var sw: float = float(r["section_width"])
		min_x = minf(min_x, sx)
		max_x = maxf(max_x, sx + sw)
		max_fl = maxi(max_fl, int(r.get("floor_index", 0)))

	var plan_area := Rect2(board.position.x + 120.0, board.position.y + 72.0, board.size.x - 240.0, board.size.y - 140.0)
	var span_x: float = maxf(1.0, max_x - min_x)
	var floors: int = maxi(1, max_fl + 1)
	var row_h: float = minf(160.0, plan_area.size.y / float(floors) - 10.0)

	# 左侧绘制消防车进场阵地红标（复刻视频 03 红车蓝水枪符号）
	var truck_box := Rect2(board.position.x + 24.0, plan_area.end.y - 84.0, 74.0, 38.0)
	draw_rect(truck_box, Color(0.78, 0.16, 0.14, 0.92), true)
	draw_rect(truck_box, Color(1.0, 0.82, 0.45), false, 1.5)
	draw_string(font, truck_box.position + Vector2(8, 23), "5+1主战车", HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color(1, 1, 1))

	# 绘制各房间平面图块
	for rid in rooms_dict.keys():
		var r: Dictionary = rooms_dict[rid]
		var fl: int = int(r.get("floor_index", 0))
		var sx: float = float(r["section_x"])
		var sw: float = float(r["section_width"])
		var rx: float = plan_area.position.x + ((sx - min_x) / span_x) * plan_area.size.x
		var rw: float = (sw / span_x) * plan_area.size.x - 6.0
		var ry: float = plan_area.end.y - float(fl + 1) * (row_h + 8.0)
		var rc := Rect2(rx, ry, maxf(48.0, rw), row_h)
		_room_rects[rid] = rc

		var hrr: float = float(r["hrr_kw"])
		var temp_c: float = float(r["smoke_temp_c"])
		var smoke_h: float = float(r["smoke_height_m"])
		var is_sel: bool = str(rid) == selected_room_id

		# 热/烟色填充
		var fill_col := Color(0.09, 0.13, 0.18, 0.90)
		if hrr > 200.0 or temp_c > 350.0:
			fill_col = Color(0.45, 0.14, 0.08, 0.92)
		elif temp_c > 120.0 or smoke_h < 1.8:
			fill_col = Color(0.22, 0.20, 0.18, 0.90)
		draw_rect(rc, fill_col, true)
		draw_rect(rc, Color(1.0, 0.68, 0.22) if is_sel else Color(0.48, 0.62, 0.74, 0.85), false, 3.0 if is_sel else 1.5)

		# 烟气波纹示意
		if smoke_h < 2.2:
			var sm_a: float = clampf((2.4 - smoke_h) * 0.35, 0.12, 0.65)
			draw_rect(Rect2(rc.position + Vector2(4, 4), Vector2(rc.size.x - 8, rc.size.y * 0.42)), Color(0.55, 0.58, 0.64, sm_a), true)

		# 房间文字与数值
		draw_string(font, rc.position + Vector2(8, 20), str(r["name"]), HORIZONTAL_ALIGNMENT_LEFT, int(rc.size.x - 12), 12, Color(0.95, 0.97, 1.0))
		draw_string(font, rc.position + Vector2(8, 38), "烟温 %d℃ | 烟层 %.1fm" % [int(temp_c), smoke_h], HORIZONTAL_ALIGNMENT_LEFT, int(rc.size.x - 12), 10, Color(1.0, 0.76, 0.42) if temp_c > 150.0 else Color(0.66, 0.80, 0.90))
		if bool(r.get("collapse_warning", false)):
			draw_string(font, rc.position + Vector2(8, rc.size.y - 10), "⚠ 结构失稳预警", HORIZONTAL_ALIGNMENT_LEFT, -1, 10, Color(1.0, 0.32, 0.28))

	# 绘制被困者黄标
	for v in sim_ref.victims.values():
		if str(v["status"]) == "rescued":
			continue
		var vrid: String = str(v["room_id"])
		if _room_rects.has(vrid):
			var rc: Rect2 = _room_rects[vrid]
			var vp_pos := rc.position + Vector2(rc.size.x - 24, rc.size.y - 24)
			draw_circle(vp_pos, 9.0, Color(1.0, 0.78, 0.18, 0.92))
			draw_string(font, vp_pos + Vector2(-4, 4), "!", HORIZONTAL_ALIGNMENT_LEFT, -1, 12, Color(0.05, 0.05, 0.05))

	# 绘制消防员蓝标 + 干线虚线连线
	var truck_anchor := truck_box.position + Vector2(truck_box.size.x, truck_box.size.y * 0.5)
	var crew_idx: int = 0
	for c in sim_ref.crew.values():
		var loc: String = str(c["location"])
		var pos := truck_anchor + Vector2(22.0, float(crew_idx - 1) * 18.0)
		if _room_rects.has(loc):
			var rc: Rect2 = _room_rects[loc]
			pos = rc.position + Vector2(24.0 + float(crew_idx % 3) * 26.0, rc.size.y - 24.0)
			draw_dashed_line(truck_anchor, pos, Color(0.35, 0.78, 1.0, 0.72), 2.0, 6.0)
		draw_circle(pos, 7.5, Color(0.25, 0.72, 1.0, 0.96))
		draw_string(font, pos + Vector2(-12, -10), str(c["name"]), HORIZONTAL_ALIGNMENT_LEFT, -1, 10, Color(0.86, 0.96, 1.0))
		crew_idx += 1

	# 右下角 COMMAND 00:00:30 决策倒计时窗（复刻视频 03）
	var cmd_box := Rect2(board.end.x - 196, board.end.y - 68, 178, 52)
	draw_rect(cmd_box, Color(0.06, 0.08, 0.12, 0.95), true)
	draw_rect(cmd_box, Color(1.0, 0.45, 0.15, 0.92), false, 1.8)
	draw_string(font, cmd_box.position + Vector2(14, 18), "COMMAND 决策窗口", HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color(1.0, 0.62, 0.25))
	draw_string(font, cmd_box.position + Vector2(14, 42), "00:00:%02d" % int(ceil(decision_timer_s)), HORIZONTAL_ALIGNMENT_LEFT, -1, 20, Color(0.95, 0.98, 1.0))
