class_name CoreUtil
extends RefCounted
## Pure numeric/collection helpers shared by the headless core modules.
## Keeps JS Math.round / numeric coercion semantics for 1-to-1 parity with src/engine/.


static func js_round(value: float) -> int:
	return int(floor(value + 0.5))


static func js_round2(value: float) -> float:
	return float(js_round(value * 100.0)) / 100.0


static func clamp_n(value: float, min_value: float, max_value: float) -> float:
	return maxf(min_value, minf(max_value, value))


static func is_number(value: Variant) -> bool:
	var tp: int = typeof(value)
	return tp == TYPE_INT or tp == TYPE_FLOAT


static func is_finite_num(value: Variant) -> bool:
	return is_number(value) and is_finite(float(value))


static func finite_number(value: Variant, fallback: Variant) -> Variant:
	if is_finite_num(value):
		return value
	return fallback


static func is_integer_number(value: Variant) -> bool:
	if typeof(value) == TYPE_INT:
		return true
	if typeof(value) == TYPE_FLOAT:
		var f: float = float(value)
		return is_finite(f) and floor(f) == f
	return false


static func as_int(value: Variant, fallback: int = 0) -> int:
	if is_finite_num(value):
		return int(float(value))
	return fallback


static func num_equals(a: Variant, b: Variant) -> bool:
	if not is_number(a) or not is_number(b):
		return false
	return float(a) == float(b)


static func is_true_exact(value: Variant) -> bool:
	return typeof(value) == TYPE_BOOL and bool(value)


static func is_false_exact(value: Variant) -> bool:
	return typeof(value) == TYPE_BOOL and not bool(value)


static func string_array(value: Variant) -> Array:
	var out: Array = []
	if value is Array:
		for item in value:
			if typeof(item) == TYPE_STRING:
				out.append(str(item))
	return out


static func number_array(value: Variant) -> Array:
	var out: Array = []
	if value is Array:
		for item in value:
			if is_finite_num(item):
				out.append(item)
	return out


static func to_uint32(value: Variant, fallback: int = 0) -> int:
	if not is_finite_num(value):
		return fallback & 0xFFFFFFFF
	return int(float(value)) & 0xFFFFFFFF
