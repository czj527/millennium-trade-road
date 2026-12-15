class_name StorageEngine
extends RefCounted
## Deterministic initial state, serialization and SAVE_VERSION=4 sanitize/fallback.
## 1-to-1 port of src/engine/storage.ts (never trusts raw save data).

const SAVE_VERSION: int = 4
const SAVE_STORAGE_KEY: String = "millennium_trade_cn_v4"


static func _has_num(arr: Array, value: Variant) -> bool:
	for item in arr:
		if CoreUtil.num_equals(item, value):
			return true
	return false


static func _valid_town_id(pack: Dictionary, value: Variant) -> Variant:
	if not CoreUtil.is_finite_num(value):
		return null
	var f: float = float(value)
	if floor(f) != f:
		return null
	for raw in pack.get("townsGeo", []):
		var town: Dictionary = raw
		if CoreUtil.num_equals(town.get("id"), value):
			return int(float(town.get("id", 0)))
	return null


static func _vehicle_exists(pack: Dictionary, vehicle_id: String) -> bool:
	for raw in pack.get("vehicles", []):
		var vehicle: Dictionary = raw
		if str(vehicle.get("id", "")) == vehicle_id:
			return true
	return false


static func _commodity_exists(pack: Dictionary, commodity_id: String) -> bool:
	for raw in pack.get("commodities", []):
		var commodity: Dictionary = raw
		if str(commodity.get("id", "")) == commodity_id:
			return true
	return false


## Initial deterministic state; initial weather rolled once for the starting season.
static func create_initial_state(pack: Dictionary, options: Dictionary = {}) -> Dictionary:
	var timeline: Dictionary = pack.get("eraTimeline", {})
	var economy: Dictionary = pack.get("economy", {})
	var seed_value: int = 1
	if options.has("seed") and options["seed"] != null:
		if CoreUtil.is_finite_num(options["seed"]):
			seed_value = int(float(options["seed"]))
		else:
			seed_value = 0

	var home_town_id: Variant = economy.get("defaultStartTownId", 0)
	if options.has("homeTownId") and options["homeTownId"] != null:
		for raw in pack.get("townsGeo", []):
			var candidate_town: Dictionary = raw
			if CoreUtil.num_equals(candidate_town.get("id"), options["homeTownId"]):
				home_town_id = candidate_town.get("id")
				break
	var home_raw: Variant = MarketEngine.get_town_geo(pack, home_town_id)
	if not (home_raw is Dictionary):
		push_error("createInitialState: 起始城镇不在 townsGeo 中")
		return {}
	var home: Dictionary = home_raw
	var home_id: int = int(float(home.get("id", 0)))

	var start_year: int = int(float(timeline.get("startYear", 0)))
	var start_month: int = int(float(timeline.get("startMonth", 1)))
	var act: Dictionary = CalendarEngine.find_act_for_year(timeline, start_year)
	var calendar: Dictionary = {
		"year": start_year,
		"month": start_month,
		"day": 1,
		"season": CalendarEngine.get_season_for_month(start_month),
		"totalDaysElapsed": 0,
		"currentActId": str(act.get("id", "")),
		"phoneDevice": str(act.get("phoneDevice", "")),
	}

	var revealed: Array = [home_id]
	var by_distance: Array = []
	var index: int = 0
	for raw in pack.get("townsGeo", []):
		var town: Dictionary = raw
		by_distance.append({
			"town": town,
			"distance": TravelEngine.haversine_km(
				float(home.get("lon", 0)), float(home.get("lat", 0)),
				float(town.get("lon", 0)), float(town.get("lat", 0))
			),
			"order": index,
		})
		index += 1
	by_distance.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		var da: float = float(a["distance"])
		var db: float = float(b["distance"])
		if da == db:
			return int(a["order"]) < int(b["order"])
		return da < db
	)
	for item in by_distance:
		var tid: int = int(float((item["town"] as Dictionary).get("id", 0)))
		if float(item["distance"]) <= float(economy.get("initialRevealRadiusKm", 0)) and not _has_num(revealed, tid):
			revealed.append(tid)
	var min_revealed: int = int(float(economy.get("initialMinRevealedCount", 0)))
	for item in by_distance:
		if revealed.size() >= min_revealed:
			break
		var tid: int = int(float((item["town"] as Dictionary).get("id", 0)))
		if not _has_num(revealed, tid):
			revealed.append(tid)

	var npc_contacts: Dictionary = {}
	for raw in pack.get("npcs", []):
		var npc: Dictionary = raw
		var npc_id: String = str(npc.get("id", ""))
		npc_contacts[npc_id] = {
			"npcId": npc_id,
			"met": float(npc.get("introYear", 0)) <= float(start_year),
			"trustScore": 0,
			"favorCooldownDays": 0,
			"triggeredArcNodeIds": [],
			"friendLoanBalance": 0,
		}

	var weather_pack: Dictionary = pack.get("weather", {})
	var default_weather: String = str(weather_pack.get("defaultWeatherId", ""))
	var active_weather: Dictionary = {
		"south_coast": default_weather,
		"jiangnan": default_weather,
		"north_plain": default_weather,
		"northeast": default_weather,
		"southwest": default_weather,
		"northwest": default_weather,
	}

	var state: Dictionary = {
		"saveVersion": SAVE_VERSION,
		"scenarioId": str(pack.get("id", "")),
		"seed": seed_value,
		"rngState": DeterministicRng.derive_rng_state(seed_value),
		"playerName": "旅商",
		"homeTownId": home_id,
		"currentTownId": home_id,
		"cash": economy.get("startingCash", 0),
		"vehicleId": str(economy.get("startingVehicleId", "")),
		"calendar": calendar,
		"visitedTownIds": [home_id],
		"revealedTownIds": revealed,
		"cargo": [],
		"activeWeatherByZone": active_weather,
		"routeHeat": {},
		"activeShocks": [],
		"activeTripBuffs": {"bypassWeather": false, "cargoProtectionPct": 0},
		"townStocks": {},
		"npcContacts": npc_contacts,
		"storyFlags": {},
		"triggeredEventIds": [],
		"triggeredPhoneTemplateIds": [],
		"lastNewYearGreetingYear": 0,
		"phoneInbox": [],
		"previewedNewsTemplateId": null,
		"pendingEvent": null,
		"life": {
			"activeTracks": [],
			"ownedHousing": [],
			"ownedCarIds": [],
			"partnerStatus": "none",
			"romanceOptedOut": false,
			"childCount": 0,
			"familyLog": [],
		},
		"chronicle": [],
		"actSummaries": [],
		"stats": {
			"totalTrips": 0,
			"totalDistanceKm": 0,
			"totalRevenue": 0,
			"totalProfit": 0,
			"bestTradeProfit": 0,
			"bestTradeLabelZh": "",
		},
		"actStartCash": economy.get("startingCash", 0),
		"completed": false,
	}

	WeatherEngine.roll_all_zone_weather(pack, str(calendar["season"]), state)
	return state


