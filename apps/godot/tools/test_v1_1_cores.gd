extends SceneTree

## Headless verification for Yang V1.1 Core Engines (M4-A)
const StationCore = preload("res://scripts/station_core.gd")
const HosePhysics = preload("res://scripts/hose_physics.gd")
const BrushfireSim = preload("res://scripts/brushfire_grid.gd")
const CauseCG = preload("res://scripts/cause_cg_data.gd")


func _init() -> void:
	var errors: Array[String] = []

	# 1. XiaobeiStationCore: Poisson rate, schedule, drill record, irreversible costs
	var st = StationCore.new()
	st.state = st.create_initial_state("测试员", "退伍兵")
	var lam_winter_windy: float = st.compute_poisson_lambda_per_hour(1.1)
	if lam_winter_windy <= 0.5:
		errors.append("Expected winter+dry_windy Poisson lambda > 0.5, got %s" % str(lam_winter_windy))
	var drill_res: Dictionary = st.record_hose_drill_result(18.2, true, 0, false)
	if not bool(drill_res["beat_station"]):
		errors.append("Expected 18.2s hose drill to beat 18.6s station record")
	st.apply_irreversible_cost("psych", "测试急性应激", 1.0)
	if st.state["irreversible_scars"].size() != 1:
		errors.append("Irreversible scar not recorded")

	# 2. HoseThrowPhysics: 6 surfaces, foot anchor narrowing, kink efficiency & burst risk
	var hp = HosePhysics.new()
	var cone_raw: float = hp.predict_throw_cone(0, false)
	var cone_anchored: float = hp.predict_throw_cone(0, true)
	if cone_anchored >= cone_raw * 0.55:
		errors.append("Foot anchor should shrink throw yaw cone by >45%%")
	var thr: Dictionary = hp.simulate_throw(Vector2.ZERO, Vector2.RIGHT, 0.78, "grass", 0.0, 1, true, 0.1, 0.0)
	if thr["points"].size() != 13:
		errors.append("Expected 13 curve sample points")
	var hyd: Dictionary = HosePhysics.evaluate_hydraulics(1.2, 3, 10.0, 2, 0.1)
	if absf(float(hyd["efficiency"]) - 0.84) > 0.01:
		errors.append("Expected 2 kinks => 0.84 efficiency, got %s" % str(hyd["efficiency"]))

	# 3. BrushfireGridSim: upwind vs downwind, turnout delay worsening, 5+1 tank suppression
	var bf = BrushfireSim.new()
	bf.reset(0.0, Vector2(1.0, 0.0), 6.5, 0.18)
	var fire_t0: float = bf.get_active_fire_ratio()
	var bf_delayed = BrushfireSim.new()
	bf_delayed.reset(25.0, Vector2(1.0, 0.0), 6.5, 0.18)
	if bf_delayed.get_active_fire_ratio() <= fire_t0:
		errors.append("Turnout delay should visibly enlarge initial brushfire")
	bf.player_pos = Vector2(2.0, 7.5) # West of fire -> upwind!
	if not bf.is_player_upwind():
		errors.append("Player west of fire under eastward wind should be upwind")
	bf.attach_hose(0.92, 1)
	bf.nozzle_mode = "cone"
	bf.spraying = true
	for _s in range(320):
		var target := bf.get_fire_centroid()
		bf.player_pos = target - Vector2(4.5, 0.0) # 保持上风侧推进压制火锋
		bf.aim_world = target
		bf.step(0.1)
		if bf.outcome != "running":
			break
	if bf.outcome != "victory":
		errors.append("Active upwind cone attack should achieve victory, got %s (%s)" % [bf.outcome, bf.failure_reason])
	if bf.water_remaining_l >= 5000.0:
		errors.append("Spraying should consume 5+1 tank water")

	# Idle test: doing nothing under dry wind must eventually burn the shed!
	var bf_idle = BrushfireSim.new()
	bf_idle.reset(0.0, Vector2(1.0, 0.0), 6.5, 0.18)
	for _s in range(1100):
		bf_idle.step(0.1)
		if bf_idle.outcome != "running":
			break
	if bf_idle.outcome != "failed":
		errors.append("Unattended brushfire under 6.5m/s wind must fail by burning shed, got %s" % bf_idle.outcome)

	# 4. CauseCGData
	var cg1: Dictionary = CauseCG.get_storyboard("cg_brushfire_cigarette")
	var cg2: Dictionary = CauseCG.get_storyboard("cg_house_heater")
	if cg1["shots"].size() != 4 or cg2["shots"].size() != 4:
		errors.append("Expected 4 storyboard shots per Cause CG")

	if errors.is_empty():
		print("PASS: All M4-A V1.1 core modules verified cleanly! (lam=%.2f, hose_eff=%.2f, bf_water_left=%.0fL, bf_outcome=%s)" % [
			lam_winter_windy, float(hyd["efficiency"]), bf.water_remaining_l, bf.outcome
		])
		quit(0)
	else:
		for e in errors:
			push_error("FAIL: " + e)
		quit(1)
