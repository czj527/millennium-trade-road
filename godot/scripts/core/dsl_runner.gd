class_name DslRunner
extends RefCounted
## Unified ConditionSpec / EffectSpec evaluator (1-to-1 port of src/engine/dslRunner.ts).
## Zero scenario/hardcoded IDs or years; all rules come from the injected ScenarioPack.


static func _town_context(pack: Dictionary, state: Dictionary) -> Dictionary:
	var town_raw: Variant = MarketEngine.get_town_geo(pack, state.get("currentTownId", 0))
	if not (town_raw is Dictionary):
		return {}
	var town: Dictionary = town_raw
	var lore_raw: Variant = MarketEngine.get_town_lore(pack, state.get("currentTownId", 0))
	if lore_raw is Dictionary:
		return {"town": town, "lore": lore_raw}
	return {
		"town": town,
		"lore": {
			"townId": town.get("id", 0),
			"climateZone": WeatherEngine.get_belt_climate_zone(pack, str(town.get("belt", ""))),
			"specialtyCommodityId": "",
			"localSpecialtyNameZh": str(town.get("nameZh", "")),
			"loreBlurbZh": "",
			"confidence": "belt_fallback",
		},
	}


static func _ensure_contact(state: Dictionary, npc_id: String) -> Dictionary:
	var contacts: Dictionary = state.get("npcContacts", {})
	if not state.has("npcContacts") or not (state["npcContacts"] is Dictionary):
		contacts = {}
		state["npcContacts"] = contacts
	if not contacts.has(npc_id) or not (contacts[npc_id] is Dictionary):
		contacts[npc_id] = {
			"npcId": npc_id,
			"met": true,
			"trustScore": 0,
			"favorCooldownDays": 0,
			"triggeredArcNodeIds": [],
			"friendLoanBalance": 0,
		}
	return contacts[npc_id]


static func _has_cargo_trait(pack: Dictionary, state: Dictionary, trait_name: String) -> bool:
	for raw in state.get("cargo", []):
		var lot: Dictionary = raw
		var commodity_raw: Variant = MarketEngine.get_commodity(pack, str(lot.get("commodityId", "")))
		if commodity_raw is Dictionary:
			var commodity: Dictionary = commodity_raw
			if str(commodity.get("trait", "")) == trait_name:
				return true
	return false


static func _array_has_num(arr: Array, value: Variant) -> bool:
	for item in arr:
		if CoreUtil.num_equals(item, value):
			return true
	return false


static func _array_has_str(arr: Array, value: String) -> bool:
	for item in arr:
		if typeof(item) == TYPE_STRING and str(item) == value:
			return true
	return false


