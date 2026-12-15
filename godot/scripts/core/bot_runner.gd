class_name BotRunner
extends RefCounted
## Headless heuristic bot: never calls life-track activation commands.
## 1-to-1 port of src/engine/botRunner.ts (sell -> upgrade -> buy/travel -> wait).

const BOT_STRATEGY: String = "highway"
const WAIT_DAYS: int = 15


static func _economics_at(pack: Dictionary, state: Dictionary, town_id: Variant, commodity: Dictionary) -> Variant:
	var town_raw: Variant = MarketEngine.get_town_geo(pack, town_id)
	var lore_raw: Variant = MarketEngine.get_town_lore(pack, town_id)
	if not (town_raw is Dictionary) or not (lore_raw is Dictionary):
		return null
	return MarketEngine.compute_commodity_economics(pack, state, town_raw, lore_raw, commodity)


static func _resolve_pending(engine: GameEngine, pack: Dictionary) -> bool:
	var pending: Variant = engine.get_state().get("pendingEvent")
	if not (pending is Dictionary):
		return false
	var pending_dict: Dictionary = pending
	var choice_index: int = 0
	var kind: String = str(pending_dict.get("kind", ""))
	if kind == "companion":
		var encounter: Dictionary = {}
		var event_id: String = str(pending_dict.get("eventId", ""))
		for raw in (pack.get("lifeTracks", {}) as Dictionary).get("companionEncounters", []):
			var candidate: Dictionary = raw
			if str(candidate.get("id", "")) == event_id:
				encounter = candidate
				break
		var decline_index: int = -1
		var choices: Array = encounter.get("choices", []) if not encounter.is_empty() else []
		for i in range(choices.size()):
			var choice: Dictionary = choices[i]
			var safe_effects: Array = choice.get("safeEffects", []) if choice.get("safeEffects") is Array else []
			for effect_raw in safe_effects:
				var effect: Dictionary = effect_raw
				if str(effect.get("type", "")) != "setFlag":
					continue
				if str(effect.get("flag", "")) != str((pack.get("lifeTracks", {}) as Dictionary).get("romanceDeclinedFlag", "")):
					continue
				var value: Variant = effect.get("value", true)
				if typeof(value) == TYPE_BOOL and bool(value) == false:
					continue
				decline_index = i
				break
			if decline_index >= 0:
				break
		choice_index = decline_index if decline_index >= 0 else 0
	else:
		var safe_index: int = -1
		if kind == "npc_arc":
			safe_index = 0
		else:
			var event_id: String = str(pending_dict.get("eventId", ""))
			var event: Dictionary = {}
			for raw in pack.get("events", []):
				var candidate: Dictionary = raw
				if str(candidate.get("id", "")) == event_id:
					event = candidate
					break
			if not event.is_empty():
				var event_choices: Array = event.get("choices", [])
				for i in range(event_choices.size()):
					var choice: Dictionary = event_choices[i]
					var risk: Variant = choice.get("riskOutcome")
					if risk == null:
						safe_index = i
						break
		choice_index = safe_index if safe_index >= 0 else 0
	engine.dispatch({"type": "RESOLVE_EVENT", "choiceIndex": choice_index})
	return true


static func _sell_profitable_at_current(engine: GameEngine, pack: Dictionary) -> bool:
	var state: Dictionary = engine.get_state()
	var town_id: Variant = state.get("currentTownId", 0)
	var town_raw: Variant = MarketEngine.get_town_geo(pack, town_id)
	var lore_raw: Variant = MarketEngine.get_town_lore(pack, town_id)
	if not (town_raw is Dictionary) or not (lore_raw is Dictionary):
		return false
	var town: Dictionary = town_raw
	var lore: Dictionary = lore_raw
	var sold: bool = false
	var cargo: Array = state.get("cargo", [])
	for raw in cargo.duplicate():
		var lot: Dictionary = raw
		var commodity_raw: Variant = MarketEngine.get_commodity(pack, str(lot.get("commodityId", "")))
		if not (commodity_raw is Dictionary):
			continue
		var commodity: Dictionary = commodity_raw
		var economics: Dictionary = MarketEngine.compute_commodity_economics(pack, state, town, lore, commodity)
		if float(economics["sellPrice"]) > float(lot.get("avgUnitCost", 0)):
			var result: Dictionary = engine.dispatch({
				"type": "SELL_CARGO",
				"commodityId": str(lot.get("commodityId", "")),
				"qty": int(float(lot.get("qty", 0))),
			})
			if bool(result.get("ok", false)):
				sold = true
	return sold


