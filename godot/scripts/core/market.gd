class_name MarketEngine
extends RefCounted
## Dual-layer deterministic pricing, town stock, cargo and net worth rules.
## 1-to-1 port of src/engine/market.ts (camelCase state keys, no script hardcoding).


static func clamp(value: float, min_value: float, max_value: float) -> float:
	return maxf(min_value, minf(max_value, value))


static func get_commodity(pack: Dictionary, commodity_id: String) -> Variant:
	var list: Array = pack.get("commodities", [])
	for raw in list:
		var commodity: Dictionary = raw
		if str(commodity.get("id", "")) == commodity_id:
			return commodity
	return null


static func get_town_geo(pack: Dictionary, town_id: Variant) -> Variant:
	var list: Array = pack.get("townsGeo", [])
	for raw in list:
		var town: Dictionary = raw
		if CoreUtil.num_equals(town.get("id"), town_id):
			return town
	return null


static func get_town_lore(pack: Dictionary, town_id: Variant) -> Variant:
	var list: Array = pack.get("townsLore", [])
	for raw in list:
		var lore: Dictionary = raw
		if CoreUtil.num_equals(lore.get("townId"), town_id):
			return lore
	return null


static func get_vehicle(pack: Dictionary, vehicle_id: String) -> Variant:
	var list: Array = pack.get("vehicles", [])
	for raw in list:
		var vehicle: Dictionary = raw
		if str(vehicle.get("id", "")) == vehicle_id:
			return vehicle
	return null


static func is_commodity_on_shelf(commodity: Dictionary, year: Variant) -> bool:
	var lifecycle: Dictionary = commodity.get("lifecycle", {})
	return float(year) >= float(lifecycle.get("introYear", 0))


static func get_lifecycle_mult(lifecycle: Dictionary, year: Variant) -> float:
	var y: float = float(year)
	var intro_year: float = float(lifecycle.get("introYear", 0))
	if y < intro_year:
		return 0.0
	var peak_raw: Array = lifecycle.get("peakYears", [0, 0])
	var peak_start: float = float(peak_raw[0]) if peak_raw.size() > 0 else 0.0
	var peak_end: float = float(peak_raw[1]) if peak_raw.size() > 1 else peak_start
	if y < peak_start:
		var span: float = peak_start - intro_year
		var ratio: float = 1.0 if span <= 0.0 else (y - intro_year) / span
		return 0.9 + 0.22 * ratio
	if y <= peak_end:
		return 1.12
	var has_sunset: bool = lifecycle.has("sunsetYear") and lifecycle["sunsetYear"] != null
	if not has_sunset or y < float(lifecycle["sunsetYear"]):
		return 1.0
	var floor_mult: float = 0.35
	if lifecycle.has("floorMult") and CoreUtil.is_finite_num(lifecycle["floorMult"]):
		floor_mult = float(lifecycle["floorMult"])
	var decay: float = 0.15
	if lifecycle.has("sunsetAnnualDecay") and CoreUtil.is_finite_num(lifecycle["sunsetAnnualDecay"]):
		decay = float(lifecycle["sunsetAnnualDecay"])
	return maxf(floor_mult, 1.0 - (y - float(lifecycle["sunsetYear"]) + 1.0) * decay)


static func _hash_string(value: String) -> int:
	var h: int = 0x811C9DC5
	for i in range(value.length()):
		var code: int = value.unicode_at(i)
		h = (h ^ (code & 0xFFFFFFFF)) & 0xFFFFFFFF
		h = DeterministicRng.imul32(h, 0x01000193)
	return h & 0xFFFFFFFF


static func _mix_ints(values: Array) -> int:
	var h: int = 0x811C9DC5
	for raw in values:
		var value: int = int(raw) & 0xFFFFFFFF
		h = (h ^ value) & 0xFFFFFFFF
		h = DeterministicRng.imul32(h, 0x01000193)
		h = (h ^ ((h >> 15) & 0xFFFFFFFF)) & 0xFFFFFFFF
	return h & 0xFFFFFFFF