static func serialize_state(state: Dictionary) -> String:
	return JSON.stringify(state, "", false, true)


static func _sanitize_chronicle_entries(
	value: Variant,
	fallback_year: int,
	fallback_month: int,
	fallback_act_id: String
) -> Array:
	var out: Array = []
	if not (value is Array):
		return out
	for raw in value:
		if not (raw is Dictionary):
			continue
		var item: Dictionary = raw
		if typeof(item.get("tag")) != TYPE_STRING or typeof(item.get("textZh")) != TYPE_STRING:
			continue
		var entry: Dictionary = {
			"year": int(float(CoreUtil.finite_number(item.get("year", fallback_year), fallback_year))),
			"month": int(float(CoreUtil.finite_number(item.get("month", fallback_month), fallback_month))),
			"actId": str(item["actId"]) if typeof(item.get("actId")) == TYPE_STRING else fallback_act_id,
			"tag": str(item["tag"]),
			"textZh": str(item["textZh"]),
		}
		if typeof(item.get("textEn")) == TYPE_STRING:
			entry["textEn"] = str(item["textEn"])
		out.append(entry)
	return out


static func _sanitize_phone_inbox(
	value: Variant,
	fallback_year: int,
	fallback_month: int,
	fallback_day: int
) -> Array:
	var out: Array = []
	if not (value is Array):
		return out
	for raw in value:
		if not (raw is Dictionary):
			continue
		var item: Dictionary = raw
		if typeof(item.get("uid")) != TYPE_STRING or typeof(item.get("templateId")) != TYPE_STRING:
			continue
		var channel: String = str(item.get("channel", ""))
		if not NpcContacts.PHONE_CHANNELS.has(channel):
			continue
		if typeof(item.get("bodyZh")) != TYPE_STRING:
			continue
		var sent_at: Dictionary = {}
		if item.get("sentAt") is Dictionary:
			sent_at = item["sentAt"]
		var record: Dictionary = {
			"uid": str(item["uid"]),
			"templateId": str(item["templateId"]),
			"channel": channel,
			"senderId": str(item["senderId"]) if typeof(item.get("senderId")) == TYPE_STRING else "",
			"sentAt": {
				"year": int(float(CoreUtil.finite_number(sent_at.get("year", fallback_year), fallback_year))),
				"month": clampi(int(float(CoreUtil.finite_number(sent_at.get("month", fallback_month), fallback_month))), 1, 12),
				"day": maxi(1, int(float(CoreUtil.finite_number(sent_at.get("day", fallback_day), fallback_day)))),
			},
			"bodyZh": str(item["bodyZh"]),
			"read": CoreUtil.is_true_exact(item.get("read", false)),
		}
		if typeof(item.get("titleZh")) == TYPE_STRING:
			record["titleZh"] = str(item["titleZh"])
		out.append(record)
	return out


