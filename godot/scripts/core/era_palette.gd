class_name EraPaletteSpec
extends RefCounted
## Pure data-driven interpolation for era lighting & color curves (zero hardcoded years).


static func interpolate_keyframes(year: int, keyframes: Array) -> Dictionary:
	if keyframes.is_empty():
		return {}
	if keyframes.size() == 1:
		return (keyframes[0] as Dictionary).duplicate(true)

	var first: Dictionary = keyframes[0]
	var last: Dictionary = keyframes[keyframes.size() - 1]
	if year <= int(first.get("year", 0)):
		return first.duplicate(true)
	if year >= int(last.get("year", 0)):
		return last.duplicate(true)

	for i in range(keyframes.size() - 1):
		var a: Dictionary = keyframes[i]
		var b: Dictionary = keyframes[i + 1]
		var ya: int = int(a.get("year", 0))
		var yb: int = int(b.get("year", 0))
		if year >= ya and year <= yb:
			var t: float = 0.0 if yb == ya else clampf(float(year - ya) / float(yb - ya), 0.0, 1.0)
			return _lerp_entry(a, b, t)
	return last.duplicate(true)


static func _lerp_entry(a: Dictionary, b: Dictionary, t: float) -> Dictionary:
	var out: Dictionary = {}
	for key in a.keys():
		var va: Variant = a[key]
		var vb: Variant = b.get(key, va)
		if va is Color and vb is Color:
			out[key] = (va as Color).lerp(vb as Color, t)
		elif (va is float or va is int) and (vb is float or vb is int):
			out[key] = lerpf(float(va), float(vb), t)
		else:
			out[key] = va if t < 0.5 else vb
	return out
