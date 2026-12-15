class_name LifeEngine
extends RefCounted
## Optional life tracks (housing / personal car / romance / family) rules.
## 1-to-1 port of src/engine/life.ts (100% optional, zero forced activation).


static func compute_housing_price(option: Dictionary, year: Variant) -> int:
	var index_map: Dictionary = option.get("priceIndexByYear", {})
	var years: Array = []
	for key in index_map.keys():
		var key_str: String = str(key)
		if key_str.is_valid_int():
			years.append(int(key_str))
		elif key_str.is_valid_float():
			var f: float = float(key_str)
			if is_finite(f):
				years.append(int(f))
	years.sort()
	var base_price: float = float(option.get("basePrice2000", 0))
	if years.is_empty():
		return maxi(1, CoreUtil.js_round(base_price))
	var first: int = int(years[0])
	var last: int = int(years[years.size() - 1])
	var y: float = float(year)
	var mult: float = 0.0
	if y <= float(first):
		mult = float(index_map.get(str(first), 0.0))
	elif y >= float(last):
		mult = float(index_map.get(str(last), 0.0))
	else:
		var lower: int = first
		var upper: int = last
		for i in range(years.size() - 1):
			var a: int = int(years[i])
			var b: int = int(years[i + 1])
			if float(a) <= y and y <= float(b):
				lower = a
				upper = b
				break
		var low_mult: float = float(index_map.get(str(lower), 0.0))
		var high_mult: float = float(index_map.get(str(upper), 0.0))
		var ratio: float = 0.0 if upper == lower else (y - float(lower)) / float(upper - lower)
		mult = low_mult + (high_mult - low_mult) * ratio
	return maxi(1, CoreUtil.js_round(base_price * mult))


static func compute_monthly_mortgage(principal: float, annual_rate: float, months: int) -> int:
	if months <= 0:
		return maxi(0, int(ceil(maxf(0.0, principal))))
	var r: float = annual_rate / 12.0
	if r == 0.0:
		return maxi(0, int(ceil(maxf(0.0, principal) / float(months))))
	var power: float = pow(1.0 + r, float(months))
	return maxi(0, int(ceil((principal * (r * power)) / (power - 1.0))))


static func _activate_track(state: Dictionary, track: String) -> void:
	var life: Dictionary = state.get("life", {})
	if not life.has("activeTracks") or not (life["activeTracks"] is Array):
		life["activeTracks"] = []
	var tracks: Array = life["activeTracks"]
	if not tracks.has(track):
		tracks.append(track)


static func _fail(code: String) -> Dictionary:
	return {"ok": false, "error": code, "events": []}


static func buy_housing(
	pack: Dictionary,
	state: Dictionary,
	option_id: String,
	town_id: Variant,
	use_mortgage: bool
) -> Dictionary:
	if CoreUtil.is_true_exact(state.get("completed", false)):
		return _fail("GAME_COMPLETED")
	var life_tracks: Dictionary = pack.get("lifeTracks", {})
	var option: Dictionary = {}
	for raw in life_tracks.get("housingOptions", []):
		var item: Dictionary = raw
		if str(item.get("id", "")) == option_id:
			option = item
			break
	var town_raw: Variant = MarketEngine.get_town_geo(pack, town_id)
	if option.is_empty() or not (town_raw is Dictionary):
		return _fail("UNKNOWN_HOUSING")
	var town: Dictionary = town_raw

	var scope: String = str(option.get("scope", ""))
	if scope == "hometown" and not CoreUtil.num_equals(town.get("id"), state.get("homeTownId")):
		return _fail("SCOPE_MISMATCH")
	if scope == "tier2" and int(float(town.get("tier", 0))) != 2:
		return _fail("SCOPE_MISMATCH")
	if scope == "tier1" and int(float(town.get("tier", 0))) != 1:
		return _fail("SCOPE_MISMATCH")

	var life: Dictionary = state.get("life", {})
	if not life.has("ownedHousing") or not (life["ownedHousing"] is Array):
		life["ownedHousing"] = []
	var owned: Array = life["ownedHousing"]
	for raw in owned:
		var housing: Dictionary = raw
		if str(housing.get("optionId", "")) == option_id and CoreUtil.num_equals(housing.get("townId"), town_id):
			return _fail("ALREADY_OWNED")

	var calendar: Dictionary = state.get("calendar", {})
	var year: Variant = calendar.get("year", 0)
	var price: int = compute_housing_price(option, year)
	var cash: float = float(state.get("cash", 0))
	if not use_mortgage:
		if cash < float(price):
			return _fail("INSUFFICIENT_CASH")
		state["cash"] = cash - float(price)
		owned.append({
			"optionId": option_id,
			"townId": int(float(town.get("id", town_id))),
			"purchasedYear": int(float(year)),
			"purchasePrice": price,
			"remainingPrincipal": 0,
			"monthlyPayment": 0,
			"remainingMonths": 0,
		})
	else:
		var down: int = CoreUtil.js_round(float(price) * float(option.get("downPaymentRatio", 0)))
		if cash < float(down):
			return _fail("INSUFFICIENT_CASH")
		state["cash"] = cash - float(down)
		var principal: int = maxi(0, price - down)
		var months: int = maxi(0, int(float(option.get("mortgageMonths", 0))))
		owned.append({
			"optionId": option_id,
			"townId": int(float(town.get("id", town_id))),
			"purchasedYear": int(float(year)),
			"purchasePrice": price,
			"remainingPrincipal": principal,
			"monthlyPayment": compute_monthly_mortgage(
				float(principal), float(option.get("mortgageAnnualRate", 0)), months
			),
			"remainingMonths": months,
		})

	_activate_track(state, "housing")
	return {
		"ok": true,
		"events": [{
			"type": "LIFE_UPDATED",
			"track": "housing",
			"detailZh": "在%s安下了%s" % [str(town.get("nameZh", "")), str(option.get("nameZh", ""))],
		}],
	}


