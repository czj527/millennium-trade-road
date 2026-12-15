extends Node
## Headless automated test suite for Godot 4 core modules, geo DB, privacy invariants,
## SAVE_VERSION=4, 20-seed bot, SLICE-2000 integration and scenes.
## Run via: Godot_v4.7.2-stable_win64_console.exe --headless --path godot res://tests/test_runner.tscn

var _passed: int = 0
var _failed: int = 0
var _seed_pack_cache: Dictionary = {}
var _slice_pack_cache: Dictionary = {}


func _ready() -> void:
	print("=== Millennium Dream Godot 4 Headless Tests ===")
	_test_deterministic_rng()
	_test_state_machine()
	_test_era_palette_interpolation()
	_test_geo_index_real_china_data()
	_test_seed_pack_loading()
	_test_core_calendar_and_weather()
	_test_core_pricing_and_privacy()
	_test_core_travel()
	_test_core_dsl_effects()
	_test_core_npc_and_life()
	_test_core_storage()
	_test_core_events()
	_test_core_bot()
	_test_slice_scenario_content()
	_test_slice_engine_walkthrough()
	_test_slice_new_year_messages()
	_test_slice_life_tracks_optional()
	_test_session_slice_integration()
	_test_session_travel_and_events()
	_test_session_save_load_and_era()
	_test_session_season_weather_sync()
	_test_town_stage_context_and_choices()
	_test_grand_map_hud_and_feedback()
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


func _seed_pack() -> Dictionary:
	if _seed_pack_cache.is_empty():
		_seed_pack_cache = ScenarioPackLoader.from_file("res://data/scenarios/_seed_minimal.json")
	return _seed_pack_cache


func _slice_pack() -> Dictionary:
	if _slice_pack_cache.is_empty():
		_slice_pack_cache = ScenarioPackLoader.from_file("res://data/scenarios/cn_2000.json")
	return _slice_pack_cache


func _has_num(arr: Array, value: Variant) -> bool:
	for item in arr:
		if CoreUtil.num_equals(item, value):
			return true
	return false


func _count_events(events: Array, type_name: String) -> int:
	var count: int = 0
	for raw in events:
		if str((raw as Dictionary).get("type", "")) == type_name:
			count += 1
	return count


func _first_event(events: Array, type_name: String) -> Dictionary:
	for raw in events:
		var event: Dictionary = raw
		if str(event.get("type", "")) == type_name:
			return event
	return {}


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

	_assert(DeterministicRng.derive_rng_state(42) == 2837194290, "derive_rng_state matches TS Mulberry32 seed hash")
	var state: Dictionary = {"rngState": DeterministicRng.derive_rng_state(42)}
	var expected: Array = [0.16324947751127183, 0.1646566695999354, 0.6417670059017837, 0.12645884626545012, 0.7400559533853084]
	var seq_ok: bool = true
	for i in range(expected.size()):
		if absf(DeterministicRng.next_float_state(state) - float(expected[i])) > 1e-12:
			seq_ok = false
	_assert(seq_ok, "next_float_state matches TS sequence")
	_assert(int(state["rngState"]) == 3405088763, "next_float_state rngState parity after 5 draws")
	var carrier: Dictionary = {"rngState": 1}
	_assert(DeterministicRng.next_int_state(carrier, 5, 5) == 5, "next_int_state fixed range")
	var fallback: Variant = DeterministicRng.pick_weighted_state(carrier, [
		{"item": "a", "weight": 0},
		{"item": "b", "weight": 0},
	])
	_assert(str(fallback) == "a", "pick_weighted_state all non-positive falls back to first item")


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


func _test_seed_pack_loading() -> void:
	var pack: Dictionary = _seed_pack()
	_assert(str(pack.get("id", "")) == "_seed-minimal", "Seed scenario JSON loads verbatim (_seed-minimal)")
	_assert((pack.get("townsGeo", []) as Array).size() == 6, "Seed pack has 6 towns")
	_assert((pack.get("commodities", []) as Array).size() == 3, "Seed pack has 3 commodities")
	_assert(str((pack.get("townsLore", []) as Array)[0].get("localSpecialtyNameZh", "")) == "云溪蜜桃", "Seed Chinese text preserved verbatim")


func _test_core_calendar_and_weather() -> void:
	var pack: Dictionary = _seed_pack()
	var expected_seasons: Dictionary = {
		1: "winter", 2: "winter", 3: "spring", 4: "spring", 5: "spring", 6: "summer",
		7: "summer", 8: "summer", 9: "autumn", 10: "autumn", 11: "autumn", 12: "winter",
	}
	var seasons_ok: bool = true
	for month in range(1, 13):
		if CalendarEngine.get_season_for_month(month) != str(expected_seasons[month]):
			seasons_ok = false
	_assert(seasons_ok, "Month-to-season mapping matches frozen calendar")
	var timeline: Dictionary = pack["eraTimeline"]
	_assert(str(CalendarEngine.find_act_for_year(timeline, 2000).get("id", "")) == "act_1", "findActForYear matches act window")
	_assert(str(CalendarEngine.find_act_for_year(timeline, 1999).get("id", "")) == "act_1", "findActForYear falls back to first act")
	_assert(str(CalendarEngine.find_act_for_year(timeline, 2006).get("id", "")) == "act_1", "findActForYear falls back to last act")

	var engine_roll: GameEngine = GameEngine.new(pack, {"seed": 1})
	var roll_result: Dictionary = engine_roll.dispatch({"type": "WAIT_DAYS", "days": 30})
	var roll_state: Dictionary = engine_roll.get_state()
	_assert(bool(roll_result.get("ok", false)), "WAIT_DAYS 30 succeeds")
	_assert(int(roll_state["calendar"]["month"]) == 2 and int(roll_state["calendar"]["day"]) == 1, "30 days rolls into month 2 day 1")
	_assert(str(roll_state["calendar"]["season"]) == "winter", "Month 2 stays winter")
	_assert(absf(float(roll_state["cash"]) - 595.0) < 0.001, "Monthly upkeep 5 deducted via MONTH_ROLLED")
	_assert((roll_state["townStocks"] as Dictionary).is_empty() and (roll_state["routeHeat"] as Dictionary).is_empty(), "Month roll clears stocks and route heat")
	var rolled_events: Array = roll_result["events"]
	_assert(_count_events(rolled_events, "MONTH_ROLLED") == 1, "One MONTH_ROLLED event emitted")
	var month_event: Dictionary = _first_event(rolled_events, "MONTH_ROLLED")
	_assert(absf(float(month_event.get("upkeepPaid", -1)) - 5.0) < 0.001, "MONTH_ROLLED reports upkeepPaid 5")

	var engine_weather: GameEngine = GameEngine.new(pack, {"seed": 2})
	var weather_result: Dictionary = engine_weather.dispatch({"type": "WAIT_DAYS", "days": 60})
	var weather_state: Dictionary = engine_weather.get_state()
	_assert(int(weather_state["calendar"]["month"]) == 3 and str(weather_state["calendar"]["season"]) == "spring", "60 days rolls into spring month 3")
	_assert(_count_events(weather_result["events"], "SEASON_CHANGED") == 1, "Season change emits SEASON_CHANGED once")
	_assert(_count_events(weather_result["events"], "WEATHER_UPDATED") == 1, "Season change emits WEATHER_UPDATED once")
	_assert((weather_state["activeWeatherByZone"] as Dictionary).size() == 6, "All 6 climate zones have weather after roll")
	var weather_ids: Array = []
	for weather_raw in (pack["weather"] as Dictionary)["weathers"]:
		weather_ids.append(str((weather_raw as Dictionary)["id"]))
	var weather_valid: bool = true
	for key in (weather_state["activeWeatherByZone"] as Dictionary).keys():
		if not weather_ids.has(str((weather_state["activeWeatherByZone"] as Dictionary)[key])):
			weather_valid = false
	_assert(weather_valid, "Active weather ids stay within scenario weather table")

	var fallback_pack: Dictionary = pack.duplicate(true)
	for row in fallback_pack["weather"]["climateSeasonMatrix"]:
		(row as Dictionary)["weights"] = {}
	var fallback_state: Dictionary = StorageEngine.create_initial_state(fallback_pack, {"seed": 6})
	var fallback_ok: bool = true
	for key in (fallback_state["activeWeatherByZone"] as Dictionary).keys():
		if str((fallback_state["activeWeatherByZone"] as Dictionary)[key]) != str(fallback_pack["weather"]["defaultWeatherId"]):
			fallback_ok = false
	_assert(fallback_ok, "Empty weather weights fall back to defaultWeatherId")

	# New-year greetings: once per year per sender.
	var engine_ny: GameEngine = GameEngine.new(pack, {"seed": 3})
	engine_ny.dispatch({"type": "WAIT_DAYS", "days": 30})
	var count_ny: int = _count_phone_template(engine_ny.get_state(), "msg_new_year_hello")
	_assert(int(engine_ny.get_state()["lastNewYearGreetingYear"]) == 2000 and count_ny == 1, "New year message delivered once in 2000")
	engine_ny.dispatch({"type": "WAIT_DAYS", "days": 30})
	_assert(_count_phone_template(engine_ny.get_state(), "msg_new_year_hello") == 1, "New year message not repeated within same year")
	engine_ny.dispatch({"type": "WAIT_DAYS", "days": 330})
	_assert(int(engine_ny.get_state()["lastNewYearGreetingYear"]) == 2001 and _count_phone_template(engine_ny.get_state(), "msg_new_year_hello") == 2, "New year message delivered again in 2001")
	engine_ny.dispatch({"type": "WAIT_DAYS", "days": 360})
	_assert(int(engine_ny.get_state()["lastNewYearGreetingYear"]) == 2002 and _count_phone_template(engine_ny.get_state(), "msg_new_year_hello") == 3, "New year message delivered again in 2002")

	# Timeline ending closes once and rejects advancing commands.
	var engine_end: GameEngine = GameEngine.new(pack, {"seed": 4})
	engine_end.dispatch({"type": "WAIT_DAYS", "days": 2159})
	var before_end: Dictionary = engine_end.get_state()
	_assert(not bool(before_end["completed"]), "Not completed at 2005-12-30")
	_assert(int(before_end["calendar"]["year"]) == 2005 and int(before_end["calendar"]["month"]) == 12 and int(before_end["calendar"]["day"]) == 30, "2159 days reaches 2005-12-30")
	_assert((before_end["actSummaries"] as Array).is_empty(), "No summary before final day close")
	var end_result: Dictionary = engine_end.dispatch({"type": "WAIT_DAYS", "days": 1})
	var end_state: Dictionary = engine_end.get_state()
	_assert(bool(end_state["completed"]), "Advancing from final day completes the timeline")
	_assert((end_state["actSummaries"] as Array).size() == 1, "Final act summary generated once")
	_assert(str((end_state["actSummaries"] as Array)[0].get("actId", "")) == "act_1", "Final summary actId act_1")
	_assert(_count_events(end_result["events"], "ACT_COMPLETED") == 1 and _count_events(end_result["events"], "GAME_COMPLETED") == 1, "Ending emits ACT_COMPLETED and GAME_COMPLETED")
	_assert(str(engine_end.dispatch({"type": "WAIT_DAYS", "days": 1}).get("error", "")) == "GAME_COMPLETED", "WAIT_DAYS rejected after completion")
	_assert(str(engine_end.dispatch({"type": "BUY_CARGO", "commodityId": "seed_fruit", "qty": 1}).get("error", "")) == "GAME_COMPLETED", "BUY_CARGO rejected after completion")
	_assert(str(engine_end.dispatch({"type": "SELL_CARGO", "commodityId": "seed_fruit", "qty": 1}).get("error", "")) == "GAME_COMPLETED", "SELL_CARGO rejected after completion")
	_assert(str(engine_end.dispatch({"type": "TRAVEL_TO", "targetTownId": 1002, "strategy": "highway"}).get("error", "")) == "GAME_COMPLETED", "TRAVEL_TO rejected after completion")

	# Finalize does not roll month, charge upkeep, change season or re-send greetings.
	var final_state: Dictionary = StorageEngine.create_initial_state(pack, {"seed": 51})
	final_state["calendar"]["year"] = 2005
	final_state["calendar"]["month"] = 12
	final_state["calendar"]["day"] = 30
	final_state["calendar"]["season"] = "winter"
	final_state["calendar"]["currentActId"] = "act_1"
	final_state["calendar"]["phoneDevice"] = "pager_bw"
	final_state["calendar"]["totalDaysElapsed"] = 2159
	final_state["lastNewYearGreetingYear"] = 2005
	final_state["cash"] = 777
	final_state["actStartCash"] = 500
	var final_events: Array = CalendarEngine.advance_days(pack, final_state, 1)
	_assert(bool(final_state["completed"]), "Finalize marks completed")
	_assert(int(final_state["calendar"]["totalDaysElapsed"]) == 2159, "Finalize does not increment totalDaysElapsed")
	_assert(_count_events(final_events, "MONTH_ROLLED") == 0 and _count_events(final_events, "SEASON_CHANGED") == 0 and _count_events(final_events, "WEATHER_UPDATED") == 0 and _count_events(final_events, "PHONE_MSG_RECEIVED") == 0, "Finalize does not roll month, change season/weather or send greetings")
	_assert(_count_events(final_events, "DAYS_ADVANCED") == 0, "Finalize emits no DAYS_ADVANCED")
	_assert(absf(float(final_state["cash"]) - 777.0) < 0.001 and absf(float((final_state["actSummaries"] as Array)[0]["endCash"]) - 777.0) < 0.001, "Finalize summary uses current cash without charging upkeep")
	_assert((final_state["actSummaries"] as Array).size() == 1, "Finalize summary only once")
	var repeat_events: Array = CalendarEngine.advance_days(pack, final_state, 5)
	_assert(repeat_events.is_empty() and (final_state["actSummaries"] as Array).size() == 1, "Completed state ignores further advancement")
	_assert(CalendarEngine.is_past_act_end({"year": 2005, "month": 7, "day": 1}, {"endYear": 2005}, 30, 6), "isPastActEnd respects endMonth")
	_assert(not CalendarEngine.is_past_act_end({"year": 2005, "month": 6, "day": 30}, {"endYear": 2005}, 30, 6), "isPastActEnd boundary day 30 false")
	_assert(CalendarEngine.is_past_act_end({"year": 2005, "month": 6, "day": 31}, {"endYear": 2005}, 30, 6), "isPastActEnd day 31 true")


func _count_phone_template(state: Dictionary, template_id: String) -> int:
	var count: int = 0
	for raw in state.get("phoneInbox", []):
		if str((raw as Dictionary).get("templateId", "")) == template_id:
			count += 1
	return count