static func _try_upgrade_vehicle(engine: GameEngine, pack: Dictionary) -> bool:
	var state: Dictionary = engine.get_state()
	var current_raw: Variant = MarketEngine.get_vehicle(pack, str(state.get("vehicleId", "")))
	if not (current_raw is Dictionary):
		return false
	var current: Dictionary = current_raw
	var year: float = float((state.get("calendar", {}) as Dictionary).get("year", 0))
	var candidates: Array = []
	var order: int = 0
	for raw in pack.get("vehicles", []):
		var vehicle: Dictionary = raw
		if float(vehicle.get("rank", 0)) > float(current.get("rank", 0)) \
			and float(vehicle.get("unlockYear", 0)) <= year \
			and float(vehicle.get("cost", 0)) > 0.0:
			candidates.append({"vehicle": vehicle, "order": order})
		order += 1
	candidates.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		var ra: float = float((a["vehicle"] as Dictionary).get("rank", 0))
		var rb: float = float((b["vehicle"] as Dictionary).get("rank", 0))
		if ra == rb:
			return int(a["order"]) < int(b["order"])
		return ra > rb
	)
	for item in candidates:
		var vehicle: Dictionary = item["vehicle"]
		if float(state.get("cash", 0)) < float(vehicle.get("cost", 0)) + 120.0:
			continue
		var result: Dictionary = engine.dispatch({"type": "UPGRADE_VEHICLE", "vehicleId": str(vehicle.get("id", ""))})
		if bool(result.get("ok", false)):
			return true
	return false


