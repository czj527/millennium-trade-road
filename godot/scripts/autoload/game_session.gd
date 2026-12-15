extends Node
## Thin autoload session bridge connecting the deterministic Godot core engine
## to the 3D Desk, the unfolded Grand Map, and the Town Stage.
## Narrative text is loaded verbatim from godot/data/scenarios/cn_2000.json.

signal mode_changed(new_mode: GameModeStateMachine.Mode)
signal era_changed(year: int, era_info: Dictionary)
signal season_changed(season_idx: int)
signal state_updated()
signal town_selected(town_key: String, screen_norm_x: float)
signal request_travel_visual(from_key: String, to_key: String, days_spent: int)
signal action_feedback(message: String, ok: bool)

const ERA_KEYFRAMES: Array = [
	{
		"year": 2000,
		"label": "2000 · 钨丝与绿皮",
		"lamp_color": Color(1.0, 0.78, 0.48, 1.0),
		"lamp_energy": 1.65,
		"ambient_color": Color(0.14, 0.20, 0.27, 1.0),
		"ambient_energy": 0.34,
		"window_sky": Color(0.08, 0.14, 0.22, 1.0),
		"era_tint": Color(1.02, 0.98, 0.91, 1.0),
		"shade_color": Color(0.08, 0.34, 0.22, 1.0),
		"phone_label": "移动梦网 · 2000.01",
		"phone_sms": "强哥: 义乌老摊位压了一批小百货，价钱松动，过路来车站门口找我。",
	},
	{
		"year": 2008,
		"label": "2008 · 烈日与脚手架",
		"lamp_color": Color(1.0, 0.89, 0.70, 1.0),
		"lamp_energy": 1.55,
		"ambient_color": Color(0.28, 0.26, 0.22, 1.0),
		"ambient_energy": 0.48,
		"window_sky": Color(0.36, 0.42, 0.46, 1.0),
		"era_tint": Color(1.04, 1.00, 0.94, 1.0),
		"shade_color": Color(0.16, 0.36, 0.50, 1.0),
		"phone_label": "彩屏塞班 · 2008.07",
		"phone_sms": "苏晓岚: 省道扩建绕行了，去景德镇改走新高速，早晚温差大别贪黑。",
	},
	{
		"year": 2013,
		"label": "2013 · 晚霞与初提速",
		"lamp_color": Color(0.96, 0.89, 0.80, 1.0),
		"lamp_energy": 1.50,
		"ambient_color": Color(0.22, 0.20, 0.25, 1.0),
		"ambient_energy": 0.44,
		"window_sky": Color(0.34, 0.20, 0.23, 1.0),
		"era_tint": Color(0.98, 0.99, 1.02, 1.0),
		"shade_color": Color(0.18, 0.38, 0.40, 1.0),
		"phone_label": "3G 触屏 · 2013.10",
		"phone_sms": "阿凯: 杭长线快通了，以前跑两天的瓷器，明年半天就能到省城。",
	},
	{
		"year": 2018,
		"label": "2018 · 灰白玻璃与回望",
		"lamp_color": Color(0.80, 0.90, 1.0, 1.0),
		"lamp_energy": 1.55,
		"ambient_color": Color(0.12, 0.18, 0.26, 1.0),
		"ambient_energy": 0.38,
		"window_sky": Color(0.08, 0.13, 0.22, 1.0),
		"era_tint": Color(0.93, 0.97, 1.03, 1.0),
		"shade_color": Color(0.24, 0.29, 0.36, 1.0),
		"phone_label": "4G 全屏 · 2018.11",
		"phone_sms": "强哥: 老汽车站上个月拆了。那本蓝皮账本你还留着吗？",
	},
]

const SEASON_NAMES: PackedStringArray = ["春季 · 细雨", "夏季 · 晴热", "秋季 · 高爽", "冬季 · 飘雪"]
const SEASON_IDS: Array = ["spring", "summer", "autumn", "winter"]
const SCENARIO_PATH: String = "res://data/scenarios/cn_2000.json"
const SAVE_FILE_PATH: String = "user://millennium_slice2000_v4.json"

const TOWN_ID_BY_KEY: Dictionary = {
	"jinhua": 1805528,
	"yiwu": 1814870,
	"zhuji": 1783940,
	"shaoxing": 1795855,
	"hangzhou": 1808926,
	"quzhou": 1797264,
	"tunxi": 1792359,
	"jingdezhen": 1805680,
	"lishui": 1803245,
	"wenzhou": 1791388,
}

