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
	t = _imul32(t ^ ((t >> 15) & 0xFFFFFFFF), t | 1)
	t = (t ^ ((t + _imul32(t ^ ((t >> 7) & 0xFFFFFFFF), t | 61)) & 0xFFFFFFFF)) & 0xFFFFFFFF
	return (t ^ ((t >> 14) & 0xFFFFFFFF)) & 0xFFFFFFFF


func next_float() -> float:
	return float(next_u32()) / 4294967296.0


func next_int_range(min_inclusive: int, max_inclusive: int) -> int:
	if max_inclusive <= min_inclusive:
		return min_inclusive
	var span: int = max_inclusive - min_inclusive + 1
	return min_inclusive + int(next_u32() % span)


func _imul32(a: int, b: int) -> int:
	var a_lo: int = a & 0xFFFF
	var a_hi: int = (a >> 16) & 0xFFFF
	var b_lo: int = b & 0xFFFF
	var b_hi: int = (b >> 16) & 0xFFFF
	var lo: int = a_lo * b_lo
	var mid: int = ((a_hi * b_lo + a_lo * b_hi) & 0xFFFF) << 16
	return (lo + mid) & 0xFFFFFFFF