func _test_core_pricing_and_privacy() -> void:
	var pack: Dictionary = _seed_pack()
	var state: Dictionary = StorageEngine.create_initial_state(pack, {"seed": 7})
	var checked: int = 0
	var invariant_ok: bool = true
	for town_raw in pack["townsGeo"]:
		var town: Dictionary = town_raw
		var lore_raw: Variant = MarketEngine.get_town_lore(pack, town["id"])
		if not (lore_raw is Dictionary):
			continue
		for commodity_raw in pack["commodities"]:
			var commodity: Dictionary = commodity_raw
			if not MarketEngine.is_commodity_on_shelf(commodity, state["calendar"]["year"]):
				continue
			var economics: Dictionary = MarketEngine.compute_commodity_economics(pack, state, town, lore_raw, commodity)
			if not (int(economics["sellPrice"]) < int(economics["buyPrice"]) and int(economics["buyPrice"]) >= 2 and int(economics["sellPrice"]) >= 1):
				invariant_ok = false
			checked += 1
	_assert(invariant_ok and checked == 18, "All 18 seed town x commodity quotes satisfy zero same-town arbitrage")
	var hot_state: Dictionary = StorageEngine.create_initial_state(pack, {"seed": 8})
	hot_state["routeHeat"]["1001:seed_fruit"] = 1.0
	var hot_economics: Dictionary = MarketEngine.compute_commodity_economics(
		pack, hot_state, MarketEngine.get_town_geo(pack, 1001), MarketEngine.get_town_lore(pack, 1001),
		MarketEngine.get_commodity(pack, "seed_fruit")
	)
	_assert(int(hot_economics["sellPrice"]) < int(hot_economics["buyPrice"]), "Max heat involution still preserves sell < buy")
	var tea: Dictionary = MarketEngine.get_commodity(pack, "seed_tea")
	var tea_lifecycle: Dictionary = tea["lifecycle"]
	_assert(absf(MarketEngine.get_lifecycle_mult(tea_lifecycle, 1999) - 0.0) < 0.0001, "Lifecycle 1999 = 0")
	_assert(absf(MarketEngine.get_lifecycle_mult(tea_lifecycle, 2000) - 0.9) < 0.0001, "Lifecycle 2000 = 0.9")
	_assert(absf(MarketEngine.get_lifecycle_mult(tea_lifecycle, 2001) - 1.12) < 0.0001, "Lifecycle 2001 = 1.12")
	_assert(absf(MarketEngine.get_lifecycle_mult(tea_lifecycle, 2004) - 1.0) < 0.0001, "Lifecycle 2004 = 1.0")
	_assert(absf(MarketEngine.get_lifecycle_mult(tea_lifecycle, 2005) - 0.85) < 0.0001, "Lifecycle 2005 = 0.85")
	_assert(absf(MarketEngine.get_lifecycle_mult(tea_lifecycle, 2020) - 0.4) < 0.0001, "Lifecycle 2020 = floor 0.4")
	_assert(not MarketEngine.is_commodity_on_shelf(tea, 1999) and MarketEngine.is_commodity_on_shelf(tea, 2000), "Commodity shelf respects introYear")

	var engine: GameEngine = GameEngine.new(pack, {"seed": 9})
	_assert(engine.get_town_visibility(1001) == "visited", "Start town is visited")
	_assert(engine.get_town_visibility(1002) == "rumored", "Nearby town is rumored")
	_assert(engine.get_town_visibility(1006) == "fog", "Far town is fog")
	_assert(engine.get_town_market_quote(1002) == null and engine.get_town_market_quote(1006) == null, "Unvisited towns have no market quote")
	_assert(engine.get_town_coarse_intel(1001) == null, "Visited town returns no coarse intel")
	var fog_intel: Dictionary = engine.get_town_coarse_intel(1006)
	var rumored_intel: Dictionary = engine.get_town_coarse_intel(1002)
	_assert(fog_intel.get("visibility", "") == "fog" and not fog_intel.has("weatherId") and not fog_intel.has("specialtyHintBand"), "Fog intel hides weather and specialty hint")
	_assert(rumored_intel.get("visibility", "") == "rumored" and rumored_intel.has("weatherId") and rumored_intel.has("specialtyHintBand"), "Rumored intel provides coarse weather and price band")
	var price_like_ok: bool = true
	for intel in [fog_intel, rumored_intel]:
		for key in (intel as Dictionary).keys():
			var lower: String = str(key).to_lower()
			if lower.find("price") >= 0 or lower.find("stock") >= 0 or lower.find("buy") >= 0 or lower.find("sell") >= 0 or lower.find("quote") >= 0 or lower.find("cost") >= 0:
				price_like_ok = false
	_assert(price_like_ok, "Coarse intel contains no price/stock/quote keys")
	var visited_quote: Variant = engine.get_town_market_quote(1001)
	_assert(visited_quote != null and (visited_quote as Dictionary).get("visibility", "") == "visited" and ((visited_quote as Dictionary).get("quotes", []) as Array).size() > 0, "Visited town exposes market quotes")

	engine.get_state()["npcContacts"]["npc_mentor"]["trustScore"] = 80
	var contacts: Array = engine.get_public_npc_contacts()
	_assert(contacts.size() == 1, "Public contact list has 1 seeded NPC")
	_assert(JSON.stringify(contacts).find("trustScore") < 0, "Public contacts JSON never contains trustScore")
	_assert(str((contacts[0] as Dictionary).get("trustTier", "")) == "sworn", "Public contact shows tier only")
	var thresholds: Dictionary = pack["economy"]["trustThresholds"]
	_assert(NpcContacts.compute_trust_tier(0, thresholds) == "stranger", "Trust tier stranger boundary")
	_assert(NpcContacts.compute_trust_tier(float(thresholds["acquaintance"]) - 1, thresholds) == "stranger", "Trust tier just below acquaintance")
	_assert(NpcContacts.compute_trust_tier(float(thresholds["acquaintance"]), thresholds) == "acquaintance", "Trust tier acquaintance boundary")
	_assert(NpcContacts.compute_trust_tier(float(thresholds["trusted"]), thresholds) == "trusted", "Trust tier trusted boundary")
	_assert(NpcContacts.compute_trust_tier(float(thresholds["sworn"]), thresholds) == "sworn", "Trust tier sworn boundary")


func _test_core_travel() -> void:
	var pack: Dictionary = _seed_pack()
	var distance: float = TravelEngine.haversine_km(120.0, 30.0, 120.35, 30.12)
	_assert(distance > 35.0 and distance < 38.0, "haversine_km realistic (%.1f)" % distance)
	var engine: GameEngine = GameEngine.new(pack, {"seed": 10})
	var preview_raw: Variant = engine.get_travel_preview(1002, "highway")
	_assert(preview_raw is Dictionary, "Travel preview available for in-range town")
	if preview_raw is Dictionary:
		var preview: Dictionary = preview_raw
		_assert(int(preview["fromTownId"]) == 1001 and int(preview["toTownId"]) == 1002, "Preview from/to ids correct")
		_assert(absf(float(preview["distanceKm"]) - distance) < 0.01, "Preview distance matches haversine")
		_assert(int(preview["estimatedDays"]) == int(pack["economy"]["minTripDays"]), "Preview clamps to minTripDays")
		var expected_fare: int = CoreUtil.js_round(3.0 + distance * 0.35)
		_assert(int(preview["fareCost"]) == expected_fare, "Preview fare matches vehicle+strategy formula")
		_assert(bool(preview["inRange"]) and bool(preview["canAfford"]), "Preview inRange and canAfford")
		_assert(str(preview["weatherId"]) == str(engine.get_state()["activeWeatherByZone"]["jiangnan"]), "Preview weather matches origin climate zone")
	_assert(engine.get_travel_preview(1001, "highway") == null, "Same-town preview returns null")
	var far_raw: Variant = engine.get_travel_preview(1006, "highway")
	_assert(far_raw is Dictionary and not bool((far_raw as Dictionary)["inRange"]), "Far town preview is out of range")

	var engine_travel: GameEngine = GameEngine.new(pack, {"seed": 11})
	var start_cash: float = float(engine_travel.get_state()["cash"])
	var preview2: Dictionary = engine_travel.get_travel_preview(1002, "highway")
	var travel_result: Dictionary = engine_travel.dispatch({"type": "TRAVEL_TO", "targetTownId": 1002, "strategy": "highway"})
	var travel_state: Dictionary = engine_travel.get_state()
	_assert(bool(travel_result.get("ok", false)), "TRAVEL_TO succeeds")
	_assert(int(travel_state["currentTownId"]) == 1002, "TRAVEL_TO updates currentTownId")
	_assert(_has_num(travel_state["visitedTownIds"], 1002) and _has_num(travel_state["revealedTownIds"], 1002), "TRAVEL_TO marks visited and revealed")
	_assert(int(travel_state["calendar"]["day"]) == 1 + int(preview2["estimatedDays"]), "TRAVEL_TO advances calendar by estimatedDays")
	_assert(absf(float(travel_state["cash"]) - (start_cash - float(preview2["fareCost"]))) < 0.001, "TRAVEL_TO deducts fare")
	_assert(int(travel_state["stats"]["totalTrips"]) == 1, "TRAVEL_TO accumulates totalTrips")
	_assert(_count_events(travel_result["events"], "TRIP_COMPLETED") == 1, "TRAVEL_TO emits TRIP_COMPLETED")
	_assert(not bool((travel_state["activeTripBuffs"] as Dictionary)["bypassWeather"]) and absf(float((travel_state["activeTripBuffs"] as Dictionary)["cargoProtectionPct"])) < 0.001, "TRAVEL_TO resets trip buffs")
	var engine_reject: GameEngine = GameEngine.new(pack, {"seed": 12})
	_assert(str(engine_reject.dispatch({"type": "TRAVEL_TO", "targetTownId": 1001, "strategy": "highway"}).get("error", "")) == "SAME_TOWN", "TRAVEL_TO same town rejected")
	_assert(str(engine_reject.dispatch({"type": "TRAVEL_TO", "targetTownId": 1006, "strategy": "highway"}).get("error", "")) == "OUT_OF_RANGE", "TRAVEL_TO out of range rejected")


