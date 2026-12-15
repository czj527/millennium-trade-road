class_name WeatherEngine
extends RefCounted
## Climate-zone seasonal weather transitions and weather economy multipliers.

const CLIMATE_ZONE_IDS: Array = [
	"south_coast",
	"jiangnan",
	"north_plain",
	"northeast",
	"southwest",
	"northwest",
]


static func get_weather_def(pack: Dictionary, weather_id: String) -> Variant:
	var weather_pack: Dictionary = pack.get("weather", {})
	var weathers: Array = weather_pack.get("weathers", [])
	for raw in weathers:
		var weather: Dictionary = raw
		if str(weather.get("id", "")) == weather_id:
			return weather
	return null


static func roll_all_zone_weather(pack: Dictionary, season: String, state: Dictionary) -> void:
	var weather_pack: Dictionary = pack.get("weather", {})
	var default_id: String = str(weather_pack.get("defaultWeatherId", ""))
	var matrix: Array = weather_pack.get("climateSeasonMatrix", [])
	var active: Dictionary = state.get("activeWeatherByZone", {})
	if not state.has("activeWeatherByZone") or not (state["activeWeatherByZone"] is Dictionary):
		active = {}
		state["activeWeatherByZone"] = active
	for zone_raw in CLIMATE_ZONE_IDS:
		var zone: String = str(zone_raw)
		var entry: Dictionary = {}
		for row_raw in matrix:
			var row: Dictionary = row_raw
			if str(row.get("climateZone", "")) == zone and str(row.get("season", "")) == season:
				entry = row
				break
		var weather_id: String = default_id
		if not entry.is_empty():
			var weights_raw: Variant = entry.get("weights", {})
			if weights_raw is Dictionary:
				var weights: Array = []
				for key in (weights_raw as Dictionary).keys():
					var weight: Variant = (weights_raw as Dictionary)[key]
					if CoreUtil.is_finite_num(weight) and float(weight) > 0.0:
						weights.append({"item": str(key), "weight": float(weight)})
				if not weights.is_empty():
					weather_id = str(DeterministicRng.pick_weighted_state(state, weights))
		active[zone] = weather_id


static func get_town_weather(pack: Dictionary, state: Dictionary, climate_zone: String) -> Dictionary:
	var weather_pack: Dictionary = pack.get("weather", {})
	var default_id: String = str(weather_pack.get("defaultWeatherId", ""))
	var active: Dictionary = state.get("activeWeatherByZone", {})
	var weather_id: String = str(active.get(climate_zone, default_id))
	var found: Variant = get_weather_def(pack, weather_id)
	if found is Dictionary:
		return found
	var weathers: Array = weather_pack.get("weathers", [])
	if not weathers.is_empty() and weathers[0] is Dictionary:
		return weathers[0]
	return {}


static func get_belt_climate_zone(pack: Dictionary, belt_id: String) -> String:
	var belts: Array = pack.get("belts", [])
	for raw in belts:
		var belt: Dictionary = raw
		if str(belt.get("id", "")) == belt_id:
			return str(belt.get("defaultClimateZone", "jiangnan"))
	return "jiangnan"


static func get_town_weather_id(state: Dictionary, climate_zone: String) -> String:
	var active: Dictionary = state.get("activeWeatherByZone", {})
	return str(active.get(climate_zone, ""))
