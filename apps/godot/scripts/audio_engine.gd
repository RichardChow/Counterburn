class_name CounterburnAudio
extends Node

## Godot 4 Procedural Three-Layer Tactical Audio Engine (GDD §8.4: Info > Ambience > Emotion + Auto-Ducking)
## Synthesizes authentic VHF radio squelch, PASS low-air alarm chirps, command feedback & fire/rain ambience
## cleanly via AudioStreamGenerator with zero external audio asset dependencies!

var muted: bool = false
var _info_player: AudioStreamPlayer
var _info_pb: AudioStreamGeneratorPlayback
var _amb_player: AudioStreamPlayer
var _amb_pb: AudioStreamGeneratorPlayback
var _sample_rate: float = 22050.0
var _tone_queue: Array = [] # [{freq, dur, vol, wave}]
var _tone_phase: float = 0.0
var _amb_phase: float = 0.0
var _fire_intensity: float = 0.4
var _duck_timer: float = 0.0


func _ready() -> void:
	_info_player = AudioStreamPlayer.new()
	var info_gen := AudioStreamGenerator.new()
	info_gen.mix_rate = _sample_rate
	info_gen.buffer_length = 0.12
	_info_player.stream = info_gen
	_info_player.volume_db = -8.0
	add_child(_info_player)
	_info_player.play()
	_info_pb = _info_player.get_stream_playback()

	_amb_player = AudioStreamPlayer.new()
	var amb_gen := AudioStreamGenerator.new()
	amb_gen.mix_rate = _sample_rate
	amb_gen.buffer_length = 0.15
	_amb_player.stream = amb_gen
	_amb_player.volume_db = -18.0
	add_child(_amb_player)
	_amb_player.play()
	_amb_pb = _amb_player.get_stream_playback()


func play_command_confirm() -> void:
	if muted: return
	_tone_queue.append({"freq": 880.0, "dur": 0.055, "vol": 0.25, "wave": "sine"})
	_tone_queue.append({"freq": 1175.0, "dur": 0.075, "vol": 0.22, "wave": "sine"})
	_duck_timer = maxf(_duck_timer, 0.35)


func play_rule_reject() -> void:
	if muted: return
	_tone_queue.append({"freq": 240.0, "dur": 0.12, "vol": 0.30, "wave": "saw"})
	_tone_queue.append({"freq": 180.0, "dur": 0.16, "vol": 0.28, "wave": "saw"})
	_duck_timer = maxf(_duck_timer, 0.4)


func play_radio_squelch(severity: String = "info") -> void:
	if muted: return
	_tone_queue.append({"freq": 1650.0, "dur": 0.04, "vol": 0.20, "wave": "noise"})
	if severity == "critical":
		_tone_queue.append({"freq": 1950.0, "dur": 0.09, "vol": 0.32, "wave": "sine"})
		_tone_queue.append({"freq": 1450.0, "dur": 0.09, "vol": 0.30, "wave": "sine"})
	else:
		_tone_queue.append({"freq": 1280.0, "dur": 0.06, "vol": 0.20, "wave": "sine"})
	_duck_timer = maxf(_duck_timer, 0.9)


func set_fire_intensity(norm: float) -> void:
	_fire_intensity = clampf(norm, 0.0, 1.2)


func _process(delta: float) -> void:
	if muted:
		return
	_duck_timer = maxf(0.0, _duck_timer - delta)
	_amb_player.volume_db = -24.0 if _duck_timer > 0.0 else -16.5
	_fill_info_buffer()
	_fill_ambience_buffer()


func _fill_info_buffer() -> void:
	if _info_pb == null: return
	var frames := _info_pb.get_frames_available()
	for _i in range(frames):
		if _tone_queue.is_empty():
			_info_pb.push_frame(Vector2.ZERO)
			continue
		var cur: Dictionary = _tone_queue[0]
		var s := 0.0
		if cur["wave"] == "noise":
			s = (randf() * 2.0 - 1.0) * float(cur["vol"])
		elif cur["wave"] == "saw":
			s = (fmod(_tone_phase, 1.0) * 2.0 - 1.0) * float(cur["vol"])
		else:
			s = sin(_tone_phase * TAU) * float(cur["vol"])
		_tone_phase += float(cur["freq"]) / _sample_rate
		cur["dur"] = float(cur["dur"]) - (1.0 / _sample_rate)
		if float(cur["dur"]) <= 0.0:
			_tone_queue.pop_front()
			_tone_phase = 0.0
		_info_pb.push_frame(Vector2(s, s))


func _fill_ambience_buffer() -> void:
	if _amb_pb == null: return
	var frames := _amb_pb.get_frames_available()
	for _i in range(frames):
		_amb_phase += 54.0 / _sample_rate
		var rumble := sin(_amb_phase * TAU) * 0.14 * _fire_intensity
		var rain_hiss := (randf() * 2.0 - 1.0) * (0.045 + 0.035 * _fire_intensity)
		var v := clampf(rumble + rain_hiss, -0.5, 0.5)
		_amb_pb.push_frame(Vector2(v, v))