func _test_core_dsl_effects() -> void:
	var pack: Dictionary = _seed_pack()
	var state: Dictionary = StorageEngine.create_initial_state(pack, {"seed": 13})
	_assert(DslRunner.evaluate_condition(pack, state, {}), "Empty condition true")
	_assert(DslRunner.evaluate_condition(pack, state, {"yearMin": 2000, "yearMax": 2000}), "yearMin/yearMax inclusive")
	_assert(not DslRunner.evaluate_condition(pack, state, {"yearMin": 2001}), "yearMin excludes earlier year")
	_assert(DslRunner.evaluate_condition(pack, state, {"months": [1], "seasons": ["winter"], "townTiers": [2], "belts": ["belt_alpha"], "eraTags": ["orchard"]}), "Combined condition fields AND match")
	_assert(not DslRunner.evaluate_condition(pack, state, {"weatherIds": ["storm"]}), "weatherIds mismatch false")
	state["activeWeatherByZone"]["jiangnan"] = "storm"
	_assert(DslRunner.evaluate_condition(pack, state, {"weatherIds": ["storm"]}), "weatherIds matches active zone weather")
	_assert(not DslRunner.evaluate_condition(pack, state, {"minVehicleRank": 2}), "minVehicleRank blocks low rank")
	_assert(DslRunner.evaluate_condition(pack, state, {"minNetWorth": 600}), "minNetWorth matches start cash")
	_assert(not DslRunner.evaluate_condition(pack, state, {"hasCargoTrait": "perishable"}), "hasCargoTrait false with empty cargo")
	state["cargo"].append({"commodityId": "seed_fruit", "qty": 1, "avgUnitCost": 18, "freshness": 100})
	_assert(DslRunner.evaluate_condition(pack, state, {"hasCargoTrait": "perishable"}), "hasCargoTrait true after adding fruit")
	state["storyFlags"]["flag_a"] = true
	_assert(DslRunner.evaluate_condition(pack, state, {"requiredFlags": ["flag_a"]}) and not DslRunner.evaluate_condition(pack, state, {"excludedFlags": ["flag_a"]}), "requiredFlags/excludedFlags")
	state["npcContacts"]["npc_mentor"]["trustScore"] = 20
	_assert(DslRunner.evaluate_condition(pack, state, {"minNpcTrust": {"npc_mentor": "acquaintance"}}) and not DslRunner.evaluate_condition(pack, state, {"minNpcTrust": {"npc_mentor": "trusted"}}), "minNpcTrust tier check")
	state["life"]["activeTracks"].append("housing")
	_assert(DslRunner.evaluate_condition(pack, state, {"lifeTrackActive": ["housing"]}), "lifeTrackActive checks activation")

	var effect_state: Dictionary = StorageEngine.create_initial_state(pack, {"seed": 14})
	effect_state["cash"] = 10
	DslRunner.apply_effects(pack, effect_state, [{"type": "cash", "delta": -50}])
	_assert(absf(float(effect_state["cash"])) < 0.001, "cash effect clamps at 0")
	DslRunner.apply_effects(pack, effect_state, [{"type": "cash", "delta": 25}])
	_assert(absf(float(effect_state["cash"]) - 25.0) < 0.001, "cash effect adds positive delta")
	DslRunner.apply_effects(pack, effect_state, [{"type": "cargo", "commodityId": "seed_fruit", "qtyDelta": 3}])
	var lot: Dictionary = effect_state["cargo"][0]
	_assert(int(lot["qty"]) == 3 and absf(float(lot["avgUnitCost"]) - 18.0) < 0.001 and int(lot["freshness"]) == 100, "cargo effect creates lot with base price")
	DslRunner.apply_effects(pack, effect_state, [{"type": "cargo", "commodityId": "seed_fruit", "qtyDelta": 1}])
	_assert(int(effect_state["cargo"][0]["qty"]) == 4, "cargo effect merges existing lot")
	DslRunner.apply_effects(pack, effect_state, [{"type": "cargo", "commodityId": "seed_fruit", "qtyDelta": -4}])
	_assert((effect_state["cargo"] as Array).is_empty(), "cargo effect removes empty lot")

	var fresh_state: Dictionary = StorageEngine.create_initial_state(pack, {"seed": 16})
	fresh_state["cargo"] = [
		{"commodityId": "seed_fruit", "qty": 2, "avgUnitCost": 18, "freshness": 50},
		{"commodityId": "seed_craft", "qty": 2, "avgUnitCost": 42, "freshness": 100},
	]
	DslRunner.apply_effects(pack, fresh_state, [{"type": "freshness", "delta": -30}])
	_assert(int(fresh_state["cargo"][0]["freshness"]) == 20 and int(fresh_state["cargo"][1]["freshness"]) == 100, "freshness affects perishable only")
	DslRunner.apply_effects(pack, fresh_state, [{"type": "freshness", "delta": 500}])
	_assert(int(fresh_state["cargo"][0]["freshness"]) == 100, "freshness clamps at 100")
	DslRunner.apply_effects(pack, fresh_state, [{"type": "freshness", "delta": -100}])
	_assert((fresh_state["cargo"] as Array).size() == 1 and str(fresh_state["cargo"][0]["commodityId"]) == "seed_craft", "freshness zero removes perishable lot")

	var delay_state: Dictionary = StorageEngine.create_initial_state(pack, {"seed": 17})
	var delay_events: Array = DslRunner.apply_effects(pack, delay_state, [{"type": "delayDays", "days": 5}])
	_assert(int(delay_state["calendar"]["day"]) == 6 and _count_events(delay_events, "DAYS_ADVANCED") == 5, "delayDays advances calendar via advanceDays")
	DslRunner.apply_effects(pack, delay_state, [{"type": "setFlag", "flag": "flag_default"}])
	DslRunner.apply_effects(pack, delay_state, [{"type": "setFlag", "flag": "flag_explicit", "value": false}])
	_assert(delay_state["storyFlags"]["flag_default"] == true and delay_state["storyFlags"]["flag_explicit"] == false, "setFlag defaults true and supports explicit false")
	delay_state["npcContacts"]["npc_mentor"]["met"] = false
	DslRunner.apply_effects(pack, delay_state, [{"type": "npcTrust", "npcId": "npc_mentor", "delta": 30}])
	_assert(absf(float(delay_state["npcContacts"]["npc_mentor"]["trustScore"]) - 30.0) < 0.001 and delay_state["npcContacts"]["npc_mentor"]["met"] == true, "npcTrust accumulates and marks met")
	delay_state["routeHeat"] = {"1001:seed_fruit": 0.5, "1001:seed_craft": 0.2, "1002:seed_fruit": 0.4}
	DslRunner.apply_effects(pack, delay_state, [{"type": "heat", "commodityId": "seed_fruit", "delta": 0.2}])
	_assert(absf(float(delay_state["routeHeat"]["1001:seed_fruit"]) - 0.7) < 0.01 and absf(float(delay_state["routeHeat"]["1001:seed_craft"]) - 0.2) < 0.01, "heat targets one commodity")
	DslRunner.apply_effects(pack, delay_state, [{"type": "heat", "delta": -0.5}])
	_assert(absf(float(delay_state["routeHeat"]["1001:seed_fruit"]) - 0.2) < 0.01 and absf(float(delay_state["routeHeat"]["1001:seed_craft"])) < 0.01 and absf(float(delay_state["routeHeat"]["1002:seed_fruit"]) - 0.4) < 0.01, "heat without commodity affects current town only")
	var reveal_state: Dictionary = StorageEngine.create_initial_state(pack, {"seed": 21})
	DslRunner.apply_effects(pack, reveal_state, [{"type": "revealTowns", "count": 2, "scope": "nearby"}])
	_assert((reveal_state["revealedTownIds"] as Array).size() == 6 and _has_num(reveal_state["revealedTownIds"], 1005) and _has_num(reveal_state["revealedTownIds"], 1006), "revealTowns upgrades nearest fog towns")
	_assert((reveal_state["visitedTownIds"] as Array).size() == 1, "revealTowns does not mark visited")
	var phone_events: Array = DslRunner.apply_effects(pack, reveal_state, [{"type": "pushPhoneMsg", "templateId": "msg_new_year_hello"}])
	_assert((reveal_state["phoneInbox"] as Array).size() == 1, "pushPhoneMsg enqueues message")
	var message: Dictionary = reveal_state["phoneInbox"][0]
	_assert(str(message["bodyZh"]).find("旅商") >= 0 and str(message["bodyZh"]).find("云溪县") >= 0 and _count_events(phone_events, "PHONE_MSG_RECEIVED") == 1, "pushPhoneMsg renders template variables")
	DslRunner.apply_effects(pack, reveal_state, [{"type": "recordChronicle", "tag": "milestone", "textZh": "{currentTown}见闻", "textEn": "notes"}])
	_assert(str(reveal_state["chronicle"][0]["textZh"]) == "云溪县见闻" and str(reveal_state["chronicle"][0]["actId"]) == "act_1", "recordChronicle renders template and act")
	var loan_events: Array = DslRunner.apply_effects(pack, reveal_state, [{"type": "grantFriendLoan", "npcId": "npc_mentor", "amount": 120}])
	_assert(absf(float(reveal_state["cash"]) - 720.0) < 0.001 and absf(float(reveal_state["npcContacts"]["npc_mentor"]["friendLoanBalance"]) - 120.0) < 0.001 and _count_events(loan_events, "FRIEND_LOAN_GRANTED") == 1, "grantFriendLoan adds cash and balance")


func _test_core_npc_and_life() -> void:
	var pack: Dictionary = _seed_pack()
	var state: Dictionary = StorageEngine.create_initial_state(pack, {"seed": 26})
	var low: Dictionary = NpcContacts.use_npc_favor(pack, state, "npc_mentor")
	_assert(not bool(low.get("ok", false)) and str(low.get("error", "")) == "TRUST_TOO_LOW", "Favor blocked below trust tier")
	state["npcContacts"]["npc_mentor"]["trustScore"] = 25
	var used: Dictionary = NpcContacts.use_npc_favor(pack, state, "npc_mentor")
	_assert(bool(used.get("ok", false)), "Favor succeeds at acquaintance tier")
	_assert(int(state["npcContacts"]["npc_mentor"]["favorCooldownDays"]) == 20, "Favor sets cooldown")
	_assert((state["revealedTownIds"] as Array).size() == 6, "reveal_nearby reveals 2 more towns")
	var cooldown: Dictionary = NpcContacts.use_npc_favor(pack, state, "npc_mentor")
	_assert(str(cooldown.get("error", "")) == "FAVOR_COOLDOWN", "Favor cooldown enforced")
	CalendarEngine.advance_days(pack, state, 20)
	_assert(int(state["npcContacts"]["npc_mentor"]["favorCooldownDays"]) == 0, "Favor cooldown decays with days")

	var late_pack: Dictionary = pack.duplicate(true)
	var late_npc: Dictionary = (late_pack["npcs"][0] as Dictionary).duplicate(true)
	late_npc["id"] = "npc_late"
	late_npc["nameZh"] = "晚到的同行"
	late_npc["introYear"] = 2002
	(late_npc["favorSkill"] as Dictionary)["minTrustTier"] = "stranger"
	(late_pack["npcs"] as Array).append(late_npc)
	var late_state: Dictionary = StorageEngine.create_initial_state(late_pack, {"seed": 50})
	_assert(late_state["npcContacts"]["npc_late"]["met"] == false, "Future NPC starts unmet")
	var late_engine: GameEngine = GameEngine.new(late_pack, late_state)
	_assert(not _public_has_npc(late_engine.get_public_npc_contacts(), "npc_late"), "Future NPC hidden from public contacts")
	_assert(str(NpcContacts.use_npc_favor(late_pack, late_state, "npc_late").get("error", "")) == "NPC_NOT_MET", "Unmet NPC favor rejected")
	CalendarEngine.advance_days(late_pack, late_state, 360)
	_assert(late_state["npcContacts"]["npc_late"]["met"] == false, "Future NPC still unmet in 2001")
	CalendarEngine.advance_days(late_pack, late_state, 360)
	_assert(late_state["npcContacts"]["npc_late"]["met"] == true, "Future NPC auto-met in 2002")
	_assert(NpcContacts.use_npc_favor(late_pack, late_state, "npc_late").get("ok", false), "Late NPC favor usable after intro year")

	var option: Dictionary = (pack["lifeTracks"] as Dictionary)["housingOptions"][0]
	_assert(LifeEngine.compute_housing_price(option, 1999) == 18000, "Housing price clamps before 2000")
	_assert(LifeEngine.compute_housing_price(option, 2001) == 19080, "Housing price interpolates 2001")
	_assert(LifeEngine.compute_housing_price(option, 2003) == 21240, "Housing price interpolates 2003")
	_assert(LifeEngine.compute_housing_price(option, 2010) == 24300, "Housing price clamps after 2005")
	_assert(LifeEngine.compute_monthly_mortgage(12000.0, 0.0, 12) == 1000, "Zero-interest mortgage evenly split")
	var monthly: int = LifeEngine.compute_monthly_mortgage(12600.0, 0.048, 120)
	_assert(monthly > int(ceil(12600.0 / 120.0)), "Positive-rate mortgage exceeds straight principal split")
	var summary_empty: Dictionary = ChronicleEngine.build_act_summary(pack, state, pack["eraTimeline"]["acts"][0])
	_assert((summary_empty["lifeSnapshotsZh"] as Array).is_empty(), "Untouched life tracks keep empty summary snapshots")
	var buy_state: Dictionary = StorageEngine.create_initial_state(pack, {"seed": 28})
	buy_state["cash"] = 100000
	var buy_result: Dictionary = LifeEngine.buy_housing(pack, buy_state, str(option["id"]), 1001, true)
	_assert(bool(buy_result.get("ok", false)), "Mortgage housing purchase succeeds")
	var housing: Dictionary = buy_state["life"]["ownedHousing"][0]
	_assert(int(housing["purchasePrice"]) == 18000 and int(housing["remainingPrincipal"]) == 12600, "Mortgage stores price and principal")
	_assert(absf(float(buy_state["cash"]) - (100000.0 - 5400.0)) < 0.001, "Mortgage deducts down payment only")
	_assert((buy_state["life"]["activeTracks"] as Array).has("housing"), "Housing purchase activates track")
	_assert(str(LifeEngine.buy_housing(pack, buy_state, str(option["id"]), 1005, false).get("error", "")) == "SCOPE_MISMATCH", "Housing scope mismatch rejected")
	var full_state: Dictionary = StorageEngine.create_initial_state(pack, {"seed": 29})
	full_state["cash"] = 100000
	LifeEngine.buy_housing(pack, full_state, str(option["id"]), 1001, false)
	_assert(int(full_state["life"]["ownedHousing"][0]["remainingPrincipal"]) == 0 and int(full_state["life"]["ownedHousing"][0]["monthlyPayment"]) == 0, "Full housing payment clears mortgage fields")
	var opted: Dictionary = StorageEngine.create_initial_state(pack, {"seed": 30})
	var opt_result: Dictionary = LifeEngine.opt_out_romance(pack, opted)
	_assert(bool(opt_result.get("ok", false)) and opted["life"]["romanceOptedOut"] == true and opted["life"]["partnerStatus"] == "declined", "Opt out romance sets declined state")
	_assert(opted["storyFlags"][pack["lifeTracks"]["romanceDeclinedFlag"]] == true, "Opt out romance writes declined flag")
	_assert(str(LifeEngine.advance_family_milestone(pack, opted, "marry").get("error", "")) == "ROMANCE_OPTED_OUT", "Opted-out romance blocks marriage")
	var family: Dictionary = StorageEngine.create_initial_state(pack, {"seed": 31})
	_assert(str(LifeEngine.advance_family_milestone(pack, family, "welcome_child").get("error", "")) == "NOT_MARRIED", "Child milestone requires marriage")
	_assert(bool(LifeEngine.advance_family_milestone(pack, family, "marry").get("ok", false)), "Marriage milestone succeeds")
	_assert(bool(LifeEngine.advance_family_milestone(pack, family, "welcome_child").get("ok", false)) and int(family["life"]["childCount"]) == 1, "Child milestone increments childCount")
	var flagged_state: Dictionary = StorageEngine.create_initial_state(pack, {"seed": 32})
	flagged_state["storyFlags"]["mentor_helped"] = true
	var flagged_summary: Dictionary = ChronicleEngine.build_act_summary(pack, flagged_state, pack["eraTimeline"]["acts"][0])
	_assert(str(flagged_summary["npcRetrospectives"][0]["summaryZh"]) == "你帮陈师傅修过一回车，此后见面点头，话仍不多。", "Chronicle picks requiredFlag branch first")
	_assert(JSON.stringify(flagged_summary["npcRetrospectives"]).find("trustScore") < 0, "Chronicle never exposes trustScore")


func _public_has_npc(contacts: Array, npc_id: String) -> bool:
	for raw in contacts:
		if str((raw as Dictionary).get("npcId", "")) == npc_id:
			return true
	return false


