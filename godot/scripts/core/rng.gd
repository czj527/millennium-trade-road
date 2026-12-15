class_name DeterministicRng
extends RefCounted
## Pure deterministic 32-bit PRNG (Mulberry32 parity with src/engine/rng.ts).

var _state: int = 1


func _init(seed_value: int = 1) -> void:
	_state = seed_value & 0xFFFFFFFF
	if _state == 0:
		_state = 0x6D2B79F5


func next_u32() -> int:
	_state = (_state + 0x6D2B79F5) & 0xFFFFFFFF
	var t: int = _state
	t = imul32(t ^ ((t >> 15) & 0xFFFFFFFF), t | 1)
	t = (t ^ ((t + imul32(t ^ ((t >> 7) & 0xFFFFFFFF), t | 61)) & 0xFFFFFFFF)) & 0xFFFFFFFF
	return (t ^ ((t >> 14) & 0xFFFFFFFF)) & 0xFFFFFFFF


func next_float() -> float:
	return float(next_u32()) / 4294967296.0


func next_int_range(min_inclusive: int, max_inclusive: int) -> int:
	if max_inclusive <= min_inclusive:
		return min_inclusive
	var span: int = max_inclusive - min_inclusive + 1
	return min_inclusive + int(floor(next_float() * float(span)))


static func imul32(a: int, b: int) -> int:
	var a_lo: int = a & 0xFFFF
	var a_hi: int = (a >> 16) & 0xFFFF
	var b_lo: int = b & 0xFFFF
	var b_hi: int = (b >> 16) & 0xFFFF
	var lo: int = a_lo * b_lo
	var mid: int = ((a_hi * b_lo + a_lo * b_hi) & 0xFFFF) << 16
	return (lo + mid) & 0xFFFFFFFF


## Advance a state dictionary's rngState and return a float in [0, 1).
static func next_float_state(state: Dictionary) -> float:
	var s: int = (CoreUtil.as_int(state.get("rngState", 1), 1) + 0x6D2B79F5) & 0xFFFFFFFF
	state["rngState"] = s
	var t: int = s
	t = imul32(t ^ ((t >> 15) & 0xFFFFFFFF), t | 1)
	t = (t ^ ((t + imul32(t ^ ((t >> 7) & 0xFFFFFFFF), t | 61)) & 0xFFFFFFFF)) & 0xFFFFFFFF
	var value: int = (t ^ ((t >> 14) & 0xFFFFFFFF)) & 0xFFFFFFFF
	return float(value) / 4294967296.0


## Inclusive integer range [min_value, max_value] using the float sequence.
static func next_int_state(state: Dictionary, min_value: Variant, max_value: Variant) -> int:
	if not CoreUtil.is_finite_num(min_value) or not CoreUtil.is_finite_num(max_value):
		return 0
	var a: float = float(min_value)
	var b: float = float(max_value)
	var lo: int = int(ceil(minf(a, b)))
	var hi: int = int(floor(maxf(a, b)))
	if hi < lo:
		return lo
	return lo + int(floor(next_float_state(state) * float(hi - lo + 1)))


## Weighted pick from [{"item": Variant, "weight": number}]. Empty entries -> null.
static func pick_weighted_state(state: Dictionary, entries: Array) -> Variant:
	if entries.is_empty():
		push_error("pickWeighted: entries 不能为空")
		return null
	var total: float = 0.0
	for raw in entries:
		var entry: Dictionary = raw
		var weight: Variant = entry.get("weight", 0)
		if CoreUtil.is_finite_num(weight) and float(weight) > 0.0:
			total += float(weight)
	if total <= 0.0:
		return (entries[0] as Dictionary).get("item")
	var roll: float = next_float_state(state) * total
	for raw in entries:
		var entry: Dictionary = raw
		var weight: Variant = entry.get("weight", 0)
		if not CoreUtil.is_finite_num(weight) or float(weight) <= 0.0:
			continue
		roll -= float(weight)
		if roll < 0.0:
			return entry.get("item")
	return (entries[entries.size() - 1] as Dictionary).get("item")


## Derive the initial uint32 rngState from an integer seed (no clock reads).
static func derive_rng_state(seed_value: int) -> int:
	var h: int = seed_value & 0xFFFFFFFF
	h = imul32(h ^ 0x9E3779B9, 0x85EBCA6B) & 0xFFFFFFFF
	h = (h ^ ((h >> 13) & 0xFFFFFFFF)) & 0xFFFFFFFF
	h = imul32(h ^ 0xC2B2AE35, 0x27D4EB2F) & 0xFFFFFFFF
	return (h ^ ((h >> 16) & 0xFFFFFFFF)) & 0xFFFFFFFF
