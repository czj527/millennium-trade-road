class_name GameModeStateMachine
extends RefCounted
## Pure scene-mode state machine for the three-layer game shell (Desk <-> Map <-> Town).

enum Mode {
	DESK_HUB,
	LEDGER_BOOK,
	HANDSET_VIEW,
	GRAND_MAP,
	TOWN_STAGE,
}

const ALLOWED_TRANSITIONS: Dictionary = {
	Mode.DESK_HUB: [Mode.LEDGER_BOOK, Mode.HANDSET_VIEW, Mode.GRAND_MAP],
	Mode.LEDGER_BOOK: [Mode.DESK_HUB, Mode.GRAND_MAP],
	Mode.HANDSET_VIEW: [Mode.DESK_HUB, Mode.GRAND_MAP],
	Mode.GRAND_MAP: [Mode.DESK_HUB, Mode.TOWN_STAGE, Mode.LEDGER_BOOK, Mode.HANDSET_VIEW],
	Mode.TOWN_STAGE: [Mode.GRAND_MAP, Mode.DESK_HUB],
}

var current_mode: Mode = Mode.DESK_HUB
var previous_mode: Mode = Mode.DESK_HUB


func can_transition(target: Mode) -> bool:
	if target == current_mode:
		return false
	var allowed: Array = ALLOWED_TRANSITIONS.get(current_mode, [])
	return allowed.has(target)


func transition(target: Mode) -> bool:
	if not can_transition(target):
		return false
	previous_mode = current_mode
	current_mode = target
	return true


func mode_name(mode_val: Mode = current_mode) -> String:
	match mode_val:
		Mode.DESK_HUB:
			return "DESK_HUB"
		Mode.LEDGER_BOOK:
			return "LEDGER_BOOK"
		Mode.HANDSET_VIEW:
			return "HANDSET_VIEW"
		Mode.GRAND_MAP:
			return "GRAND_MAP"
		Mode.TOWN_STAGE:
			return "TOWN_STAGE"
	return "UNKNOWN"
