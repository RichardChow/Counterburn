class_name CounterburnAudio
extends Node

## 《逆火而行：一号员》v2.0 — 五通道高冲击程序化消防声学引擎（零外部音频依赖）
## 信息层优先级最高：尖锐机械警铃、5.5MPa 空呼刺耳余气哨、受压呼吸声、重斧破拆木裂冲击、高压水柱与蒸汽嘶鸣、柴油消防车低频轰鸣
## 策划 / 发起：Yang ｜ 制作：RichardChow

var muted: bool = false
var _info_player: AudioStreamPlayer
var _info_pb: AudioStreamGeneratorPlayback
var _amb_player: AudioStreamPlayer
var _amb_pb: AudioStreamGeneratorPlayback
var _sample_rate: float = 22050.0
var _tone_queue: Array = []
var _tone_phase: float = 0.0
var _amb_phase: float = 0.0
var _breath_phase: float = 0.0

var _fire_intensity: float = 0.4
var _water_spraying: bool = false
var _steam_sizzle: float = 0.0
var _diesel_rumble: float = 0.0
var _alarm_bell_active: bool = false
var _scba_low_alarm: bool = false
var _pass_chirp_timer: float = 0.0
var _duck_timer: float = 0.0


func _ready() -> void:
	_info_player = AudioStreamPlayer.new()
	var info_gen := AudioStreamGenerator.new()
	info_gen.mix_rate = _sample_rate
	info_gen.buffer_length = 0.12
	_info_player.stream = info_gen
	_info_player.volume_db = -6.5
	add_child(_info_player)
	_info_player.play()
	_info_pb = _info_player.get_stream_playback()

	_amb_player = AudioStreamPlayer.new()
	var amb_gen := AudioStreamGenerator.new()
	amb_gen.mix_rate = _sample_rate
	amb_gen.buffer_length = 0.15
	_amb_player.stream = amb_gen
	_amb_player.volume_db = -14.0
	add_child(_amb_player)
	_amb_player.play()
	_amb_pb = _amb_player.get_stream_playback()


func play_command_confirm() -> void:
	if muted: return
	_tone_queue.append({"freq": 920.0, "dur": 0.045, "vol": 0.24, "wave": "sine"})
	_tone_queue.append({"freq": 1240.0, "dur": 0.065, "vol": 0.22, "wave": "sine"})
	_duck_timer = maxf(_duck_timer, 0.3)


func play_rule_reject() -> void:
	if muted: return
	_tone_queue.append({"freq": 220.0, "dur": 0.11, "vol": 0.30, "wave": "saw"})
	_tone_queue.append({"freq": 165.0, "dur": 0.15, "vol": 0.28, "wave": "saw"})
	_duck_timer = maxf(_duck_timer, 0.4)


func play_radio_squelch(severity: String = "info") -> void:
	if muted: return
	_tone_queue.append({"freq": 1650.0, "dur": 0.035, "vol": 0.22, "wave": "noise"})
	if severity == "critical":
		_tone_queue.append({"freq": 2050.0, "dur": 0.085, "vol": 0.34, "wave": "sine"})
		_tone_queue.append({"freq": 1480.0, "dur": 0.085, "vol": 0.32, "wave": "sine"})
	else:
		_tone_queue.append({"freq": 1320.0, "dur": 0.055, "vol": 0.20, "wave": "sine"})
	_duck_timer = maxf(_duck_timer, 0.7)


## 重斧破门木裂与金属撞击音效（配 0.10s 顿帧！）
func play_heavy_breach_impact() -> void:
	if muted: return
	_tone_queue.append({"freq": 95.0, "dur": 0.08, "vol": 0.55, "wave": "saw"})
	_tone_queue.append({"freq": 420.0, "dur": 0.05, "vol": 0.42, "wave": "noise"})
	_tone_queue.append({"freq": 68.0, "dur": 0.14, "vol": 0.45, "wave": "sine"})


## 回燃爆燃轰鸣音效
func play_backdraft_blast() -> void:
	if muted: return
	_tone_queue.append({"freq": 58.0, "dur": 0.22, "vol": 0.62, "wave": "saw"})
	_tone_queue.append({"freq": 180.0, "dur": 0.28, "vol": 0.48, "wave": "noise"})
	_tone_queue.append({"freq": 44.0, "dur": 0.35, "vol": 0.50, "wave": "sine"})


