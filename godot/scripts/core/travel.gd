class_name TravelEngine
extends RefCounted
## Haversine distance, infra/weather/strategy travel previews, cargo loss and arrival hooks.
## 1-to-1 port of src/engine/travel.ts (all randomness via state.rngState).

const EARTH_RADIUS_KM: float = 6371.0


## Spherical distance rounded to one decimal, matching src/engine/travel.ts haversineKm.
static func haversine_km(a_lon: float, a_lat: float, b_lon: float, b_lat: float) -> float:
	var d_lat: float = deg_to_rad(b_lat - a_lat)
	var d_lon: float = deg_to_rad(b_lon - a_lon)
	var lat1: float = deg_to_rad(a_lat)
	var lat2: float = deg_to_rad(b_lat)
	var s1: float = sin(d_lat * 0.5)
	var s2: float = sin(d_lon * 0.5)
	var h: float = s1 * s1 + cos(lat1) * cos(lat2) * s2 * s2
	var value: float = 2.0 * EARTH_RADIUS_KM * asin(minf(1.0, sqrt(h)))
	return float(CoreUtil.js_round(value * 10.0)) / 10.0


static func get_route_strategy(pack: Dictionary, strategy_id: String) -> Variant:
	for raw in pack.get("routeStrategies", []):
		var item: Dictionary = raw
		if str(item.get("id", "")) == strategy_id:
			return item
	return null


static func get_town_climate_zone(pack: Dictionary, town: Dictionary) -> String:
	var lore_raw: Variant = MarketEngine.get_town_lore(pack, town.get("id", 0))
	if lore_raw is Dictionary and (lore_raw as Dictionary).has("climateZone"):
		return str((lore_raw as Dictionary)["climateZone"])
	return WeatherEngine.get_belt_climate_zone(pack, str(town.get("belt", "")))


static func compute_infra_mults(
	pack: Dictionary,
	state: Dictionary,
	from_belt: String,
	to_belt: String
) -> Dictionary:
	var time_mult: float = 1.0
	var fare_mult: float = 1.0
	var current_year: float = float((state.get("calendar", {}) as Dictionary).get("year", 0))
	for raw in (pack.get("eraTimeline", {}) as Dictionary).get("infraMilestones", []):
		var milestone: Dictionary = raw
		if float(milestone.get("year", 0)) > current_year:
			continue
		var belts_raw: Variant = milestone.get("affectedBelts", [])
		var belts: Array = belts_raw if belts_raw is Array else []
		if not belts.is_empty():
			var matched: bool = false
			for belt_raw in belts:
				if typeof(belt_raw) == TYPE_STRING and (str(belt_raw) == from_belt or str(belt_raw) == to_belt):
					matched = true
					break
			if not matched:
				continue
		time_mult *= float(milestone.get("travelTimeMult", 1.0))
		fare_mult *= float(milestone.get("fareMult", 1.0))
	return {"timeMult": time_mult, "fareMult": fare_mult}


static func _resolve_travel_weather(pack: Dictionary, state: Dictionary, origin: Dictionary) -> Dictionary:
	var zone: String = get_town_climate_zone(pack, origin)
	var weather: Dictionary = WeatherEngine.get_town_weather(pack, state, zone)
	var buffs: Dictionary = state.get("activeTripBuffs", {})
	if CoreUtil.is_true_exact(buffs.get("bypassWeather", false)):
		return {"weather": weather, "timeMult": 1.0, "roadRisk": 0.0, "spoilageMult": 1.0}
	return {
		"weather": weather,
		"timeMult": float(weather.get("travelTimeMult", 1.0)),
		"roadRisk": float(weather.get("provincialRoadRisk", 0.0)),
		"spoilageMult": float(weather.get("spoilageMult", 1.0)),
	}