static func _sanitize_act_summaries(value: Variant, fallback_year: int, fallback_month: int) -> Array:
	var out: Array = []
	if not (value is Array):
		return out
	for raw in value:
		if not (raw is Dictionary):
			continue
		var item: Dictionary = raw
		if typeof(item.get("actId")) != TYPE_STRING:
			continue
		var start_year: int = int(float(CoreUtil.finite_number(item.get("startYear", fallback_year), fallback_year)))
		var end_year: int = int(float(CoreUtil.finite_number(item.get("endYear", start_year), start_year)))
		var npc_retrospectives: Array = []
		if item.get("npcRetrospectives") is Array:
			for raw_retro in item["npcRetrospectives"]:
				if not (raw_retro is Dictionary):
					continue
				var retro: Dictionary = raw_retro
				if typeof(retro.get("npcId")) != TYPE_STRING or typeof(retro.get("summaryZh")) != TYPE_STRING:
					continue
				npc_retrospectives.append({
					"npcId": str(retro["npcId"]),
					"nameZh": str(retro["nameZh"]) if typeof(retro.get("nameZh")) == TYPE_STRING else "",
					"archetypeLabelZh": str(retro["archetypeLabelZh"]) if typeof(retro.get("archetypeLabelZh")) == TYPE_STRING else "",
					"summaryZh": str(retro["summaryZh"]),
				})
		var act_id: String = str(item["actId"])
		out.append({
			"actId": act_id,
			"titleZh": str(item["titleZh"]) if typeof(item.get("titleZh")) == TYPE_STRING else "",
			"startYear": start_year,
			"endYear": end_year,
			"startCash": CoreUtil.finite_number(item.get("startCash", 0), 0),
			"endCash": CoreUtil.finite_number(item.get("endCash", 0), 0),
			"endNetWorth": CoreUtil.finite_number(item.get("endNetWorth", 0), 0),
			"totalTrips": maxi(0, int(float(CoreUtil.finite_number(item.get("totalTrips", 0), 0)))),
			"totalDistanceKm": maxf(0.0, float(CoreUtil.finite_number(item.get("totalDistanceKm", 0), 0))),
			"bestTradeProfit": CoreUtil.finite_number(item.get("bestTradeProfit", 0), 0),
			"bestTradeLabelZh": str(item["bestTradeLabelZh"]) if typeof(item.get("bestTradeLabelZh")) == TYPE_STRING else "",
			"currentVehicleId": str(item["currentVehicleId"]) if typeof(item.get("currentVehicleId")) == TYPE_STRING else "",
			"macroHeadlinesZh": CoreUtil.string_array(item.get("macroHeadlinesZh", [])),
			"reviewPromptZh": str(item["reviewPromptZh"]) if typeof(item.get("reviewPromptZh")) == TYPE_STRING else "",
			"highlights": _sanitize_chronicle_entries(item.get("highlights"), end_year, fallback_month, act_id),
			"npcRetrospectives": npc_retrospectives,
			"lifeSnapshotsZh": CoreUtil.string_array(item.get("lifeSnapshotsZh", [])),
		})
	return out