## Buy cargo at the current town and travel to the most profitable in-range town.
static func _buy_and_travel(engine: GameEngine, pack: Dictionary) -> bool:
	var state: Dictionary = engine.get_state()
	var origin_id: Variant = state.get("currentTownId", 0)
	var origin_raw: Variant = MarketEngine.get_town_geo(pack, origin_id)
	var origin_lore_raw: Variant = MarketEngine.get_town_lore(pack, origin_id)
	var vehicle_raw: Variant = MarketEngine.get_vehicle(pack, str(state.get("vehicleId", "")))
	if not (origin_raw is Dictionary) or not (origin_lore_raw is Dictionary) or not (vehicle_raw is Dictionary):
		return false
	var origin: Dictionary = origin_raw
	var origin_lore: Dictionary = origin_lore_raw
	var vehicle: Dictionary = vehicle_raw

	var best: Dictionary = {}
	var best_set: bool = false
	var year: float = float((state.get("calendar", {}) as Dictionary).get("year", 0))
	for commodity_raw in pack.get("commodities", []):
		var commodity: Dictionary = commodity_raw
		if not MarketEngine.is_commodity_on_shelf(commodity, year):
			continue
		if float(commodity.get("tier", 1)) > float(vehicle.get("maxCommodityTier", 1)):
			continue
		var origin_quote: Dictionary = MarketEngine.build_commodity_quote(pack, state, origin, origin_lore, commodity)
		for target_raw in pack.get("townsGeo", []):
			var target_town: Dictionary = target_raw
			if CoreUtil.num_equals(target_town.get("id"), origin.get("id")):
				continue
			var preview_raw: Variant = engine.get_travel_preview(target_town.get("id", 0), BOT_STRATEGY)
			if not (preview_raw is Dictionary):
				continue
			var preview: Dictionary = preview_raw
			if not bool(preview.get("inRange", false)):
				continue
			var target_economics: Variant = _economics_at(pack, state, target_town.get("id", 0), commodity)
			if not (target_economics is Dictionary):
				continue
			var unit_profit: float = float((target_economics as Dictionary)["sellPrice"]) - float(origin_quote["buyPrice"])
			if unit_profit <= 0.0:
				continue
			var weight: float = maxf(0.01, float(commodity.get("weightKg", 1)))
			var capacity_qty: int = int(floor(float(vehicle.get("capacityKg", 0)) / weight))
			var cash_for_goods: float = float(state.get("cash", 0)) - float(preview.get("fareCost", 0))
			var buy_price: float = maxf(0.0001, float(origin_quote["buyPrice"]))
			var cash_qty: int = int(floor(cash_for_goods / buy_price))
			var qty: int = mini(int(origin_quote["stock"]), mini(capacity_qty, cash_qty))
			if qty <= 0:
				continue
			var profit: float = float(qty) * unit_profit - float(preview.get("fareCost", 0))
			if profit <= 0.0:
				continue
			var days: float = maxf(1.0, float(preview.get("estimatedDays", 1)))
			var score: float = profit / days
			var is_better: bool = not best_set
			if best_set:
				var best_days: float = maxf(1.0, float(best.get("days", 1)))
				var best_score: float = float(best.get("profit", 0)) / best_days
				if score > best_score:
					is_better = true
				elif score == best_score and profit > float(best.get("profit", 0)):
					is_better = true
			if is_better:
				best_set = true
				best = {
					"targetTownId": int(float(target_town.get("id", 0))),
					"commodity": commodity,
					"qty": qty,
					"profit": profit,
					"days": preview.get("estimatedDays", 1),
					"fare": preview.get("fareCost", 0),
				}

	if not best_set:
		return false
	var buy: Dictionary = engine.dispatch({
		"type": "BUY_CARGO",
		"commodityId": str((best["commodity"] as Dictionary).get("id", "")),
		"qty": int(best["qty"]),
	})
	if not bool(buy.get("ok", false)):
		return false
	var travel: Dictionary = engine.dispatch({
		"type": "TRAVEL_TO",
		"targetTownId": int(best["targetTownId"]),
		"strategy": BOT_STRATEGY,
	})
	return bool(travel.get("ok", false)) or bool(buy.get("ok", false))


## When empty, drive to the town most likely to produce a profitable trade.
static func _reposition_empty(engine: GameEngine, pack: Dictionary) -> bool:
	var state: Dictionary = engine.get_state()
	var origin_id: Variant = state.get("currentTownId", 0)
	var origin_raw: Variant = MarketEngine.get_town_geo(pack, origin_id)
	var vehicle_raw: Variant = MarketEngine.get_vehicle(pack, str(state.get("vehicleId", "")))
	if not (origin_raw is Dictionary) or not (vehicle_raw is Dictionary):
		return false
	var origin: Dictionary = origin_raw
	var vehicle: Dictionary = vehicle_raw
	var best: Dictionary = {}
	var best_set: bool = false
	var year: float = float((state.get("calendar", {}) as Dictionary).get("year", 0))

	for candidate_raw in pack.get("townsGeo", []):
		var candidate: Dictionary = candidate_raw
		if CoreUtil.num_equals(candidate.get("id"), origin.get("id")):
			continue
		var preview_raw: Variant = engine.get_travel_preview(candidate.get("id", 0), BOT_STRATEGY)
		if not (preview_raw is Dictionary):
			continue
		var preview: Dictionary = preview_raw
		if not bool(preview.get("inRange", false)) or not bool(preview.get("canAfford", false)):
			continue
		var local_best: float = 0.0
		for commodity_raw in pack.get("commodities", []):
			var commodity: Dictionary = commodity_raw
			if not MarketEngine.is_commodity_on_shelf(commodity, year):
				continue
			if float(commodity.get("tier", 1)) > float(vehicle.get("maxCommodityTier", 1)):
				continue
			var buy_economics_raw: Variant = _economics_at(pack, state, candidate.get("id", 0), commodity)
			if not (buy_economics_raw is Dictionary):
				continue
			var buy_economics: Dictionary = buy_economics_raw
			for demand_raw in pack.get("townsGeo", []):
				var demand_town: Dictionary = demand_raw
				if CoreUtil.num_equals(demand_town.get("id"), candidate.get("id")):
					continue
				var demand_distance: float = TravelEngine.haversine_km(
					float(candidate.get("lon", 0)), float(candidate.get("lat", 0)),
					float(demand_town.get("lon", 0)), float(demand_town.get("lat", 0))
				)
				if demand_distance > float(vehicle.get("maxRangeKm", 0)):
					continue
				var sell_economics_raw: Variant = _economics_at(pack, state, demand_town.get("id", 0), commodity)
				if not (sell_economics_raw is Dictionary):
					continue
				var unit_profit: float = float((sell_economics_raw as Dictionary)["sellPrice"]) - float(buy_economics["buyPrice"])
				if unit_profit > local_best:
					local_best = unit_profit
		var net: float = local_best * 10.0 - float(preview.get("fareCost", 0))
		if net <= 0.0:
			continue
		var score: float = net / maxf(1.0, float(preview.get("estimatedDays", 1)))
		if not best_set or score > float(best.get("score", 0)):
			best_set = true
			best = {
				"townId": int(float(candidate.get("id", 0))),
				"score": score,
				"fare": preview.get("fareCost", 0),
			}

	if not best_set:
		return false
	var result: Dictionary = engine.dispatch({
		"type": "TRAVEL_TO",
		"targetTownId": int(best["townId"]),
		"strategy": BOT_STRATEGY,
	})
	return bool(result.get("ok", false))