## Deterministic town micro price jitter mapped to [0.95, 1.05].
static func compute_town_jitter(town_id: Variant, commodity_id: String, year: Variant, month: Variant) -> float:
	var h: int = _mix_ints([
		int(float(town_id)),
		_hash_string(commodity_id),
		int(float(year)),
		int(float(month)),
	])
	return 0.95 + (float(h % 1001) / 1000.0) * 0.1


## Dual-layer pricing core (mathematically guarantees sellPrice < buyPrice).
static func compute_commodity_economics(
	pack: Dictionary,
	state: Dictionary,
	town: Dictionary,
	lore: Dictionary,
	commodity: Dictionary
) -> Dictionary:
	var economy: Dictionary = pack.get("economy", {})
	var calendar: Dictionary = state.get("calendar", {})
	var year: float = float(calendar.get("year", 0))
	var season: String = str(calendar.get("season", "winter"))
	var town_belt: String = str(town.get("belt", ""))
	var commodity_id: String = str(commodity.get("id", ""))
	var base_price: float = float(commodity.get("basePrice", 0))

	var belt_mult: float = 1.0
	var production_belts: Array = commodity.get("productionBelts", [])
	var demand_belts: Array = commodity.get("demandBelts", [])
	if production_belts.has(town_belt):
		belt_mult = float(economy.get("productionBeltMult", 1.0))
	elif demand_belts.has(town_belt):
		belt_mult = float(economy.get("demandBeltMult", 1.0))

	var specialty_id: String = str(lore.get("specialtyCommodityId", ""))
	var spec_mult: float = float(economy.get("specialtyPriceMult", 1.0)) if specialty_id == commodity_id else 1.0
	var seasonal_bias: Dictionary = {}
	var bias_raw: Variant = commodity.get("seasonalBias", {})
	if bias_raw is Dictionary:
		seasonal_bias = bias_raw
	var season_mult: float = 1.0 + float(seasonal_bias.get(season, 0.0))
	var weather: Dictionary = WeatherEngine.get_town_weather(pack, state, str(lore.get("climateZone", "jiangnan")))
	var surge_ids: Array = weather.get("surgeCommodityIds", [])
	var weather_mult: float = float(weather.get("surgePriceMult", 1.0)) if surge_ids.has(commodity_id) else 1.0

	var shock_mult: float = 1.0
	var shocks: Array = state.get("activeShocks", [])
	for raw in shocks:
		var shock: Dictionary = raw
		if str(shock.get("commodityId", "")) != commodity_id:
			continue
		var shock_belt: String = str(shock.get("belt", ""))
		if shock_belt != "" and shock_belt != town_belt:
			continue
		shock_mult *= float(shock.get("priceMult", 1.0))

	var town_jitter: float = compute_town_jitter(town.get("id", 0), commodity_id, year, calendar.get("month", 1))
	var era_mult: float = get_lifecycle_mult(commodity.get("lifecycle", {}), year)

	var raw_buy: float = base_price * belt_mult * spec_mult * season_mult * weather_mult * shock_mult * town_jitter * era_mult
	var min_ratio: float = float(economy.get("minPriceRatio", 0.5))
	var max_ratio: float = float(economy.get("maxPriceRatio", 2.2))
	var buy_price: int = maxi(
		2,
		CoreUtil.js_round(clamp(raw_buy, base_price * min_ratio, base_price * max_ratio))
	)

	var heat_key: String = "%s:%s" % [str(int(float(town.get("id", 0)))), commodity_id]
	var route_heat: Dictionary = state.get("routeHeat", {})
	var heat: float = float(route_heat.get(heat_key, 0.0))
	var involution_rate: float = float(commodity.get("involutionRate", 0.0))
	var max_penalty: float = float(economy.get("maxInvolutionPenalty", 0.0))
	var involution_mult: float = maxf(0.2, 1.0 - heat * involution_rate * max_penalty)
	var raw_sell: float = float(buy_price) * float(economy.get("sellSpreadRatio", 0.9)) * involution_mult
	var sell_price: int = maxi(1, mini(buy_price - 1, CoreUtil.js_round(raw_sell)))

	var display_name: String = str(commodity.get("nameZh", ""))
	if specialty_id == commodity_id:
		display_name = str(lore.get("localSpecialtyNameZh", display_name))

	var tags: Array = []
	if float(seasonal_bias.get(season, 0.0)) >= 0.1:
		tags.append("seasonal_hot")
	if float(seasonal_bias.get(season, 0.0)) <= -0.1:
		tags.append("seasonal_low")
	if weather_mult > 1.0:
		tags.append("weather_surge")
	if str(commodity.get("trait", "")) == "perishable" and season == str(economy.get("hotSeasonId", "")):
		tags.append("high_spoilage")
	var lifecycle: Dictionary = commodity.get("lifecycle", {})
	if lifecycle.has("sunsetYear") and lifecycle["sunsetYear"] != null and year >= float(lifecycle["sunsetYear"]):
		tags.append("sunset")
	if specialty_id == commodity_id:
		tags.append("local_specialty")

	return {
		"buyPrice": buy_price,
		"sellPrice": sell_price,
		"weatherMult": weather_mult,
		"eraMult": era_mult,
		"displayNameZh": display_name,
		"tags": tags,
	}