const TOWN_KEY_BY_ID: Dictionary = {
	1805528: "jinhua",
	1814870: "yiwu",
	1783940: "zhuji",
	1795855: "shaoxing",
	1808926: "hangzhou",
	1797264: "quzhou",
	1792359: "tunxi",
	1805680: "jingdezhen",
	1803245: "lishui",
	1791388: "wenzhou",
}

const COMMODITY_ICON_BY_ID: Dictionary = {
	"sundries_pack": "res://assets/pixel/items/yiwu_sundries.png",
	"cotton_apparel": "res://assets/pixel/items/yiwu_sundries.png",
	"citrus_fruit": "res://assets/pixel/items/county_peach.png",
	"mountain_tea": "res://assets/pixel/items/spring_tea.png",
	"daily_porcelain": "res://assets/pixel/items/jingdezhen_porcelain.png",
}

var CORRIDOR_ROADS: Array = [
	["jinhua", "yiwu", "rail"],
	["jinhua", "lishui", "highway"],
	["jinhua", "quzhou", "rail"],
	["yiwu", "zhuji", "highway"],
	["yiwu", "shaoxing", "highway"],
	["yiwu", "hangzhou", "rail"],
	["yiwu", "lishui", "highway"],
	["yiwu", "wenzhou", "highway"],
	["zhuji", "shaoxing", "rail"],
	["zhuji", "hangzhou", "rail"],
	["shaoxing", "hangzhou", "rail"],
	["quzhou", "tunxi", "highway"],
	["quzhou", "lishui", "highway"],
	["quzhou", "jingdezhen", "highway"],
	["tunxi", "jingdezhen", "highway"],
	["tunxi", "jinhua", "highway"],
	["jingdezhen", "jinhua", "highway"],
	["lishui", "wenzhou", "highway"],
	["wenzhou", "jinhua", "highway"],
]

var state_machine: GameModeStateMachine = GameModeStateMachine.new()
var geo_index: GeoIndex = GeoIndex.new()
var scenario_pack: Dictionary = {}
var engine: GameEngine = null

var corridor_towns: Array = []
var town_lookup: Dictionary = {}
var town_by_id: Dictionary = {}
var COMMODITIES: Array = []

# Legacy mirrors consumed by the 3D desk scene (kept in sync from engine state).
var current_year: int = 2000
var current_month: int = 3
var current_day: int = 1
var current_season: int = 0
var current_town_key: String = "jinhua"
var cash: int = 600
var capacity_kg: int = 30
var cargo: Dictionary = {}
var visited_towns: Dictionary = {}
var ledger_entries: Array = []

var last_feedback: String = ""
var last_feedback_ok: bool = true

var traveling: bool = false
var travel_from_key: String = ""
var travel_target_key: String = ""
var travel_days: int = 0

var _era_override_year: int = -1
var _season_preview: int = -1
var _serif_font_cache: Font
var _sans_font_cache: Font


func get_serif_font() -> Font:
	if _serif_font_cache != null:
		return _serif_font_cache
	var sf: SystemFont = SystemFont.new()
	sf.font_names = PackedStringArray(["Noto Serif SC", "Source Han Serif SC", "STSong", "SimSun", "FangSong", "Microsoft YaHei"])
	sf.antialiasing = TextServer.FONT_ANTIALIASING_GRAY
	sf.subpixel_positioning = TextServer.SUBPIXEL_POSITIONING_AUTO
	sf.oversampling = 2.0
	_serif_font_cache = sf
	return _serif_font_cache


func get_sans_font() -> Font:
	if _sans_font_cache != null:
		return _sans_font_cache
	var sf: SystemFont = SystemFont.new()
	sf.font_names = PackedStringArray(["Noto Sans SC", "Microsoft YaHei", "DengXian", "SimHei"])
	sf.antialiasing = TextServer.FONT_ANTIALIASING_GRAY
	sf.subpixel_positioning = TextServer.SUBPIXEL_POSITIONING_AUTO
	sf.oversampling = 2.0
	_sans_font_cache = sf
	return _sans_font_cache


func _ready() -> void:
	_load_geo_database()
	_load_scenario_pack()
	_build_corridor_towns()
	_build_commodities()
	reset_new_game(1)


