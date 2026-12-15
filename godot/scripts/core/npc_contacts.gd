class_name NpcContacts
extends RefCounted
## Hidden NPC trust tiers, favor skills, phone inbox and new-year delivery.
## 1-to-1 port of src/engine/npcContacts.ts (public views never expose trustScore).

const TRUST_TIER_ORDER: Array = ["stranger", "acquaintance", "trusted", "sworn"]
const PHONE_CHANNELS: Array = ["news", "new_year", "friend_dm", "social_feed", "urgent_contract"]


static func compute_trust_tier(score: float, thresholds: Dictionary) -> String:
	if thresholds.has("sworn") and score >= float(thresholds["sworn"]):
		return "sworn"
	if thresholds.has("trusted") and score >= float(thresholds["trusted"]):
		return "trusted"
	if thresholds.has("acquaintance") and score >= float(thresholds["acquaintance"]):
		return "acquaintance"
	return "stranger"


static func trust_tier_rank(tier: String) -> int:
	return TRUST_TIER_ORDER.find(tier)


static func get_npc_def(pack: Dictionary, npc_id: String) -> Variant:
	for raw in pack.get("npcs", []):
		var npc: Dictionary = raw
		if str(npc.get("id", "")) == npc_id:
			return npc
	return null


static func get_contact(state: Dictionary, npc_id: String) -> Variant:
	var contacts: Dictionary = state.get("npcContacts", {})
	if contacts.has(npc_id) and contacts[npc_id] is Dictionary:
		return contacts[npc_id]
	return null


static func render_template(pack: Dictionary, state: Dictionary, text: String) -> String:
	if text == "":
		return text
	var home_raw: Variant = MarketEngine.get_town_geo(pack, state.get("homeTownId", 0))
	var current_raw: Variant = MarketEngine.get_town_geo(pack, state.get("currentTownId", 0))
	var vehicle_raw: Variant = MarketEngine.get_vehicle(pack, str(state.get("vehicleId", "")))
	var calendar: Dictionary = state.get("calendar", {})
	var home_name: String = str((home_raw as Dictionary).get("nameZh", "")) if home_raw is Dictionary else ""
	var current_name: String = str((current_raw as Dictionary).get("nameZh", "")) if current_raw is Dictionary else ""
	var vehicle_name: String = ""
	var vehicle_capacity: String = ""
	if vehicle_raw is Dictionary:
		var vehicle: Dictionary = vehicle_raw
		vehicle_name = str(vehicle.get("nameZh", ""))
		vehicle_capacity = str(int(float(vehicle.get("capacityKg", 0))))
	var values: Dictionary = {
		"playerName": str(state.get("playerName", "")),
		"homeTown": home_name,
		"currentTown": current_name,
		"year": str(int(float(calendar.get("year", 0)))),
		"month": str(int(float(calendar.get("month", 1)))),
		"vehicle.nameZh": vehicle_name,
		"vehicle.capacityKg": vehicle_capacity,
	}
	var out: String = text
	for key in values.keys():
		out = out.replace("{%s}" % str(key), str(values[key]))
	return out


static func _next_uid(state: Dictionary) -> String:
	var calendar: Dictionary = state.get("calendar", {})
	var inbox: Array = state.get("phoneInbox", [])
	return "msg_%d_%d_%d_%d" % [
		int(float(calendar.get("year", 0))),
		int(float(calendar.get("month", 1))),
		int(float(calendar.get("day", 1))),
		inbox.size(),
	]