static func ensure_town_stock(
	pack: Dictionary,
	state: Dictionary,
	town: Dictionary,
	lore: Dictionary,
	commodity: Dictionary,
	era_mult: float
) -> int:
	var town_stocks: Dictionary = state.get("townStocks", {})
	if not state.has("townStocks") or not (state["townStocks"] is Dictionary):
		town_stocks = {}
		state["townStocks"] = town_stocks
	var town_key: String = str(int(float(town.get("id", 0))))
	if not town_stocks.has(town_key) or not (town_stocks[town_key] is Dictionary):
		town_stocks[town_key] = {}
	var stocks: Dictionary = town_stocks[town_key]
	var commodity_id: String = str(commodity.get("id", ""))
	if stocks.has(commodity_id) and CoreUtil.is_finite_num(stocks[commodity_id]):
		return int(float(stocks[commodity_id]))
	var specialty_bonus: float = 1.5 if str(lore.get("specialtyCommodityId", "")) == commodity_id else 1.0
	var economy: Dictionary = pack.get("economy", {})
	var stock_map: Dictionary = economy.get("baseStockByTier", {})
	var tier_key: String = str(int(float(town.get("tier", 3))))
	var base: float = float(stock_map.get(tier_key, 10))
	var stock: int = maxi(1, CoreUtil.js_round(base * specialty_bonus * maxf(0.0, era_mult)))
	stocks[commodity_id] = stock
	return stock


static func build_commodity_quote(
	pack: Dictionary,
	state: Dictionary,
	town: Dictionary,
	lore: Dictionary,
	commodity: Dictionary
) -> Dictionary:
	var economics: Dictionary = compute_commodity_economics(pack, state, town, lore, commodity)
	var stock: int = ensure_town_stock(pack, state, town, lore, commodity, float(economics["eraMult"]))
	return {
		"commodityId": str(commodity.get("id", "")),
		"displayNameZh": str(economics["displayNameZh"]),
		"buyPrice": int(economics["buyPrice"]),
		"sellPrice": int(economics["sellPrice"]),
		"stock": stock,
		"weightKg": commodity.get("weightKg", 0),
		"trait": str(commodity.get("trait", "")),
		"tags": economics["tags"],
	}


static func get_town_quotes(pack: Dictionary, state: Dictionary, town_id: Variant) -> Array:
	var town_raw: Variant = get_town_geo(pack, town_id)
	var lore_raw: Variant = get_town_lore(pack, town_id)
	if not (town_raw is Dictionary) or not (lore_raw is Dictionary):
		return []
	var town: Dictionary = town_raw
	var lore: Dictionary = lore_raw
	var year: Variant = (state.get("calendar", {}) as Dictionary).get("year", 0)
	var quotes: Array = []
	for raw in pack.get("commodities", []):
		var commodity: Dictionary = raw
		if not is_commodity_on_shelf(commodity, year):
			continue
		quotes.append(build_commodity_quote(pack, state, town, lore, commodity))
	return quotes