func _load_geo_database() -> void:
	var geo_path: String = "res://data/towns-cn.json"
	if FileAccess.file_exists(geo_path):
		var raw: String = FileAccess.get_file_as_string(geo_path)
		geo_index.load_from_json_text(raw)


func _load_scenario_pack() -> void:
	scenario_pack = ScenarioPackLoader.from_file(SCENARIO_PATH)


func _load_offline_pack() -> void:
	if scenario_pack.is_empty():
		_load_scenario_pack()


func _resolve_npc_for_lore(lore: Dictionary) -> Dictionary:
	var tags: Array = lore.get("eraTags", []) if lore.get("eraTags") is Array else []
	for npc_raw in scenario_pack.get("npcs", []):
		var npc: Dictionary = npc_raw
		for arc_raw in npc.get("arcNodes", []):
			var arc: Dictionary = arc_raw
			var condition: Dictionary = arc.get("condition", {})
			var cond_tags: Array = condition.get("eraTags", []) if condition.get("eraTags") is Array else []
			for tag_raw in cond_tags:
				if tags.has(str(tag_raw)):
					return npc
	return {}


func _build_corridor_towns() -> void:
	corridor_towns.clear()
	town_lookup.clear()
	town_by_id.clear()
	_load_offline_pack()
	var belt_names: Dictionary = {}
	for belt_raw in scenario_pack.get("belts", []):
		var belt: Dictionary = belt_raw
		belt_names[str(belt.get("id", ""))] = str(belt.get("nameZh", ""))
	for town_raw in scenario_pack.get("townsGeo", []):
		var geo: Dictionary = town_raw
		var tid: int = int(float(geo.get("id", 0)))
		var key: String = str(TOWN_KEY_BY_ID.get(tid, ""))
		if key == "":
			continue
		var lore_raw: Variant = MarketEngine.get_town_lore(scenario_pack, tid)
		var lore: Dictionary = lore_raw if lore_raw is Dictionary else {}
		var npc: Dictionary = _resolve_npc_for_lore(lore)
		var spec: Dictionary = geo.duplicate(true)
		spec["key"] = key
		spec["townId"] = tid
		spec["id"] = tid
		spec["name"] = str(geo.get("nameZh", ""))
		spec["province"] = str(geo.get("adminRegion", ""))
		spec["belt_name"] = str(belt_names.get(str(geo.get("belt", "")), str(geo.get("belt", ""))))
		spec["lore"] = lore
		spec["lore_blurb"] = str(lore.get("loreBlurbZh", ""))
		spec["specialty_name"] = str(lore.get("localSpecialtyNameZh", ""))
		spec["has_npc"] = not npc.is_empty()
		spec["npc_id"] = str(npc.get("id", ""))
		spec["npc_name"] = str(npc.get("nameZh", ""))
		spec["npc_role"] = str(npc.get("archetypeLabelZh", ""))
		corridor_towns.append(spec)
		town_lookup[key] = spec
		town_by_id[tid] = spec


func _build_commodities() -> void:
	COMMODITIES.clear()
	_load_offline_pack()
	for raw in scenario_pack.get("commodities", []):
		var commodity: Dictionary = raw
		var commodity_id: String = str(commodity.get("id", ""))
		COMMODITIES.append({
			"id": commodity_id,
			"name": str(commodity.get("nameZh", "")),
			"weight": int(round(float(commodity.get("weightKg", 1)))),
			"icon": str(COMMODITY_ICON_BY_ID.get(commodity_id, "res://assets/pixel/items/yiwu_sundries.png")),
			"trait": str(commodity.get("trait", "")),
		})


func reset_new_game(seed_value: int = 1) -> void:
	_load_offline_pack()
	engine = GameEngine.new(scenario_pack, {"seed": seed_value})
	traveling = false
	travel_from_key = ""
	travel_target_key = ""
	travel_days = 0
	_era_override_year = -1
	_season_preview = -1
	ledger_entries = ["未访城镇牌价按规矩不提前透底，跑到了才算真数。"]
	_sync_from_state()
	_emit_after_sync(false, true)


