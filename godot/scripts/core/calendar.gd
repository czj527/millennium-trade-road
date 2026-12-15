class_name CalendarEngine
extends RefCounted
## Compressed calendar (months/days, seasons, monthly settlement, act summaries, ending).
## 1-to-1 port of src/engine/calendar.ts (ending closes once with no extra rollover).


## Fixed calendar-to-season mapping: 3-5 spring, 6-8 summer, 9-11 autumn, 12-2 winter.
static func get_season_for_month(month: int) -> String:
	if month >= 3 and month <= 5:
		return "spring"
	if month >= 6 and month <= 8:
		return "summer"
	if month >= 9 and month <= 11:
		return "autumn"
	return "winter"


## Match an act by year; beyond all acts falls back to the last act.
static func find_act_for_year(timeline: Dictionary, year: Variant) -> Dictionary:
	var acts: Array = timeline.get("acts", [])
	if acts.is_empty():
		push_error("findActForYear: 剧本缺少 acts")
		return {}
	var fallback: Dictionary = acts[0]
	var y: float = float(year)
	for raw in acts:
		var act: Dictionary = raw
		var start_year: float = float(act.get("startYear", 0))
		var end_year: float = float(act.get("endYear", 0))
		if start_year <= y and y <= end_year:
			return act
		if start_year <= y:
			fallback = act
	return fallback


## Whether calendar has passed the given act's end year/month/day.
static func is_past_act_end(calendar: Dictionary, act: Dictionary, days_per_month: int, end_month: int = 12) -> bool:
	var year: float = float(calendar.get("year", 0))
	var month: float = float(calendar.get("month", 1))
	var day: float = float(calendar.get("day", 1))
	var end_year: float = float(act.get("endYear", 0))
	if year > end_year:
		return true
	if year < end_year:
		return false
	if month > float(end_month):
		return true
	if month < float(end_month):
		return false
	return day > float(days_per_month)


## Whether calendar has reached or passed the scenario end day.
static func _is_at_timeline_end(calendar: Dictionary, timeline: Dictionary) -> bool:
	var year: float = float(calendar.get("year", 0))
	var month: float = float(calendar.get("month", 1))
	var day: float = float(calendar.get("day", 1))
	var end_year: float = float(timeline.get("endYear", 0))
	var end_month: float = float(timeline.get("endMonth", 12))
	if year > end_year:
		return true
	if year < end_year:
		return false
	if month > end_month:
		return true
	if month < end_month:
		return false
	return day >= float(timeline.get("daysPerMonth", 30))


static func _sync_npc_introductions(pack: Dictionary, state: Dictionary) -> void:
	var year: float = float((state.get("calendar", {}) as Dictionary).get("year", 0))
	var contacts: Dictionary = state.get("npcContacts", {})
	for raw in pack.get("npcs", []):
		var npc: Dictionary = raw
		var npc_id: String = str(npc.get("id", ""))
		if contacts.has(npc_id) and contacts[npc_id] is Dictionary and float(npc.get("introYear", 0)) <= year:
			(contacts[npc_id] as Dictionary)["met"] = true


static func _finalize_timeline(pack: Dictionary, state: Dictionary, events: Array) -> void:
	var timeline: Dictionary = pack.get("eraTimeline", {})
	var calendar: Dictionary = state.get("calendar", {})
	var acts: Array = timeline.get("acts", [])
	var final_act: Dictionary = acts[acts.size() - 1] if not acts.is_empty() else {}
	calendar["year"] = int(float(timeline.get("endYear", 0)))
	calendar["month"] = int(float(timeline.get("endMonth", 12)))
	calendar["day"] = int(float(timeline.get("daysPerMonth", 30)))
	calendar["season"] = get_season_for_month(int(float(calendar["month"])))
	if not final_act.is_empty():
		calendar["currentActId"] = str(final_act.get("id", ""))
		calendar["phoneDevice"] = str(final_act.get("phoneDevice", ""))
	else:
		var act: Dictionary = find_act_for_year(timeline, calendar["year"])
		calendar["currentActId"] = str(act.get("id", ""))
		calendar["phoneDevice"] = str(act.get("phoneDevice", ""))
	_sync_npc_introductions(pack, state)

	var summaries: Array = state.get("actSummaries", [])
	if not state.has("actSummaries") or not (state["actSummaries"] is Array):
		summaries = []
		state["actSummaries"] = summaries
	if not final_act.is_empty():
		var has_summary: bool = false
		for raw in summaries:
			var summary: Dictionary = raw
			if str(summary.get("actId", "")) == str(final_act.get("id", "")):
				has_summary = true
				break
		if not has_summary:
			var summary: Dictionary = ChronicleEngine.build_act_summary(pack, state, final_act)
			summaries.append(summary)
			state["actStartCash"] = state.get("cash", 0)
			events.append({"type": "ACT_COMPLETED", "summary": summary})

	state["completed"] = true
	events.append({"type": "GAME_COMPLETED", "finalNetWorth": MarketEngine.compute_net_worth(pack, state)})


