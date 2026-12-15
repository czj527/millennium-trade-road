class_name GameEngine
extends RefCounted
## Unified command facade over the deterministic headless simulation core.
## 1-to-1 port of src/engine/index.ts (dispatch + event subscribe/unsubscribe).

var _pack: Dictionary
var _state: Dictionary
var _listeners: Array = []


func _init(pack: Dictionary, initial_state_or_options: Variant = null) -> void:
	_pack = pack
	if initial_state_or_options == null:
		_state = StorageEngine.create_initial_state(pack, {})
	elif initial_state_or_options is Dictionary and _is_game_state(initial_state_or_options):
		_state = initial_state_or_options
	elif initial_state_or_options is Dictionary:
		_state = StorageEngine.create_initial_state(pack, initial_state_or_options)
	else:
		_state = StorageEngine.create_initial_state(pack, {})


static func _is_game_state(value: Variant) -> bool:
	if not (value is Dictionary):
		return false
	var d: Dictionary = value
	return d.has("saveVersion") and d.has("calendar") and d.has("scenarioId")


func get_pack() -> Dictionary:
	return _pack


func get_state() -> Dictionary:
	return _state


func subscribe(listener: Callable) -> Callable:
	if not _listeners.has(listener):
		_listeners.append(listener)
	return func() -> void:
		_listeners.erase(listener)


func _emit(events: Array) -> void:
	for event_raw in events:
		var event: Dictionary = event_raw
		for listener_raw in _listeners.duplicate():
			var listener: Callable = listener_raw
			listener.call(event, _state)


func _finish(ok: bool, events: Array, error_code: String = "") -> Dictionary:
	if ok:
		_emit(events)
	var result: Dictionary = {"ok": ok, "events": events, "state": _state}
	if error_code != "":
		result["error"] = error_code
	return result


func _command_guard() -> String:
	return "GAME_COMPLETED" if CoreUtil.is_true_exact(_state.get("completed", false)) else ""


func _apply_mutation(result: Dictionary) -> Dictionary:
	if not bool(result.get("ok", false)):
		return _finish(false, result.get("events", []), str(result.get("error", "")))
	return _finish(true, result.get("events", []))


func _apply_life(result: Dictionary) -> Dictionary:
	return _apply_mutation(result)


func dispatch(command: Dictionary) -> Dictionary:
	var command_type: String = str(command.get("type", ""))
	match command_type:
		"BUY_CARGO":
			var guarded: String = _command_guard()
			if guarded != "":
				return _finish(false, [], guarded)
			return _apply_mutation(MarketEngine.buy_cargo(
				_pack, _state, str(command.get("commodityId", "")), command.get("qty", 0)
			))
		"SELL_CARGO":
			var guarded: String = _command_guard()
			if guarded != "":
				return _finish(false, [], guarded)
			return _apply_mutation(MarketEngine.sell_cargo(
				_pack, _state, str(command.get("commodityId", "")), command.get("qty", 0)
			))
		"TRAVEL_TO":
			var guarded: String = _command_guard()
			if guarded != "":
				return _finish(false, [], guarded)
			return _apply_mutation(TravelEngine.travel_to(
				_pack, _state, command.get("targetTownId", 0), str(command.get("strategy", ""))
			))
		"WAIT_DAYS":
			var guarded: String = _command_guard()
			if guarded != "":
				return _finish(false, [], guarded)
			if _state.get("pendingEvent") != null:
				return _finish(false, [], "PENDING_EVENT")
			var days_raw: Variant = command.get("days", 0)
			if not CoreUtil.is_integer_number(days_raw) or float(days_raw) <= 0.0:
				return _finish(false, [], "INVALID_DAYS")
			return _finish(true, CalendarEngine.advance_days(_pack, _state, int(float(days_raw))))
		"UPGRADE_VEHICLE":
			var guarded: String = _command_guard()
			if guarded != "":
				return _finish(false, [], guarded)
			var target_raw: Variant = MarketEngine.get_vehicle(_pack, str(command.get("vehicleId", "")))
			var current_raw: Variant = MarketEngine.get_vehicle(_pack, str(_state.get("vehicleId", "")))
			if not (target_raw is Dictionary) or not (current_raw is Dictionary):
				return _finish(false, [], "UNKNOWN_VEHICLE")
			var target: Dictionary = target_raw
			var current: Dictionary = current_raw
			if float(target.get("rank", 0)) <= float(current.get("rank", 0)):
				return _finish(false, [], "NOT_AN_UPGRADE")
			var year: float = float((_state.get("calendar", {}) as Dictionary).get("year", 0))
			if year < float(target.get("unlockYear", 0)):
				return _finish(false, [], "VEHICLE_LOCKED")
			var cost: float = float(target.get("cost", 0))
			if float(_state.get("cash", 0)) < cost:
				return _finish(false, [], "INSUFFICIENT_CASH")
			var from_vehicle_id: String = str(_state.get("vehicleId", ""))
			_state["cash"] = float(_state.get("cash", 0)) - cost
			_state["vehicleId"] = str(target.get("id", ""))
			return _finish(true, [{
				"type": "VEHICLE_UPGRADED",
				"fromVehicleId": from_vehicle_id,
				"toVehicleId": str(target.get("id", "")),
				"cost": target.get("cost", 0),
			}])
		"USE_NPC_FAVOR":
			return _apply_mutation(NpcContacts.use_npc_favor(_pack, _state, str(command.get("npcId", ""))))
		"REPAY_FRIEND_LOAN":
			return _apply_mutation(NpcContacts.repay_friend_loan(
				_pack, _state, str(command.get("npcId", "")), command.get("amount", 0)
			))
		"RESOLVE_EVENT":
			return _resolve_event(command.get("choiceIndex", -1))
		"MARK_PHONE_MSG_READ":
			var uid: String = str(command.get("uid", ""))
			var inbox: Array = _state.get("phoneInbox", [])
			for raw in inbox:
				var message: Dictionary = raw
				if str(message.get("uid", "")) == uid:
					message["read"] = true
					return _finish(true, [])
			return _finish(false, [], "UNKNOWN_MESSAGE")
		"BUY_HOUSING":
			return _apply_mutation(LifeEngine.buy_housing(
				_pack, _state,
				str(command.get("optionId", "")),
				command.get("townId", 0),
				CoreUtil.is_true_exact(command.get("useMortgage", false))
			))
		"BUY_PERSONAL_CAR":
			return _apply_mutation(LifeEngine.buy_personal_car(_pack, _state, str(command.get("carId", ""))))
		"OPT_OUT_ROMANCE":
			return _apply_life(LifeEngine.opt_out_romance(_pack, _state))
		"ADVANCE_FAMILY_MILESTONE":
			return _apply_mutation(LifeEngine.advance_family_milestone(
				_pack, _state, str(command.get("action", ""))
			))
		_:
			return _finish(false, [], "UNKNOWN_COMMAND")