static func _apply_market_shock(state: Dictionary, template: Dictionary, uid: String) -> void:
	var shock_raw: Variant = template.get("marketShock")
	if str(template.get("channel", "")) != "news" or not (shock_raw is Dictionary):
		return
	var shock: Dictionary = shock_raw
	var record: Dictionary = {
		"id": "shock_%s" % uid,
		"sourceTemplateId": str(template.get("id", "")),
		"commodityId": str(shock.get("commodityId", "")),
		"priceMult": float(shock.get("priceMult", 1.0)),
		"remainingDays": int(float(shock.get("durationDays", 0))),
	}
	if shock.has("belt") and shock["belt"] != null:
		record["belt"] = str(shock["belt"])
	var shocks: Array = state.get("activeShocks", [])
	if not state.has("activeShocks") or not (state["activeShocks"] is Array):
		shocks = []
		state["activeShocks"] = shocks
	shocks.append(record)


static func enqueue_phone_message(pack: Dictionary, state: Dictionary, template: Dictionary) -> Dictionary:
	var uid: String = _next_uid(state)
	var calendar: Dictionary = state.get("calendar", {})
	var record: Dictionary = {
		"uid": uid,
		"templateId": str(template.get("id", "")),
		"channel": str(template.get("channel", "")),
		"senderId": str(template.get("senderId", "")),
		"sentAt": {
			"year": int(float(calendar.get("year", 0))),
			"month": int(float(calendar.get("month", 1))),
			"day": int(float(calendar.get("day", 1))),
		},
		"bodyZh": render_template(pack, state, str(template.get("bodyZh", ""))),
		"read": false,
	}
	if template.has("titleZh") and typeof(template["titleZh"]) == TYPE_STRING and str(template["titleZh"]) != "":
		record["titleZh"] = render_template(pack, state, str(template["titleZh"]))
	var inbox: Array = state.get("phoneInbox", [])
	if not state.has("phoneInbox") or not (state["phoneInbox"] is Array):
		inbox = []
		state["phoneInbox"] = inbox
	inbox.append(record)
	var triggered: Array = state.get("triggeredPhoneTemplateIds", [])
	if not state.has("triggeredPhoneTemplateIds") or not (state["triggeredPhoneTemplateIds"] is Array):
		triggered = []
		state["triggeredPhoneTemplateIds"] = triggered
	var template_id: String = str(template.get("id", ""))
	if not triggered.has(template_id):
		triggered.append(template_id)
	_apply_market_shock(state, template, uid)
	return {
		"record": record,
		"events": [{"type": "PHONE_MSG_RECEIVED", "message": record}],
	}


static func deliver_arrival_message(pack: Dictionary, state: Dictionary) -> Array:
	var channels: Array = ["news", "friend_dm", "social_feed"]
	var triggered: Array = state.get("triggeredPhoneTemplateIds", [])
	for raw in pack.get("phoneFeed", []):
		var template: Dictionary = raw
		var channel: String = str(template.get("channel", ""))
		if not channels.has(channel):
			continue
		var template_id: String = str(template.get("id", ""))
		if triggered.has(template_id):
			continue
		var condition: Dictionary = template.get("condition", {})
		if not DslRunner.evaluate_condition(pack, state, condition):
			continue
		var queued: Dictionary = enqueue_phone_message(pack, state, template)
		return queued.get("events", [])
	return []