static func _compute_travel(
	pack: Dictionary,
	state: Dictionary,
	target_town_id: Variant,
	strategy_id: String
) -> Dictionary:
	var origin_raw: Variant = MarketEngine.get_town_geo(pack, state.get("currentTownId", 0))
	var target_raw: Variant = MarketEngine.get_town_geo(pack, target_town_id)
	var vehicle_raw: Variant = MarketEngine.get_vehicle(pack, str(state.get("vehicleId", "")))
	var strategy_raw: Variant = get_route_strategy(pack, strategy_id)
	if not (origin_raw is Dictionary) or not (target_raw is Dictionary) or not (vehicle_raw is Dictionary) or not (strategy_raw is Dictionary):
		return {}
	var origin: Dictionary = origin_raw
	var target: Dictionary = target_raw
	var vehicle: Dictionary = vehicle_raw
	var strategy: Dictionary = strategy_raw
	if CoreUtil.num_equals(target.get("id"), origin.get("id")):
		return {}

	var economy: Dictionary = pack.get("economy", {})
	var distance_km: float = haversine_km(
		float(origin.get("lon", 0)), float(origin.get("lat", 0)),
		float(target.get("lon", 0)), float(target.get("lat", 0))
	)
	var infra: Dictionary = compute_infra_mults(
		pack, state, str(origin.get("belt", "")), str(target.get("belt", ""))
	)
	var infra_time_mult: float = float(infra["timeMult"])
	var infra_fare_mult: float = float(infra["fareMult"])
	var weather_info: Dictionary = _resolve_travel_weather(pack, state, origin)

	var housing_discount: float = 1.0
	var owned_housing: Array = (state.get("life", {}) as Dictionary).get("ownedHousing", [])
	for raw in owned_housing:
		var item: Dictionary = raw
		if CoreUtil.num_equals(item.get("townId"), origin.get("id")) or CoreUtil.num_equals(item.get("townId"), target.get("id")):
			housing_discount = float(economy.get("ownedHousingFareMult", 1.0))
			break

	var speed: float = maxf(1.0, float(vehicle.get("speedKmh", 1.0)) * float(economy.get("travelHoursPerDay", 10.0)))
	var raw_days: float = (distance_km / speed) * float(strategy.get("timeMult", 1.0))
	var estimated_days: int = CoreUtil.js_round(
		CoreUtil.clamp_n(
			raw_days * infra_time_mult * float(weather_info["timeMult"]),
			float(economy.get("minTripDays", 1)),
			float(economy.get("maxTripDays", 30))
		)
	)
	var fare_cost: int = maxi(
		0,
		CoreUtil.js_round(
			(float(vehicle.get("fixedDispatchCost", 0)) + distance_km * float(vehicle.get("farePerKm", 0)))
			* float(strategy.get("fareMult", 1.0))
			* infra_fare_mult
			* housing_discount
		)
	)

	var in_range: bool = distance_km <= float(vehicle.get("maxRangeKm", 0))
	var can_afford: bool = float(state.get("cash", 0)) >= float(fare_cost)
	var blocked_reason: String = ""
	if not in_range:
		blocked_reason = "OUT_OF_RANGE"
	elif not can_afford:
		blocked_reason = "INSUFFICIENT_CASH"
	var weather: Dictionary = weather_info["weather"]
	var preview: Dictionary = {
		"fromTownId": int(float(origin.get("id", 0))),
		"toTownId": int(float(target.get("id", 0))),
		"strategy": strategy_id,
		"distanceKm": distance_km,
		"estimatedDays": estimated_days,
		"fareCost": fare_cost,
		"weatherId": str(weather.get("id", "")),
		"canAfford": can_afford,
		"inRange": in_range,
	}
	if blocked_reason != "":
		preview["blockedReason"] = blocked_reason
	return {
		"preview": preview,
		"vehicle": vehicle,
		"weather": weather,
		"roadRisk": float(weather_info["roadRisk"]),
		"spoilageMult": float(weather_info["spoilageMult"]),
	}


## Safe preview; returns null for invalid target/strategy/same-town.
static func get_travel_preview(
	pack: Dictionary,
	state: Dictionary,
	target_town_id: Variant,
	strategy_id: String
) -> Variant:
	var computed: Dictionary = _compute_travel(pack, state, target_town_id, strategy_id)
	if computed.is_empty():
		return null
	return computed["preview"]