func _sync_from_state() -> bool:
	if engine == null:
		return false
	var state: Dictionary = engine.get_state()
	var calendar: Dictionary = state.get("calendar", {})
	var old_season: int = current_season
	var new_year: int = int(float(calendar.get("year", 2000)))
	var new_month: int = int(float(calendar.get("month", 1)))
	var new_day: int = int(float(calendar.get("day", 1)))
	var new_season: int = SEASON_IDS.find(str(calendar.get("season", "spring")))
	if new_season < 0:
		new_season = 0
	var town_spec: Dictionary = town_by_id.get(int(float(state.get("currentTownId", 0))), {})
	var vehicle_raw: Variant = MarketEngine.get_vehicle(scenario_pack, str(state.get("vehicleId", "")))
	var new_capacity: int = 30
	if vehicle_raw is Dictionary:
		new_capacity = int(round(float((vehicle_raw as Dictionary).get("capacityKg", 30))))

	var new_cargo: Dictionary = {}
	for raw in state.get("cargo", []):
		var lot: Dictionary = raw
		new_cargo[str(lot.get("commodityId", ""))] = int(float(lot.get("qty", 0)))
	var new_visited: Dictionary = {}
	for tid_raw in state.get("visitedTownIds", []):
		var spec: Dictionary = town_by_id.get(int(float(tid_raw)), {})
		if not spec.is_empty():
			new_visited[str(spec.get("key", ""))] = true

	current_year = new_year
	current_month = new_month
	current_day = new_day
	current_season = new_season
	current_town_key = str(town_spec.get("key", current_town_key))
	cash = int(round(float(state.get("cash", 0))))
	capacity_kg = new_capacity
	cargo = new_cargo
	visited_towns = new_visited
	return new_season != old_season


func _emit_after_sync(season_diff: bool, force_season: bool = false) -> void:
	if force_season or season_diff or _season_preview != -1:
		_season_preview = -1
		season_changed.emit(current_season)
	state_updated.emit()


func _append_ledger(text_str: String) -> void:
	if text_str == "":
		return
	ledger_entries.append(text_str)
	if ledger_entries.size() > 120:
		ledger_entries.pop_front()


func _emit_feedback(code: String, ok: bool = false) -> void:
	last_feedback_ok = ok
	if ok:
		last_feedback = ""
	else:
		last_feedback = _error_message(code)
	action_feedback.emit(last_feedback, ok)


func _local_fail(code: String) -> Dictionary:
	_emit_feedback(code, false)
	return {"ok": false, "error": code, "events": [], "state": engine.get_state() if engine != null else {}}


func _error_message(code: String) -> String:
	match code:
		"INSUFFICIENT_CASH":
			return "现银不足"
		"OVER_CAPACITY":
			return "货舱已满"
		"OUT_OF_STOCK":
			return "当日货已售罄"
		"NO_CARGO", "INSUFFICIENT_CARGO":
			return "无货可售"
		"OUT_OF_RANGE":
			return "超出当前载具航程"
		"SAME_TOWN":
			return "已在当前城镇"
		"PENDING_EVENT":
			return "先了结眼前照面"
		"TRAVEL_IN_PROGRESS":
			return "正在赶路，抵达后再定下一站"
		"INVALID_QTY":
			return "数量无效"
		"TIER_LOCKED":
			return "当前载具无法承运此货"
		"NOT_AVAILABLE":
			return "此货尚未上架"
		"GAME_COMPLETED":
			return "本切片已到尾声"
		"UNKNOWN_COMMODITY":
			return "无此货品"
		"UNKNOWN_TARGET":
			return "无法前往该城镇"
		"UNKNOWN_VEHICLE":
			return "载具异常"
		"NOT_AN_UPGRADE":
			return "无法升级到该载具"
		"VEHICLE_LOCKED":
			return "载具尚未解锁"
		_:
			return "操作未成"


func get_last_feedback() -> String:
	return last_feedback


func set_mode(target: GameModeStateMachine.Mode) -> bool:
	if state_machine.transition(target):
		mode_changed.emit(target)
		return true
	return false


## Debug lighting era switch: changes lighting year only, never the game calendar date.
func set_era_year(year: int) -> void:
	_era_override_year = year
	era_changed.emit(year, get_era_info())