func _test_core_storage() -> void:
	var pack: Dictionary = _seed_pack()
	var state: Dictionary = StorageEngine.create_initial_state(pack, {"seed": 77})
	state["cash"] = 1234.5
	state["storyFlags"]["flag_a"] = true
	state["routeHeat"]["1001:seed_fruit"] = 0.4
	(state["cargo"] as Array).append({"commodityId": "seed_fruit", "qty": 2, "avgUnitCost": 18, "freshness": 88})
	state["stats"]["totalTrips"] = 3
	state["stats"]["totalDistanceKm"] = 42.5
	(state["chronicle"] as Array).append({"year": 2000, "month": 1, "actId": "act_1", "tag": "note", "textZh": "开张第一天"})
	(state["life"]["familyLog"] as Array).append({"year": 2000, "month": 1, "textZh": "一封家书"})
	(state["visitedTownIds"] as Array).append(1002)
	var raw_saved: String = StorageEngine.serialize_state(state)
	var loaded: Dictionary = StorageEngine.load_or_sanitize_state(pack, raw_saved)
	_assert(str(loaded.get("status", "")) == "ok", "serialize -> loadOrSanitize returns ok")
	var loaded_state: Dictionary = loaded["state"]
	_assert(int(loaded_state["saveVersion"]) == 4 and str(loaded_state["scenarioId"]) == "_seed-minimal", "Loaded save keeps SAVE_VERSION=4 and scenarioId")
	_assert(absf(float(loaded_state["cash"]) - 1234.5) < 0.001 and bool(loaded_state["storyFlags"]["flag_a"]), "Loaded save keeps cash and storyFlags")
	_assert(_has_num(loaded_state["visitedTownIds"], 1001) and _has_num(loaded_state["visitedTownIds"], 1002), "Loaded save keeps visitedTownIds")
	_assert(int(loaded_state["cargo"][0]["qty"]) == 2 and int(loaded_state["cargo"][0]["freshness"]) == 88, "Loaded save keeps cargo lot")
	var raw_again: String = StorageEngine.serialize_state(loaded_state)
	var loaded2: Dictionary = StorageEngine.load_or_sanitize_state(pack, raw_again)
	_assert(StorageEngine.serialize_state(loaded2["state"]) == raw_again, "Save roundtrip is stable after first normalization")

	var corrupt: Dictionary = StorageEngine.load_or_sanitize_state(pack, "{\"saveVersion\":4,\"scenarioId\":")
	_assert(str(corrupt["status"]) == "corrupt_reset" and str(corrupt.get("messageZh", "")) != "" and absf(float(corrupt["state"]["cash"]) - 600.0) < 0.001, "Corrupt JSON falls back to corrupt_reset initial state")
	var non_objects: Array = [null, 42, "[]", "true", []]
	var non_object_ok: bool = true
	for raw in non_objects:
		if str(StorageEngine.load_or_sanitize_state(pack, raw)["status"]) != "corrupt_reset":
			non_object_ok = false
	_assert(non_object_ok, "Non-object save inputs fall back to corrupt_reset")
	var missing_cash: Dictionary = StorageEngine.load_or_sanitize_state(pack, {"saveVersion": 4, "scenarioId": "_seed-minimal", "currentTownId": 1001, "calendar": {"year": 2000, "month": 1, "day": 1}})
	_assert(str(missing_cash["status"]) == "corrupt_reset", "Missing core cash field -> corrupt_reset")
	var missing_calendar: Dictionary = StorageEngine.load_or_sanitize_state(pack, {"saveVersion": 4, "scenarioId": "_seed-minimal", "cash": 100, "currentTownId": 1001})
	_assert(str(missing_calendar["status"]) == "corrupt_reset", "Missing core calendar field -> corrupt_reset")
	var old_version: Dictionary = StorageEngine.load_or_sanitize_state(pack, {"saveVersion": 3, "cash": 99999})
	_assert(str(old_version["status"]) == "migrated_reset" and absf(float(old_version["state"]["cash"]) - 600.0) < 0.001, "Old saveVersion -> migrated_reset initial state")
	var mismatch: Dictionary = StorageEngine.load_or_sanitize_state(pack, {"saveVersion": 4, "scenarioId": "other-pack", "cash": 100, "currentTownId": 1001, "calendar": {"year": 2000, "month": 1, "day": 1}})
	_assert(str(mismatch["status"]) == "corrupt_reset", "Scenario mismatch -> corrupt_reset")
	_assert(str(StorageEngine.load_or_sanitize_state(pack, {"saveVersion": "3", "scenarioId": "_seed-minimal", "cash": 100, "currentTownId": 1001, "calendar": {}})["status"]) == "migrated_reset", "String version with save-like fields -> migrated_reset")
	_assert(str(StorageEngine.load_or_sanitize_state(pack, {})["status"]) == "corrupt_reset" and str(StorageEngine.load_or_sanitize_state(pack, {"saveVersion": "3"})["status"]) == "corrupt_reset", "Garbage version objects -> corrupt_reset")

	var raw_invalid: Dictionary = {
		"saveVersion": 4,
		"scenarioId": "_seed-minimal",
		"seed": 3,
		"rngState": 1,
		"playerName": "  修复测试  ",
		"homeTownId": 1001,
		"currentTownId": 9999,
		"cash": NAN,
		"vehicleId": "ghost_vehicle",
		"calendar": {"year": 2001, "month": 99, "day": -3, "totalDaysElapsed": -5},
		"visitedTownIds": [1002, 9999],
		"revealedTownIds": [],
		"cargo": [
			{"commodityId": "seed_fruit", "qty": NAN, "avgUnitCost": 18, "freshness": 100},
			{"commodityId": "ghost_commodity", "qty": 5, "avgUnitCost": 1, "freshness": 100},
			{"commodityId": "seed_craft", "qty": 2, "avgUnitCost": NAN, "freshness": 999},
		],
		"activeWeatherByZone": {"jiangnan": "ghost_weather"},
		"routeHeat": {"1001:seed_fruit": NAN},
		"npcContacts": {"npc_mentor": {"met": true, "trustScore": INF, "favorCooldownDays": -3}},
		"storyFlags": {"flag_a": true, "flag_b": "not-a-boolean"},
		"life": {"activeTracks": ["housing", "bogus-track"], "partnerStatus": "bogus-status", "childCount": -2, "romanceOptedOut": "yes"},
		"stats": {"totalTrips": NAN, "totalDistanceKm": INF, "totalRevenue": -10, "totalProfit": -INF, "bestTradeProfit": -INF},
		"completed": "yes",
	}
	var sanitized_result: Dictionary = StorageEngine.load_or_sanitize_state(pack, raw_invalid)
	var sanitized: Dictionary = sanitized_result["state"]
	_assert(str(sanitized_result["status"]) == "ok", "Sanitize invalid fields still returns ok")
	_assert(absf(float(sanitized["cash"]) - 600.0) < 0.001 and int(sanitized["currentTownId"]) == 1001 and int(sanitized["homeTownId"]) == 1001, "Sanitize repairs NaN cash and invalid town")
	_assert(str(sanitized["vehicleId"]) == "veh_pack" and str(sanitized["playerName"]) == "修复测试", "Sanitize repairs vehicle and trims playerName")
	_assert(int(sanitized["calendar"]["year"]) == 2001 and int(sanitized["calendar"]["month"]) == 12 and int(sanitized["calendar"]["day"]) == 1, "Sanitize clamps calendar fields")
	_assert(int(sanitized["calendar"]["totalDaysElapsed"]) == 0 and str(sanitized["calendar"]["season"]) == "winter", "Sanitize repairs calendar elapsed and season")
	_assert((sanitized["visitedTownIds"] as Array).size() == 2 and _has_num(sanitized["visitedTownIds"], 1002) and _has_num(sanitized["visitedTownIds"], 1001), "Sanitize keeps valid visited and adds current town")
	var subset_ok: bool = true
	for town_id in sanitized["visitedTownIds"]:
		if not _has_num(sanitized["revealedTownIds"], town_id):
			subset_ok = false
	_assert(subset_ok, "Sanitize keeps visited subset of revealed")
	_assert((sanitized["cargo"] as Array).size() == 1 and str(sanitized["cargo"][0]["commodityId"]) == "seed_craft", "Sanitize drops invalid/zero cargo lots")
	_assert(absf(float(sanitized["cargo"][0]["avgUnitCost"])) < 0.001 and int(sanitized["cargo"][0]["freshness"]) == 100, "Sanitize repairs cargo cost and freshness")
	_assert((sanitized["routeHeat"] as Dictionary).is_empty(), "Sanitize drops non-finite routeHeat")
	_assert(absf(float(sanitized["npcContacts"]["npc_mentor"]["trustScore"])) < 0.001 and int(sanitized["npcContacts"]["npc_mentor"]["favorCooldownDays"]) == 0, "Sanitize repairs npc contact numbers")
	_assert((sanitized["storyFlags"] as Dictionary).size() == 1 and sanitized["storyFlags"]["flag_a"] == true, "Sanitize keeps only boolean storyFlags")
	_assert((sanitized["life"]["activeTracks"] as Array) == ["housing"] and str(sanitized["life"]["partnerStatus"]) == "none", "Sanitize filters life tracks and partner status")
	_assert(int(sanitized["life"]["childCount"]) == 0 and sanitized["life"]["romanceOptedOut"] == false, "Sanitize repairs childCount and romanceOptedOut")
	_assert(int(sanitized["stats"]["totalTrips"]) == 0 and absf(float(sanitized["stats"]["totalDistanceKm"])) < 0.001, "Sanitize repairs stats numbers")
	_assert(absf(float(sanitized["stats"]["totalRevenue"])) < 0.001 and absf(float(sanitized["stats"]["totalProfit"])) < 0.001, "Sanitize clamps revenue and non-finite profit")
	_assert(sanitized["completed"] == false, "Sanitize requires completed === true")

	var missing_optional: Dictionary = StorageEngine.load_or_sanitize_state(pack, {"saveVersion": 4, "scenarioId": "_seed-minimal", "cash": 100, "currentTownId": 1001, "calendar": {"year": 2000, "month": 1, "day": 1}})
	var opt_state: Dictionary = missing_optional["state"]
	_assert(str(missing_optional["status"]) == "ok" and (opt_state["cargo"] as Array).is_empty() and (opt_state["phoneInbox"] as Array).is_empty() and opt_state["pendingEvent"] == null and opt_state["previewedNewsTemplateId"] == null, "Missing optional collections filled empty")
	_assert((opt_state["npcContacts"] as Dictionary).keys().size() == 1 and _has_num(opt_state["revealedTownIds"], 1001), "Missing save ensures npc contacts and revealed home")
	var duplicate_visited: Dictionary = StorageEngine.load_or_sanitize_state(pack, {"saveVersion": 4, "scenarioId": "_seed-minimal", "cash": 100, "currentTownId": 1003, "calendar": {"year": 2000, "month": 1, "day": 1}, "visitedTownIds": [1003, 1003, 77777], "revealedTownIds": [1002, 77777]})
	var dup_state: Dictionary = duplicate_visited["state"]
	_assert((dup_state["visitedTownIds"] as Array).size() == 1 and _has_num(dup_state["visitedTownIds"], 1003), "Duplicate/invalid visited ids removed")
	_assert(_has_num(dup_state["revealedTownIds"], 1002) and _has_num(dup_state["revealedTownIds"], 1003) and not _has_num(dup_state["revealedTownIds"], 77777), "Revealed includes visited and drops invalid ids")


func _test_core_events() -> void:
	var pack: Dictionary = _seed_pack()
	var engine: GameEngine = GameEngine.new(pack, {"seed": 60})
	engine.dispatch({"type": "WAIT_DAYS", "days": 360})
	_assert(int(engine.get_state()["calendar"]["year"]) == 2001, "Advance to 2001 for NPC arc")
	var travel_result: Dictionary = engine.dispatch({"type": "TRAVEL_TO", "targetTownId": 1002, "strategy": "highway"})
	var state: Dictionary = engine.get_state()
	_assert(_count_events(travel_result["events"], "EVENT_TRIGGERED") == 1, "Travel arrival triggers NPC arc event")
	_assert(state["pendingEvent"] is Dictionary and str(state["pendingEvent"].get("kind", "")) == "npc_arc", "Pending event kind is npc_arc")
	_assert(str(engine.dispatch({"type": "BUY_CARGO", "commodityId": "seed_fruit", "qty": 1}).get("error", "")) == "PENDING_EVENT", "Trade blocked while pending event open")
	_assert(str(engine.dispatch({"type": "TRAVEL_TO", "targetTownId": 1003, "strategy": "highway"}).get("error", "")) == "PENDING_EVENT", "Travel blocked while pending event open")
	var choices: Array = state["pendingEvent"].get("choices", [])
	_assert(choices.size() == 2, "NPC arc exposes 2 choices")
	var choice_count_before: int = choices.size()
	var resolve_result: Dictionary = engine.dispatch({"type": "RESOLVE_EVENT", "choiceIndex": 0})
	_assert(bool(resolve_result.get("ok", false)), "RESOLVE_EVENT succeeds")
	_assert(state["pendingEvent"] == null, "RESOLVE_EVENT clears pendingEvent")
	_assert(state["storyFlags"].get("mentor_helped", false) == true, "Resolve choice applies effect flag")
	_assert(absf(float(state["npcContacts"]["npc_mentor"]["trustScore"]) - 12.0) < 0.001, "Resolve choice applies hidden trust delta")
	var resolved_event: Dictionary = _first_event(resolve_result["events"], "EVENT_RESOLVED")
	_assert(str(resolved_event.get("outcomeTextZh", "")) == "陈师傅拍拍你的肩，说这趟人情他记下了。", "Resolve returns approved reply text")
	_assert(engine.dispatch({"type": "RESOLVE_EVENT", "choiceIndex": 0}).get("error", "") == "NO_PENDING_EVENT", "Second resolve rejected (one-shot)")
	_assert((state["npcContacts"]["npc_mentor"]["triggeredArcNodeIds"] as Array).has("mentor_arc_first_favor"), "Arc node marked triggered")
	var travel_again: Dictionary = engine.dispatch({"type": "TRAVEL_TO", "targetTownId": 1003, "strategy": "highway"})
	_assert(engine.get_state().get("pendingEvent") == null, "Arc node not re-triggered on later travel")
	_assert(bool(travel_again.get("ok", false)), "Travel resumes after event resolved")
	_assert(choice_count_before == 2, "Choice count sanity")


func _test_core_bot() -> void:
	var pack: Dictionary = _seed_pack()
	var all_ok: bool = true
	var first_summary: Dictionary = {}
	for seed in range(1, 21):
		var summary: Dictionary = BotRunner.run_headless_bot(pack, seed)
		if seed == 1:
			first_summary = summary
		if not bool(summary.get("completed", false)) \
			or int(summary.get("finalYear", 0)) != 2005 \
			or int(summary.get("finalMonth", 0)) != 12 \
			or int(summary.get("actSummariesCount", 0)) != 1 \
			or bool(summary.get("lifeTracksTouched", true)) \
			or float(summary.get("finalNetWorth", 0)) <= 600.0 \
			or float(summary.get("finalCash", 0)) <= 0.0 \
			or int(summary.get("totalTrips", 0)) <= 0 \
			or not ["veh_pack", "veh_van"].has(str(summary.get("finalVehicleId", ""))):
			all_ok = false
			printerr("    bot seed=%d summary=%s" % [seed, JSON.stringify(summary)])
	_assert(all_ok, "20-seed bot completes 2000->2005 with 1 act summary, zero lifeTracks, net worth growth")
	_assert(first_summary.get("seed", -1) == 1 and int(first_summary.get("finalCash", 0)) == 264541 and int(first_summary.get("finalNetWorth", 0)) == 264361 and int(first_summary.get("totalTrips", 0)) == 432 and int(first_summary.get("friendLoansTriggered", -1)) == 4, "Bot seed 1 matches TS reference numbers")
	var repeat_a: Dictionary = BotRunner.run_headless_bot(pack, 7)
	var repeat_b: Dictionary = BotRunner.run_headless_bot(pack, 7)
	_assert(JSON.stringify(repeat_a) == JSON.stringify(repeat_b), "Same-seed bot result deterministic")
	var seed4: Dictionary = BotRunner.run_headless_bot(pack, 4)
	_assert(int(seed4.get("friendLoansTriggered", -1)) == 0, "Seed 4 triggers zero friend loans")
	var loan_pack: Dictionary = pack.duplicate(true)
	loan_pack["economy"]["startingCash"] = 1
	for vehicle_raw in loan_pack["vehicles"]:
		(vehicle_raw as Dictionary)["fixedDispatchCost"] = 0
		(vehicle_raw as Dictionary)["farePerKm"] = 0
	var loan_summary: Dictionary = BotRunner.run_headless_bot(loan_pack, 1, {"maxSteps": 40})
	_assert(int(loan_summary.get("totalTrips", 0)) > 0 and int(loan_summary.get("friendLoansTriggered", 0)) >= 1, "Forced low-cash empty trip triggers friend loan events")