static func _process_cargo_on_trip(
	pack: Dictionary,
	state: Dictionary,
	days: int,
	strategy_id: String,
	weather_risk: float,
	weather_spoilage_mult: float
) -> Dictionary:
	var strategy_raw: Variant = get_route_strategy(pack, strategy_id)
	var strategy: Dictionary = strategy_raw if strategy_raw is Dictionary else {}
	var economy: Dictionary = pack.get("economy", {})
	var buffs: Dictionary = state.get("activeTripBuffs", {})
	var protect: float = CoreUtil.clamp_n(float(buffs.get("cargoProtectionPct", 0)), 0.0, 1.0)
	var season: String = str((state.get("calendar", {}) as Dictionary).get("season", ""))
	var hot_season_mult: float = float(economy.get("hotSeasonPerishableMult", 1.0)) if season == str(economy.get("hotSeasonId", "")) else 1.0
	var spoiled_qty: int = 0
	var broken_qty: int = 0

	var remaining: Array = []
	for raw in state.get("cargo", []):
		var lot: Dictionary = raw
		var commodity_raw: Variant = MarketEngine.get_commodity(pack, str(lot.get("commodityId", "")))
		if not (commodity_raw is Dictionary):
			remaining.append(lot)
			continue
		var commodity: Dictionary = commodity_raw
		var trait_name: String = str(commodity.get("trait", ""))
		if trait_name == "perishable":
			var drop: float = float(commodity.get("spoilagePer10Days", 0)) * 100.0 \
				* (float(days) / 10.0) \
				* float(strategy.get("spoilageMult", 1.0)) \
				* weather_spoilage_mult \
				* hot_season_mult \
				* (1.0 - protect)
			lot["freshness"] = clampi(CoreUtil.js_round(float(lot.get("freshness", 100)) - drop), 0, 100)
			if int(float(lot.get("freshness", 0))) == 0:
				spoiled_qty += int(float(lot.get("qty", 0)))
				continue
		elif trait_name == "fragile":
			var risk: float = CoreUtil.clamp_n(
				float(commodity.get("fragileBreakRisk", 0))
				* float(strategy.get("fragileRiskMult", 1.0))
				* (1.0 + weather_risk * float(strategy.get("weatherRiskMult", 1.0)))
				* (1.0 - protect),
				0.0,
				0.9
			)
			if DeterministicRng.next_float_state(state) < risk:
				var lot_qty: int = int(float(lot.get("qty", 0)))
				var broken: int = maxi(1, int(ceil(float(lot_qty) * 0.25)))
				var actual: int = mini(broken, lot_qty)
				lot["qty"] = lot_qty - actual
				broken_qty += actual
				if int(float(lot.get("qty", 0))) <= 0:
					continue
		remaining.append(lot)
	state["cargo"] = remaining
	return {"spoiledQty": spoiled_qty, "brokenQty": broken_qty}


static func _make_choice_views(choices: Array) -> Array:
	var views: Array = []
	for index in range(choices.size()):
		var choice: Dictionary = choices[index]
		var view: Dictionary = {
			"index": index,
			"labelZh": str(choice.get("labelZh", "")),
			"hasRisk": choice.has("riskOutcome") and choice["riskOutcome"] != null,
		}
		var cost_hint: Variant = choice.get("costHintZh")
		if typeof(cost_hint) == TYPE_STRING and str(cost_hint) != "":
			view["costHintZh"] = str(cost_hint)
		views.append(view)
	return views


static func _array_has_num(arr: Array, value: Variant) -> bool:
	for item in arr:
		if CoreUtil.num_equals(item, value):
			return true
	return false