static func compute_net_worth(pack: Dictionary, state: Dictionary) -> float:
	var town_raw: Variant = get_town_geo(pack, state.get("currentTownId", 0))
	var lore_raw: Variant = get_town_lore(pack, state.get("currentTownId", 0))
	var has_market: bool = town_raw is Dictionary and lore_raw is Dictionary
	var cargo_value: float = 0.0
	for raw in state.get("cargo", []):
		var lot: Dictionary = raw
		var commodity_raw: Variant = get_commodity(pack, str(lot.get("commodityId", "")))
		if not (commodity_raw is Dictionary):
			continue
		var commodity: Dictionary = commodity_raw
		if has_market:
			var town: Dictionary = town_raw
			var lore: Dictionary = lore_raw
			var economics: Dictionary = compute_commodity_economics(pack, state, town, lore, commodity)
			var unit_price: float = float(economics["sellPrice"])
			if str(commodity.get("trait", "")) == "perishable":
				unit_price = float(maxi(1, CoreUtil.js_round(
					unit_price * (0.35 + 0.65 * (float(lot.get("freshness", 100)) / 100.0))
				)))
			var capped: float = maxf(1.0, minf(unit_price, float(int(economics["buyPrice"]) - 1)))
			cargo_value += capped * float(lot.get("qty", 0))
		else:
			cargo_value += float(commodity.get("basePrice", 0)) * float(lot.get("qty", 0))

	var life: Dictionary = state.get("life", {})
	var housing_equity: float = 0.0
	var options: Array = (pack.get("lifeTracks", {}) as Dictionary).get("housingOptions", [])
	for raw in life.get("ownedHousing", []):
		var housing: Dictionary = raw
		var option: Dictionary = {}
		for option_raw in options:
			var candidate: Dictionary = option_raw
			if str(candidate.get("id", "")) == str(housing.get("optionId", "")):
				option = candidate
				break
		var market_value: float = float(housing.get("purchasePrice", 0))
		if not option.is_empty():
			market_value = float(LifeEngine.compute_housing_price(option, (state.get("calendar", {}) as Dictionary).get("year", 0)))
		housing_equity += market_value - float(housing.get("remainingPrincipal", 0))

	var car_value: float = 0.0
	var cars: Array = (pack.get("lifeTracks", {}) as Dictionary).get("personalCars", [])
	for car_id_raw in life.get("ownedCarIds", []):
		var car_id: String = str(car_id_raw)
		for car_raw in cars:
			var car: Dictionary = car_raw
			if str(car.get("id", "")) == car_id:
				car_value += float(car.get("price", 0))
				break

	var friend_loans: float = 0.0
	var contacts: Dictionary = state.get("npcContacts", {})
	for key in contacts.keys():
		var contact: Dictionary = contacts[key]
		friend_loans += float(contact.get("friendLoanBalance", 0))

	return CoreUtil.js_round2(
		float(state.get("cash", 0)) + cargo_value + housing_equity + car_value - friend_loans
	)


static func get_cargo_weight_kg(pack: Dictionary, state: Dictionary) -> float:
	var weight: float = 0.0
	for raw in state.get("cargo", []):
		var lot: Dictionary = raw
		var commodity_raw: Variant = get_commodity(pack, str(lot.get("commodityId", "")))
		if commodity_raw is Dictionary:
			var commodity: Dictionary = commodity_raw
			weight += float(commodity.get("weightKg", 0)) * float(lot.get("qty", 0))
	return weight


static func _fail(code: String) -> Dictionary:
	return {"ok": false, "error": code, "events": []}