func _test_session_invariants() -> void:
	_assert(GameSession.geo_index.all_towns.size() >= 2000, "GameSession autoload loaded 2,030-town database")
	_assert(GameSession.corridor_towns.size() == 10, "GameSession built 10-town Zhe-Wan-Gan corridor")
	_assert(GameSession.CORRIDOR_ROADS.size() >= 10, "GameSession built corridor roads for map drawing")
	GameSession.reset_new_game(1)
	_assert(str(GameSession.get_scenario_pack().get("id", "")) == "cn-2000", "GameSession loads cn-2000 SLICE scenario JSON")
	_assert(GameSession.current_town_key == "jinhua", "Session starts in Jinhua")
	_assert(not GameSession.is_town_visited("jingdezhen"), "Jingdezhen starts unvisited (fog)")
	_assert(GameSession.get_buy_price("jingdezhen", "daily_porcelain") == -1, "Fog town hides exact buy price (-1)")
	_assert(GameSession.get_sell_price("jingdezhen", "daily_porcelain") == -1, "Fog town hides exact sell price (-1)")
	var buy_p: int = GameSession.get_buy_price("jinhua", "sundries_pack")
	var sell_p: int = GameSession.get_sell_price("jinhua", "sundries_pack")
	_assert(buy_p > 0 and sell_p > 0 and sell_p < buy_p, "Visited town enforces zero same-town arbitrage (sell < buy)")
	var blocked: Dictionary = GameSession.buy_one("mountain_tea", 1)
	_assert(not bool(blocked.get("ok", true)) and str(blocked.get("error", "")) == "TIER_LOCKED", "Engine rejects commodity above vehicle tier")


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


func _test_slice_scenario_content() -> void:
	var pack: Dictionary = _slice_pack()
	_assert(str(pack.get("id", "")) == "cn-2000", "SLICE scenario JSON id is cn-2000")
	_assert((pack.get("townsGeo", []) as Array).size() == 10, "SLICE scenario has 10 Zhe-Wan-Gan towns")
	_assert((pack.get("townsLore", []) as Array).size() == 10, "SLICE scenario has 10 town lore records")
	_assert((pack.get("commodities", []) as Array).size() == 5, "SLICE scenario has 5 commodities")
	_assert((pack.get("vehicles", []) as Array).size() == 3, "SLICE scenario has 3 vehicles")
	var commodities: Array = pack.get("commodities", [])
	var commodity_ids: Array = []
	for raw in commodities:
		commodity_ids.append(str((raw as Dictionary).get("id", "")))
	_assert(commodity_ids == ["sundries_pack", "cotton_apparel", "citrus_fruit", "mountain_tea", "daily_porcelain"], "SLICE commodity ids match SLICE-2000")
	var vehicles: Array = pack.get("vehicles", [])
	_assert(str((vehicles[0] as Dictionary).get("nameZh", "")) == "帆布蛇皮袋" and int(float((vehicles[0] as Dictionary).get("maxRangeKm", 0))) == 130, "Vehicle 1 matches 帆布蛇皮袋 130km")
	_assert(str((vehicles[1] as Dictionary).get("nameZh", "")) == "二手二八大杠/班车搭货证" and int(float((vehicles[1] as Dictionary).get("maxRangeKm", 0))) == 180, "Vehicle 2 matches SLICE 180km")
	_assert(str((vehicles[2] as Dictionary).get("nameZh", "")) == "二手五菱微面" and int(float((vehicles[2] as Dictionary).get("maxRangeKm", 0))) == 360, "Vehicle 3 matches 二手五菱微面 360km")
	var timeline: Dictionary = pack.get("eraTimeline", {})
	_assert(int(float(timeline.get("startYear", 0))) == 2000 and int(float(timeline.get("startMonth", 0))) == 3, "SLICE starts 2000-03")
	_assert(int(float(timeline.get("endYear", 0))) == 2001 and int(float(timeline.get("endMonth", 0))) == 4, "SLICE ends 2001-04")
	_assert((pack.get("economy", {}) as Dictionary).get("newYearMonths", []).size() == 1 and int(float(((pack.get("economy", {}) as Dictionary).get("newYearMonths", []) as Array)[0])) == 1, "New-year SMS month configured for 2001 Spring Festival month")
	var weather_pack: Dictionary = pack.get("weather", {})
	_assert((weather_pack.get("climateSeasonMatrix", []) as Array).size() == 24, "Weather matrix covers 6 climate zones x 4 seasons")

	var npcs: Array = pack.get("npcs", [])
	_assert(npcs.size() == 2, "SLICE has two core NPCs")
	var qiang: Dictionary = npcs[0]
	var xiaolan: Dictionary = npcs[1]
	_assert(str(qiang.get("id", "")) == "npc_qiang" and str(qiang.get("nameZh", "")) == "强哥", "Qiang NPC id/name match SLICE")
	_assert(str(xiaolan.get("id", "")) == "npc_xiaolan" and str(xiaolan.get("nameZh", "")) == "苏晓岚", "Xiaolan NPC id/name match SLICE")
	var q_arc: Dictionary = (qiang.get("arcNodes", []) as Array)[0]
	var x_arc: Dictionary = (xiaolan.get("arcNodes", []) as Array)[0]
	_assert(str(q_arc.get("id", "")) == "qiang_first_meet" and str(q_arc.get("dialogueZh", "")).find("过道窄得两个编织袋错不过身。") == 0, "Qiang sample 2 dialogue copied verbatim")
	_assert(str((q_arc["choices"][0] as Dictionary).get("labelZh", "")) == "跟去后排看看成色" and str((q_arc["choices"][1] as Dictionary).get("labelZh", "")) == "谢过，自己再转一圈比价" and str((q_arc["choices"][2] as Dictionary).get("labelZh", "")) == "反问他为什么白指这条路", "Qiang sample 2 choice labels verbatim")
	_assert(str((q_arc["choices"][2] as Dictionary).get("replyZh", "")) == "那老板欠我四百块货款，他货动了，我好要账。", "Qiang sample 2 reply verbatim")
	_assert(str(x_arc.get("id", "")) == "xiaolan_first_meet" and str(x_arc.get("dialogueZh", "")).find("进站前最后三公里全是坑洼碎石") == 0, "Xiaolan sample 3 dialogue copied verbatim")
	_assert(str((x_arc["choices"][0] as Dictionary).get("labelZh", "")) == "坐下跟着她学十字捆法" and str((x_arc["choices"][1] as Dictionary).get("labelZh", "")) == "塞给她五块钱想直接买捆麻绳赶十点班车", "Xiaolan sample 3 choice labels verbatim")
	_assert(str((x_arc["choices"][1] as Dictionary).get("replyZh", "")) == "五块能买一斤了。慢点提底部，别单拎袋耳。", "Xiaolan sample 3 reply verbatim")
	var x_effects: Array = (x_arc["choices"][0] as Dictionary).get("effects", [])
	var has_wrap_flag: bool = false
	for eff_raw in x_effects:
		var eff: Dictionary = eff_raw
		if str(eff.get("type", "")) == "setFlag" and str(eff.get("flag", "")) == "flag_xiaolan_wrap_learned" and eff.get("value", false) == true:
			has_wrap_flag = true
	_assert(has_wrap_flag, "Xiaolan choice 1 sets flag_xiaolan_wrap_learned")

	var phone_feed: Array = pack.get("phoneFeed", [])
	var bodies: Array = []
	for raw in phone_feed:
		bodies.append(str((raw as Dictionary).get("bodyZh", "")))
	_assert(bodies.has("新年好 生意顺 初六档口开门 强"), "Qiang new-year SMS A verbatim")
	_assert(bodies.has("第一年都这样 留够来回车票 初六过来有批尾货先欠着卖 强"), "Qiang new-year SMS B verbatim")
	_assert(bodies.has("听老许说你鸟枪换炮了 开春省道查超载严 少塞两件 除夕早点歇 强"), "Qiang new-year SMS C verbatim")
	_assert(bodies.has("过年好。山里夜里起霜，出门跑车注意路滑。晓岚。"), "Xiaolan new-year SMS A verbatim")
	_assert(bodies.has("过年好。前两天又下雨，想起你在站檐下蹲着塞报纸的样子。瓷碗后来卖顺了吗？开春屯溪新茶下来前，可以早两天来。晓岚。"), "Xiaolan new-year SMS B verbatim")
	var arrival_ok: bool = false
	for raw in phone_feed:
		var tpl: Dictionary = raw
		if str(tpl.get("id", "")) == "msg_arrival_yiwu_note":
			arrival_ok = str(tpl.get("bodyZh", "")).find("班车停在篁园路外头一百米") == 0
	_assert(arrival_ok, "Sample 1 arrival short note reused verbatim")
	var lore_jinhua: Variant = MarketEngine.get_town_lore(pack, 1805528)
	var lore_jdz: Variant = MarketEngine.get_town_lore(pack, 1805680)
	_assert(lore_jinhua is Dictionary and str((lore_jinhua as Dictionary).get("loreBlurbZh", "")) == "默认起家点（邻：义乌 48km / 丽水 76km / 衢州 77km）", "Jinhua lore text from SLICE table verbatim")
	_assert(lore_jdz is Dictionary and str((lore_jdz as Dictionary).get("localSpecialtyNameZh", "")) == "厂区尾单日用青花瓷（易碎）", "Jingdezhen specialty text from SLICE table verbatim")
	var life_tracks: Dictionary = pack.get("lifeTracks", {})
	var housing_options: Array = life_tracks.get("housingOptions", [])
	_assert(housing_options.size() == 1 and str((housing_options[0] as Dictionary).get("nameZh", "")) == "金华老巷单间租/购意向", "Optional housing track uses SLICE phrase verbatim")
	var companion: Array = life_tracks.get("companionEncounters", [])
	_assert(companion.size() == 1, "SLICE has 1 declineable companion encounter")
	var decline_ok: bool = false
	for raw in (((companion[0] as Dictionary).get("choices", [])) as Array):
		var choice: Dictionary = raw
		for eff_raw in (choice.get("safeEffects", []) as Array):
			var eff: Dictionary = eff_raw
			if str(eff.get("type", "")) == "setFlag" and str(eff.get("flag", "")) == str(life_tracks.get("romanceDeclinedFlag", "")) and eff.get("value", true) != false:
				decline_ok = true
	_assert(decline_ok, "Companion encounter contains permanent polite refusal option")


func _slice_pending_choice_index(pending: Dictionary) -> int:
	var kind: String = str(pending.get("kind", ""))
	if kind == "companion":
		return 1
	if kind == "npc_arc":
		return 1
	var choices: Array = pending.get("choices", []) if pending.get("choices") is Array else []
	for i in range(choices.size()):
		if not bool((choices[i] as Dictionary).get("hasRisk", false)):
			return i
	return 0


func _resolve_pending_for_test(engine: GameEngine) -> void:
	var pending: Variant = engine.get_state().get("pendingEvent")
	if pending is Dictionary:
		engine.dispatch({"type": "RESOLVE_EVENT", "choiceIndex": _slice_pending_choice_index(pending)})