## Pending event trigger: NPC arc nodes first, then weighted random event pool.
static func _maybe_trigger_pending_event(pack: Dictionary, state: Dictionary, strategy_id: String) -> Array:
	var events: Array = []
	if state.get("pendingEvent") != null:
		return events
	var calendar: Dictionary = state.get("calendar", {})
	var current_year: float = float(calendar.get("year", 0))
	var contacts: Dictionary = state.get("npcContacts", {})

	for npc_raw in pack.get("npcs", []):
		var npc: Dictionary = npc_raw
		if float(npc.get("introYear", 0)) > current_year:
			continue
		var npc_id: String = str(npc.get("id", ""))
		if not contacts.has(npc_id) or not (contacts[npc_id] is Dictionary):
			continue
		var contact: Dictionary = contacts[npc_id]
		if not CoreUtil.is_true_exact(contact.get("met", false)):
			continue
		var triggered_arcs: Array = contact.get("triggeredArcNodeIds", [])
		if not contact.has("triggeredArcNodeIds") or not (contact["triggeredArcNodeIds"] is Array):
			triggered_arcs = []
			contact["triggeredArcNodeIds"] = triggered_arcs
		for arc_raw in npc.get("arcNodes", []):
			var arc: Dictionary = arc_raw
			var arc_id: String = str(arc.get("id", ""))
			if triggered_arcs.has(arc_id):
				continue
			var condition: Dictionary = arc.get("condition", {})
			if not DslRunner.evaluate_condition(pack, state, condition):
				continue
			var pending: Dictionary = {
				"kind": "npc_arc",
				"eventId": arc_id,
				"npcId": npc_id,
				"titleZh": str(npc.get("nameZh", "")),
				"bodyZh": str(arc.get("dialogueZh", "")),
				"speakerId": npc_id,
				"choices": _make_choice_views(arc.get("choices", [])),
			}
			triggered_arcs.append(arc_id)
			state["pendingEvent"] = pending
			events.append({"type": "EVENT_TRIGGERED", "event": pending})
			return events

	var strategy_raw: Variant = get_route_strategy(pack, strategy_id)
	if not (strategy_raw is Dictionary):
		return events
	var strategy: Dictionary = strategy_raw
	if DeterministicRng.next_float_state(state) >= float(strategy.get("eventChance", 0)):
		return events

	var triggered_events: Array = state.get("triggeredEventIds", [])
	if not state.has("triggeredEventIds") or not (state["triggeredEventIds"] is Array):
		triggered_events = []
		state["triggeredEventIds"] = triggered_events
	var candidates: Array = []
	for event_raw in pack.get("events", []):
		var event: Dictionary = event_raw
		var event_id: String = str(event.get("id", ""))
		var repeatable: bool = CoreUtil.is_true_exact(event.get("repeatable", false))
		if not repeatable and triggered_events.has(event_id):
			continue
		var condition: Dictionary = event.get("condition", {})
		if not DslRunner.evaluate_condition(pack, state, condition):
			continue
		candidates.append({
			"item": {"event": event, "kind": "event"},
			"weight": maxf(0.0, float(event.get("weight", 0))),
		})

	var life: Dictionary = state.get("life", {})
	var flags: Dictionary = state.get("storyFlags", {})
	var declined_flag: String = str((pack.get("lifeTracks", {}) as Dictionary).get("romanceDeclinedFlag", ""))
	var romance_available: bool = not CoreUtil.is_true_exact(life.get("romanceOptedOut", false)) \
		and str(life.get("partnerStatus", "none")) == "none" \
		and not CoreUtil.is_true_exact(flags.get(declined_flag, false))
	if romance_available:
		for event_raw in (pack.get("lifeTracks", {}) as Dictionary).get("companionEncounters", []):
			var event: Dictionary = event_raw
			var event_id: String = str(event.get("id", ""))
			var repeatable: bool = CoreUtil.is_true_exact(event.get("repeatable", false))
			if not repeatable and triggered_events.has(event_id):
				continue
			var condition: Dictionary = event.get("condition", {})
			if not DslRunner.evaluate_condition(pack, state, condition):
				continue
			candidates.append({
				"item": {"event": event, "kind": "companion"},
				"weight": maxf(0.0, float(event.get("weight", 0))) * 0.15,
			})

	if candidates.is_empty():
		return events
	var picked_raw: Variant = DeterministicRng.pick_weighted_state(state, candidates)
	if not (picked_raw is Dictionary):
		return events
	var picked: Dictionary = picked_raw
	var picked_event: Dictionary = picked["event"]
	var pending_event: Dictionary = {
		"kind": str(picked.get("kind", "event")),
		"eventId": str(picked_event.get("id", "")),
		"titleZh": str(picked_event.get("titleZh", "")),
		"bodyZh": str(picked_event.get("bodyZh", "")),
		"choices": _make_choice_views(picked_event.get("choices", [])),
	}
	var speaker_raw: Variant = picked_event.get("speakerId")
	if typeof(speaker_raw) == TYPE_STRING and str(speaker_raw) != "":
		pending_event["speakerId"] = str(speaker_raw)
	if not CoreUtil.is_true_exact(picked_event.get("repeatable", false)):
		triggered_events.append(str(picked_event.get("id", "")))
	state["pendingEvent"] = pending_event
	events.append({"type": "EVENT_TRIGGERED", "event": pending_event})
	return events


static func _maybe_grant_friend_loan(pack: Dictionary, state: Dictionary) -> Array:
	var economy: Dictionary = pack.get("economy", {})
	var cargo: Array = state.get("cargo", [])
	if float(state.get("cash", 0)) >= float(economy.get("friendLoanTriggerCash", 0)) or not cargo.is_empty():
		return []
	var contacts: Dictionary = state.get("npcContacts", {})
	var best_npc_id: String = ""
	var best_trust: float = 0.0
	for npc_raw in pack.get("npcs", []):
		var npc: Dictionary = npc_raw
		var npc_id: String = str(npc.get("id", ""))
		if not contacts.has(npc_id) or not (contacts[npc_id] is Dictionary):
			continue
		var contact: Dictionary = contacts[npc_id]
		if not CoreUtil.is_true_exact(contact.get("met", false)):
			continue
		var trust: float = float(contact.get("trustScore", 0))
		if best_npc_id == "" or trust > best_trust:
			best_npc_id = npc_id
			best_trust = trust
	if best_npc_id == "":
		return []
	var best_contact: Dictionary = contacts[best_npc_id]
	var amount: float = maxf(0.0, float(economy.get("friendLoanAmount", 0)))
	state["cash"] = float(state.get("cash", 0)) + amount
	best_contact["friendLoanBalance"] = float(best_contact.get("friendLoanBalance", 0)) + amount
	return [{"type": "FRIEND_LOAN_GRANTED", "npcId": best_npc_id, "amount": amount}]


