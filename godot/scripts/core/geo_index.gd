class_name GeoIndex
extends RefCounted
## Pure geographic index for compiled town coordinates (mirrors public/data/towns-cn.json).

const EARTH_RADIUS_KM: float = 6371.0

var towns_by_id: Dictionary = {}
var towns_by_name: Dictionary = {}
var all_towns: Array = []


func load_from_json_text(raw_text: String) -> int:
	towns_by_id.clear()
	towns_by_name.clear()
	all_towns.clear()

	var parsed: Variant = JSON.parse_string(raw_text)
	if parsed == null:
		return 0

	var rows: Array = []
	var fields: Array = []
	if parsed is Array:
		rows = parsed
	elif parsed is Dictionary and parsed.has("towns") and parsed["towns"] is Array:
		rows = parsed["towns"]
		if parsed.has("fields") and parsed["fields"] is Array:
			fields = parsed["fields"]

	for entry in rows:
		var d: Dictionary = {}
		if entry is Dictionary:
			d = entry
		elif entry is Array and not fields.is_empty():
			var row_arr: Array = entry
			var n: int = mini(fields.size(), row_arr.size())
			for idx in range(n):
				d[str(fields[idx])] = row_arr[idx]
			if d.has("zh") and not d.has("name"):
				d["name"] = str(d["zh"])
			if d.has("adm") and not d.has("province"):
				d["province"] = str(d["adm"])
		else:
			continue

		all_towns.append(d)
		var tid: String = str(d.get("id", ""))
		var tname: String = str(d.get("name", d.get("zh", d.get("nameZh", ""))))
		if tid != "":
			towns_by_id[tid] = d
		if tname != "" and not towns_by_name.has(tname):
			towns_by_name[tname] = d
	return all_towns.size()


func find_by_name_prefix(prefix: String, near_lon: float = NAN, near_lat: float = NAN) -> Dictionary:
	var lower_p: String = prefix.to_lower()
	var best: Dictionary = {}
	var best_dist: float = 1e18
	for entry in all_towns:
		var d: Dictionary = entry
		var nm: String = str(d.get("name", d.get("zh", "")))
		var en: String = str(d.get("en", "")).to_lower()
		var exact: bool = (nm == prefix) or (en != "" and en == lower_p)
		var pref: bool = nm.begins_with(prefix) or (en != "" and en.begins_with(lower_p))
		if not exact and not pref:
			continue
		if is_nan(near_lon) or is_nan(near_lat):
			if exact:
				return d
			if best.is_empty():
				best = d
		else:
			var dist: float = haversine_km(float(d.get("lat", 0.0)), float(d.get("lon", 0.0)), near_lat, near_lon)
			# Strongly prefer exact match near the expected coordinate
			var score: float = dist * (0.25 if exact else 1.0)
			if score < best_dist:
				best_dist = score
				best = d
	return best


static func haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
	var rlat1: float = deg_to_rad(lat1)
	var rlat2: float = deg_to_rad(lat2)
	var dlat: float = deg_to_rad(lat2 - lat1)
	var dlon: float = deg_to_rad(lon2 - lon1)
	var s1: float = sin(dlat * 0.5)
	var s2: float = sin(dlon * 0.5)
	var h: float = s1 * s1 + cos(rlat1) * cos(rlat2) * s2 * s2
	return 2.0 * EARTH_RADIUS_KM * asin(minf(1.0, sqrt(h)))