func _resolve_event(choice_index_raw: Variant) -> Dictionary:
	if not (_state.get("pendingEvent") is Dictionary):
		return _finish(false, [], "NO_PENDING_EVENT")
	var pending: Dictionary = _state["pendingEvent"]
	var choices: Array = pending.get("choices", [])
	if not CoreUtil.is_integer_number(choice_index_raw):
		return _finish(false, [], "INVALID_CHOICE")
	var choice_index: int = int(float(choice_index_raw))
	if choice_index < 0 or choice_index >= choices.size():
		return _finish(false, [], "INVALID_CHOICE")

	var outcome_text: String = ""
	var won: Variant = null
	var has_won: bool = false
	var effects: Array = []
	var kind: String = str(pending.get("kind", ""))
	var event_id: String = str(pending.get("eventId", ""))

	if kind == "npc_arc":
		var npc_id: String = str(pending.get("npcId", ""))
		var npc_raw: Variant = NpcContacts.get_npc_def(_pack, npc_id)
		if not (npc_raw is Dictionary):
			return _finish(false, [], "UNKNOWN_ARC_NODE")
		var arc: Dictionary = {}
		for arc_raw in (npc_raw as Dictionary).get("arcNodes", []):
			var candidate: Dictionary = arc_raw
			if str(candidate.get("id", "")) == event_id:
				arc = candidate
				break
		if arc.is_empty():
			return _finish(false, [], "UNKNOWN_ARC_NODE")
		var arc_choices: Array = arc.get("choices", [])
		if choice_index >= arc_choices.size():
			return _finish(false, [], "INVALID_CHOICE")
		var choice: Dictionary = arc_choices[choice_index]
		effects = choice.get("effects", []) if choice.get("effects") is Array else []
		outcome_text = str(choice.get("replyZh", ""))
	else:
		var pool: Array = []
		if kind == "companion":
			pool = (_pack.get("lifeTracks", {}) as Dictionary).get("companionEncounters", [])
		else:
			pool = _pack.get("events", [])
		var event: Dictionary = {}
		for event_raw in pool:
			var candidate_event: Dictionary = event_raw
			if str(candidate_event.get("id", "")) == event_id:
				event = candidate_event
				break
		if event.is_empty():
			return _finish(false, [], "UNKNOWN_EVENT")
		var event_choices: Array = event.get("choices", [])
		if choice_index >= event_choices.size():
			return _finish(false, [], "INVALID_CHOICE")
		var choice: Dictionary = event_choices[choice_index]
		var risk_raw: Variant = choice.get("riskOutcome")
		if risk_raw is Dictionary:
			var risk: Dictionary = risk_raw
			has_won = true
			won = DeterministicRng.next_float_state(_state) < float(risk.get("winChance", 0))
			effects = (risk.get("winEffects", []) if bool(won) else risk.get("loseEffects", [])) as Array
			outcome_text = str(risk.get("winTextZh", "")) if bool(won) else str(risk.get("loseTextZh", ""))
		else:
			effects = choice.get("safeEffects", []) if choice.get("safeEffects") is Array else []
			outcome_text = str(choice.get("safeTextZh", ""))

	var events: Array = DslRunner.apply_effects(_pack, _state, effects)
	_state["pendingEvent"] = null
	var resolved: Dictionary = {
		"type": "EVENT_RESOLVED",
		"eventId": event_id,
		"choiceIndex": choice_index,
		"outcomeTextZh": outcome_text,
	}
	if has_won:
		resolved["won"] = won
	events.append(resolved)
	return _finish(true, events)