static func _run_arrival_hooks(pack: Dictionary, state: Dictionary, strategy_id: String) -> Array:
	var events: Array = []
	events.append_array(_maybe_grant_friend_loan(pack, state))
	events.append_array(NpcContacts.deliver_arrival_message(pack, state))
	events.append_array(_maybe_trigger_pending_event(pack, state, strategy_id))
	return events


static func _fail(code: String) -> Dictionary:
	return {"ok": false, "error": code, "events": []}


## Execute travel: deduct fare, apply cargo wear, advance calendar and run arrival hooks.
static func travel_to(
	pack: Dictionary,
	state: Dictionary,
	target_town_id: Variant,
	strategy_id: String
) -> Dictionary:
	var events: Array = []
	if CoreUtil.is_true_exact(state.get("completed", false)):
		return _fail("GAME_COMPLETED")
	if state.get("pendingEvent") != null:
		return _fail("PENDING_EVENT")
	if CoreUtil.num_equals(target_town_id, state.get("currentTownId", 0)):
		return _fail("SAME_TOWN")

	var computed: Dictionary = _compute_travel(pack, state, target_town_id, strategy_id)
	if computed.is_empty():
		return _fail("UNKNOWN_TARGET")
	var preview: Dictionary = computed["preview"]
	if not bool(preview.get("inRange", false)):
		return _fail("OUT_OF_RANGE")
	if not bool(preview.get("canAfford", false)):
		return _fail("INSUFFICIENT_CASH")

	var from_town_id: int = int(float(state.get("currentTownId", 0)))
	var target_raw: Variant = MarketEngine.get_town_geo(pack, target_town_id)
	var target_id: int = int(float((target_raw as Dictionary).get("id", target_town_id))) if target_raw is Dictionary else int(float(target_town_id))
	state["cash"] = float(state.get("cash", 0)) - float(int(preview["fareCost"]))
	state["currentTownId"] = target_id
	var visited: Array = state.get("visitedTownIds", [])
	if not state.has("visitedTownIds") or not (state["visitedTownIds"] is Array):
		visited = []
		state["visitedTownIds"] = visited
	if not _array_has_num(visited, target_id):
		visited.append(target_id)
	var revealed: Array = state.get("revealedTownIds", [])
	if not state.has("revealedTownIds") or not (state["revealedTownIds"] is Array):
		revealed = []
		state["revealedTownIds"] = revealed
	if not _array_has_num(revealed, target_id):
		revealed.append(target_id)

	var cargo_result: Dictionary = _process_cargo_on_trip(
		pack,
		state,
		int(preview["estimatedDays"]),
		strategy_id,
		float(computed["roadRisk"]),
		float(computed["spoilageMult"])
	)
	state["activeTripBuffs"] = {"bypassWeather": false, "cargoProtectionPct": 0}

	var stats: Dictionary = state.get("stats", {})
	if not state.has("stats") or not (state["stats"] is Dictionary):
		stats = {}
		state["stats"] = stats
	stats["totalTrips"] = int(float(stats.get("totalTrips", 0))) + 1
	stats["totalDistanceKm"] = float(CoreUtil.js_round(
		(float(stats.get("totalDistanceKm", 0)) + float(preview["distanceKm"])) * 10.0
	)) / 10.0

	events.append({
		"type": "TRIP_COMPLETED",
		"fromTownId": from_town_id,
		"toTownId": target_id,
		"strategy": strategy_id,
		"distanceKm": float(preview["distanceKm"]),
		"daysSpent": int(preview["estimatedDays"]),
		"fareCost": int(preview["fareCost"]),
		"weatherId": str(preview["weatherId"]),
		"spoiledQty": int(cargo_result["spoiledQty"]),
		"brokenQty": int(cargo_result["brokenQty"]),
	})
	events.append_array(CalendarEngine.advance_days(pack, state, int(preview["estimatedDays"])))
	if not CoreUtil.is_true_exact(state.get("completed", false)):
		events.append_array(_run_arrival_hooks(pack, state, strategy_id))
	return {"ok": true, "events": events}