func get_era_info() -> Dictionary:
	var lighting_year: int = _era_override_year if _era_override_year >= 0 else current_year
	var info: Dictionary = EraPaletteSpec.interpolate_keyframes(lighting_year, ERA_KEYFRAMES)
	if engine != null:
		var inbox: Array = engine.get_state().get("phoneInbox", [])
		if not inbox.is_empty():
			var latest: Dictionary = inbox[inbox.size() - 1]
			var body: String = str(latest.get("bodyZh", ""))
			if body != "":
				info["phone_sms"] = body
	return info


func clear_era_override() -> void:
	_era_override_year = -1
	era_changed.emit(current_year, get_era_info())


## Visual-only season tint preview (never mutates the engine calendar).
func set_season(season_idx: int) -> void:
	var clamped: int = clampi(season_idx, 0, 3)
	_season_preview = clamped
	season_changed.emit(clamped)


func select_town(town_key: String, screen_norm_x: float = 0.5) -> void:
	if not town_lookup.has(town_key):
		return
	if traveling and town_key != travel_target_key:
		return
	town_selected.emit(town_key, screen_norm_x)


func get_town(key: String) -> Dictionary:
	return town_lookup.get(key, {})


func get_current_town() -> Dictionary:
	return get_town(current_town_key)


func get_town_by_id(town_id: int) -> Dictionary:
	return town_by_id.get(town_id, {})


func get_town_id(town_key: String) -> int:
	return int(TOWN_ID_BY_KEY.get(town_key, 0))


func get_visibility(town_key: String) -> String:
	if engine == null:
		return "fog"
	var tid: int = get_town_id(town_key)
	if tid == 0:
		return "fog"
	return engine.get_town_visibility(tid)


func is_town_visited(key: String) -> bool:
	return get_visibility(key) == "visited"


func get_town_quotes(town_key: String) -> Array:
	if engine == null:
		return []
	var tid: int = get_town_id(town_key)
	if tid == 0:
		return []
	var quote_raw: Variant = engine.get_town_market_quote(tid)
	if not (quote_raw is Dictionary):
		return []
	return (quote_raw as Dictionary).get("quotes", [])


func get_quote(town_key: String, item_id: String) -> Dictionary:
	for raw in get_town_quotes(town_key):
		var quote: Dictionary = raw
		if str(quote.get("commodityId", "")) == item_id:
			return quote
	return {}


func get_buy_price(town_key: String, item_id: String) -> int:
	var quote: Dictionary = get_quote(town_key, item_id)
	if quote.is_empty():
		return -1
	return int(quote.get("buyPrice", -1))


func get_sell_price(town_key: String, item_id: String) -> int:
	var quote: Dictionary = get_quote(town_key, item_id)
	if quote.is_empty():
		return -1
	return int(quote.get("sellPrice", -1))


func get_used_weight() -> int:
	if engine == null:
		return 0
	return int(round(MarketEngine.get_cargo_weight_kg(scenario_pack, engine.get_state())))


func get_net_worth() -> float:
	if engine == null:
		return 0.0
	return engine.get_net_worth()


func distance_between_km(key_a: String, key_b: String) -> float:
	var a: Dictionary = get_town(key_a)
	var b: Dictionary = get_town(key_b)
	if a.is_empty() or b.is_empty():
		return 100.0
	return TravelEngine.haversine_km(
		float(a.get("lon", 0)), float(a.get("lat", 0)),
		float(b.get("lon", 0)), float(b.get("lat", 0))
	)


func get_current_weather_id() -> String:
	if engine == null:
		return ""
	var town: Dictionary = get_current_town()
	if town.is_empty():
		return ""
	var lore: Dictionary = town.get("lore", {})
	var weather: Dictionary = WeatherEngine.get_town_weather(
		scenario_pack, engine.get_state(), str(lore.get("climateZone", "jiangnan"))
	)
	return str(weather.get("id", ""))


func get_current_weather_name() -> String:
	if engine == null:
		return ""
	var town: Dictionary = get_current_town()
	if town.is_empty():
		return ""
	var lore: Dictionary = town.get("lore", {})
	var weather: Dictionary = WeatherEngine.get_town_weather(
		scenario_pack, engine.get_state(), str(lore.get("climateZone", "jiangnan"))
	)
	return str(weather.get("nameZh", ""))


func format_calendar_date() -> String:
	return "%d年%d月%d日" % [current_year, current_month, current_day]


func get_season_name_idx(season_idx: int) -> String:
	var idx: int = clampi(season_idx, 0, SEASON_NAMES.size() - 1)
	return SEASON_NAMES[idx]