## Unified condition evaluation: all provided fields are combined with AND.
static func evaluate_condition(pack: Dictionary, state: Dictionary, cond: Dictionary) -> bool:
	var calendar: Dictionary = state.get("calendar", {})
	var year: float = float(calendar.get("year", 0))
	if cond.has("yearMin") and cond["yearMin"] != null and year < float(cond["yearMin"]):
		return false
	if cond.has("yearMax") and cond["yearMax"] != null and year > float(cond["yearMax"]):
		return false
	if cond.has("months") and cond["months"] is Array and not (cond["months"] as Array).is_empty():
		var month: int = int(float(calendar.get("month", 1)))
		var month_hit: bool = false
		for m in cond["months"]:
			if CoreUtil.is_finite_num(m) and int(float(m)) == month:
				month_hit = true
				break
		if not month_hit:
			return false
	if cond.has("seasons") and cond["seasons"] is Array and not (cond["seasons"] as Array).is_empty():
		var season: String = str(calendar.get("season", "winter"))
		if not _array_has_str(cond["seasons"], season):
			return false

	var context: Dictionary = _town_context(pack, state)
	if cond.has("townTiers") and cond["townTiers"] is Array and not (cond["townTiers"] as Array).is_empty():
		if context.is_empty():
			return false
		var town: Dictionary = context["town"]
		var tier: int = int(float(town.get("tier", 0)))
		var tier_hit: bool = false
		for t in cond["townTiers"]:
			if CoreUtil.is_finite_num(t) and int(float(t)) == tier:
				tier_hit = true
				break
		if not tier_hit:
			return false
	if cond.has("belts") and cond["belts"] is Array and not (cond["belts"] as Array).is_empty():
		if context.is_empty():
			return false
		var town_belt: String = str((context["town"] as Dictionary).get("belt", ""))
		if not _array_has_str(cond["belts"], town_belt):
			return false
	if cond.has("eraTags") and cond["eraTags"] is Array and not (cond["eraTags"] as Array).is_empty():
		var era_hit: bool = false
		if not context.is_empty():
			var lore: Dictionary = context["lore"]
			var tags_raw: Variant = lore.get("eraTags", [])
			if tags_raw is Array:
				for required_raw in cond["eraTags"]:
					var required_tag: String = str(required_raw)
					for tag_raw in tags_raw:
						if typeof(tag_raw) == TYPE_STRING and str(tag_raw) == required_tag:
							era_hit = true
							break
					if era_hit:
						break
		if not era_hit:
			return false
	if cond.has("weatherIds") and cond["weatherIds"] is Array and not (cond["weatherIds"] as Array).is_empty():
		if context.is_empty():
			return false
		var lore_w: Dictionary = context["lore"]
		var weather: Dictionary = WeatherEngine.get_town_weather(
			pack, state, str(lore_w.get("climateZone", "jiangnan"))
		)
		if not _array_has_str(cond["weatherIds"], str(weather.get("id", ""))):
			return false

	if cond.has("minVehicleRank") and cond["minVehicleRank"] != null:
		var vehicle_raw: Variant = MarketEngine.get_vehicle(pack, str(state.get("vehicleId", "")))
		if not (vehicle_raw is Dictionary):
			return false
		var vehicle: Dictionary = vehicle_raw
		if float(vehicle.get("rank", 0)) < float(cond["minVehicleRank"]):
			return false
	if cond.has("minNetWorth") and cond["minNetWorth"] != null:
		if MarketEngine.compute_net_worth(pack, state) < float(cond["minNetWorth"]):
			return false
	if cond.has("hasCargoTrait") and cond["hasCargoTrait"] != null:
		if not _has_cargo_trait(pack, state, str(cond["hasCargoTrait"])):
			return false

	var flags: Dictionary = state.get("storyFlags", {})
	if cond.has("requiredFlags") and cond["requiredFlags"] is Array:
		for flag_raw in cond["requiredFlags"]:
			var flag: String = str(flag_raw)
			if not CoreUtil.is_true_exact(flags.get(flag, false)):
				return false
	if cond.has("excludedFlags") and cond["excludedFlags"] is Array:
		for flag_raw in cond["excludedFlags"]:
			var flag: String = str(flag_raw)
			if CoreUtil.is_true_exact(flags.get(flag, false)):
				return false
	if cond.has("minNpcTrust") and cond["minNpcTrust"] is Dictionary:
		var trust_map: Dictionary = cond["minNpcTrust"]
		var economy: Dictionary = pack.get("economy", {})
		var thresholds: Dictionary = economy.get("trustThresholds", {})
		var contacts: Dictionary = state.get("npcContacts", {})
		for npc_key in trust_map.keys():
			var npc_id: String = str(npc_key)
			var required_tier: String = str(trust_map[npc_key])
			var contact: Dictionary = {}
			if contacts.has(npc_id) and contacts[npc_id] is Dictionary:
				contact = contacts[npc_id]
			var tier: String = NpcContacts.compute_trust_tier(float(contact.get("trustScore", 0)), thresholds)
			if NpcContacts.trust_tier_rank(tier) < NpcContacts.trust_tier_rank(required_tier):
				return false
	if cond.has("lifeTrackActive") and cond["lifeTrackActive"] is Array and not (cond["lifeTrackActive"] as Array).is_empty():
		var life: Dictionary = state.get("life", {})
		var active_tracks: Array = life.get("activeTracks", [])
		for track_raw in cond["lifeTrackActive"]:
			if not _array_has_str(active_tracks, str(track_raw)):
				return false
	return true