func _test_slice_engine_walkthrough() -> void:
	var pack: Dictionary = _slice_pack()
	var town_ids: Dictionary = {
		"jinhua": 1805528, "yiwu": 1814870, "zhuji": 1783940, "shaoxing": 1795855,
		"hangzhou": 1808926, "quzhou": 1797264, "tunxi": 1792359, "jingdezhen": 1805680,
		"lishui": 1803245, "wenzhou": 1791388,
	}
	var engine: GameEngine = GameEngine.new(pack, {"seed": 1})
	var state: Dictionary = engine.get_state()
	_assert(int(float(state["currentTownId"])) == 1805528 and int(float(state["calendar"]["year"])) == 2000 and int(float(state["calendar"]["month"])) == 3 and int(float(state["calendar"]["day"])) == 1, "SLICE initial state at Jinhua 2000-03-01")
	_assert(engine.get_town_market_quote(1814870) == null, "Unvisited Yiwu exposes no exact quote")
	var buy: Dictionary = engine.dispatch({"type": "BUY_CARGO", "commodityId": "sundries_pack", "qty": 1})
	_assert(bool(buy.get("ok", false)) and (engine.get_state()["cargo"] as Array).size() == 1, "Buy sundries_pack at Jinhua succeeds")

	var path: Array = ["yiwu", "zhuji", "shaoxing", "hangzhou", "zhuji", "yiwu", "jinhua", "quzhou", "tunxi", "jingdezhen", "tunxi", "quzhou", "lishui", "wenzhou"]
	var seasons_seen: Dictionary = {}
	seasons_seen[str(state["calendar"]["season"])] = true
	var visited_seen: Dictionary = {}
	for raw_id in state["visitedTownIds"]:
		visited_seen[int(float(raw_id))] = true
	var travels_ok: bool = true
	var qiang_met: bool = false
	var xiaolan_met: bool = false
	var arrival_note_seen: bool = false
	var sold_at_jingdezhen: bool = false
	for key_raw in path:
		var key: String = str(key_raw)
		_resolve_pending_for_test(engine)
		var target_id: int = int(town_ids[key])
		var preview_raw: Variant = engine.get_travel_preview(target_id, "highway")
		if not (preview_raw is Dictionary) or not bool((preview_raw as Dictionary).get("inRange", false)):
			travels_ok = false
			printerr("    slice travel preview blocked for %s" % key)
			continue
		var travel: Dictionary = engine.dispatch({"type": "TRAVEL_TO", "targetTownId": target_id, "strategy": "highway"})
		if not bool(travel.get("ok", false)):
			travels_ok = false
			printerr("    slice travel failed for %s: %s" % [key, str(travel.get("error", ""))])
			continue
		state = engine.get_state()
		seasons_seen[str(state["calendar"]["season"])] = true
		visited_seen[target_id] = true
		if key == "yiwu":
			for raw in state["phoneInbox"]:
				if str((raw as Dictionary).get("templateId", "")) == "msg_arrival_yiwu_note":
					arrival_note_seen = true
			var pending: Variant = state.get("pendingEvent")
			if pending is Dictionary and str((pending as Dictionary).get("eventId", "")) == "qiang_first_meet":
				qiang_met = true
				var resolved: Dictionary = engine.dispatch({"type": "RESOLVE_EVENT", "choiceIndex": 1})
				if not bool(resolved.get("ok", false)):
					travels_ok = false
			_resolve_pending_for_test(engine)
		elif key == "jingdezhen":
			var pending: Variant = state.get("pendingEvent")
			if pending is Dictionary and str((pending as Dictionary).get("eventId", "")) == "xiaolan_first_meet":
				xiaolan_met = true
			_resolve_pending_for_test(engine)
			if not sold_at_jingdezhen:
				var sell: Dictionary = engine.dispatch({"type": "SELL_CARGO", "commodityId": "sundries_pack", "qty": 1})
				sold_at_jingdezhen = bool(sell.get("ok", false))
			_resolve_pending_for_test(engine)
		else:
			_resolve_pending_for_test(engine)
	_assert(travels_ok, "Full 14-hop walkthrough across all 10 SLICE towns succeeds with starter pack")
	_assert(visited_seen.size() == 10, "Walkthrough has visited all 10 towns")
	_assert(qiang_met and xiaolan_met, "Yiwu and Jingdezhen arrival triggers Qiang and Xiaolan sample encounters")
	_assert(arrival_note_seen, "Arriving Yiwu in 2000-03 delivers Sample 1 arrival note")
	_assert(sold_at_jingdezhen and (engine.get_state()["cargo"] as Array).is_empty(), "Selling cargo at Jingdezhen works after rejecting NPC commitment")

	var wait_guard: int = 0
	var wait_ok: bool = true
	while not bool(engine.get_state()["completed"]) and wait_guard < 60:
		wait_guard += 1
		_resolve_pending_for_test(engine)
		var result: Dictionary = engine.dispatch({"type": "WAIT_DAYS", "days": 30})
		if not bool(result.get("ok", false)):
			wait_ok = false
			printerr("    slice wait failed: %s" % str(result.get("error", "")))
		seasons_seen[str(engine.get_state()["calendar"]["season"])] = true
	state = engine.get_state()
	_assert(wait_ok and bool(state["completed"]), "SLICE closes at timeline end")
	_assert(int(float(state["calendar"]["year"])) == 2001 and int(float(state["calendar"]["month"])) == 4 and int(float(state["calendar"]["day"])) == 30, "SLICE endpoint reached 2001-04-30")
	_assert((state["actSummaries"] as Array).size() == 1 and float((state["actSummaries"][0] as Dictionary).get("endYear", 0)) == 2001.0, "SLICE ending emits single act summary for 2000-2001")
	_assert(seasons_seen.has("spring") and seasons_seen.has("summer") and seasons_seen.has("autumn") and seasons_seen.has("winter"), "Walkthrough passes all four seasons")
	_assert((state["life"]["activeTracks"] as Array).is_empty(), "Walkthrough never activates optional life tracks")
	var qiang_sms_ok: bool = false
	var xiaolan_sms_ok: bool = false
	var qiang_sms_delivered: int = 0
	var xiaolan_sms_delivered: int = 0
	for raw in state["phoneInbox"]:
		var msg: Dictionary = raw
		if str(msg.get("channel", "")) != "new_year":
			continue
		if str(msg.get("senderId", "")) == "npc_qiang":
			qiang_sms_delivered += 1
			if str(msg.get("bodyZh", "")) == "第一年都这样 留够来回车票 初六过来有批尾货先欠着卖 强":
				qiang_sms_ok = true
		elif str(msg.get("senderId", "")) == "npc_xiaolan":
			xiaolan_sms_delivered += 1
			if str(msg.get("bodyZh", "")) == "过年好。山里夜里起霜，出门跑车注意路滑。晓岚。":
				xiaolan_sms_ok = true
	_assert(qiang_sms_ok and qiang_sms_delivered == 1, "2001 Spring Festival delivers Qiang situation SMS exactly once")
	_assert(xiaolan_sms_ok and xiaolan_sms_delivered == 1, "2001 Spring Festival delivers Xiaolan shallow-tie SMS exactly once")
	var triggered_q_arcs: Array = state["npcContacts"]["npc_qiang"]["triggeredArcNodeIds"]
	_assert(triggered_q_arcs.has("qiang_first_meet") and (state["npcContacts"]["npc_xiaolan"]["triggeredArcNodeIds"] as Array).has("xiaolan_first_meet"), "Both core NPC arcs recorded once")


func _test_slice_new_year_messages() -> void:
	var pack: Dictionary = _slice_pack()
	var state: Dictionary = StorageEngine.create_initial_state(pack, {"seed": 8})
	CalendarEngine.advance_days(pack, state, 300)
	_assert(int(float(state["calendar"]["year"])) == 2001 and int(float(state["calendar"]["month"])) == 1 and int(float(state["calendar"]["day"])) == 1, "300 days reaches 2001-01-01 Spring Festival window")
	var qiang_body: String = ""
	var xiaolan_body: String = ""
	var new_year_count: int = 0
	for raw in state["phoneInbox"]:
		var msg: Dictionary = raw
		if str(msg.get("channel", "")) != "new_year":
			continue
		new_year_count += 1
		if str(msg.get("senderId", "")) == "npc_qiang":
			qiang_body = str(msg.get("bodyZh", ""))
		elif str(msg.get("senderId", "")) == "npc_xiaolan":
			xiaolan_body = str(msg.get("bodyZh", ""))
	_assert(new_year_count == 2, "New-year delivery emits one message per sender")
	_assert(qiang_body == "第一年都这样 留够来回车票 初六过来有批尾货先欠着卖 强", "Default first-year player receives Qiang B SMS")
	_assert(xiaolan_body == "过年好。山里夜里起霜，出门跑车注意路滑。晓岚。", "Shallow-tie Xiaolan receives SMS A")
	CalendarEngine.advance_days(pack, state, 1)
	var count_after_day: int = 0
	for raw in state["phoneInbox"]:
		if str((raw as Dictionary).get("channel", "")) == "new_year":
			count_after_day += 1
	_assert(count_after_day == 2, "New-year messages are not repeated in the same year")

	var rich_state: Dictionary = StorageEngine.create_initial_state(pack, {"seed": 9})
	rich_state["vehicleId"] = "veh_van"
	rich_state["cash"] = 2000
	rich_state["storyFlags"]["flag_xiaolan_wrap_learned"] = true
	CalendarEngine.advance_days(pack, rich_state, 300)
	var rich_qiang: String = ""
	var rich_xiaolan: String = ""
	for raw in rich_state["phoneInbox"]:
		var msg: Dictionary = raw
		if str(msg.get("channel", "")) != "new_year":
			continue
		if str(msg.get("senderId", "")) == "npc_qiang":
			rich_qiang = str(msg.get("bodyZh", ""))
		elif str(msg.get("senderId", "")) == "npc_xiaolan":
			rich_xiaolan = str(msg.get("bodyZh", ""))
	_assert(rich_qiang == "听老许说你鸟枪换炮了 开春省道查超载严 少塞两件 除夕早点歇 强", "Rich/van player receives Qiang C SMS")
	_assert(rich_xiaolan == "过年好。前两天又下雨，想起你在站檐下蹲着塞报纸的样子。瓷碗后来卖顺了吗？开春屯溪新茶下来前，可以早两天来。晓岚。", "Learned-wrap player receives Xiaolan B SMS")


func _test_slice_life_tracks_optional() -> void:
	var pack: Dictionary = _slice_pack()
	var state: Dictionary = StorageEngine.create_initial_state(pack, {"seed": 3})
	state["calendar"]["year"] = 2001
	state["calendar"]["month"] = 1
	state["calendar"]["day"] = 10
	state["calendar"]["season"] = "winter"
	var encounter: Dictionary = ((pack["lifeTracks"]["companionEncounters"] as Array)[0] as Dictionary)
	var choices: Array = []
	var raw_choices: Array = encounter["choices"]
	for i in range(raw_choices.size()):
		choices.append({
			"index": i,
			"labelZh": str((raw_choices[i] as Dictionary).get("labelZh", "")),
			"hasRisk": (raw_choices[i] as Dictionary).has("riskOutcome"),
		})
	state["pendingEvent"] = {
		"kind": "companion",
		"eventId": str(encounter["id"]),
		"titleZh": str(encounter["titleZh"]),
		"bodyZh": str(encounter["bodyZh"]),
		"speakerId": str(encounter.get("speakerId", "")),
		"choices": choices,
	}
	var engine: GameEngine = GameEngine.new(pack, state)
	var declined: Dictionary = engine.dispatch({"type": "RESOLVE_EVENT", "choiceIndex": 1})
	_assert(bool(declined.get("ok", false)), "Companion encounter polite decline resolves")
	_assert(state["storyFlags"].get("seed_romance_declined", false) == true, "Polite decline writes romanceDeclinedFlag")
	_assert((state["life"]["activeTracks"] as Array).is_empty(), "Companion decline never activates life tracks")
	_assert(str(state["life"]["partnerStatus"]) == "none", "Companion decline leaves partnerStatus none")
	var travel: Dictionary = engine.dispatch({"type": "TRAVEL_TO", "targetTownId": 1814870, "strategy": "highway"})
	_assert(bool(travel.get("ok", false)), "Trading/travel continues after declining companion content")
	_resolve_pending_for_test(engine)
	var summary: Dictionary = ChronicleEngine.build_act_summary(pack, state, (pack["eraTimeline"]["acts"] as Array)[0])
	_assert((summary.get("lifeSnapshotsZh", []) as Array).is_empty(), "Untouched optional life tracks produce no chronicle snapshots")


func _test_session_slice_integration() -> void:
	GameSession.reset_new_game(1)
	_assert(GameSession.current_year == 2000 and GameSession.current_month == 3 and GameSession.current_day == 1, "GameSession starts at 2000-03-01")
	_assert(GameSession.current_season == 0 and GameSession.cash == 600 and GameSession.capacity_kg == 30, "GameSession mirrors season/cash/capacity from engine")
	_assert(GameSession.current_town_key == "jinhua" and GameSession.format_calendar_date() == "2000年3月1日", "GameSession start town/date formatted")
	_assert(GameSession.get_current_weather_name() != "", "GameSession exposes current town weather name")
	_assert(GameSession.get_visibility("yiwu") == "rumored" and GameSession.get_visibility("jingdezhen") == "fog", "GameSession visibility uses engine fog/rumored rules")
	_assert(GameSession.get_buy_price("yiwu", "sundries_pack") == -1, "Rumored town also hides exact prices")
	var price_before: int = GameSession.get_buy_price("jinhua", "sundries_pack")
	var buy_res: Dictionary = GameSession.buy_one("sundries_pack", 1)
	_assert(bool(buy_res.get("ok", false)) and int(GameSession.cargo.get("sundries_pack", 0)) == 1, "GameSession.buy_one executes engine BUY_CARGO")
	_assert(GameSession.cash == 600 - price_before and GameSession.last_feedback == "", "Buy updates cash mirror, clears feedback and records ledger")
	_assert(GameSession.ledger_entries[GameSession.ledger_entries.size() - 1].find("进货 1 件") >= 0, "Buy appends one ledger line via baseline template")

	var ledger_before_fail: int = GameSession.ledger_entries.size()
	var no_cargo: Dictionary = GameSession.sell_one("daily_porcelain", 1)
	_assert(not bool(no_cargo.get("ok", true)) and str(no_cargo.get("error", "")) == "NO_CARGO" and GameSession.get_last_feedback() == "无货可售", "Sell with no cargo gives clear feedback")
	var too_many: Dictionary = GameSession.sell_one("sundries_pack", 2)
	_assert(not bool(too_many.get("ok", true)) and str(too_many.get("error", "")) == "INSUFFICIENT_CARGO" and GameSession.get_last_feedback() == "无货可售", "Sell beyond held qty gives clear feedback")
	_assert(GameSession.ledger_entries.size() == ledger_before_fail and int(GameSession.cargo.get("sundries_pack", 0)) == 1, "Failed trades do not write ledger or mutate state")

	GameSession.reset_new_game(1)
	var over_cap: Dictionary = GameSession.buy_one("sundries_pack", 10)
	_assert(not bool(over_cap.get("ok", true)) and str(over_cap.get("error", "")) == "OVER_CAPACITY" and GameSession.get_last_feedback() == "货舱已满", "Over-capacity buy gives clear feedback")
	_assert((GameSession.cargo as Dictionary).is_empty() and GameSession.cash == 600, "Over-capacity failure leaves state unchanged")

	GameSession.reset_new_game(1)
	GameSession.engine.get_state()["cash"] = 1
	GameSession.refresh_from_engine()
	var poor_buy: Dictionary = GameSession.buy_one("sundries_pack", 1)
	_assert(not bool(poor_buy.get("ok", true)) and str(poor_buy.get("error", "")) == "INSUFFICIENT_CASH" and GameSession.get_last_feedback() == "现银不足", "Insufficient cash gives clear feedback")
	_assert(int((GameSession.engine.get_state()["cargo"] as Array).size()) == 0, "Insufficient cash leaves cargo empty")

	GameSession.reset_new_game(1)
	var life_tracks: Dictionary = GameSession.get_scenario_pack().get("lifeTracks", {})
	var housing_id: String = str(((life_tracks["housingOptions"] as Array)[0] as Dictionary).get("id", ""))
	var housing_fail: Dictionary = GameSession.buy_housing_option(housing_id, "jinhua", true)
	_assert(not bool(housing_fail.get("ok", true)) and str(housing_fail.get("error", "")) == "INSUFFICIENT_CASH", "Optional housing cannot be bought without funds")
	_assert((GameSession.engine.get_state()["life"]["activeTracks"] as Array).is_empty(), "Optional life track stays inactive unless explicitly purchased")
	GameSession.engine.get_state()["cash"] = 100000
	GameSession.refresh_from_engine()
	var housing_ok: Dictionary = GameSession.buy_housing_option(housing_id, "jinhua", true)
	_assert(bool(housing_ok.get("ok", false)) and (GameSession.engine.get_state()["life"]["activeTracks"] as Array).has("housing"), "Explicit optional housing purchase activates housing track")
	GameSession.reset_new_game(1)