## Cargo is at the current town but unprofitable: drive to the best-paying in-range town.
static func _travel_to_sell(engine: GameEngine, pack: Dictionary) -> bool:
	var state: Dictionary = engine.get_state()
	var vehicle_raw: Variant = MarketEngine.get_vehicle(pack, str(state.get("vehicleId", "")))
	if not (vehicle_raw is Dictionary):
		return false
	var best: Dictionary = {}
	var best_set: bool = false
	for target_raw in pack.get("townsGeo", []):
		var target_town: Dictionary = target_raw
		if CoreUtil.num_equals(target_town.get("id"), state.get("currentTownId", 0)):
			continue
		var preview_raw: Variant = engine.get_travel_preview(target_town.get("id", 0), BOT_STRATEGY)
		if not (preview_raw is Dictionary):
			continue
		var preview: Dictionary = preview_raw
		if not bool(preview.get("inRange", false)) or not bool(preview.get("canAfford", false)):
			continue
		var net: float = -float(preview.get("fareCost", 0))
		for lot_raw in state.get("cargo", []):
			var lot: Dictionary = lot_raw
			var commodity_raw: Variant = MarketEngine.get_commodity(pack, str(lot.get("commodityId", "")))
			if not (commodity_raw is Dictionary):
				continue
			var economics_raw: Variant = _economics_at(pack, state, target_town.get("id", 0), commodity_raw)
			if not (economics_raw is Dictionary):
				continue
			var economics: Dictionary = economics_raw
			net += maxf(0.0, float(economics["sellPrice"]) - float(lot.get("avgUnitCost", 0))) * float(lot.get("qty", 0))
		if net > 0.0 and (not best_set or net > float(best.get("net", 0))):
			best_set = true
			best = {"townId": int(float(target_town.get("id", 0))), "net": net}
	if not best_set:
		return false
	var result: Dictionary = engine.dispatch({
		"type": "TRAVEL_TO",
		"targetTownId": int(best["townId"]),
		"strategy": BOT_STRATEGY,
	})
	return bool(result.get("ok", false))