func buy_one(item_id: String, qty: int = 1) -> Dictionary:
	if engine == null:
		return {}
	if traveling:
		return _local_fail("TRAVEL_IN_PROGRESS")
	var result: Dictionary = engine.dispatch({"type": "BUY_CARGO", "commodityId": item_id, "qty": qty})
	if not bool(result.get("ok", false)):
		_emit_feedback(str(result.get("error", "")), false)
		return result
	var season_diff: bool = _sync_from_state()
	var trade: Dictionary = _find_event(result.get("events", []), "TRADE_EXECUTED")
	var total: int = int(float(trade.get("total", 0)))
	var town_name: String = str(get_current_town().get("name", ""))
	_append_ledger("%d月%d日 · %s进货 %d 件（-¥%d）" % [current_month, current_day, town_name, int(qty), total])
	_emit_after_sync(season_diff)
	_emit_feedback("", true)
	return result


func sell_one(item_id: String, qty: int = 1) -> Dictionary:
	if engine == null:
		return {}
	if traveling:
		return _local_fail("TRAVEL_IN_PROGRESS")
	var result: Dictionary = engine.dispatch({"type": "SELL_CARGO", "commodityId": item_id, "qty": qty})
	if not bool(result.get("ok", false)):
		_emit_feedback(str(result.get("error", "")), false)
		return result
	var season_diff: bool = _sync_from_state()
	var trade: Dictionary = _find_event(result.get("events", []), "TRADE_EXECUTED")
	var total: int = int(float(trade.get("total", 0)))
	var town_name: String = str(get_current_town().get("name", ""))
	_append_ledger("%d月%d日 · %s出货 %d 件（+¥%d）" % [current_month, current_day, town_name, int(qty), total])
	_emit_after_sync(season_diff)
	_emit_feedback("", true)
	return result


func upgrade_vehicle(vehicle_id: String) -> Dictionary:
	if engine == null:
		return {}
	if traveling:
		return _local_fail("TRAVEL_IN_PROGRESS")
	var result: Dictionary = engine.dispatch({"type": "UPGRADE_VEHICLE", "vehicleId": vehicle_id})
	if not bool(result.get("ok", false)):
		_emit_feedback(str(result.get("error", "")), false)
		return result
	var season_diff: bool = _sync_from_state()
	_emit_after_sync(season_diff)
	_emit_feedback("", true)
	return result


func refresh_from_engine(force_season: bool = false) -> void:
	if engine == null:
		return
	var season_diff: bool = _sync_from_state()
	_emit_after_sync(season_diff, force_season)


func advance_days(days: int = 1) -> Dictionary:
	if engine == null:
		return {}
	if traveling:
		return _local_fail("TRAVEL_IN_PROGRESS")
	var result: Dictionary = engine.dispatch({"type": "WAIT_DAYS", "days": days})
	if not bool(result.get("ok", false)):
		_emit_feedback(str(result.get("error", "")), false)
		return result
	var season_diff: bool = _sync_from_state()
	_emit_after_sync(season_diff)
	_emit_feedback("", true)
	return result


func get_scenario_pack() -> Dictionary:
	_load_offline_pack()
	return scenario_pack


func buy_housing_option(option_id: String, town_key: String, use_mortgage: bool = true) -> Dictionary:
	if engine == null:
		return {}
	if traveling:
		return _local_fail("TRAVEL_IN_PROGRESS")
	var result: Dictionary = engine.dispatch({
		"type": "BUY_HOUSING",
		"optionId": option_id,
		"townId": get_town_id(town_key),
		"useMortgage": use_mortgage,
	})
	if not bool(result.get("ok", false)):
		_emit_feedback(str(result.get("error", "")), false)
		return result
	var season_diff: bool = _sync_from_state()
	_emit_after_sync(season_diff)
	_emit_feedback("", true)
	return result


func preview_travel_to(target_key: String, strategy: String = "highway") -> Dictionary:
	if engine == null:
		return {}
	var tid: int = get_town_id(target_key)
	if tid == 0:
		return {}
	var preview_raw: Variant = engine.get_travel_preview(tid, strategy)
	if preview_raw is Dictionary:
		return preview_raw
	return {}