static func _reveal_towns_by(pack: Dictionary, state: Dictionary, count: int, scope: String) -> void:
	if count <= 0:
		return
	var current_raw: Variant = MarketEngine.get_town_geo(pack, state.get("currentTownId", 0))
	var current: Dictionary = current_raw if current_raw is Dictionary else {}
	var revealed_ids: Array = state.get("revealedTownIds", [])
	if not state.has("revealedTownIds") or not (state["revealedTownIds"] is Array):
		revealed_ids = []
		state["revealedTownIds"] = revealed_ids
	var towns: Array = pack.get("townsGeo", [])
	var fog: Array = []
	var order: int = 0
	for town_raw in towns:
		var town: Dictionary = town_raw
		var tid: int = int(float(town.get("id", 0)))
		if not _array_has_num(revealed_ids, tid):
			fog.append({"town": town, "order": order})
		order += 1

	var candidates: Array = []
	if scope == "belt" and not current.is_empty():
		var current_belt: String = str(current.get("belt", ""))
		for item in fog:
			if str((item["town"] as Dictionary).get("belt", "")) == current_belt:
				candidates.append(item)
	elif scope == "hub":
		for item in fog:
			if int(float((item["town"] as Dictionary).get("tier", 0))) == 1:
				candidates.append(item)
	elif scope == "nearby" and not current.is_empty():
		candidates = fog.duplicate()
		_sort_fog_by_distance(candidates, current)
	else:
		candidates = fog.duplicate()

	var target_count: int = mini(count, fog.size())
	if candidates.size() < target_count and not current.is_empty():
		var chosen_ids: Array = []
		for item in candidates:
			chosen_ids.append(int(float((item["town"] as Dictionary).get("id", 0))))
		var rest: Array = []
		for item in fog:
			var tid_item: int = int(float((item["town"] as Dictionary).get("id", 0)))
			if not _array_has_num(chosen_ids, tid_item):
				rest.append(item)
		_sort_fog_by_distance(rest, current)
		candidates.append_array(rest)

	var revealed_count: int = 0
	for item in candidates:
		if revealed_count >= count:
			break
		var town_item: Dictionary = item["town"]
		var tid: int = int(float(town_item.get("id", 0)))
		if _array_has_num(revealed_ids, tid):
			continue
		revealed_ids.append(tid)
		revealed_count += 1


static func _sort_fog_by_distance(items: Array, current: Dictionary) -> void:
	var origin_lon: float = float(current.get("lon", 0))
	var origin_lat: float = float(current.get("lat", 0))
	for item in items:
		var town: Dictionary = item["town"]
		item["distance"] = TravelEngine.haversine_km(
			origin_lon, origin_lat, float(town.get("lon", 0)), float(town.get("lat", 0))
		)
	items.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		var da: float = float(a["distance"])
		var db: float = float(b["distance"])
		if da == db:
			return int(a["order"]) < int(b["order"])
		return da < db
	)