static func _dump_cargo_at_current(engine: GameEngine, pack: Dictionary) -> bool:
	var state: Dictionary = engine.get_state()
	var sold: bool = false
	for raw in (state.get("cargo", []) as Array).duplicate():
		var lot: Dictionary = raw
		var commodity_raw: Variant = MarketEngine.get_commodity(pack, str(lot.get("commodityId", "")))
		if not (commodity_raw is Dictionary):
			continue
		var result: Dictionary = engine.dispatch({
			"type": "SELL_CARGO",
			"commodityId": str(lot.get("commodityId", "")),
			"qty": int(float(lot.get("qty", 0))),
		})
		var err_code: String = str(result.get("error", ""))
		if bool(result.get("ok", false)) or err_code == "PENDING_EVENT" or err_code == "GAME_COMPLETED":
			sold = bool(result.get("ok", false)) or sold
	return sold


static func _life_tracks_touched(state: Dictionary) -> bool:
	var life: Dictionary = state.get("life", {})
	if not (life.get("activeTracks", []) as Array).is_empty():
		return true
	if not (life.get("ownedHousing", []) as Array).is_empty():
		return true
	if not (life.get("ownedCarIds", []) as Array).is_empty():
		return true
	if int(float(life.get("childCount", 0))) > 0:
		return true
	var partner: String = str(life.get("partnerStatus", "none"))
	return partner == "married" or partner == "dating"


## Headless heuristic bot: never invokes life-track activation commands.
static func run_headless_bot(pack: Dictionary, seed_value: int, options: Dictionary = {}) -> Dictionary:
	var max_steps: int = maxi(1, CoreUtil.as_int(options.get("maxSteps", 600), 600))
	var init_options: Dictionary = {"seed": seed_value}
	if options.has("homeTownId") and options["homeTownId"] != null:
		init_options["homeTownId"] = options["homeTownId"]
	var engine: GameEngine = GameEngine.new(pack, init_options)
	var loan_counter: Array = [0]
	var unsubscribe: Callable = engine.subscribe(func(event: Dictionary, _state: Dictionary) -> void:
		if str(event.get("type", "")) == "FRIEND_LOAN_GRANTED":
			loan_counter[0] = int(loan_counter[0]) + 1
	)

	var steps: int = 0
	while steps < max_steps and not CoreUtil.is_true_exact(engine.get_state().get("completed", false)):
		steps += 1
		var state: Dictionary = engine.get_state()

		if state.get("pendingEvent") != null:
			_resolve_pending(engine, pack)
		if CoreUtil.is_true_exact(engine.get_state().get("completed", false)):
			break

		_sell_profitable_at_current(engine, pack)
		if CoreUtil.is_true_exact(engine.get_state().get("completed", false)):
			break

		state = engine.get_state()
		if (state.get("cargo", []) as Array).is_empty():
			_try_upgrade_vehicle(engine, pack)
			if _buy_and_travel(engine, pack):
				continue
			if _reposition_empty(engine, pack):
				continue
			engine.dispatch({"type": "WAIT_DAYS", "days": WAIT_DAYS})
			continue

		if _travel_to_sell(engine, pack):
			continue
		if _dump_cargo_at_current(engine, pack):
			continue
		engine.dispatch({"type": "WAIT_DAYS", "days": WAIT_DAYS})

	unsubscribe.call()
	var final_state: Dictionary = engine.get_state()
	var calendar: Dictionary = final_state.get("calendar", {})
	var stats: Dictionary = final_state.get("stats", {})
	return {
		"seed": seed_value,
		"scenarioId": str(pack.get("id", "")),
		"completed": CoreUtil.is_true_exact(final_state.get("completed", false)),
		"finalYear": int(float(calendar.get("year", 0))),
		"finalMonth": int(float(calendar.get("month", 1))),
		"finalCash": final_state.get("cash", 0),
		"finalNetWorth": engine.get_net_worth(),
		"finalVehicleId": str(final_state.get("vehicleId", "")),
		"totalTrips": int(float(stats.get("totalTrips", 0))),
		"actSummariesCount": (final_state.get("actSummaries", []) as Array).size(),
		"friendLoansTriggered": int(loan_counter[0]),
		"lifeTracksTouched": _life_tracks_touched(final_state),
	}