func _array_has_num(arr: Array, value: Variant) -> bool:
	for item in arr:
		if CoreUtil.num_equals(item, value):
			return true
	return false


func get_town_visibility(town_id: Variant) -> String:
	var visited: Array = _state.get("visitedTownIds", [])
	if _array_has_num(visited, town_id):
		return "visited"
	var revealed: Array = _state.get("revealedTownIds", [])
	if _array_has_num(revealed, town_id):
		return "rumored"
	return "fog"


func get_town_coarse_intel(town_id: Variant) -> Variant:
	var town_raw: Variant = MarketEngine.get_town_geo(_pack, town_id)
	var lore_raw: Variant = MarketEngine.get_town_lore(_pack, town_id)
	if not (town_raw is Dictionary) or not (lore_raw is Dictionary):
		return null
	var town: Dictionary = town_raw
	var lore: Dictionary = lore_raw
	var visibility: String = get_town_visibility(town_id)
	if visibility == "visited":
		return null
	var intel: Dictionary = {
		"townId": int(float(town.get("id", 0))),
		"nameZh": str(town.get("nameZh", "")),
		"tier": int(float(town.get("tier", 0))),
		"belt": str(town.get("belt", "")),
		"visibility": visibility,
		"localSpecialtyNameZh": str(lore.get("localSpecialtyNameZh", "")),
		"loreBlurbZh": str(lore.get("loreBlurbZh", "")),
		"climateZone": str(lore.get("climateZone", "jiangnan")),
	}
	if visibility == "rumored":
		var weather: Dictionary = WeatherEngine.get_town_weather(_pack, _state, str(lore.get("climateZone", "jiangnan")))
		intel["weatherId"] = str(weather.get("id", ""))
		var commodity_raw: Variant = MarketEngine.get_commodity(_pack, str(lore.get("specialtyCommodityId", "")))
		if commodity_raw is Dictionary:
			var commodity: Dictionary = commodity_raw
			var economics: Dictionary = MarketEngine.compute_commodity_economics(_pack, _state, town, lore, commodity)
			var base_price: float = float(commodity.get("basePrice", 1))
			var ratio: float = float(economics["buyPrice"]) / maxf(0.0001, base_price)
			intel["specialtyHintBand"] = "low" if ratio <= 0.9 else ("high" if ratio >= 1.12 else "normal")
	return intel


func get_town_market_quote(town_id: Variant) -> Variant:
	var visited: Array = _state.get("visitedTownIds", [])
	if not _array_has_num(visited, town_id):
		return null
	var town_raw: Variant = MarketEngine.get_town_geo(_pack, town_id)
	var lore_raw: Variant = MarketEngine.get_town_lore(_pack, town_id)
	if not (town_raw is Dictionary) or not (lore_raw is Dictionary):
		return null
	var town: Dictionary = town_raw
	var lore: Dictionary = lore_raw
	var weather: Dictionary = WeatherEngine.get_town_weather(_pack, _state, str(lore.get("climateZone", "jiangnan")))
	return {
		"townId": int(float(town.get("id", 0))),
		"nameZh": str(town.get("nameZh", "")),
		"tier": int(float(town.get("tier", 0))),
		"belt": str(town.get("belt", "")),
		"visibility": "visited",
		"localSpecialtyNameZh": str(lore.get("localSpecialtyNameZh", "")),
		"loreBlurbZh": str(lore.get("loreBlurbZh", "")),
		"climateZone": str(lore.get("climateZone", "jiangnan")),
		"weatherId": str(weather.get("id", "")),
		"quotes": MarketEngine.get_town_quotes(_pack, _state, town_id),
	}


func get_public_npc_contacts() -> Array:
	return NpcContacts.get_public_npc_contacts(_pack, _state)


func get_travel_preview(target_town_id: Variant, strategy_id: String) -> Variant:
	return TravelEngine.get_travel_preview(_pack, _state, target_town_id, strategy_id)


func get_current_cargo_weight_kg() -> float:
	return MarketEngine.get_cargo_weight_kg(_pack, _state)


func get_net_worth() -> float:
	return MarketEngine.compute_net_worth(_pack, _state)