func start_travel(target_key: String, _days_spent: int = 0, strategy: String = "highway") -> Dictionary:
	if engine == null:
		return {}
	if traveling:
		return _local_fail("TRAVEL_IN_PROGRESS")
	var tid: int = get_town_id(target_key)
	if tid == 0:
		return _local_fail("UNKNOWN_TARGET")
	var from_key: String = current_town_key
	var result: Dictionary = engine.dispatch({"type": "TRAVEL_TO", "targetTownId": tid, "strategy": strategy})
	if not bool(result.get("ok", false)):
		_emit_feedback(str(result.get("error", "")), false)
		return result
	var days: int = 1
	var trip: Dictionary = _find_event(result.get("events", []), "TRIP_COMPLETED")
	if not trip.is_empty():
		days = int(float(trip.get("daysSpent", 1)))
	traveling = true
	travel_from_key = from_key
	travel_target_key = target_key
	travel_days = maxi(1, days)
	var season_diff: bool = _sync_from_state()
	var target_name: String = str(get_town(target_key).get("name", target_key))
	_append_ledger("%d月%d日 · 抵达%s，行程 %d 日。" % [current_month, current_day, target_name, travel_days])
	_emit_after_sync(season_diff)
	_emit_feedback("", true)
	request_travel_visual.emit(from_key, target_key, travel_days)
	return result


## Called by the 3D desk when the route animation finishes.
## Travel state was already committed atomically in start_travel(); this only
## clears the visual travel lock so HUD/selection stay consistent.
func complete_travel_to(target_key: String, _days_spent: int = 0) -> void:
	if not traveling:
		state_updated.emit()
		return
	if target_key != "" and target_key != travel_target_key:
		return
	traveling = false
	travel_from_key = ""
	travel_target_key = ""
	travel_days = 0
	_emit_feedback("", true)
	state_updated.emit()


func is_traveling() -> bool:
	return traveling


func get_travel_state() -> Dictionary:
	return {
		"traveling": traveling,
		"from_key": travel_from_key,
		"target_key": travel_target_key,
		"days": travel_days,
	}


func _find_event(events: Array, type_name: String) -> Dictionary:
	for raw in events:
		var event: Dictionary = raw
		if str(event.get("type", "")) == type_name:
			return event
	return {}


func _find_npc_by_id(npc_id: String) -> Dictionary:
	for raw in scenario_pack.get("npcs", []):
		var npc: Dictionary = raw
		if str(npc.get("id", "")) == npc_id:
			return npc
	return {}


func _find_speaker_name(speaker_id: String) -> String:
	var npc: Dictionary = _find_npc_by_id(speaker_id)
	if not npc.is_empty():
		return str(npc.get("nameZh", ""))
	for raw in scenario_pack.get("cameos", []):
		var cameo: Dictionary = raw
		if str(cameo.get("id", "")) == speaker_id:
			return str(cameo.get("nameZh", ""))
	return ""


func get_town_npc_id(town_key: String) -> String:
	var town: Dictionary = get_town(town_key)
	return str(town.get("npc_id", ""))


func get_pending_event() -> Variant:
	if engine == null:
		return null
	return engine.get_state().get("pendingEvent")