static func _count_condition_specificity(cond: Dictionary) -> int:
	var score: int = 0
	if cond.has("yearMin") and cond["yearMin"] != null:
		score += 1
	if cond.has("yearMax") and cond["yearMax"] != null:
		score += 1
	if cond.has("months") and cond["months"] is Array and not (cond["months"] as Array).is_empty():
		score += 1
	if cond.has("seasons") and cond["seasons"] is Array and not (cond["seasons"] as Array).is_empty():
		score += 1
	if cond.has("townTiers") and cond["townTiers"] is Array and not (cond["townTiers"] as Array).is_empty():
		score += 1
	if cond.has("belts") and cond["belts"] is Array and not (cond["belts"] as Array).is_empty():
		score += 1
	if cond.has("eraTags") and cond["eraTags"] is Array and not (cond["eraTags"] as Array).is_empty():
		score += 1
	if cond.has("weatherIds") and cond["weatherIds"] is Array and not (cond["weatherIds"] as Array).is_empty():
		score += 1
	if cond.has("minVehicleRank") and cond["minVehicleRank"] != null:
		score += 1
	if cond.has("minNetWorth") and cond["minNetWorth"] != null:
		score += 1
	if cond.has("hasCargoTrait") and cond["hasCargoTrait"] != null:
		score += 1
	if cond.has("requiredFlags") and cond["requiredFlags"] is Array:
		score += (cond["requiredFlags"] as Array).size()
	if cond.has("excludedFlags") and cond["excludedFlags"] is Array:
		score += (cond["excludedFlags"] as Array).size()
	if cond.has("minNpcTrust") and cond["minNpcTrust"] is Dictionary:
		score += (cond["minNpcTrust"] as Dictionary).keys().size()
	if cond.has("lifeTrackActive") and cond["lifeTrackActive"] is Array:
		score += (cond["lifeTrackActive"] as Array).size()
	return score


## New-year greetings: per senderId, deliver the single best-matching unseen template once per year.
static func deliver_new_year_messages(pack: Dictionary, state: Dictionary) -> Array:
	var grouped: Dictionary = {}
	var triggered: Array = state.get("triggeredPhoneTemplateIds", [])
	var phone_feed: Array = pack.get("phoneFeed", [])
	var order: int = 0
	for raw in phone_feed:
		var template: Dictionary = raw
		if str(template.get("channel", "")) != "new_year":
			order += 1
			continue
		var condition: Dictionary = template.get("condition", {})
		if DslRunner.evaluate_condition(pack, state, condition):
			var sender: String = str(template.get("senderId", ""))
			if not grouped.has(sender):
				grouped[sender] = []
			var template_id: String = str(template.get("id", ""))
			(grouped[sender] as Array).append({
				"template": template,
				"unseen": not triggered.has(template_id),
				"specificity": _count_condition_specificity(condition),
				"order": order,
			})
		order += 1

	var events: Array = []
	for sender in grouped.keys():
		var candidates: Array = grouped[sender]
		candidates.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
			if bool(a["unseen"]) != bool(b["unseen"]):
				return bool(a["unseen"])
			if int(a["specificity"]) != int(b["specificity"]):
				return int(a["specificity"]) > int(b["specificity"])
			return int(a["order"]) < int(b["order"])
		)
		if candidates.is_empty():
			continue
		var chosen: Dictionary = (candidates[0] as Dictionary)["template"]
		var queued: Dictionary = enqueue_phone_message(pack, state, chosen)
		events.append_array(queued.get("events", []))
	return events


## Public contact directory: explicit field assembly, never includes trustScore.
static func get_public_npc_contacts(pack: Dictionary, state: Dictionary) -> Array:
	var calendar: Dictionary = state.get("calendar", {})
	var year: float = float(calendar.get("year", 0))
	var current_act_id: String = str(calendar.get("currentActId", ""))
	var economy: Dictionary = pack.get("economy", {})
	var thresholds: Dictionary = economy.get("trustThresholds", {})
	var contacts: Dictionary = state.get("npcContacts", {})
	var views: Array = []
	for raw in pack.get("npcs", []):
		var npc: Dictionary = raw
		if float(npc.get("introYear", 0)) > year:
			continue
		var npc_id: String = str(npc.get("id", ""))
		var contact: Dictionary = {}
		if contacts.has(npc_id) and contacts[npc_id] is Dictionary:
			contact = contacts[npc_id]
		var trust_score: float = float(contact.get("trustScore", 0))
		var tier: String = compute_trust_tier(trust_score, thresholds)
		var cooldown: int = int(float(contact.get("favorCooldownDays", 0)))
		var met: bool = CoreUtil.is_true_exact(contact.get("met", false))
		var favor_skill: Dictionary = npc.get("favorSkill", {})
		var min_tier: String = str(favor_skill.get("minTrustTier", "stranger"))
		var unlocked: bool = trust_tier_rank(tier) >= trust_tier_rank(min_tier)
		var portrait_map: Dictionary = npc.get("portraitByEra", {})
		var portrait_path: String = ""
		if portrait_map.has(current_act_id):
			portrait_path = str(portrait_map[current_act_id])
		elif not portrait_map.values().is_empty():
			portrait_path = str(portrait_map.values()[0])
		views.append({
			"npcId": npc_id,
			"nameZh": str(npc.get("nameZh", "")),
			"archetypeLabelZh": str(npc.get("archetypeLabelZh", "")),
			"met": met,
			"trustTier": tier,
			"portraitPath": portrait_path,
			"favorSkill": {
				"id": str(favor_skill.get("id", "")),
				"nameZh": str(favor_skill.get("nameZh", "")),
				"descZh": str(favor_skill.get("descZh", "")),
				"unlocked": unlocked,
				"cooldownDays": cooldown,
				"canUse": met and unlocked and cooldown == 0,
			},
			"friendLoanBalance": float(contact.get("friendLoanBalance", 0)),
		})
	return views