static func _tick_day_counters(state: Dictionary) -> void:
	var shocks: Array = state.get("activeShocks", [])
	var kept_shocks: Array = []
	for raw in shocks:
		var shock: Dictionary = raw
		var remaining: int = int(float(shock.get("remainingDays", 0))) - 1
		if remaining > 0:
			var copy: Dictionary = shock.duplicate(true)
			copy["remainingDays"] = remaining
			kept_shocks.append(copy)
	state["activeShocks"] = kept_shocks
	var contacts: Dictionary = state.get("npcContacts", {})
	for key in contacts.keys():
		if contacts[key] is Dictionary:
			var contact: Dictionary = contacts[key]
			contact["favorCooldownDays"] = maxi(0, int(float(contact.get("favorCooldownDays", 0))) - 1)


static func _pay_from_cash(state: Dictionary, amount: float) -> float:
	if not is_finite(amount) or amount <= 0.0:
		return 0.0
	var cash: float = float(state.get("cash", 0))
	var paid: float = maxf(0.0, minf(amount, cash))
	state["cash"] = maxf(0.0, cash - paid)
	return paid


static func _settle_month(pack: Dictionary, state: Dictionary) -> Array:
	var events: Array = []
	var economy: Dictionary = pack.get("economy", {})

	# 1. Natural decay of route heat.
	var decay: float = float(economy.get("heatDecayPerMonth", 0))
	var route_heat: Dictionary = state.get("routeHeat", {})
	var next_heat: Dictionary = {}
	for key in route_heat.keys():
		var cooled: float = float(route_heat[key]) - decay
		if cooled > 0.0:
			next_heat[key] = cooled
	state["routeHeat"] = next_heat

	# 2. Clear stock cache; replenishes lazily on next visit.
	state["townStocks"] = {}

	# 3. Monthly fixed costs.
	var vehicle_raw: Variant = MarketEngine.get_vehicle(pack, str(state.get("vehicleId", "")))
	var upkeep_paid: float = 0.0
	if vehicle_raw is Dictionary:
		upkeep_paid = _pay_from_cash(state, float((vehicle_raw as Dictionary).get("monthlyUpkeep", 0)))

	var mortgage_paid: float = 0.0
	var life: Dictionary = state.get("life", {})
	var owned_housing: Array = life.get("ownedHousing", [])
	var options: Array = (pack.get("lifeTracks", {}) as Dictionary).get("housingOptions", [])
	for raw in owned_housing:
		var housing: Dictionary = raw
		var remaining_months: int = int(float(housing.get("remainingMonths", 0)))
		var remaining_principal: float = float(housing.get("remainingPrincipal", 0))
		if remaining_months <= 0 or remaining_principal <= 0.0:
			continue
		var option: Dictionary = {}
		for option_raw in options:
			var candidate: Dictionary = option_raw
			if str(candidate.get("id", "")) == str(housing.get("optionId", "")):
				option = candidate
				break
		var annual_rate: float = float(option.get("mortgageAnnualRate", 0))
		var monthly_rate: float = maxf(0.0, annual_rate / 12.0)
		var interest_due: float = float(CoreUtil.js_round(remaining_principal * monthly_rate))
		var payoff_due: float = remaining_principal + interest_due
		var total_due: float = payoff_due if remaining_months == 1 else minf(float(housing.get("monthlyPayment", 0)), payoff_due)
		var paid: float = _pay_from_cash(state, total_due)
		mortgage_paid += paid
		var principal_paid: float = maxf(0.0, paid - interest_due)
		remaining_principal = maxf(0.0, remaining_principal - principal_paid)
		housing["remainingPrincipal"] = remaining_principal
		if remaining_principal <= 0.0:
			housing["remainingPrincipal"] = 0
			housing["remainingMonths"] = 0
		elif paid >= total_due:
			housing["remainingMonths"] = maxi(0, remaining_months - 1)
		# Insufficient cash: remaining months are deferred without penalty or forgiveness.

	var family_upkeep_paid: float = _pay_from_cash(
		state, float(life.get("childCount", 0)) * float((pack.get("lifeTracks", {}) as Dictionary).get("childMonthlyUpkeep", 0))
	)

	var calendar: Dictionary = state.get("calendar", {})
	events.append({
		"type": "MONTH_ROLLED",
		"year": int(float(calendar.get("year", 0))),
		"month": int(float(calendar.get("month", 1))),
		"upkeepPaid": upkeep_paid,
		"mortgagePaid": mortgage_paid,
		"familyUpkeepPaid": family_upkeep_paid,
	})
	return events