static func buy_cargo(pack: Dictionary, state: Dictionary, commodity_id: String, qty_raw: Variant) -> Dictionary:
	if CoreUtil.is_true_exact(state.get("completed", false)):
		return _fail("GAME_COMPLETED")
	if state.get("pendingEvent") != null:
		return _fail("PENDING_EVENT")
	if not CoreUtil.is_integer_number(qty_raw) or float(qty_raw) <= 0.0:
		return _fail("INVALID_QTY")
	var qty: int = int(float(qty_raw))

	var town_raw: Variant = get_town_geo(pack, state.get("currentTownId", 0))
	var lore_raw: Variant = get_town_lore(pack, state.get("currentTownId", 0))
	var commodity_raw: Variant = get_commodity(pack, commodity_id)
	if not (town_raw is Dictionary) or not (lore_raw is Dictionary) or not (commodity_raw is Dictionary):
		return _fail("UNKNOWN_COMMODITY")
	var town: Dictionary = town_raw
	var lore: Dictionary = lore_raw
	var commodity: Dictionary = commodity_raw
	var year: Variant = (state.get("calendar", {}) as Dictionary).get("year", 0)
	if not is_commodity_on_shelf(commodity, year):
		return _fail("NOT_AVAILABLE")

	var vehicle_raw: Variant = get_vehicle(pack, str(state.get("vehicleId", "")))
	if not (vehicle_raw is Dictionary):
		return _fail("UNKNOWN_VEHICLE")
	var vehicle: Dictionary = vehicle_raw
	if float(commodity.get("tier", 1)) > float(vehicle.get("maxCommodityTier", 1)):
		return _fail("TIER_LOCKED")

	var quote: Dictionary = build_commodity_quote(pack, state, town, lore, commodity)
	if int(quote["stock"]) < qty:
		return _fail("OUT_OF_STOCK")
	var total: int = int(quote["buyPrice"]) * qty
	if float(state.get("cash", 0)) < float(total):
		return _fail("INSUFFICIENT_CASH")
	var added_weight: float = float(commodity.get("weightKg", 0)) * float(qty)
	if get_cargo_weight_kg(pack, state) + added_weight > float(vehicle.get("capacityKg", 0)):
		return _fail("OVER_CAPACITY")

	state["cash"] = float(state.get("cash", 0)) - float(total)
	var town_key: String = str(int(float(town.get("id", 0))))
	var town_stocks: Dictionary = state.get("townStocks", {})
	if not town_stocks.has(town_key) or not (town_stocks[town_key] is Dictionary):
		town_stocks[town_key] = {}
	state["townStocks"] = town_stocks
	(town_stocks[town_key] as Dictionary)[commodity_id] = int(quote["stock"]) - qty

	var cargo: Array = state.get("cargo", [])
	if not state.has("cargo") or not (state["cargo"] is Array):
		cargo = []
		state["cargo"] = cargo
	var existing: Dictionary = {}
	for raw in cargo:
		var lot: Dictionary = raw
		if str(lot.get("commodityId", "")) == commodity_id:
			existing = lot
			break
	if not existing.is_empty():
		var total_qty: int = int(existing.get("qty", 0)) + qty
		var avg_unit_cost: float = float(existing.get("avgUnitCost", 0))
		var freshness: float = float(existing.get("freshness", 100))
		existing["avgUnitCost"] = CoreUtil.js_round(
			((avg_unit_cost * float(existing.get("qty", 0)) + float(quote["buyPrice"]) * float(qty)) / float(total_qty)) * 100.0
		) / 100.0
		existing["freshness"] = CoreUtil.js_round(
			(freshness * float(existing.get("qty", 0)) + 100.0 * float(qty)) / float(total_qty)
		)
		existing["qty"] = total_qty
	else:
		cargo.append({
			"commodityId": commodity_id,
			"qty": qty,
			"avgUnitCost": int(quote["buyPrice"]),
			"freshness": 100,
		})

	return {
		"ok": true,
		"events": [{
			"type": "TRADE_EXECUTED",
			"side": "buy",
			"townId": int(float(town.get("id", 0))),
			"commodityId": commodity_id,
			"qty": qty,
			"unitPrice": int(quote["buyPrice"]),
			"total": total,
		}],
	}