static func _fail(code: String) -> Dictionary:
	return {"ok": false, "error": code, "events": []}


## Use a favor skill: validates intro/met/tier/cooldown and applies one of 5 effects.
static func use_npc_favor(pack: Dictionary, state: Dictionary, npc_id: String) -> Dictionary:
	if CoreUtil.is_true_exact(state.get("completed", false)):
		return _fail("GAME_COMPLETED")
	var npc_raw: Variant = get_npc_def(pack, npc_id)
	var contact_raw: Variant = get_contact(state, npc_id)
	if not (npc_raw is Dictionary) or not (contact_raw is Dictionary):
		return _fail("NPC_NOT_MET")
	var npc: Dictionary = npc_raw
	var contact: Dictionary = contact_raw
	if not CoreUtil.is_true_exact(contact.get("met", false)):
		return _fail("NPC_NOT_MET")
	var economy: Dictionary = pack.get("economy", {})
	var thresholds: Dictionary = economy.get("trustThresholds", {})
	var tier: String = compute_trust_tier(float(contact.get("trustScore", 0)), thresholds)
	var favor_skill: Dictionary = npc.get("favorSkill", {})
	var min_tier: String = str(favor_skill.get("minTrustTier", "stranger"))
	if trust_tier_rank(tier) < trust_tier_rank(min_tier):
		return _fail("TRUST_TOO_LOW")
	if int(float(contact.get("favorCooldownDays", 0))) > 0:
		return _fail("FAVOR_COOLDOWN")

	var effect: Dictionary = favor_skill.get("effect", {})
	var kind: String = str(effect.get("kind", ""))
	match kind:
		"reveal_nearby":
			var current_raw: Variant = MarketEngine.get_town_geo(pack, state.get("currentTownId", 0))
			var current: Dictionary = current_raw if current_raw is Dictionary else {}
			var fog: Array = []
			var revealed_ids: Array = state.get("revealedTownIds", [])
			if not state.has("revealedTownIds") or not (state["revealedTownIds"] is Array):
				revealed_ids = []
				state["revealedTownIds"] = revealed_ids
			var order: int = 0
			for raw in pack.get("townsGeo", []):
				var town: Dictionary = raw
				var tid: int = int(float(town.get("id", 0)))
				var already: bool = false
				for rid in revealed_ids:
					if CoreUtil.num_equals(rid, tid):
						already = true
						break
				if not already:
					var distance: float = 1e18
					if not current.is_empty():
						distance = TravelEngine.haversine_km(
							float(current.get("lon", 0)),
							float(current.get("lat", 0)),
							float(town.get("lon", 0)),
							float(town.get("lat", 0))
						)
					fog.append({"town": town, "distance": distance, "order": order})
				order += 1
			fog.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
				var da: float = float(a["distance"])
				var db: float = float(b["distance"])
				if da == db:
					return int(a["order"]) < int(b["order"])
				return da < db
			)
			var count: int = int(float(effect.get("count", 0)))
			var revealed: int = 0
			for item in fog:
				if revealed >= count:
					break
				var town: Dictionary = item["town"]
				revealed_ids.append(int(float(town.get("id", 0))))
				revealed += 1
		"bypass_weather_trip":
			var buffs: Dictionary = state.get("activeTripBuffs", {})
			if not state.has("activeTripBuffs") or not (state["activeTripBuffs"] is Dictionary):
				buffs = {"bypassWeather": false, "cargoProtectionPct": 0}
				state["activeTripBuffs"] = buffs
			buffs["bypassWeather"] = true
		"protect_cargo_trip":
			var buffs2: Dictionary = state.get("activeTripBuffs", {})
			if not state.has("activeTripBuffs") or not (state["activeTripBuffs"] is Dictionary):
				buffs2 = {"bypassWeather": false, "cargoProtectionPct": 0}
				state["activeTripBuffs"] = buffs2
			buffs2["cargoProtectionPct"] = maxf(
				float(buffs2.get("cargoProtectionPct", 0)), float(effect.get("reductionPct", 0))
			)
		"preview_next_news":
			var triggered: Array = state.get("triggeredPhoneTemplateIds", [])
			var news_id: Variant = null
			for raw in pack.get("phoneFeed", []):
				var template: Dictionary = raw
				if str(template.get("channel", "")) != "news":
					continue
				if triggered.has(str(template.get("id", ""))):
					continue
				news_id = str(template.get("id", ""))
				break
			state["previewedNewsTemplateId"] = news_id
		"cool_heat":
			var route_heat: Dictionary = state.get("routeHeat", {})
			var prefix: String = "%s:" % str(int(float(state.get("currentTownId", 0))))
			var amount: float = float(effect.get("amount", 0))
			for key_raw in route_heat.keys():
				var key: String = str(key_raw)
				if key.begins_with(prefix):
					route_heat[key] = clampf(float(route_heat.get(key, 0.0)) - amount, 0.0, 1.0)
		_:
			return _fail("UNKNOWN_FAVOR")

	contact["favorCooldownDays"] = int(float(favor_skill.get("cooldownDays", 0)))
	return {
		"ok": true,
		"events": [{
			"type": "NPC_FAVOR_USED",
			"npcId": npc_id,
			"skillId": str(favor_skill.get("id", "")),
		}],
	}


