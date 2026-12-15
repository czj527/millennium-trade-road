class_name ChronicleEngine
extends RefCounted
## Five-year act summary generator (trust-tier retrospectives, no numeric leakage).
## 1-to-1 port of src/engine/chronicle.ts.


static func _build_npc_retrospectives(pack: Dictionary, state: Dictionary, act: Dictionary) -> Array:
	var result: Array = []
	var act_id: String = str(act.get("id", ""))
	var economy: Dictionary = pack.get("economy", {})
	var thresholds: Dictionary = economy.get("trustThresholds", {})
	var flags: Dictionary = state.get("storyFlags", {})
	var contacts: Dictionary = state.get("npcContacts", {})
	for npc_raw in pack.get("npcs", []):
		var npc: Dictionary = npc_raw
		if float(npc.get("introYear", 0)) > float(act.get("endYear", 0)):
			continue
		var entries: Array = []
		for raw in npc.get("chronicleByAct", []):
			var entry: Dictionary = raw
			if str(entry.get("actId", "")) == act_id:
				entries.append(entry)
		if entries.is_empty():
			continue
		var flagged: Dictionary = {}
		var fallback: Dictionary = {}
		for entry_raw in entries:
			var entry: Dictionary = entry_raw
			var has_required: bool = entry.has("requiredFlag") and entry["requiredFlag"] != null
			if has_required and CoreUtil.is_true_exact(flags.get(str(entry["requiredFlag"]), false)):
				flagged = entry
				break
			if not has_required and fallback.is_empty():
				fallback = entry
		var chosen: Dictionary = flagged if not flagged.is_empty() else fallback
		if chosen.is_empty():
			continue
		var npc_id: String = str(npc.get("id", ""))
		var contact: Dictionary = {}
		if contacts.has(npc_id) and contacts[npc_id] is Dictionary:
			contact = contacts[npc_id]
		var tier: String = NpcContacts.compute_trust_tier(float(contact.get("trustScore", 0)), thresholds)
		var by_tier: Dictionary = chosen.get("byTrustTier", {})
		result.append({
			"npcId": npc_id,
			"nameZh": str(npc.get("nameZh", "")),
			"archetypeLabelZh": str(npc.get("archetypeLabelZh", "")),
			"summaryZh": str(by_tier.get(tier, "")),
		})
	return result


## Only writes snapshots for life tracks actually purchased/activated.
static func _build_life_snapshots(pack: Dictionary, state: Dictionary) -> Array:
	var snapshots: Array = []
	var life: Dictionary = state.get("life", {})
	var life_tracks: Dictionary = pack.get("lifeTracks", {})
	var housing_options: Array = life_tracks.get("housingOptions", [])
	for raw in life.get("ownedHousing", []):
		var housing: Dictionary = raw
		var option: Dictionary = {}
		for option_raw in housing_options:
			var candidate: Dictionary = option_raw
			if str(candidate.get("id", "")) == str(housing.get("optionId", "")):
				option = candidate
				break
		var town_raw: Variant = MarketEngine.get_town_geo(pack, housing.get("townId", 0))
		if not option.is_empty() and town_raw is Dictionary:
			snapshots.append("在%s安下了%s" % [str((town_raw as Dictionary).get("nameZh", "")), str(option.get("nameZh", ""))])
	var personal_cars: Array = life_tracks.get("personalCars", [])
	for car_id_raw in life.get("ownedCarIds", []):
		var car_id: String = str(car_id_raw)
		for car_raw in personal_cars:
			var car: Dictionary = car_raw
			if str(car.get("id", "")) == car_id:
				snapshots.append("开上了%s" % str(car.get("nameZh", "")))
				break
	if str(life.get("partnerStatus", "none")) == "married":
		snapshots.append("与伴侣成了家")
	var child_count: int = int(float(life.get("childCount", 0)))
	if child_count > 0:
		snapshots.append("家中已有%d个孩子" % child_count)
	return snapshots


## Build the act-end summary without revealing internal trust scores.
static func build_act_summary(pack: Dictionary, state: Dictionary, act: Dictionary) -> Dictionary:
	var act_id: String = str(act.get("id", ""))
	var highlights: Array = []
	for raw in state.get("chronicle", []):
		var entry: Dictionary = raw
		if str(entry.get("actId", "")) == act_id:
			highlights.append((entry as Dictionary).duplicate(true))
	var stats: Dictionary = state.get("stats", {})
	return {
		"actId": act_id,
		"titleZh": str(act.get("titleZh", "")),
		"startYear": int(float(act.get("startYear", 0))),
		"endYear": int(float(act.get("endYear", 0))),
		"startCash": float(state.get("actStartCash", 0)),
		"endCash": float(state.get("cash", 0)),
		"endNetWorth": MarketEngine.compute_net_worth(pack, state),
		"totalTrips": int(float(stats.get("totalTrips", 0))),
		"totalDistanceKm": float(stats.get("totalDistanceKm", 0)),
		"bestTradeProfit": float(stats.get("bestTradeProfit", 0)),
		"bestTradeLabelZh": str(stats.get("bestTradeLabelZh", "")),
		"currentVehicleId": str(state.get("vehicleId", "")),
		"macroHeadlinesZh": (act.get("macroHeadlineZh", []) as Array).duplicate(true) if act.get("macroHeadlineZh") is Array else [],
		"reviewPromptZh": str(act.get("summaryReviewPromptZh", "")),
		"highlights": highlights,
		"npcRetrospectives": _build_npc_retrospectives(pack, state, act),
		"lifeSnapshotsZh": _build_life_snapshots(pack, state),
	}