func set_fire_intensity(norm: float) -> void:
	_fire_intensity = clampf(norm, 0.0, 1.3)


func set_action_audio_state(spraying: bool, steam: float, alarm_bell: bool, diesel: float, scba_low: bool) -> void:
	_water_spraying = spraying
	_steam_sizzle = clampf(steam, 0.0, 1.0)
	_alarm_bell_active = alarm_bell
	_diesel_rumble = clampf(diesel, 0.0, 1.0)
	_scba_low_alarm = scba_low


func _process(delta: float) -> void:
	if muted:
		return
	_duck_timer = maxf(0.0, _duck_timer - delta)
	_amb_player.volume_db = -20.0 if _duck_timer > 0.0 else -13.5

	# 5.5 MPa 空呼低压报警尖锐双频蜂鸣哨（每 1.1s 触发一次，压迫感拉满！）
	if _scba_low_alarm:
		_pass_chirp_timer -= delta
		if _pass_chirp_timer <= 0.0:
			_pass_chirp_timer = 1.15
			_tone_queue.append({"freq": 2750.0, "dur": 0.07, "vol": 0.36, "wave": "sine"})
			_tone_queue.append({"freq": 3120.0, "dur": 0.09, "vol": 0.38, "wave": "sine"})

	_fill_info_buffer()
	_fill_ambience_buffer()


func _fill_info_buffer() -> void:
	if _info_pb == null: return
	var frames := _info_pb.get_frames_available()
	for _i in range(frames):
		var bell := 0.0
		if _alarm_bell_active:
			# 消防站高频机械打铃震颤（18Hz 锤击调制 1680Hz + 2420Hz 金属泛音）
			_tone_phase += 1.0 / _sample_rate
			var strike := 1.0 if fmod(_tone_phase * 18.0, 1.0) < 0.45 else 0.15
			bell = (sin(_tone_phase * 1680.0 * TAU) * 0.6 + sin(_tone_phase * 2420.0 * TAU) * 0.4) * 0.24 * strike

		var s := bell
		if not _tone_queue.is_empty():
			var cur: Dictionary = _tone_queue[0]
			var wv: String = str(cur["wave"])
			var ph_step: float = float(cur["freq"]) / _sample_rate
			_tone_phase += ph_step
			if wv == "noise":
				s += (randf() * 2.0 - 1.0) * float(cur["vol"])
			elif wv == "saw":
				s += (fmod(_tone_phase, 1.0) * 2.0 - 1.0) * float(cur["vol"])
			else:
				s += sin(_tone_phase * TAU) * float(cur["vol"])
			cur["dur"] = float(cur["dur"]) - (1.0 / _sample_rate)
			if float(cur["dur"]) <= 0.0:
				_tone_queue.pop_front()
		s = clampf(s, -0.85, 0.85)
		_info_pb.push_frame(Vector2(s, s))


func _fill_ambience_buffer() -> void:
	if _amb_pb == null: return
	var frames := _amb_pb.get_frames_available()
	for _i in range(frames):
		_amb_phase += 1.0 / _sample_rate
		_breath_phase += 1.0 / _sample_rate
		# 火焰低频轰鸣 + 爆裂噼啪
		var fire_rumble := sin(_amb_phase * 56.0 * TAU) * 0.14 * _fire_intensity
		var white := randf() * 2.0 - 1.0
		var crackle := white * (0.04 + 0.06 * _fire_intensity)
		# 5+1 重型柴油消防车怠速/轰鸣
		var diesel := (sin(_amb_phase * 38.0 * TAU) + 0.5 * sin(_amb_phase * 76.0 * TAU)) * 0.16 * _diesel_rumble
		# 高压水枪射流嘶吼 + 水火撞击蒸汽嘶鸣
		var jet_roar := white * (0.16 if _water_spraying else 0.0) + white * 0.18 * _steam_sizzle
		# 空呼面罩周期性呼吸声（每 2.4s 一次深吸气阀门声）
		var br_cycle := sin(_breath_phase * (1.0 / 2.4) * TAU)
		var scba_breath := white * 0.055 * maxf(0.0, br_cycle) if _fire_intensity > 0.25 else 0.0

		var v := clampf(fire_rumble + crackle + diesel + jet_roar + scba_breath, -0.75, 0.75)
		_amb_pb.push_frame(Vector2(v, v))