static func repay_friend_loan(pack: Dictionary, state: Dictionary, npc_id: String, amount_raw: Variant) -> Dictionary:
	# pack is retained for signature parity with the TS contract.
	if pack.is_empty() and false:
		return _fail("UNKNOWN_FAVOR")
	if not CoreUtil.is_integer_number(amount_raw) or float(amount_raw) <= 0.0:
		return _fail("INVALID_AMOUNT")
	var contact_raw: Variant = get_contact(state, npc_id)
	if not (contact_raw is Dictionary):
		return _fail("NO_FRIEND_LOAN")
	var contact: Dictionary = contact_raw
	var balance: float = float(contact.get("friendLoanBalance", 0))
	if balance <= 0.0:
		return _fail("NO_FRIEND_LOAN")
	var cash: float = float(state.get("cash", 0))
	if cash <= 0.0:
		return _fail("INSUFFICIENT_CASH")
	var paid: float = minf(float(amount_raw), minf(balance, cash))
	state["cash"] = cash - paid
	contact["friendLoanBalance"] = balance - paid
	return {
		"ok": true,
		"events": [{
			"type": "FRIEND_LOAN_REPAID",
			"npcId": npc_id,
			"amount": paid,
			"remaining": float(contact["friendLoanBalance"]),
		}],
	}