## Applies all 12 EffectSpec kinds and returns the fine-grained events they caused.
static func apply_effects(pack: Dictionary, state: Dictionary, effects: Array) -> Array:
	var events: Array = []
	for raw_effect in effects:
		var effect: Dictionary = raw_effect
		var effect_type: String = str(effect.get("type", ""))
		match effect_type:
			"cash":
				state["cash"] = maxf(0.0, float(state.get("cash", 0)) + float(effect.get("delta", 0)))
			"cargo":
				var commodity_raw: Variant = MarketEngine.get_commodity(pack, str(effect.get("commodityId", "")))
				if not (commodity_raw is Dictionary):
					continue
				var commodity: Dictionary = commodity_raw
				var qty_delta: int = int(float(effect.get("qtyDelta", 0)))
				if qty_delta == 0:
					continue
				var cargo: Array = state.get("cargo", [])
				if not state.has("cargo") or not (state["cargo"] is Array):
					cargo = []
					state["cargo"] = cargo
				var commodity_id: String = str(effect.get("commodityId", ""))
				var lot: Dictionary = {}
				for lot_raw in cargo:
					var candidate: Dictionary = lot_raw
					if str(candidate.get("commodityId", "")) == commodity_id:
						lot = candidate
						break
				if qty_delta > 0:
					if not lot.is_empty():
						var old_qty: int = int(float(lot.get("qty", 0)))
						var total_qty: int = old_qty + qty_delta
						lot["avgUnitCost"] = CoreUtil.js_round(
							((float(lot.get("avgUnitCost", 0)) * float(old_qty) + float(commodity.get("basePrice", 0)) * float(qty_delta)) / float(total_qty)) * 100.0
						) / 100.0
						lot["freshness"] = CoreUtil.js_round(
							(float(lot.get("freshness", 100)) * float(old_qty) + 100.0 * float(qty_delta)) / float(total_qty)
						)
						lot["qty"] = total_qty
					else:
						cargo.append({
							"commodityId": commodity_id,
							"qty": qty_delta,
							"avgUnitCost": float(commodity.get("basePrice", 0)),
							"freshness": 100,
						})
				elif not lot.is_empty():
					var new_qty: int = int(float(lot.get("qty", 0))) + qty_delta
					lot["qty"] = new_qty
					if new_qty <= 0:
						var remaining_cargo: Array = []
						for lot_raw in cargo:
							if not is_same(lot_raw, lot):
								remaining_cargo.append(lot_raw)
						state["cargo"] = remaining_cargo
			"freshness":
				var remaining: Array = []
				for lot_raw in state.get("cargo", []):
					var lot: Dictionary = lot_raw
					var commodity_raw: Variant = MarketEngine.get_commodity(pack, str(lot.get("commodityId", "")))
					var is_perishable: bool = false
					if commodity_raw is Dictionary:
						is_perishable = str((commodity_raw as Dictionary).get("trait", "")) == "perishable"
					if not is_perishable:
						remaining.append(lot)
						continue
					lot["freshness"] = clampi(
						CoreUtil.js_round(float(lot.get("freshness", 100)) + float(effect.get("delta", 0))), 0, 100
					)
					if int(float(lot.get("freshness", 0))) > 0:
						remaining.append(lot)
				state["cargo"] = remaining
			"delayDays":
				if float(effect.get("days", 0)) > 0.0:
					var advance_days_floor: int = int(floor(float(effect.get("days", 0))))
					if advance_days_floor > 0:
						events.append_array(CalendarEngine.advance_days(pack, state, advance_days_floor))
			"setFlag":
				var flag_name: String = str(effect.get("flag", ""))
				var flags: Dictionary = state.get("storyFlags", {})
				if not state.has("storyFlags") or not (state["storyFlags"] is Dictionary):
					flags = {}
					state["storyFlags"] = flags
				var flag_value: Variant = true
				if effect.has("value") and effect["value"] != null:
					flag_value = effect["value"]
				flags[flag_name] = flag_value
			"npcTrust":
				var contact: Dictionary = _ensure_contact(state, str(effect.get("npcId", "")))
				contact["trustScore"] = float(contact.get("trustScore", 0)) + float(effect.get("delta", 0))
				contact["met"] = true
			"heat":
				var route_heat: Dictionary = state.get("routeHeat", {})
				if not state.has("routeHeat") or not (state["routeHeat"] is Dictionary):
					route_heat = {}
					state["routeHeat"] = route_heat
				var town_prefix: String = "%s:" % str(int(float(state.get("currentTownId", 0))))
				var heat_commodity: String = str(effect.get("commodityId", ""))
				var heat_delta: float = float(effect.get("delta", 0))
				if heat_commodity != "":
					var heat_key: String = town_prefix + heat_commodity
					route_heat[heat_key] = clampf(float(route_heat.get(heat_key, 0.0)) + heat_delta, 0.0, 1.0)
				else:
					for key_raw in route_heat.keys():
						var key: String = str(key_raw)
						if key.begins_with(town_prefix):
							route_heat[key] = clampf(float(route_heat.get(key, 0.0)) + heat_delta, 0.0, 1.0)
			"revealTowns":
				var scope: String = str(effect.get("scope", "")) if effect.has("scope") else ""
				_reveal_towns_by(pack, state, int(float(effect.get("count", 0))), scope)
			"pushPhoneMsg":
				var template: Dictionary = {}
				var template_id: String = str(effect.get("templateId", ""))
				for raw_tpl in pack.get("phoneFeed", []):
					var tpl: Dictionary = raw_tpl
					if str(tpl.get("id", "")) == template_id:
						template = tpl
						break
				if template.is_empty():
					continue
				var queued: Dictionary = NpcContacts.enqueue_phone_message(pack, state, template)
				events.append_array(queued.get("events", []))
			"recordChronicle":
				var calendar: Dictionary = state.get("calendar", {})
				var entry: Dictionary = {
					"year": int(float(calendar.get("year", 0))),
					"month": int(float(calendar.get("month", 1))),
					"actId": str(calendar.get("currentActId", "")),
					"tag": str(effect.get("tag", "")),
					"textZh": NpcContacts.render_template(pack, state, str(effect.get("textZh", ""))),
				}
				if effect.has("textEn") and effect["textEn"] != null:
					entry["textEn"] = str(effect["textEn"])
				var chronicle: Array = state.get("chronicle", [])
				if not state.has("chronicle") or not (state["chronicle"] is Array):
					chronicle = []
					state["chronicle"] = chronicle
				chronicle.append(entry)
			"grantFriendLoan":
				var npc_id: String = str(effect.get("npcId", ""))
				var loan_contact: Dictionary = _ensure_contact(state, npc_id)
				var amount: float = maxf(0.0, float(effect.get("amount", 0)))
				state["cash"] = float(state.get("cash", 0)) + amount
				loan_contact["friendLoanBalance"] = float(loan_contact.get("friendLoanBalance", 0)) + amount
				loan_contact["met"] = true
				events.append({"type": "FRIEND_LOAN_GRANTED", "npcId": npc_id, "amount": amount})
			_:
				pass
	return events


static func is_season_id(value: String) -> bool:
	return value == "spring" or value == "summer" or value == "autumn" or value == "winter"


static func is_town_tier(value: int) -> bool:
	return value == 1 or value == 2 or value == 3