static func sell_cargo(pack: Dictionary, state: Dictionary, commodity_id: String, qty_raw: Variant) -> Dictionary:
	if CoreUtil.is_true_exact(state.get("completed", false)):
		return _fail("GAME_COMPLETED")
	if state.get("pendingEvent") != null:
		return _fail("PENDING_EVENT")
	if not CoreUtil.is_integer_number(qty_raw) or float(qty_raw) <= 0.0:
		return _fail("INVALID_QTY")
	var qty: int = int(float(qty_raw))

	var town_raw: Variant = get_town_geo(pack, state.get("currentTownId", 0))
	var lore_raw: Variant = get_town_lore(pack, state.get("currentTownId", 0))
	var commodity_raw: Variant = get_commodity(pack, commodity_id)
	if not (town_raw is Dictionary) or not (lore_raw is Dictionary) or not (commodity_raw is Dictionary):
		return _fail("UNKNOWN_COMMODITY")
	var town: Dictionary = town_raw
	var lore: Dictionary = lore_raw
	var commodity: Dictionary = commodity_raw

	var cargo: Array = state.get("cargo", [])
	var lot: Dictionary = {}
	for raw in cargo:
		var item: Dictionary = raw
		if str(item.get("commodityId", "")) == commodity_id:
			lot = item
			break
	if lot.is_empty():
		return _fail("NO_CARGO")
	if int(float(lot.get("qty", 0))) < qty:
		return _fail("INSUFFICIENT_CARGO")

	var economics: Dictionary = compute_commodity_economics(pack, state, town, lore, commodity)
	var effective_unit_price: int = int(economics["sellPrice"])
	if str(commodity.get("trait", "")) == "perishable":
		effective_unit_price = maxi(
			1,
			CoreUtil.js_round(float(economics["sellPrice"]) * (0.35 + 0.65 * (float(lot.get("freshness", 100)) / 100.0)))
		)
	effective_unit_price = maxi(1, mini(effective_unit_price, int(economics["buyPrice"]) - 1))

	var total: int = effective_unit_price * qty
	var profit: float = CoreUtil.js_round2((float(effective_unit_price) - float(lot.get("avgUnitCost", 0))) * float(qty))

	var remaining_qty: int = int(float(lot.get("qty", 0))) - qty
	if remaining_qty <= 0:
		var filtered: Array = []
		for raw in cargo:
			var item: Dictionary = raw
			if not is_same(item, lot):
				filtered.append(item)
		state["cargo"] = filtered
	else:
		lot["qty"] = remaining_qty

	state["cash"] = float(state.get("cash", 0)) + float(total)
	var stats: Dictionary = state.get("stats", {})
	if not state.has("stats") or not (state["stats"] is Dictionary):
		stats = {}
		state["stats"] = stats
	stats["totalRevenue"] = CoreUtil.js_round2(float(stats.get("totalRevenue", 0)) + float(total))
	stats["totalProfit"] = CoreUtil.js_round2(float(stats.get("totalProfit", 0)) + profit)
	if profit > float(stats.get("bestTradeProfit", 0)):
		stats["bestTradeProfit"] = profit
		stats["bestTradeLabelZh"] = "%s ×%d" % [str(economics["displayNameZh"]), qty]

	var heat_key: String = "%s:%s" % [str(int(float(town.get("id", 0)))), commodity_id]
	var economy: Dictionary = pack.get("economy", {})
	var stock_map: Dictionary = economy.get("baseStockByTier", {})
	var tier_key: String = str(int(float(town.get("tier", 3))))
	var base_stock: float = float(stock_map.get(tier_key, 10))
	var heat_gain: float = minf(0.4, (float(qty) / maxf(4.0, base_stock)) * 0.25)
	var route_heat: Dictionary = state.get("routeHeat", {})
	if not state.has("routeHeat") or not (state["routeHeat"] is Dictionary):
		route_heat = {}
		state["routeHeat"] = route_heat
	route_heat[heat_key] = clamp(float(route_heat.get(heat_key, 0.0)) + heat_gain, 0.0, 1.0)

	return {
		"ok": true,
		"events": [{
			"type": "TRADE_EXECUTED",
			"side": "sell",
			"townId": int(float(town.get("id", 0))),
			"commodityId": commodity_id,
			"qty": qty,
			"unitPrice": effective_unit_price,
			"total": total,
			"profit": profit,
		}],
	}