func _test_session_travel_and_events() -> void:
	GameSession.reset_new_game(1)
	var preview: Dictionary = GameSession.preview_travel_to("yiwu", "highway")
	_assert(not preview.is_empty() and int(preview.get("fromTownId", 0)) == 1805528 and int(preview.get("toTownId", 0)) == 1814870, "Travel preview maps Jinhua -> Yiwu")
	_assert(float(preview.get("distanceKm", 0)) > 45.0 and float(preview.get("distanceKm", 0)) < 52.0 and int(preview.get("estimatedDays", 0)) >= 5, "Travel preview distance/days from engine")
	_assert(int(preview.get("fareCost", 0)) > 0 and bool(preview.get("inRange", false)) and bool(preview.get("canAfford", false)), "Travel preview fare/range/affordability from engine")

	var signal_hits: Array = [0]
	var town_cb: Callable = func(_key: String, _norm: float) -> void: signal_hits[0] = int(signal_hits[0]) + 1
	GameSession.town_selected.connect(town_cb)
	var start: Dictionary = GameSession.start_travel("yiwu", 0, "highway")
	_assert(bool(start.get("ok", false)) and GameSession.is_traveling(), "start_travel commits engine travel and enters traveling state")
	_assert(GameSession.current_town_key == "yiwu" and int(float(GameSession.engine.get_state()["currentTownId"])) == 1814870, "Travel target committed to state atomically")
	_assert(GameSession.travel_target_key == "yiwu" and GameSession.travel_from_key == "jinhua", "Travel state records from/to consistently")
	_assert(GameSession.ledger_entries[GameSession.ledger_entries.size() - 1].find("抵达义乌") >= 0, "Travel appends arrival ledger line once")
	var busy_date: String = GameSession.format_calendar_date()
	var busy_cash: int = GameSession.cash
	GameSession.select_town("hangzhou", 0.5)
	_assert(int(signal_hits[0]) == 0, "Selection of another town is ignored while traveling")
	var busy_travel: Dictionary = GameSession.start_travel("zhuji", 0, "highway")
	_assert(not bool(busy_travel.get("ok", true)) and str(busy_travel.get("error", "")) == "TRAVEL_IN_PROGRESS" and GameSession.get_last_feedback() == "正在赶路，抵达后再定下一站", "Second travel is blocked during animation with feedback")
	var busy_buy: Dictionary = GameSession.buy_one("sundries_pack", 1)
	_assert(not bool(busy_buy.get("ok", true)) and str(busy_buy.get("error", "")) == "TRAVEL_IN_PROGRESS", "Trade is blocked while traveling")
	_assert(not bool(GameSession.get_town_stage_context("yiwu").get("has_event", true)), "Pending arrival event is not exposed until animation completes")
	GameSession.complete_travel_to("yiwu", 0)
	_assert(not GameSession.is_traveling() and GameSession.cash == busy_cash and GameSession.format_calendar_date() == busy_date, "complete_travel_to is idempotent (no double date/cash application)")
	GameSession.select_town("yiwu", 0.5)
	_assert(int(signal_hits[0]) == 1, "Town selection flows after travel completes")
	GameSession.town_selected.disconnect(town_cb)

	var yiwu_ctx: Dictionary = GameSession.get_town_stage_context("yiwu")
	_assert(bool(yiwu_ctx.get("has_event", false)) and str((yiwu_ctx.get("event") as Dictionary).get("kind", "")) == "npc_arc" and str((yiwu_ctx.get("event") as Dictionary).get("eventId", "")) == "qiang_first_meet", "Yiwu arrival exposes pending Qiang arc context")
	_assert(str(yiwu_ctx.get("npc_id", "")) == "npc_qiang" and str(yiwu_ctx.get("speaker_name", "")) == "强哥", "Yiwu context carries npc_id and speaker")
	var event_choices: Array = (yiwu_ctx["event"] as Dictionary).get("choices", [])
	_assert(event_choices.size() == 3 and str((event_choices[0] as Dictionary).get("labelZh", "")) == "跟去后排看看成色", "Yiwu context carries event choices")
	var ledger_before_resolve: int = GameSession.ledger_entries.size()
	var resolved: Dictionary = GameSession.resolve_pending_event(1)
	_assert(bool(resolved.get("ok", false)) and GameSession.get_pending_event() == null, "Resolve choice clears engine pending event")
	_assert(GameSession.ledger_entries.size() == ledger_before_resolve + 1 and GameSession.ledger_entries[ledger_before_resolve] == "行，逛完觉得我没坑你再来。", "Event outcome recorded to ledger exactly once")
	_assert(absf(float(GameSession.engine.get_state()["npcContacts"]["npc_qiang"]["trustScore"]) - 2.0) < 0.001, "Choice result writes hidden trust into engine state")
	var ledger_after_resolve: int = GameSession.ledger_entries.size()
	var duplicate: Dictionary = GameSession.resolve_pending_event(1)
	_assert(not bool(duplicate.get("ok", true)) and str(duplicate.get("error", "")) == "NO_PENDING_EVENT" and GameSession.ledger_entries.size() == ledger_after_resolve, "Repeat resolve is rejected and does not duplicate ledger")
	var next_travel: Dictionary = GameSession.start_travel("zhuji", 0, "highway")
	_assert(bool(next_travel.get("ok", false)), "Travel resumes after event is resolved")
	GameSession.complete_travel_to("zhuji", 0)

	GameSession.reset_new_game(1)
	var ctx_jinhua: Dictionary = GameSession.get_town_stage_context("jinhua")
	var ctx_yiwu: Dictionary = GameSession.get_town_stage_context("yiwu")
	var ctx_jdz: Dictionary = GameSession.get_town_stage_context("jingdezhen")
	var ctx_lishui: Dictionary = GameSession.get_town_stage_context("lishui")
	_assert(str(ctx_jinhua.get("npc_id", "x")) == "" and str(ctx_jinhua.get("speaker_name", "")) == "金华", "Jinhua context has no NPC")
	_assert(str(ctx_yiwu.get("npc_id", "")) == "npc_qiang" and str(ctx_yiwu.get("speaker_name", "")) == "强哥", "Yiwu context NPC is Qiang")
	_assert(str(ctx_jdz.get("npc_id", "")) == "npc_xiaolan" and str(ctx_jdz.get("speaker_name", "")) == "苏晓岚" and str(ctx_jdz.get("speaker_name", "")) != "强哥", "Jingdezhen context NPC is Xiaolan, never Qiang")
	_assert(str(ctx_lishui.get("npc_id", "x")) == "" and str(ctx_lishui.get("speaker_name", "")) == "丽水", "Lishui context has no NPC and shows town name")


func _test_session_save_load_and_era() -> void:
	GameSession.reset_new_game(1)
	var base_date: String = GameSession.format_calendar_date()
	GameSession.set_era_year(2018)
	_assert(GameSession.current_year == 2000 and GameSession.current_month == 3 and GameSession.current_day == 1, "Era lighting switch does not alter calendar date")
	_assert(GameSession.format_calendar_date() == base_date and int(float(GameSession.engine.get_state()["calendar"]["year"])) == 2000, "Era switch leaves engine calendar untouched")
	_assert(str(GameSession.get_era_info().get("label", "")).find("2018") >= 0, "Era lighting info reflects debug year 2018")
	GameSession.set_era_year(2008)
	_assert(GameSession.format_calendar_date() == base_date and str(GameSession.get_era_info().get("label", "")).find("2008") >= 0, "Second era lighting switch still leaves date untouched")
	GameSession.clear_era_override()

	GameSession.reset_new_game(1)
	var travel: Dictionary = GameSession.start_travel("yiwu", 0, "highway")
	_assert(bool(travel.get("ok", false)), "Save test travel succeeds")
	GameSession.complete_travel_to("yiwu", 0)
	var resolved: Dictionary = GameSession.resolve_pending_event(2)
	_assert(bool(resolved.get("ok", false)), "Save test event resolves")
	var bought: Dictionary = GameSession.buy_one("sundries_pack", 1)
	_assert(bool(bought.get("ok", false)), "Save test buy succeeds")
	var snap_town: String = GameSession.current_town_key
	var snap_date: String = GameSession.format_calendar_date()
	var snap_cash: int = GameSession.cash
	var snap_trust: float = float(GameSession.engine.get_state()["npcContacts"]["npc_qiang"]["trustScore"])
	var saved_text: String = GameSession.export_save_text()
	var parsed: Variant = JSON.parse_string(saved_text)
	_assert(parsed is Dictionary and int(float((parsed as Dictionary).get("saveVersion", 0))) == 4 and str((parsed as Dictionary).get("scenarioId", "")) == "cn-2000", "Exported save text uses SAVE_VERSION=4 and cn-2000 scenarioId")

	GameSession.reset_new_game(2)
	_assert(GameSession.current_town_key == "jinhua" and GameSession.cash == 600, "Reset returns to fresh initial state")
	var imported: Dictionary = GameSession.import_save_text(saved_text)
	_assert(str(imported.get("status", "")) == "ok", "Import valid save returns ok")
	_assert(GameSession.current_town_key == snap_town and GameSession.format_calendar_date() == snap_date and GameSession.cash == snap_cash, "Import restores town/date/cash")
	_assert(int(GameSession.cargo.get("sundries_pack", 0)) == 1 and absf(float(GameSession.engine.get_state()["npcContacts"]["npc_qiang"]["trustScore"]) - snap_trust) < 0.001, "Import restores cargo and hidden NPC trust")
	_assert(GameSession.get_pending_event() == null and not GameSession.is_traveling(), "Import clears pending event and travel lock")

	var corrupt: Dictionary = GameSession.import_save_text("{not-json")
	_assert(str(corrupt.get("status", "")) == "corrupt_reset" and GameSession.current_town_key == "jinhua" and GameSession.format_calendar_date() == "2000年3月1日" and GameSession.cash == 600, "Corrupt save falls back to fresh initial state")
	var old_json: String = JSON.stringify({
		"saveVersion": 3,
		"scenarioId": "cn-2000",
		"cash": 9999,
		"currentTownId": 1814870,
		"calendar": {"year": 2001, "month": 1, "day": 1},
	})
	var migrated: Dictionary = GameSession.import_save_text(old_json)
	_assert(str(migrated.get("status", "")) == "migrated_reset" and GameSession.current_town_key == "jinhua" and GameSession.cash == 600, "Old SAVE_VERSION migrates to fresh initial state")

	GameSession.reset_new_game(1)
	GameSession.start_travel("yiwu", 0, "highway")
	GameSession.complete_travel_to("yiwu", 0)
	_assert(bool(GameSession.resolve_pending_event(1).get("ok", false)), "File save test resolves arrival event")
	var file_buy: Dictionary = GameSession.buy_one("sundries_pack", 1)
	_assert(bool(file_buy.get("ok", false)), "File save test buy succeeds")
	var tmp_path: String = "user://__slice2000_test_save.json"
	var save_result: Dictionary = GameSession.save_game(tmp_path)
	_assert(bool(save_result.get("ok", false)) and str(save_result.get("status", "")) == "ok", "save_game writes save file")
	GameSession.reset_new_game(5)
	var load_result: Dictionary = GameSession.load_game(tmp_path)
	_assert(str(load_result.get("status", "")) == "ok" and GameSession.current_town_key == "yiwu" and int(GameSession.cargo.get("sundries_pack", 0)) == 1, "load_game restores state from file")
	var abs_path: String = ProjectSettings.globalize_path(tmp_path)
	if FileAccess.file_exists(tmp_path):
		DirAccess.remove_absolute(abs_path)

	GameSession.reset_new_game(1)
	var seasons_seen: Dictionary = {}
	seasons_seen[GameSession.current_season] = true
	var guard: int = 0
	var wait_ok: bool = true
	while not bool(GameSession.engine.get_state()["completed"]) and guard < 40:
		guard += 1
		var adv: Dictionary = GameSession.advance_days(30)
		if not bool(adv.get("ok", false)):
			wait_ok = false
			printerr("    session advance failed: %s" % str(adv.get("error", "")))
		seasons_seen[GameSession.current_season] = true
	_assert(wait_ok and bool(GameSession.engine.get_state()["completed"]), "GameSession advances to SLICE conclusion")
	_assert(GameSession.current_year == 2001 and GameSession.current_month == 4 and GameSession.current_day == 30 and GameSession.format_calendar_date() == "2001年4月30日", "GameSession mirrors final slice date 2001-04-30")
	_assert(seasons_seen.has(0) and seasons_seen.has(1) and seasons_seen.has(2) and seasons_seen.has(3), "GameSession sees four seasons")
	var sms_q: int = 0
	var sms_x: int = 0
	for raw in GameSession.engine.get_state()["phoneInbox"]:
		var msg: Dictionary = raw
		if str(msg.get("channel", "")) != "new_year":
			continue
		if str(msg.get("senderId", "")) == "npc_qiang":
			sms_q += 1
		elif str(msg.get("senderId", "")) == "npc_xiaolan":
			sms_x += 1
	_assert(sms_q == 1 and sms_x == 1, "GameSession receives 2001 new-year SMS from both core characters")
	_assert((GameSession.engine.get_state()["life"]["activeTracks"] as Array).is_empty(), "GameSession never forces optional life tracks")
	GameSession.reset_new_game(1)


func _test_session_season_weather_sync() -> void:
	GameSession.reset_new_game(1)
	var before_date: String = GameSession.format_calendar_date()
	GameSession.set_season(3)
	_assert(GameSession.format_calendar_date() == before_date and GameSession.current_season == 0, "Season stamp preview never mutates calendar date or engine season")
	_assert(int(float(GameSession.engine.get_state()["calendar"]["month"])) == 3 and str(GameSession.engine.get_state()["calendar"]["season"]) == "spring", "Engine calendar stays in spring after season preview")
	var adv1: Dictionary = GameSession.advance_days(90)
	_assert(bool(adv1.get("ok", false)) and GameSession.current_year == 2000 and GameSession.current_month == 6 and GameSession.current_day == 1, "Advancing 90 days reaches 2000-06-01")
	_assert(GameSession.current_season == 1 and GameSession.current_month == 6, "GameSession season mirror updates to summer")
	var weather_ids: Array = []
	for raw in (GameSession.get_scenario_pack()["weather"] as Dictionary)["weathers"]:
		weather_ids.append(str((raw as Dictionary).get("id", "")))
	var active_weathers: Dictionary = GameSession.engine.get_state()["activeWeatherByZone"]
	var weather_ok: bool = active_weathers.size() == 6
	for key in active_weathers.keys():
		if not weather_ids.has(str(active_weathers[key])):
			weather_ok = false
	_assert(weather_ok, "All 6 climate zones roll valid weather on season change")
	_assert(weather_ids.has(GameSession.get_current_weather_id()) and GameSession.get_current_weather_name() != "", "Current town weather reflects engine season roll")
	var adv2: Dictionary = GameSession.advance_days(90)
	_assert(bool(adv2.get("ok", false)) and GameSession.current_month == 9 and GameSession.current_season == 2, "Advancing to 2000-09 updates season mirror to autumn")
	var adv3: Dictionary = GameSession.advance_days(90)
	_assert(bool(adv3.get("ok", false)) and GameSession.current_month == 12 and GameSession.current_season == 3, "Advancing to 2000-12 updates season mirror to winter")
	GameSession.reset_new_game(1)