static func buy_personal_car(pack: Dictionary, state: Dictionary, car_id: String) -> Dictionary:
	if CoreUtil.is_true_exact(state.get("completed", false)):
		return _fail("GAME_COMPLETED")
	var life_tracks: Dictionary = pack.get("lifeTracks", {})
	var car: Dictionary = {}
	for raw in life_tracks.get("personalCars", []):
		var item: Dictionary = raw
		if str(item.get("id", "")) == car_id:
			car = item
			break
	if car.is_empty():
		return _fail("UNKNOWN_CAR")
	var calendar: Dictionary = state.get("calendar", {})
	if float(calendar.get("year", 0)) < float(car.get("unlockYear", 0)):
		return _fail("CAR_LOCKED")
	var life: Dictionary = state.get("life", {})
	if not life.has("ownedCarIds") or not (life["ownedCarIds"] is Array):
		life["ownedCarIds"] = []
	var owned_cars: Array = life["ownedCarIds"]
	if owned_cars.has(car_id):
		return _fail("ALREADY_OWNED")
	var price: float = float(car.get("price", 0))
	if float(state.get("cash", 0)) < price:
		return _fail("INSUFFICIENT_CASH")
	state["cash"] = float(state.get("cash", 0)) - price
	owned_cars.append(car_id)
	_activate_track(state, "car")
	return {
		"ok": true,
		"events": [{
			"type": "LIFE_UPDATED",
			"track": "car",
			"detailZh": "开上了%s" % str(car.get("nameZh", "")),
		}],
	}


static func opt_out_romance(pack: Dictionary, state: Dictionary) -> Dictionary:
	var life: Dictionary = state.get("life", {})
	life["romanceOptedOut"] = true
	life["partnerStatus"] = "declined"
	var flags: Dictionary = state.get("storyFlags", {})
	if not state.has("storyFlags") or not (state["storyFlags"] is Dictionary):
		flags = {}
		state["storyFlags"] = flags
	var declined_flag: String = str((pack.get("lifeTracks", {}) as Dictionary).get("romanceDeclinedFlag", ""))
	flags[declined_flag] = true
	return {
		"ok": true,
		"events": [{
			"type": "LIFE_UPDATED",
			"track": "partner",
			"detailZh": "婉拒了感情线，此后专心跑生意",
		}],
	}


static func advance_family_milestone(pack: Dictionary, state: Dictionary, action: String) -> Dictionary:
	if CoreUtil.is_true_exact(state.get("completed", false)):
		return _fail("GAME_COMPLETED")
	var life: Dictionary = state.get("life", {})
	var calendar: Dictionary = state.get("calendar", {})
	if action == "marry":
		if CoreUtil.is_true_exact(life.get("romanceOptedOut", false)):
			return _fail("ROMANCE_OPTED_OUT")
		if str(life.get("partnerStatus", "none")) == "married":
			return _fail("ALREADY_MARRIED")
		life["partnerStatus"] = "married"
		_activate_track(state, "partner")
		if not life.has("familyLog") or not (life["familyLog"] is Array):
			life["familyLog"] = []
		(life["familyLog"] as Array).append({
			"year": int(float(calendar.get("year", 0))),
			"month": int(float(calendar.get("month", 1))),
			"textZh": "与伴侣成家",
		})
		return {
			"ok": true,
			"events": [{"type": "LIFE_UPDATED", "track": "partner", "detailZh": "与伴侣成家"}],
		}

	if str(life.get("partnerStatus", "none")) != "married":
		return _fail("NOT_MARRIED")
	life["childCount"] = int(float(life.get("childCount", 0))) + 1
	_activate_track(state, "child")
	if not life.has("familyLog") or not (life["familyLog"] is Array):
		life["familyLog"] = []
	var child_count: int = int(float(life.get("childCount", 0)))
	(life["familyLog"] as Array).append({
		"year": int(float(calendar.get("year", 0))),
		"month": int(float(calendar.get("month", 1))),
		"textZh": "家中添了第%d个孩子" % child_count,
	})
	return {
		"ok": true,
		"events": [{
			"type": "LIFE_UPDATED",
			"track": "child",
			"detailZh": "家中添了第%d个孩子" % child_count,
		}],
	}