func get_town_stage_context(town_key: String) -> Dictionary:
	if engine == null:
		return {}
	var key: String = town_key if town_lookup.has(town_key) else current_town_key
	var town: Dictionary = get_town(key)
	var lore: Dictionary = town.get("lore", {})
	var state: Dictionary = engine.get_state()
	var is_current: bool = key == current_town_key and not traveling
	var event_ctx: Variant = null
	var pending: Variant = state.get("pendingEvent")
	if is_current and pending is Dictionary:
		event_ctx = (pending as Dictionary).duplicate(true)

	var town_npc_id: String = str(town.get("npc_id", ""))
	var npc_id: String = ""
	var speaker_id: String = ""
	var speaker_name: String = ""
	var speaker_role: String = ""
	var display_text: String = str(town.get("lore_blurb", ""))
	if event_ctx is Dictionary:
		var ev: Dictionary = event_ctx
		display_text = str(ev.get("bodyZh", ""))
		if typeof(ev.get("npcId")) == TYPE_STRING and str(ev.get("npcId")) != "":
			npc_id = str(ev.get("npcId"))
		elif typeof(ev.get("speakerId")) == TYPE_STRING and str(ev.get("speakerId")) != "":
			if not _find_npc_by_id(str(ev.get("speakerId"))).is_empty():
				npc_id = str(ev.get("speakerId"))
		speaker_id = str(ev.get("speakerId", ""))
		var ev_npc: Dictionary = _find_npc_by_id(npc_id) if npc_id != "" else {}
		if not ev_npc.is_empty():
			speaker_name = str(ev_npc.get("nameZh", ""))
			speaker_role = str(ev_npc.get("archetypeLabelZh", ""))
		elif speaker_id != "" and _find_speaker_name(speaker_id) != "":
			speaker_name = _find_speaker_name(speaker_id)
			speaker_role = str(town.get("belt_name", ""))
		else:
			speaker_name = str(ev.get("titleZh", ""))
			speaker_role = str(town.get("belt_name", ""))
	else:
		npc_id = town_npc_id
		var town_npc: Dictionary = _find_npc_by_id(npc_id) if npc_id != "" else {}
		if not town_npc.is_empty():
			speaker_name = str(town_npc.get("nameZh", ""))
			speaker_role = str(town_npc.get("archetypeLabelZh", ""))
			speaker_id = npc_id
		else:
			speaker_name = str(town.get("name", ""))
			speaker_role = str(town.get("belt_name", ""))

	var npc_def: Dictionary = _find_npc_by_id(npc_id) if npc_id != "" else {}
	var has_event: bool = event_ctx is Dictionary
	return {
		"town_key": key,
		"town_id": int(town.get("townId", 0)),
		"town_name": str(town.get("name", "")),
		"town_belt_name": str(town.get("belt_name", "")),
		"town_lore": lore,
		"lore_blurb": str(town.get("lore_blurb", "")),
		"specialty_name": str(town.get("specialty_name", "")),
		"npc_id": npc_id,
		"town_npc_id": town_npc_id,
		"npc_name": str(npc_def.get("nameZh", "")),
		"npc_role": str(npc_def.get("archetypeLabelZh", "")),
		"npc_def": npc_def,
		"speaker_id": speaker_id,
		"speaker_name": speaker_name,
		"speaker_role": speaker_role,
		"event": event_ctx,
		"has_event": has_event,
		"is_current_town": is_current,
		"visited": is_town_visited(key),
		"calendar_text": format_calendar_date(),
		"display_text": display_text,
	}


func resolve_pending_event(choice_index: int) -> Dictionary:
	if engine == null:
		return {}
	if traveling:
		return _local_fail("TRAVEL_IN_PROGRESS")
	var result: Dictionary = engine.dispatch({"type": "RESOLVE_EVENT", "choiceIndex": choice_index})
	if not bool(result.get("ok", false)):
		_emit_feedback(str(result.get("error", "")), false)
		return result
	var season_diff: bool = _sync_from_state()
	var resolved: Dictionary = _find_event(result.get("events", []), "EVENT_RESOLVED")
	var outcome: String = str(resolved.get("outcomeTextZh", ""))
	if outcome != "":
		_append_ledger(outcome)
	_emit_after_sync(season_diff)
	_emit_feedback("", true)
	return result


func export_save_text() -> String:
	if engine == null:
		return ""
	return StorageEngine.serialize_state(engine.get_state())


func import_save_text(raw_text: String) -> Dictionary:
	_load_offline_pack()
	var result: Dictionary = StorageEngine.load_or_sanitize_state(scenario_pack, raw_text)
	var loaded_state: Dictionary = result.get("state", {})
	engine = GameEngine.new(scenario_pack, loaded_state)
	traveling = false
	travel_from_key = ""
	travel_target_key = ""
	travel_days = 0
	_sync_from_state()
	_emit_after_sync(false, true)
	_emit_feedback("", true)
	return result


func save_game(path: String = SAVE_FILE_PATH) -> Dictionary:
	var text_str: String = export_save_text()
	if text_str == "":
		return {"ok": false, "status": "io_error", "path": path}
	var file: FileAccess = FileAccess.open(path, FileAccess.WRITE)
	if file == null:
		return {"ok": false, "status": "io_error", "path": path}
	file.store_string(text_str)
	file.close()
	return {"ok": true, "status": "ok", "path": path}


func load_game(path: String = SAVE_FILE_PATH) -> Dictionary:
	if not FileAccess.file_exists(path):
		return import_save_text("")
	var raw_text: String = FileAccess.get_file_as_string(path)
	return import_save_text(raw_text)