static func _resolve_pending_choice_count(pack: Dictionary, kind: String, event_id: String, npc_id_value: Variant) -> Variant:
	if kind == "npc_arc":
		if typeof(npc_id_value) != TYPE_STRING:
			return null
		var npc_id: String = str(npc_id_value)
		for raw in pack.get("npcs", []):
			var npc: Dictionary = raw
			if str(npc.get("id", "")) == npc_id:
				for arc_raw in npc.get("arcNodes", []):
					var arc: Dictionary = arc_raw
					if str(arc.get("id", "")) == event_id:
						return (arc.get("choices", []) as Array).size()
		return null
	var pool: Array = []
	if kind == "companion":
		pool = (pack.get("lifeTracks", {}) as Dictionary).get("companionEncounters", [])
	else:
		pool = pack.get("events", [])
	for raw in pool:
		var event: Dictionary = raw
		if str(event.get("id", "")) == event_id:
			return (event.get("choices", []) as Array).size()
	return null


static func _sanitize_pending_event(pack: Dictionary, value: Variant) -> Variant:
	if not (value is Dictionary):
		return null
	var source: Dictionary = value
	var kind: String = str(source.get("kind", ""))
	if kind != "event" and kind != "npc_arc" and kind != "companion":
		return null
	if typeof(source.get("eventId")) != TYPE_STRING or typeof(source.get("titleZh")) != TYPE_STRING or typeof(source.get("bodyZh")) != TYPE_STRING:
		return null
	var defined_count_raw: Variant = _resolve_pending_choice_count(pack, kind, str(source["eventId"]), source.get("npcId"))
	if defined_count_raw == null:
		return null
	var defined_choice_count: int = int(defined_count_raw)
	if defined_choice_count <= 0:
		return null
	if not (source.get("choices") is Array) or (source["choices"] as Array).is_empty():
		return null
	var choices: Array = []
	for raw in source["choices"]:
		if not (raw is Dictionary):
			return null
		var choice: Dictionary = raw
		if typeof(choice.get("labelZh")) != TYPE_STRING or typeof(choice.get("hasRisk")) != TYPE_BOOL:
			return null
		var index: int = int(float(CoreUtil.finite_number(choice.get("index", choices.size()), choices.size())))
		if index < 0 or index >= defined_choice_count:
			return null
		var view: Dictionary = {
			"index": index,
			"labelZh": str(choice["labelZh"]),
			"hasRisk": bool(choice["hasRisk"]),
		}
		if typeof(choice.get("costHintZh")) == TYPE_STRING:
			view["costHintZh"] = str(choice["costHintZh"])
		choices.append(view)
	var pending: Dictionary = {
		"kind": kind,
		"eventId": str(source["eventId"]),
		"titleZh": str(source["titleZh"]),
		"bodyZh": str(source["bodyZh"]),
		"choices": choices,
	}
	if typeof(source.get("npcId")) == TYPE_STRING:
		pending["npcId"] = str(source["npcId"])
	if typeof(source.get("speakerId")) == TYPE_STRING:
		pending["speakerId"] = str(source["speakerId"])
	return pending


static func _sanitize_town_stocks(pack: Dictionary, value: Variant, town_ids: Array) -> Dictionary:
	if not (value is Dictionary):
		return {}
	var out: Dictionary = {}
	for key in (value as Dictionary).keys():
		var key_str: String = str(key)
		if not key_str.is_valid_float():
			continue
		var tid_f: float = float(key_str)
		if not is_finite(tid_f) or floor(tid_f) != tid_f:
			continue
		if not _has_num(town_ids, tid_f):
			continue
		var raw_stocks: Variant = (value as Dictionary)[key]
		if not (raw_stocks is Dictionary):
			continue
		var stocks: Dictionary = {}
		for commodity_key in (raw_stocks as Dictionary).keys():
			var commodity_id: String = str(commodity_key)
			if not _commodity_exists(pack, commodity_id):
				continue
			var raw_qty: Variant = (raw_stocks as Dictionary)[commodity_key]
			if not CoreUtil.is_finite_num(raw_qty) or float(raw_qty) < 0.0:
				continue
			stocks[commodity_id] = int(float(raw_qty))
		if not stocks.is_empty():
			out[str(int(tid_f))] = stocks
	return out


static func _corrupt(pack: Dictionary, message_zh: String) -> Dictionary:
	return {"status": "corrupt_reset", "messageZh": message_zh, "state": create_initial_state(pack)}


static func _migrated(pack: Dictionary, message_zh: String) -> Dictionary:
	return {"status": "migrated_reset", "messageZh": message_zh, "state": create_initial_state(pack)}


