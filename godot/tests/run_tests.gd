extends Node
## Headless automated test suite for Godot 4 core modules, geo DB, privacy invariants & scenes.
## Run via: Godot_v4.7.2-stable_win64_console.exe --headless --path godot res://tests/test_runner.tscn

var _passed: int = 0
var _failed: int = 0


func _ready() -> void:
	print("=== Millennium Dream Godot 4 Headless Tests ===")
	_test_deterministic_rng()
	_test_state_machine()
	_test_era_palette_interpolation()
	_test_geo_index_real_china_data()
	_test_session_invariants()
	_test_scene_resources_loadable()

	print("SUMMARY: passed=%d failed=%d" % [_passed, _failed])
	get_tree().quit(0 if _failed == 0 else 1)


func _assert(cond: bool, msg: String) -> void:
	if cond:
		_passed += 1
		print("  [PASS] " + msg)
	else:
		_failed += 1
		printerr("  [FAIL] " + msg)


func _test_deterministic_rng() -> void:
	var rng_a: DeterministicRng = DeterministicRng.new(42)
	var rng_b: DeterministicRng = DeterministicRng.new(42)
	var seq_match: bool = true
	for _i in range(20):
		if rng_a.next_u32() != rng_b.next_u32():
			seq_match = false
			break
	_assert(seq_match, "DeterministicRng produces identical sequences for identical seeds")
	var v: int = rng_a.next_int_range(5, 10)
	_assert(v >= 5 and v <= 10, "DeterministicRng next_int_range stays within inclusive bounds")


func _test_state_machine() -> void:
	var sm: GameModeStateMachine = GameModeStateMachine.new()
	_assert(sm.current_mode == GameModeStateMachine.Mode.DESK_HUB, "Initial mode is DESK_HUB")
	_assert(not sm.transition(GameModeStateMachine.Mode.TOWN_STAGE), "Direct DESK_HUB -> TOWN_STAGE is blocked")
	_assert(sm.transition(GameModeStateMachine.Mode.GRAND_MAP), "DESK_HUB -> GRAND_MAP succeeds")
	_assert(sm.transition(GameModeStateMachine.Mode.TOWN_STAGE), "GRAND_MAP -> TOWN_STAGE succeeds")
	_assert(sm.transition(GameModeStateMachine.Mode.GRAND_MAP), "TOWN_STAGE -> GRAND_MAP succeeds")
	_assert(sm.transition(GameModeStateMachine.Mode.DESK_HUB), "GRAND_MAP -> DESK_HUB succeeds")
	_assert(sm.transition(GameModeStateMachine.Mode.LEDGER_BOOK), "DESK_HUB -> LEDGER_BOOK succeeds")


func _test_era_palette_interpolation() -> void:
	var kf: Array = [
		{"year": 100, "energy": 4.0, "tint": Color(1.0, 0.8, 0.5)},
		{"year": 110, "energy": 2.0, "tint": Color(0.8, 0.9, 1.0)},
	]
	var mid: Dictionary = EraPaletteSpec.interpolate_keyframes(105, kf)
	_assert(absf(float(mid["energy"]) - 3.0) < 0.001, "EraPaletteSpec linearly interpolates float midpoint")
	var c: Color = mid["tint"]
	_assert(absf(c.r - 0.9) < 0.001 and absf(c.b - 0.75) < 0.001, "EraPaletteSpec linearly interpolates Color midpoint")


func _test_geo_index_real_china_data() -> void:
	var path: String = "res://data/towns-cn.json"
	_assert(FileAccess.file_exists(path), "godot/data/towns-cn.json exists")
	var geo: GeoIndex = GeoIndex.new()
	var count: int = geo.load_from_json_text(FileAccess.get_file_as_string(path))
	_assert(count >= 2000, "GeoIndex loaded >= 2000 real Chinese towns (actual=%d)" % count)
	var yiwu: Dictionary = geo.find_by_name_prefix("义乌")
	var jdz: Dictionary = geo.find_by_name_prefix("景德镇")
	_assert(not yiwu.is_empty() and not jdz.is_empty(), "GeoIndex resolves real Yiwu and Jingdezhen entries")
	if not yiwu.is_empty() and not jdz.is_empty():
		var km: float = GeoIndex.haversine_km(
			float(yiwu["lat"]), float(yiwu["lon"]), float(jdz["lat"]), float(jdz["lon"])
		)
		_assert(km > 220.0 and km < 340.0, "Haversine distance Yiwu <-> Jingdezhen realistic (%.1f km)" % km)


func _test_session_invariants() -> void:
	_assert(GameSession.geo_index.all_towns.size() >= 2000, "GameSession autoload loaded 2,030-town database")
	_assert(GameSession.corridor_towns.size() == 10, "GameSession built 10-town Zhe-Wan-Gan corridor")
	# Fog privacy invariant: unvisited Jingdezhen must NOT leak exact prices
	_assert(not GameSession.is_town_visited("jingdezhen"), "Jingdezhen starts unvisited (fog)")
	_assert(GameSession.get_buy_price("jingdezhen", "porcelain") == -1, "Fog town hides exact buy price (-1)")
	_assert(GameSession.get_sell_price("jingdezhen", "porcelain") == -1, "Fog town hides exact sell price (-1)")
	# Anti-arbitrage invariant: visited town sell < buy
	var buy_p: int = GameSession.get_buy_price("yiwu", "sundries")
	var sell_p: int = GameSession.get_sell_price("yiwu", "sundries")
	_assert(buy_p > 0 and sell_p > 0 and sell_p < buy_p, "Visited town enforces zero same-town arbitrage (sell < buy)")


func _test_scene_resources_loadable() -> void:
	for p in [
		"res://scenes/main.tscn",
		"res://scenes/desk/desk_hub.tscn",
		"res://scenes/map/grand_map.tscn",
		"res://scenes/town/town_stage.tscn",
		"res://shaders/pixel_dither.gdshader",
		"res://shaders/map_season.gdshader",
	]:
		var res: Resource = load(p)
		_assert(res != null, "Resource loads cleanly: " + p)