static func _array_has_int(arr: Array, value: int) -> bool:
	for item in arr:
		if CoreUtil.is_finite_num(item) and int(float(item)) == value:
			return true
	return false


## Advance the compressed calendar; returns all fine-grained events emitted.
static func advance_days(pack: Dictionary, state: Dictionary, days: Variant) -> Array:
	var events: Array = []
	if not CoreUtil.is_finite_num(days) or float(days) <= 0.0:
		return events
	var timeline: Dictionary = pack.get("eraTimeline", {})
	var days_per_month: int = int(float(timeline.get("daysPerMonth", 30)))
	var remaining: int = int(floor(float(days)))

	while remaining > 0 and not CoreUtil.is_true_exact(state.get("completed", false)):
		var calendar: Dictionary = state.get("calendar", {})

		# Reached/passed the scenario end: close once, never roll over again.
		if _is_at_timeline_end(calendar, timeline):
			_finalize_timeline(pack, state, events)
			break

		remaining -= 1
		var prev_act_id: String = str(calendar.get("currentActId", ""))
		var prev_season: String = str(calendar.get("season", ""))

		calendar["day"] = int(float(calendar.get("day", 1))) + 1
		calendar["totalDaysElapsed"] = int(float(calendar.get("totalDaysElapsed", 0))) + 1
		_tick_day_counters(state)

		if int(float(calendar["day"])) > days_per_month:
			calendar["day"] = 1
			calendar["month"] = int(float(calendar.get("month", 1))) + 1
			if int(float(calendar["month"])) > 12:
				calendar["month"] = 1
				calendar["year"] = int(float(calendar.get("year", 0))) + 1

			events.append_array(_settle_month(pack, state))

			var new_season: String = get_season_for_month(int(float(calendar["month"])))
			if new_season != prev_season:
				calendar["season"] = new_season
				events.append({
					"type": "SEASON_CHANGED",
					"season": new_season,
					"year": int(float(calendar["year"])),
					"month": int(float(calendar["month"])),
				})
				WeatherEngine.roll_all_zone_weather(pack, new_season, state)
				events.append({
					"type": "WEATHER_UPDATED",
					"activeWeatherByZone": (state.get("activeWeatherByZone", {}) as Dictionary).duplicate(true),
				})

			var new_year_months: Array = (pack.get("economy", {}) as Dictionary).get("newYearMonths", [])
			var month_now: int = int(float(calendar["month"]))
			var year_now: int = int(float(calendar["year"]))
			if _array_has_int(new_year_months, month_now) and int(float(state.get("lastNewYearGreetingYear", 0))) != year_now:
				state["lastNewYearGreetingYear"] = year_now
				events.append_array(NpcContacts.deliver_new_year_messages(pack, state))

		# Sync newly introduced NPCs after rollover (idempotent).
		_sync_npc_introductions(pack, state)

		# Act and phone device evolution.
		var calendar_act: Dictionary = find_act_for_year(timeline, calendar["year"])
		calendar["season"] = get_season_for_month(int(float(calendar["month"])))
		calendar["currentActId"] = str(calendar_act.get("id", ""))
		calendar["phoneDevice"] = str(calendar_act.get("phoneDevice", ""))

		# Cross-act summary for the act that just ended (same actId never repeats).
		var acts: Array = timeline.get("acts", [])
		var ended_act: Dictionary = {}
		for raw in acts:
			var act: Dictionary = raw
			if str(act.get("id", "")) == prev_act_id:
				ended_act = act
				break
		if not ended_act.is_empty():
			var is_final_act: bool = str(ended_act.get("id", "")) == str((acts[acts.size() - 1] as Dictionary).get("id", ""))
			var act_end_month: int = int(float(timeline.get("endMonth", 12))) if is_final_act else 12
			if is_past_act_end(calendar, ended_act, days_per_month, act_end_month):
				var summaries: Array = state.get("actSummaries", [])
				if not state.has("actSummaries") or not (state["actSummaries"] is Array):
					summaries = []
					state["actSummaries"] = summaries
				var already: bool = false
				for raw in summaries:
					var summary: Dictionary = raw
					if str(summary.get("actId", "")) == str(ended_act.get("id", "")):
						already = true
						break
				if not already:
					var summary: Dictionary = ChronicleEngine.build_act_summary(pack, state, ended_act)
					summaries.append(summary)
					state["actStartCash"] = state.get("cash", 0)
					events.append({"type": "ACT_COMPLETED", "summary": summary})

		events.append({"type": "DAYS_ADVANCED", "days": 1, "calendar": calendar.duplicate(true)})

	return events