## Deserialize with fallback:
## - version check first: numeric != SAVE_VERSION -> migrated_reset
## - missing/non-numeric version: save-like -> migrated, garbage -> corrupt
## - current version: missing core / different scenario -> corrupt
## - valid shape -> fill optional fields, repair non-finite values and invalid refs
static func load_or_sanitize_state(pack: Dictionary, raw: Variant) -> Dictionary:
	var parsed: Variant = raw
	if typeof(raw) == TYPE_STRING:
		var parser: JSON = JSON.new()
		var err: Error = parser.parse(str(raw))
		if err != OK:
			return _corrupt(pack, "存档解析失败，已重新建档")
		parsed = parser.data
	if not (parsed is Dictionary):
		return _corrupt(pack, "存档结构异常，已重新建档")
	var source: Dictionary = parsed
	var save_version: Variant = source.get("saveVersion")
	var has_numeric_version: bool = CoreUtil.is_finite_num(save_version)
	var looks_like_save: bool = typeof(source.get("scenarioId")) == TYPE_STRING \
		or CoreUtil.is_number(source.get("cash")) \
		or CoreUtil.is_number(source.get("currentTownId")) \
		or source.get("calendar") is Dictionary \
		or source.get("visitedTownIds") is Array \
		or typeof(source.get("playerName")) == TYPE_STRING

	if has_numeric_version and float(save_version) != float(SAVE_VERSION):
		return _migrated(pack, "旧版本存档不兼容，已按当前剧本重新建档")
	if not has_numeric_version:
		if looks_like_save:
			return _migrated(pack, "旧版本存档不兼容，已按当前剧本重新建档")
		return _corrupt(pack, "存档结构异常，已重新建档")

	if typeof(source.get("scenarioId")) != TYPE_STRING \
		or not CoreUtil.is_number(source.get("cash")) \
		or not CoreUtil.is_number(source.get("currentTownId")) \
		or not (source.get("calendar") is Dictionary):
		return _corrupt(pack, "存档缺少核心字段，已重新建档")
	if str(source["scenarioId"]) != str(pack.get("id", "")):
		return _corrupt(pack, "存档所属剧本不匹配，已重新建档")

	var initial: Dictionary = create_initial_state(pack)
	var state: Dictionary = _sanitize_state(pack, source, initial)
	return {"status": "ok", "state": state}