func _collect_control_texts(node: Node) -> Array:
	var out: Array = []
	if node is Label:
		out.append((node as Label).text)
	elif node is Button:
		out.append((node as Button).text)
	for child in node.get_children():
		out.append_array(_collect_control_texts(child))
	return out


func _test_town_stage_context_and_choices() -> void:
	GameSession.reset_new_game(1)
	var stage: Control = load("res://scenes/town/town_stage.tscn").instantiate()
	add_child(stage)
	_assert(stage.get_town_key() == "jinhua" and stage.get_current_npc_id() == "", "Town stage starts with current town context (Jinhua, no NPC)")
	_assert(stage.get_speaker_name() == "金华" and stage.get_location_text().find("金华") >= 0 and stage.get_location_text().find("义乌") < 0, "Town stage location/speaker follow town_key")
	_assert(stage.get_choice_count() == 0 and not stage.is_awaiting_choice() and not stage.is_return_locked(), "Non-event town has return option unlocked")
	_assert(not stage.is_portrait_card_visible(), "Non-NPC town shows no character card")
	var probe_found: bool = false
	for text_raw in _collect_control_texts(stage):
		var text: String = str(text_raw)
		if text.find("试片") >= 0 or text.find("清线") >= 0 or text.find("粗墨") >= 0 or text.find("Tab") >= 0:
			probe_found = true
	_assert(not probe_found, "Town stage player path has no three-probe tabs or labels")

	# Keyboard/confirm dialogue flow on a non-event town.
	var return_hits: Array = [0]
	var return_cb: Callable = func() -> void: return_hits[0] = int(return_hits[0]) + 1
	stage.request_return_to_map.connect(return_cb)
	stage.open_context(GameSession.get_town_stage_context("jinhua"))
	_assert(not stage.is_dialogue_complete(), "Dialogue starts typewriter animation")
	stage._on_confirm_key()
	_assert(stage.is_dialogue_complete(), "Confirm key fast-forwards dialogue when incomplete")
	_assert(int(return_hits[0]) == 0, "First confirm only fast-forwards dialogue")
	stage._on_confirm_key()
	_assert(int(return_hits[0]) == 1, "Confirm key on completed non-event dialogue returns to map")
	stage.request_return_to_map.disconnect(return_cb)

	# Travel to Yiwu and consume pending Qiang arc through town stage.
	_assert(bool(GameSession.start_travel("yiwu", 0, "highway").get("ok", false)), "Town stage test travels to Yiwu")
	GameSession.complete_travel_to("yiwu", 0)
	GameSession.select_town("yiwu", 0.5)
	var ctx_yiwu: Dictionary = GameSession.get_town_stage_context("yiwu")
	stage.open_context(ctx_yiwu)
	_assert(stage.get_town_key() == "yiwu" and stage.get_current_npc_id() == "npc_qiang", "Town stage receives yiwu town_key and npc_qiang")
	_assert(stage.get_speaker_name() == "强哥" and stage.get_speaker_role().find("义乌篁园市场二楼边角档口") >= 0, "Town stage shows Qiang name/role context")
	_assert(stage.get_location_text().find("义乌") >= 0 and stage.get_location_text().find(GameSession.format_calendar_date()) >= 0, "Town stage location plate follows town/date context")
	_assert(stage.get_choice_count() == 3 and stage.get_choice_label(0) == "跟去后排看看成色" and stage.get_choice_label(1) == "谢过，自己再转一圈比价" and stage.get_choice_label(2) == "反问他为什么白指这条路", "Town stage renders pending event choice labels")
	_assert(stage.is_awaiting_choice() and not stage.is_choice_locked() and stage.is_return_locked(), "Pending event choices await one-shot confirmation")
	_assert(stage.get_displayed_text().find("过道窄得两个编织袋错不过身。") >= 0, "Town stage displays approved sample dialogue")
	_assert(stage.is_portrait_card_visible(), "Qiang paper card is visible")
	if ResourceLoader.exists("res://assets/hd/portraits/qiang_2000_ink_base.png"):
		_assert(stage.get_portrait_texture_path() == "res://assets/hd/portraits/qiang_2000_ink_base.png" and stage.is_portrait_mul_blend(), "Qiang ink_base uses MUL blend on portrait child only")
	elif ResourceLoader.exists("res://assets/hd/portraits/qiang_2000_ink_cutout_2.png"):
		_assert(stage.get_portrait_texture_path() == "res://assets/hd/portraits/qiang_2000_ink_cutout_2.png" and not stage.is_portrait_mul_blend(), "Qiang fallback cutout uses normal transparent blend")
	_assert(stage.fast_forward_dialogue() and stage.is_dialogue_complete() and not stage.fast_forward_dialogue(), "Dialogue fast-forward completes reveal once")
	stage.select_choice(1)
	_assert(stage.get_selected_choice() == 1 and stage.get_selected_choice_label() == "谢过，自己再转一圈比价", "Keyboard/hover selection updates selected choice")
	var ledger_before: int = GameSession.ledger_entries.size()
	stage._on_confirm_key()
	_assert(not stage.is_awaiting_choice() and stage.is_choice_locked() and not stage.is_return_locked(), "Confirm resolves one-shot event and unlocks return")
	_assert(stage.is_choice_button_disabled(0) and stage.is_choice_button_disabled(1) and stage.is_choice_button_disabled(2), "All choice buttons disabled after submission")
	_assert(stage.get_last_outcome_text() == "行，逛完觉得我没坑你再来。", "Town stage shows approved outcome text")
	_assert(GameSession.get_pending_event() == null and GameSession.ledger_entries.size() == ledger_before + 1 and GameSession.ledger_entries[ledger_before] == "行，逛完觉得我没坑你再来。", "Result enters engine state and ledger exactly once")
	_assert(absf(float(GameSession.engine.get_state()["npcContacts"]["npc_qiang"]["trustScore"]) - 2.0) < 0.001, "Resolved choice writes engine state/event")
	stage.confirm_selected_choice()
	_assert(GameSession.ledger_entries.size() == ledger_before + 1, "Second confirm does not re-submit or re-write ledger")
	var dup_resolve: Dictionary = GameSession.resolve_pending_event(1)
	_assert(not bool(dup_resolve.get("ok", true)) and GameSession.ledger_entries.size() == ledger_before + 1, "Repeated engine resolve rejected without ledger duplication")

	# Xiaolan missing art must not fall back to Qiang.
	GameSession.reset_new_game(1)
	stage.open_context(GameSession.get_town_stage_context("jingdezhen"))
	_assert(stage.get_town_key() == "jingdezhen" and stage.get_current_npc_id() == "npc_xiaolan", "Town stage receives jingdezhen town_key and npc_xiaolan")
	_assert(stage.get_speaker_name() == "苏晓岚" and stage.get_speaker_name() != "强哥", "Xiaolan context never substitutes Qiang")
	_assert(stage.get_location_text().find("景德镇") >= 0 and stage.get_location_text().find("义乌") < 0, "Jingdezhen location plate differs from Yiwu")
	_assert(stage.get_displayed_text().find("跨省窑口 · 苏晓岚常驻地") >= 0, "No-event town shows approved SLICE town lore")
	_assert(stage.is_portrait_card_visible(), "Xiaolan paper card shell is visible")
	var xiaolan_path: String = stage.get_portrait_texture_path()
	_assert(xiaolan_path.find("qiang") < 0, "Xiaolan portrait path never points to Qiang art")
	if not ResourceLoader.exists("res://assets/hd/portraits/xiaolan_2000_ink_base.png"):
		_assert(xiaolan_path == "", "Missing Xiaolan base art leaves portrait blank")
	else:
		_assert(xiaolan_path == "res://assets/hd/portraits/xiaolan_2000_ink_base.png" and stage.is_portrait_mul_blend(), "Present Xiaolan base art uses MUL blend")

	stage.open_context(GameSession.get_town_stage_context("lishui"))
	_assert(stage.get_current_npc_id() == "" and stage.get_speaker_name() == "丽水" and not stage.is_portrait_card_visible(), "Non-NPC town hides character card")
	stage.open_context(GameSession.get_town_stage_context("jinhua"))

	# Reach Jingdezhen through in-range hops and resolve Xiaolan arc via stage.
	GameSession.reset_new_game(1)
	var hops: Array = ["quzhou", "tunxi", "jingdezhen"]
	var hops_ok: bool = true
	for key_raw in hops:
		var key: String = str(key_raw)
		if GameSession.get_pending_event() is Dictionary:
			var pending_ev: Dictionary = GameSession.get_pending_event()
			GameSession.resolve_pending_event(_slice_pending_choice_index(pending_ev))
		var preview_raw: Variant = GameSession.preview_travel_to(key, "highway")
		if not (preview_raw is Dictionary) or not bool((preview_raw as Dictionary).get("inRange", false)):
			hops_ok = false
			break
		var travel: Dictionary = GameSession.start_travel(key, 0, "highway")
		if not bool(travel.get("ok", false)):
			hops_ok = false
			break
		GameSession.complete_travel_to(key, 0)
		if GameSession.get_pending_event() is Dictionary:
			var pending_ev2: Dictionary = GameSession.get_pending_event()
			var ev_id: String = str(pending_ev2.get("eventId", ""))
			if not (key == "jingdezhen" and ev_id == "xiaolan_first_meet"):
				GameSession.resolve_pending_event(_slice_pending_choice_index(pending_ev2))
	_assert(hops_ok, "GameSession can reach Jingdezhen via Quzhou/Tunxi hops with starter range")
	var jd_ctx: Dictionary = GameSession.get_town_stage_context("jingdezhen")
	_assert(bool(jd_ctx.get("has_event", false)) and str((jd_ctx.get("event") as Dictionary).get("eventId", "")) == "xiaolan_first_meet", "Jingdezhen arrival exposes Xiaolan arc")
	stage.open_context(jd_ctx)
	_assert(stage.get_choice_count() == 2 and stage.get_choice_label(0) == "坐下跟着她学十字捆法" and stage.get_choice_label(1) == "塞给她五块钱想直接买捆麻绳赶十点班车", "Town stage renders Xiaolan sample choices")
	_assert(stage.get_displayed_text().find("进站前最后三公里全是坑洼碎石") >= 0, "Town stage displays approved Xiaolan sample dialogue")
	var day_before: int = GameSession.current_day
	var ledger_before_x: int = GameSession.ledger_entries.size()
	stage.select_choice(0)
	stage.confirm_selected_choice()
	_assert(GameSession.engine.get_state()["storyFlags"].get("flag_xiaolan_wrap_learned", false) == true, "Xiaolan choice writes flag_xiaolan_wrap_learned via engine")
	_assert(stage.get_last_outcome_text() == "耽误半天行程，省下破损" and GameSession.ledger_entries.size() == ledger_before_x + 1, "Xiaolan choice result recorded once")
	_assert(GameSession.current_day == day_before + 1, "Xiaolan wrap choice delayDays applied to calendar once")
	stage.confirm_selected_choice()
	_assert(GameSession.ledger_entries.size() == ledger_before_x + 1 and GameSession.current_day == day_before + 1, "Repeated confirm after Xiaolan choice does nothing")

	remove_child(stage)
	stage.free()
	GameSession.reset_new_game(1)


func _test_grand_map_hud_and_feedback() -> void:
	GameSession.reset_new_game(1)
	var map: Control = load("res://scenes/map/grand_map.tscn").instantiate()
	add_child(map)
	var hud: String = map.get_hud_text()
	_assert(hud.find("2000年3月1日") >= 0 and hud.find("春季 · 细雨") >= 0 and hud.find("落脚 金华") >= 0 and hud.find("现银 ¥600") >= 0, "Map HUD reflects engine date/season/town/cash")
	GameSession.set_era_year(2018)
	_assert(map.get_hud_text() == hud and GameSession.format_calendar_date() == "2000年3月1日", "Debug era lighting does not alter map HUD date")
	GameSession.clear_era_override()
	map.open_slip_for_town("jinhua", 0.7)
	var sell_fail: Dictionary = GameSession.sell_one("sundries_pack", 1)
	_assert(not bool(sell_fail.get("ok", true)) and map.get_feedback_text() == "无货可售" and map.is_feedback_visible(), "Map displays failure feedback for no cargo")
	var buy_ok: Dictionary = GameSession.buy_one("sundries_pack", 1)
	_assert(bool(buy_ok.get("ok", false)) and map.get_feedback_text() == "" and not map.is_feedback_visible(), "Successful trade clears map feedback")
	_assert(map.get_hud_text().find("现银 ¥%d" % GameSession.cash) >= 0, "Map HUD updates after trade state change")

	GameSession.reset_new_game(1)
	map.open_slip_for_town("yiwu", 0.2)
	var travel: Dictionary = GameSession.start_travel("yiwu", 0, "highway")
	_assert(bool(travel.get("ok", false)) and GameSession.is_traveling(), "Map travel start commits engine travel")
	map.open_slip_for_town("zhuji", 0.2)
	_assert(map.get_selected_town_key() == "yiwu", "Map slip stays locked on travel target while traveling")
	GameSession.select_town("zhuji", 0.2)
	_assert(map.get_selected_town_key() == "yiwu", "Map ignores third-town selection while traveling")
	GameSession.complete_travel_to("yiwu", 0)
	GameSession.select_town("yiwu", 0.2)
	_assert(map.get_selected_town_key() == "yiwu", "Map selection matches completed travel target")
	var hud_after: String = map.get_hud_text()
	_assert(hud_after.find("落脚 义乌") >= 0 and hud_after.find(GameSession.format_calendar_date()) >= 0, "Map HUD updates to arrived town/date")
	_assert(GameSession.current_month == int(float(GameSession.engine.get_state()["calendar"]["month"])) and GameSession.current_day == int(float(GameSession.engine.get_state()["calendar"]["day"])), "HUD mirrors engine calendar after travel")

	GameSession.reset_new_game(1)
	var hud_before_wait: String = map.get_hud_text()
	var adv: Dictionary = GameSession.advance_days(30)
	_assert(bool(adv.get("ok", false)) and map.get_hud_text().find("2000年4月1日") >= 0 and map.get_hud_text() != hud_before_wait, "Map HUD syncs after calendar advance")
	_assert(map.get_hud_text().find(GameSession.get_season_name_idx(GameSession.current_season)) >= 0, "Map HUD season matches engine state")

	remove_child(map)
	map.free()
	GameSession.reset_new_game(1)