static func _sanitize_state(pack: Dictionary, source: Dictionary, initial: Dictionary) -> Dictionary:
	var timeline: Dictionary = pack.get("eraTimeline", {})
	var town_ids: Array = []
	for raw in pack.get("townsGeo", []):
		town_ids.append((raw as Dictionary).get("id", 0))

	var home_raw: Variant = CoreUtil.finite_number(source.get("homeTownId", initial["homeTownId"]), initial["homeTownId"])
	var home_valid: Variant = _valid_town_id(pack, home_raw)
	var home_town_id: int = int(home_valid) if home_valid != null else int(initial["homeTownId"])
	var current_raw: Variant = CoreUtil.finite_number(source.get("currentTownId", home_town_id), home_town_id)
	var current_valid: Variant = _valid_town_id(pack, current_raw)
	var current_town_id: int = int(current_valid) if current_valid != null else home_town_id

	var calendar_source: Dictionary = source.get("calendar", {}) if source.get("calendar") is Dictionary else {}
	var year: int = int(float(CoreUtil.finite_number(calendar_source.get("year", timeline.get("startYear", 0)), timeline.get("startYear", 0))))
	var month: int = clampi(int(float(CoreUtil.finite_number(calendar_source.get("month", timeline.get("startMonth", 1)), timeline.get("startMonth", 1)))), 1, 12)
	var day: int = clampi(int(float(CoreUtil.finite_number(calendar_source.get("day", 1), 1))), 1, int(float(timeline.get("daysPerMonth", 30))))
	var act: Dictionary = CalendarEngine.find_act_for_year(timeline, year)
	var calendar: Dictionary = {
		"year": year,
		"month": month,
		"day": day,
		"season": CalendarEngine.get_season_for_month(month),
		"totalDaysElapsed": maxi(0, int(float(CoreUtil.finite_number(calendar_source.get("totalDaysElapsed", 0), 0)))),
		"currentActId": str(act.get("id", "")),
		"phoneDevice": str(act.get("phoneDevice", "")),
	}

	var visited: Array = []
	for raw_id in CoreUtil.number_array(source.get("visitedTownIds", [])):
		var valid_id: Variant = _valid_town_id(pack, raw_id)
		if valid_id == null:
			continue
		if not _has_num(visited, valid_id):
			visited.append(int(valid_id))
	if not _has_num(visited, current_town_id):
		visited.append(current_town_id)

	var revealed: Array = []
	for raw_id in CoreUtil.number_array(source.get("revealedTownIds", [])):
		var valid_id: Variant = _valid_town_id(pack, raw_id)
		if valid_id == null:
			continue
		if not _has_num(revealed, valid_id):
			revealed.append(int(valid_id))
	for id_raw in visited:
		if not _has_num(revealed, id_raw):
			revealed.append(int(id_raw))
	if not _has_num(revealed, home_town_id):
		revealed.append(home_town_id)

	var cargo: Array = []
	if source.get("cargo") is Array:
		for raw in source["cargo"]:
			if not (raw is Dictionary):
				continue
			var item: Dictionary = raw
			if typeof(item.get("commodityId")) != TYPE_STRING:
				continue
			var commodity_id: String = str(item["commodityId"])
			if not _commodity_exists(pack, commodity_id):
				continue
			var qty: int = maxi(0, int(float(CoreUtil.finite_number(item.get("qty", 0), 0))))
			if qty <= 0:
				continue
			var avg_cost_raw: Variant = CoreUtil.finite_number(item.get("avgUnitCost", 0), 0)
			var freshness_raw: Variant = CoreUtil.finite_number(item.get("freshness", 100), 100)
			cargo.append({
				"commodityId": commodity_id,
				"qty": qty,
				"avgUnitCost": maxf(0.0, float(avg_cost_raw)),
				"freshness": clampi(int(float(freshness_raw)), 0, 100),
			})

	var active_weather: Dictionary = (initial["activeWeatherByZone"] as Dictionary).duplicate(true)
	if source.get("activeWeatherByZone") is Dictionary:
		var weather_source: Dictionary = source["activeWeatherByZone"]
		for zone_raw in WeatherEngine.CLIMATE_ZONE_IDS:
			var zone: String = str(zone_raw)
			var value: Variant = weather_source.get(zone)
			if typeof(value) == TYPE_STRING:
				for raw_weather in (pack.get("weather", {}) as Dictionary).get("weathers", []):
					var weather: Dictionary = raw_weather
					if str(weather.get("id", "")) == str(value):
						active_weather[zone] = str(value)
						break

	var route_heat: Dictionary = {}
	if source.get("routeHeat") is Dictionary:
		for key in (source["routeHeat"] as Dictionary).keys():
			var value: Variant = (source["routeHeat"] as Dictionary)[key]
			if CoreUtil.is_finite_num(value):
				route_heat[str(key)] = clampf(float(value), 0.0, 1.0)

	var active_shocks: Array = []
	if source.get("activeShocks") is Array:
		for raw in source["activeShocks"]:
			if not (raw is Dictionary):
				continue
			var item: Dictionary = raw
			if typeof(item.get("commodityId")) != TYPE_STRING:
				continue
			var remaining_days: int = maxi(0, int(float(CoreUtil.finite_number(item.get("remainingDays", 0), 0))))
			if remaining_days <= 0:
				continue
			var shock: Dictionary = {
				"id": str(item["id"]) if typeof(item.get("id")) == TYPE_STRING else "shock",
				"sourceTemplateId": str(item["sourceTemplateId"]) if typeof(item.get("sourceTemplateId")) == TYPE_STRING else "",
				"commodityId": str(item["commodityId"]),
				"priceMult": float(CoreUtil.finite_number(item.get("priceMult", 1.0), 1.0)),
				"remainingDays": remaining_days,
			}
			if typeof(item.get("belt")) == TYPE_STRING:
				shock["belt"] = str(item["belt"])
			active_shocks.append(shock)

	var buffs_source: Dictionary = source.get("activeTripBuffs", {}) if source.get("activeTripBuffs") is Dictionary else {}
	var active_trip_buffs: Dictionary = {
		"bypassWeather": CoreUtil.is_true_exact(buffs_source.get("bypassWeather", false)),
		"cargoProtectionPct": clampf(float(CoreUtil.finite_number(buffs_source.get("cargoProtectionPct", 0), 0)), 0.0, 1.0),
	}

	var npc_contacts: Dictionary = {}
	var source_contacts: Dictionary = source.get("npcContacts", {}) if source.get("npcContacts") is Dictionary else {}
	for raw in pack.get("npcs", []):
		var npc: Dictionary = raw
		var npc_id: String = str(npc.get("id", ""))
		var raw_contact: Variant = source_contacts.get(npc_id)
		var contact: Dictionary = raw_contact if raw_contact is Dictionary else {}
		var trust_raw: Variant = CoreUtil.finite_number(contact.get("trustScore", 0), 0)
		var cooldown_raw: Variant = CoreUtil.finite_number(contact.get("favorCooldownDays", 0), 0)
		var balance_raw: Variant = CoreUtil.finite_number(contact.get("friendLoanBalance", 0), 0)
		npc_contacts[npc_id] = {
			"npcId": npc_id,
			"met": CoreUtil.is_true_exact(contact.get("met", false)) or float(npc.get("introYear", 0)) <= float(year),
			"trustScore": float(trust_raw),
			"favorCooldownDays": maxi(0, int(float(cooldown_raw))),
			"triggeredArcNodeIds": CoreUtil.string_array(contact.get("triggeredArcNodeIds", [])),
			"friendLoanBalance": maxf(0.0, float(balance_raw)),
		}

	var story_flags: Dictionary = {}
	if source.get("storyFlags") is Dictionary:
		for key in (source["storyFlags"] as Dictionary).keys():
			var value: Variant = (source["storyFlags"] as Dictionary)[key]
			if typeof(value) == TYPE_BOOL:
				story_flags[str(key)] = bool(value)

	var life_source: Dictionary = source.get("life", {}) if source.get("life") is Dictionary else {}
	var track_order: Array = ["housing", "car", "partner", "child"]
	var active_tracks: Array = []
	for track_raw in CoreUtil.string_array(life_source.get("activeTracks", [])):
		var track: String = str(track_raw)
		if track_order.has(track) and not active_tracks.has(track):
			active_tracks.append(track)
	var partner_status: String = "none"
	var partner_raw: String = str(life_source.get("partnerStatus", "none"))
	if partner_raw == "dating" or partner_raw == "married" or partner_raw == "declined" or partner_raw == "none":
		partner_status = partner_raw
	var owned_housing: Array = []
	if life_source.get("ownedHousing") is Array:
		for raw in life_source["ownedHousing"]:
			if not (raw is Dictionary):
				continue
			var item: Dictionary = raw
			var town_id_raw: Variant = CoreUtil.finite_number(item.get("townId", home_town_id), home_town_id)
			var purchased_year: int = int(float(CoreUtil.finite_number(item.get("purchasedYear", year), year)))
			var purchase_price: float = maxf(0.0, float(CoreUtil.finite_number(item.get("purchasePrice", 0), 0)))
			var remaining_principal: float = maxf(0.0, float(CoreUtil.finite_number(item.get("remainingPrincipal", 0), 0)))
			var monthly_payment: float = maxf(0.0, float(CoreUtil.finite_number(item.get("monthlyPayment", 0), 0)))
			var remaining_months: int = maxi(0, int(float(CoreUtil.finite_number(item.get("remainingMonths", 0), 0))))
			owned_housing.append({
				"optionId": str(item["optionId"]) if typeof(item.get("optionId")) == TYPE_STRING else "",
				"townId": town_id_raw,
				"purchasedYear": purchased_year,
				"purchasePrice": purchase_price,
				"remainingPrincipal": remaining_principal,
				"monthlyPayment": monthly_payment,
				"remainingMonths": remaining_months,
			})

	var family_log: Array = []
	if life_source.get("familyLog") is Array:
		for raw in life_source["familyLog"]:
			if not (raw is Dictionary):
				continue
			var item: Dictionary = raw
			family_log.append({
				"year": int(float(CoreUtil.finite_number(item.get("year", year), year))),
				"month": int(float(CoreUtil.finite_number(item.get("month", month), month))),
				"textZh": str(item["textZh"]) if typeof(item.get("textZh")) == TYPE_STRING else "",
			})

	var chronicle: Array = _sanitize_chronicle_entries(source.get("chronicle"), year, month, str(act.get("id", "")))

	var stats_source: Dictionary = source.get("stats", {}) if source.get("stats") is Dictionary else {}
	var stats_raw_best_profit: Variant = CoreUtil.finite_number(stats_source.get("bestTradeProfit", 0), 0)
	var stats: Dictionary = {
		"totalTrips": maxi(0, int(float(CoreUtil.finite_number(stats_source.get("totalTrips", 0), 0)))),
		"totalDistanceKm": maxf(0.0, float(CoreUtil.finite_number(stats_source.get("totalDistanceKm", 0), 0))),
		"totalRevenue": maxf(0.0, float(CoreUtil.finite_number(stats_source.get("totalRevenue", 0), 0))),
		"totalProfit": float(CoreUtil.finite_number(stats_source.get("totalProfit", 0), 0)),
		"bestTradeProfit": stats_raw_best_profit,
		"bestTradeLabelZh": str(stats_source["bestTradeLabelZh"]) if typeof(stats_source.get("bestTradeLabelZh")) == TYPE_STRING else "",
	}

	var phone_inbox: Array = _sanitize_phone_inbox(source.get("phoneInbox"), year, month, day)

	var seed_raw: Variant = CoreUtil.finite_number(source.get("seed", initial["seed"]), initial["seed"])
	var rng_raw: Variant = CoreUtil.finite_number(source.get("rngState", initial["rngState"]), initial["rngState"])
	var cash_raw: Variant = CoreUtil.finite_number(source.get("cash", initial["cash"]), initial["cash"])
	var vehicle_id: String = str(initial["vehicleId"])
	if typeof(source.get("vehicleId")) == TYPE_STRING and _vehicle_exists(pack, str(source["vehicleId"])):
		vehicle_id = str(source["vehicleId"])
	var player_name: String = str(initial["playerName"])
	if typeof(source.get("playerName")) == TYPE_STRING:
		var trimmed: String = str(source["playerName"]).strip_edges()
		if trimmed != "":
			player_name = trimmed
	var act_start_cash: Variant = CoreUtil.finite_number(source.get("actStartCash", initial["actStartCash"]), initial["actStartCash"])

	return {
		"saveVersion": SAVE_VERSION,
		"scenarioId": str(pack.get("id", "")),
		"seed": int(float(seed_raw)),
		"rngState": CoreUtil.to_uint32(rng_raw, int(float(initial["rngState"]))),
		"playerName": player_name,
		"homeTownId": home_town_id,
		"currentTownId": current_town_id,
		"cash": maxf(0.0, float(cash_raw)),
		"vehicleId": vehicle_id,
		"calendar": calendar,
		"visitedTownIds": visited,
		"revealedTownIds": revealed,
		"cargo": cargo,
		"activeWeatherByZone": active_weather,
		"routeHeat": route_heat,
		"activeShocks": active_shocks,
		"activeTripBuffs": active_trip_buffs,
		"townStocks": _sanitize_town_stocks(pack, source.get("townStocks"), town_ids),
		"npcContacts": npc_contacts,
		"storyFlags": story_flags,
		"triggeredEventIds": CoreUtil.string_array(source.get("triggeredEventIds", [])),
		"triggeredPhoneTemplateIds": CoreUtil.string_array(source.get("triggeredPhoneTemplateIds", [])),
		"lastNewYearGreetingYear": int(float(CoreUtil.finite_number(source.get("lastNewYearGreetingYear", 0), 0))),
		"phoneInbox": phone_inbox,
		"previewedNewsTemplateId": str(source["previewedNewsTemplateId"]) if typeof(source.get("previewedNewsTemplateId")) == TYPE_STRING else null,
		"pendingEvent": _sanitize_pending_event(pack, source.get("pendingEvent")),
		"life": {
			"activeTracks": active_tracks,
			"ownedHousing": owned_housing,
			"ownedCarIds": CoreUtil.string_array(life_source.get("ownedCarIds", [])),
			"partnerStatus": partner_status,
			"romanceOptedOut": CoreUtil.is_true_exact(life_source.get("romanceOptedOut", false)),
			"childCount": maxi(0, int(float(CoreUtil.finite_number(life_source.get("childCount", 0), 0)))),
			"familyLog": family_log,
		},
		"chronicle": chronicle,
		"actSummaries": _sanitize_act_summaries(source.get("actSummaries"), year, month),
		"stats": stats,
		"actStartCash": act_start_cash,
		"completed": CoreUtil.is_true_exact(source.get("completed", false)),
	}
