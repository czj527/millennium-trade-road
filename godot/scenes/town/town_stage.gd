extends Control
## 1920x1080 Cinematic Rainy 2000 Town Visual Novel Stage ("按需切入的驻城照面舞台").
## Context-driven (town_key / npc_id / pending engine event), one-shot choices resolved by the
## pure Godot core engine, mouse + keyboard support, dialogue fast-forward and paper-card portraits.

signal request_return_to_map()

const QIANG_BASE_TEX: String = "res://assets/hd/portraits/qiang_2000_ink_base.png"
const QIANG_FALLBACK_TEX: String = "res://assets/hd/portraits/qiang_2000_ink_cutout_2.png"
const XIAOLAN_BASE_TEX: String = "res://assets/hd/portraits/xiaolan_2000_ink_base.png"
const CHOICE_GLYPHS: Array = ["壹", "贰", "叁", "肆", "伍"]

var _serif_font: Font
var _sans_font: Font
var _dark_paper_tex: Texture2D
var _rain_layer: Control
var _body_label: Label
var _choice_box: VBoxContainer
var _folio_ornament: Control
var _loc_ornament: Control
var _loc_label: Label
var _plate_box: PanelContainer
var _sp_name: Label
var _sp_role: Label
var _portrait_card: Control
var _portrait_bg: TextureRect
var _portrait_rect: TextureRect
var _card_name_plate: PanelContainer
var _card_name_label: Label
var _card_seal: PanelContainer
var _card_seal_label: Label
var _dlg_box: PanelContainer

var _rain_drops: Array = []
var _rng: DeterministicRng = DeterministicRng.new(20001012)
var _full_text: String = ""
var _reveal_chars: float = 999.0

var _context: Dictionary = {}
var _town_key: String = ""
var _npc_id: String = ""
var _choices: Array = []
var _choice_buttons: Array[Button] = []
var _selected_choice: int = 0
var _awaiting_choice: bool = false
var _choice_locked: bool = false
var _return_button: Button
var _last_outcome_text: String = ""
var _last_event_id: String = ""


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	_serif_font = GameSession.get_serif_font()
	_sans_font = GameSession.get_sans_font()
	_dark_paper_tex = load("res://assets/hd/ui/folio_dark_paper.png")
	_build_stage()
	_init_rain()
	open_context(GameSession.get_town_stage_context(GameSession.current_town_key))


func _unhandled_input(event: InputEvent) -> void:
	if not visible:
		return
	if event is InputEventKey:
		var ke: InputEventKey = event
		if not ke.pressed or ke.echo:
			return
		if ke.keycode == KEY_SPACE or ke.keycode == KEY_ENTER or ke.keycode == KEY_KP_ENTER:
			_on_confirm_key()
			get_viewport().set_input_as_handled()
		elif ke.keycode == KEY_UP or ke.keycode == KEY_LEFT:
			if _awaiting_choice and not _choice_locked:
				select_choice(posmod(_selected_choice - 1, _choices.size()))
			get_viewport().set_input_as_handled()
		elif ke.keycode == KEY_DOWN or ke.keycode == KEY_RIGHT:
			if _awaiting_choice and not _choice_locked:
				select_choice(posmod(_selected_choice + 1, _choices.size()))
			get_viewport().set_input_as_handled()
		elif ke.keycode >= KEY_1 and ke.keycode <= KEY_9:
			if _awaiting_choice and not _choice_locked:
				var index: int = int(ke.keycode - KEY_1)
				if index >= 0 and index < _choices.size():
					select_choice(index)
					_choose_choice(index)
			get_viewport().set_input_as_handled()
		elif ke.keycode == KEY_ESCAPE:
			if not _awaiting_choice:
				request_return_to_map.emit()
			get_viewport().set_input_as_handled()


func _on_confirm_key() -> void:
	if not is_dialogue_complete():
		fast_forward_dialogue()
		return
	if _awaiting_choice and not _choice_locked:
		confirm_selected_choice()
		return
	if not _awaiting_choice:
		request_return_to_map.emit()


func _process(delta: float) -> void:
	if not visible:
		return
	if _reveal_chars < float(_full_text.length()):
		_reveal_chars = minf(float(_full_text.length()), _reveal_chars + delta * 36.0)
		_body_label.visible_characters = int(_reveal_chars)

	for r in _rain_drops:
		r["x"] = fposmod(float(r["x"]) - delta * float(r["vx"]), 1920.0)
		r["y"] = fposmod(float(r["y"]) + delta * float(r["vy"]), 1080.0)
	_rain_layer.queue_redraw()


func _on_folio_gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		var mb: InputEventMouseButton = event
		if mb.button_index == MOUSE_BUTTON_LEFT and mb.pressed:
			if not is_dialogue_complete():
				fast_forward_dialogue()


func set_dialogue(text_str: String, animate: bool = true) -> void:
	_full_text = text_str
	_body_label.text = _full_text
	if animate:
		_reveal_chars = 0.0
		_body_label.visible_characters = 0
	else:
		_reveal_chars = float(_full_text.length())
		_body_label.visible_characters = -1


func is_dialogue_complete() -> bool:
	return _reveal_chars >= float(_full_text.length())


func fast_forward_dialogue() -> bool:
	if is_dialogue_complete():
		return false
	_reveal_chars = float(_full_text.length())
	if _body_label != null:
		_body_label.visible_characters = -1
	return true


func open_context(context: Dictionary) -> void:
	_context = context.duplicate(true)
	_town_key = str(_context.get("town_key", ""))
	_npc_id = str(_context.get("npc_id", ""))
	_last_outcome_text = ""
	_last_event_id = ""
	_clear_choices()
	_choice_locked = false
	_awaiting_choice = false
	_selected_choice = 0

	_update_location_and_speaker()
	_apply_portrait(_npc_id)

	var event_raw: Variant = _context.get("event")
	var display_text: String = str(_context.get("display_text", ""))
	if event_raw is Dictionary:
		var ev: Dictionary = event_raw
		_last_event_id = str(ev.get("eventId", ""))
		var body_text: String = str(ev.get("bodyZh", display_text))
		set_dialogue(body_text, true)
		var raw_choices: Array = ev.get("choices", []) if ev.get("choices") is Array else []
		if not raw_choices.is_empty():
			_awaiting_choice = true
			_choices = raw_choices
			_build_choice_buttons(raw_choices)
			_build_return_button(true)
			select_choice(0)
		else:
			_choices = []
			_build_return_button(false)
	else:
		_choices = []
		set_dialogue(display_text, true)
		_build_return_button(false)


func _update_location_and_speaker() -> void:
	var calendar_text: String = str(_context.get("calendar_text", ""))
	var town_name: String = str(_context.get("town_name", ""))
	if _loc_label:
		_loc_label.text = "%s  ·  %s  ·  雨后黄昏" % [calendar_text, town_name]
	var speaker_name: String = str(_context.get("speaker_name", ""))
	var speaker_role: String = str(_context.get("speaker_role", ""))
	if _plate_box:
		_plate_box.visible = speaker_name != ""
	if _sp_name:
		_sp_name.text = speaker_name
	if _sp_role:
		_sp_role.text = ("·   " + speaker_role) if speaker_role != "" else ""


func _apply_portrait(npc_id: String) -> void:
	var tex_path: String = ""
	var use_mul: bool = false
	if npc_id == "npc_qiang":
		if ResourceLoader.exists(QIANG_BASE_TEX):
			tex_path = QIANG_BASE_TEX
			use_mul = true
		elif ResourceLoader.exists(QIANG_FALLBACK_TEX):
			tex_path = QIANG_FALLBACK_TEX
	elif npc_id == "npc_xiaolan":
		if ResourceLoader.exists(XIAOLAN_BASE_TEX):
			tex_path = XIAOLAN_BASE_TEX
			use_mul = true

	var show_card: bool = npc_id == "npc_qiang" or npc_id == "npc_xiaolan"
	if _portrait_card:
		_portrait_card.visible = show_card
	if not show_card:
		if _portrait_rect:
			_portrait_rect.texture = null
			_portrait_rect.material = null
			_portrait_rect.visible = false
		return

	var npc_name: String = str(_context.get("npc_name", ""))
	if npc_name == "":
		npc_name = str(_context.get("speaker_name", ""))
	if _card_name_label:
		_card_name_label.text = npc_name
	if _card_name_plate:
		_card_name_plate.visible = npc_name != ""
	if _portrait_rect:
		if tex_path == "":
			_portrait_rect.texture = null
			_portrait_rect.material = null
			_portrait_rect.visible = false
		else:
			var tex: Texture2D = load(tex_path)
			_portrait_rect.texture = tex
			_portrait_rect.visible = tex != null
			if use_mul:
				var mat: CanvasItemMaterial = CanvasItemMaterial.new()
				mat.blend_mode = CanvasItemMaterial.BLEND_MODE_MUL
				_portrait_rect.material = mat
				_portrait_rect.modulate = Color(1.0, 1.0, 1.0, 1.0)
			else:
				_portrait_rect.material = null
				_portrait_rect.modulate = Color(0.93, 0.94, 0.96, 1.0)


func _build_stage() -> void:
	# 1. Cinematic rainy year-2000 county coach station backdrop (reused across towns).
	var bg: TextureRect = TextureRect.new()
	bg.texture = load("res://assets/hd/towns/station_2000_rain_hd.png")
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	add_child(bg)

	# 2. Atmospheric bottom + subtle top cinema gradient scrim.
	var scrim: TextureRect = TextureRect.new()
	var grad: Gradient = Gradient.new()
	grad.colors = PackedColorArray([
		Color(0.04, 0.05, 0.07, 0.28),
		Color(0.04, 0.05, 0.07, 0.03),
		Color(0.03, 0.04, 0.06, 0.56),
		Color(0.02, 0.03, 0.05, 0.90),
	])
	grad.offsets = PackedFloat32Array([0.0, 0.28, 0.72, 1.0])
	var gtex: GradientTexture2D = GradientTexture2D.new()
	gtex.gradient = grad
	gtex.fill_from = Vector2(0.5, 0.0)
	gtex.fill_to = Vector2(0.5, 1.0)
	gtex.width = 16
	gtex.height = 512
	scrim.texture = gtex
	scrim.set_anchors_preset(Control.PRESET_FULL_RECT)
	scrim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(scrim)

	# 3. Layered cinema diagonal rain streaks.
	_rain_layer = Control.new()
	_rain_layer.set_anchors_preset(Control.PRESET_FULL_RECT)
	_rain_layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_rain_layer.draw.connect(_draw_rain)
	add_child(_rain_layer)

	# 4. Paper-card portrait layer.
	_build_portrait_card()

	# 5. Top-left refined editorial location plate.
	var loc_panel: PanelContainer = PanelContainer.new()
	loc_panel.position = Vector2(44, 30)
	loc_panel.add_theme_stylebox_override("panel", _textured_dark_box(0, 0, 0, 0))
	add_child(loc_panel)

	var loc_margin: MarginContainer = MarginContainer.new()
	loc_margin.add_theme_constant_override("margin_left", 24)
	loc_margin.add_theme_constant_override("margin_right", 26)
	loc_margin.add_theme_constant_override("margin_top", 13)
	loc_margin.add_theme_constant_override("margin_bottom", 13)
	loc_panel.add_child(loc_margin)

	var loc_row: HBoxContainer = HBoxContainer.new()
	loc_row.add_theme_constant_override("separation", 12)
	loc_margin.add_child(loc_row)

	var red_seal_dot: ColorRect = ColorRect.new()
	red_seal_dot.custom_minimum_size = Vector2(6, 18)
	red_seal_dot.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	red_seal_dot.color = Color(0.73, 0.27, 0.20, 0.95)
	loc_row.add_child(red_seal_dot)

	_loc_label = Label.new()
	_loc_label.text = ""
	_loc_label.add_theme_font_override("font", _serif_font)
	_loc_label.add_theme_font_size_override("font_size", 20)
	_loc_label.add_theme_color_override("font_color", Color(0.93, 0.89, 0.80))
	loc_row.add_child(_loc_label)

	_loc_ornament = Control.new()
	_loc_ornament.set_anchors_preset(Control.PRESET_FULL_RECT)
	_loc_ornament.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_loc_ornament.draw.connect(func() -> void:
		_draw_editorial_frame(_loc_ornament, Color(0.75, 0.62, 0.40, 0.58), Color(0.75, 0.62, 0.40, 0.22), 5.0, 9.0)
	)
	loc_panel.add_child(_loc_ornament)

	# 6. Editorial bookplate narrative folio.
	_dlg_box = PanelContainer.new()
	_dlg_box.position = Vector2(84, 774)
	_dlg_box.size = Vector2(1752, 260)
	_dlg_box.add_theme_stylebox_override("panel", _textured_dark_box(0, 0, 0, 0))
	_dlg_box.mouse_filter = Control.MOUSE_FILTER_STOP
	_dlg_box.gui_input.connect(_on_folio_gui_input)
	add_child(_dlg_box)

	var dlg_margin: MarginContainer = MarginContainer.new()
	dlg_margin.add_theme_constant_override("margin_left", 48)
	dlg_margin.add_theme_constant_override("margin_right", 42)
	dlg_margin.add_theme_constant_override("margin_top", 38)
	dlg_margin.add_theme_constant_override("margin_bottom", 30)
	dlg_margin.mouse_filter = Control.MOUSE_FILTER_PASS
	_dlg_box.add_child(dlg_margin)

	_folio_ornament = Control.new()
	_folio_ornament.set_anchors_preset(Control.PRESET_FULL_RECT)
	_folio_ornament.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_folio_ornament.draw.connect(_draw_folio_ornament)
	_dlg_box.add_child(_folio_ornament)

	var hbox: HBoxContainer = HBoxContainer.new()
	hbox.add_theme_constant_override("separation", 64)
	hbox.mouse_filter = Control.MOUSE_FILTER_PASS
	dlg_margin.add_child(hbox)

	var text_col: VBoxContainer = VBoxContainer.new()
	text_col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	text_col.alignment = BoxContainer.ALIGNMENT_CENTER
	text_col.add_theme_constant_override("separation", 10)
	text_col.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hbox.add_child(text_col)

	_body_label = Label.new()
	_body_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_body_label.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_body_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_body_label.mouse_filter = Control.MOUSE_FILTER_STOP
	_body_label.add_theme_font_override("font", _serif_font)
	_body_label.add_theme_font_size_override("font_size", 25)
	_body_label.add_theme_constant_override("line_spacing", 12)
	_body_label.add_theme_color_override("font_color", Color(0.94, 0.91, 0.85))
	_body_label.gui_input.connect(_on_folio_gui_input)
	text_col.add_child(_body_label)

	_choice_box = VBoxContainer.new()
	_choice_box.custom_minimum_size = Vector2(490, 0)
	_choice_box.alignment = BoxContainer.ALIGNMENT_CENTER
	_choice_box.add_theme_constant_override("separation", 14)
	hbox.add_child(_choice_box)

	# 7. Bookplate speaker nameplate tab.
	_plate_box = PanelContainer.new()
	_plate_box.position = Vector2(120, 742)
	var plate_sb: StyleBoxFlat = StyleBoxFlat.new()
	plate_sb.bg_color = Color(0.085, 0.095, 0.115, 0.98)
	plate_sb.border_color = Color(0.78, 0.64, 0.40, 0.76)
	plate_sb.border_width_left = 1
	plate_sb.border_width_right = 1
	plate_sb.border_width_top = 1
	plate_sb.border_width_bottom = 1
	plate_sb.content_margin_left = 20
	plate_sb.content_margin_right = 24
	plate_sb.content_margin_top = 8
	plate_sb.content_margin_bottom = 8
	plate_sb.shadow_color = Color(0.01, 0.01, 0.02, 0.55)
	plate_sb.shadow_size = 10
	plate_sb.shadow_offset = Vector2(0, 4)
	_plate_box.add_theme_stylebox_override("panel", plate_sb)
	add_child(_plate_box)

	var plate_row: HBoxContainer = HBoxContainer.new()
	plate_row.add_theme_constant_override("separation", 14)
	_plate_box.add_child(plate_row)

	var seal_bar: ColorRect = ColorRect.new()
	seal_bar.custom_minimum_size = Vector2(4, 26)
	seal_bar.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	seal_bar.color = Color(0.76, 0.28, 0.20, 0.96)
	plate_row.add_child(seal_bar)

	_sp_name = Label.new()
	_sp_name.text = ""
	_sp_name.add_theme_font_override("font", _serif_font)
	_sp_name.add_theme_font_size_override("font_size", 25)
	_sp_name.add_theme_color_override("font_color", Color(0.96, 0.84, 0.56))
	plate_row.add_child(_sp_name)

	_sp_role = Label.new()
	_sp_role.text = ""
	_sp_role.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_sp_role.add_theme_font_override("font", _serif_font)
	_sp_role.add_theme_font_size_override("font_size", 19)
	_sp_role.add_theme_color_override("font_color", Color(0.76, 0.72, 0.65))
	plate_row.add_child(_sp_role)


func _build_portrait_card() -> void:
	_portrait_card = Control.new()
	_portrait_card.name = "PortraitPaperCard"
	_portrait_card.position = Vector2(78, 108)
	_portrait_card.size = Vector2(496, 624)
	_portrait_card.pivot_offset = _portrait_card.size * 0.5
	_portrait_card.rotation = deg_to_rad(-1.15)
	_portrait_card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_portrait_card)

	_portrait_bg = TextureRect.new()
	_portrait_bg.texture = load("res://assets/hd/ui/ticket_warm_paper.png")
	_portrait_bg.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_portrait_bg.stretch_mode = TextureRect.STRETCH_SCALE
	_portrait_bg.position = Vector2.ZERO
	_portrait_bg.size = _portrait_card.size
	_portrait_bg.modulate = Color(0.99, 0.97, 0.93, 1.0)
	_portrait_bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_portrait_card.add_child(_portrait_bg)

	_portrait_rect = TextureRect.new()
	_portrait_rect.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_portrait_rect.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	_portrait_rect.position = Vector2(20, 14)
	_portrait_rect.size = Vector2(456, 512)
	_portrait_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_portrait_card.add_child(_portrait_rect)

	_card_name_plate = PanelContainer.new()
	_card_name_plate.position = Vector2(22, 548)
	_card_name_plate.size = Vector2(306, 54)
	var plate_sb: StyleBoxFlat = StyleBoxFlat.new()
	plate_sb.bg_color = Color(0.94, 0.90, 0.82, 0.94)
	plate_sb.border_color = Color(0.24, 0.20, 0.17, 0.72)
	plate_sb.border_width_left = 1
	plate_sb.border_width_right = 1
	plate_sb.border_width_top = 1
	plate_sb.border_width_bottom = 1
	plate_sb.content_margin_left = 16
	plate_sb.content_margin_right = 16
	plate_sb.content_margin_top = 4
	plate_sb.content_margin_bottom = 4
	_card_name_plate.add_theme_stylebox_override("panel", plate_sb)
	_portrait_card.add_child(_card_name_plate)

	_card_name_label = Label.new()
	_card_name_label.text = ""
	_card_name_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_card_name_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_card_name_label.add_theme_font_override("font", _serif_font)
	_card_name_label.add_theme_font_size_override("font_size", 26)
	_card_name_label.add_theme_color_override("font_color", Color(0.14, 0.12, 0.11))
	_card_name_plate.add_child(_card_name_label)

	_card_seal = PanelContainer.new()
	_card_seal.position = Vector2(404, 542)
	_card_seal.size = Vector2(66, 66)
	var seal_sb: StyleBoxFlat = StyleBoxFlat.new()
	seal_sb.bg_color = Color(0.72, 0.24, 0.18, 0.95)
	seal_sb.border_color = Color(0.90, 0.78, 0.62, 0.78)
	seal_sb.border_width_left = 2
	seal_sb.border_width_right = 2
	seal_sb.border_width_top = 2
	seal_sb.border_width_bottom = 2
	_card_seal.add_theme_stylebox_override("panel", seal_sb)
	_portrait_card.add_child(_card_seal)

	_card_seal_label = Label.new()
	_card_seal_label.text = "梦"
	_card_seal_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_card_seal_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_card_seal_label.add_theme_font_override("font", _serif_font)
	_card_seal_label.add_theme_font_size_override("font_size", 34)
	_card_seal_label.add_theme_color_override("font_color", Color(0.96, 0.92, 0.84))
	_card_seal.add_child(_card_seal_label)


func _clear_choices() -> void:
	_choices = []
	_choice_buttons.clear()
	_return_button = null
	if _choice_box == null:
		return
	for child in _choice_box.get_children():
		_choice_box.remove_child(child)
		child.queue_free()


func _build_choice_buttons(raw_choices: Array) -> void:
	for i in range(raw_choices.size()):
		var choice: Dictionary = raw_choices[i]
		var glyph: String = str(CHOICE_GLYPHS[i]) if i < CHOICE_GLYPHS.size() else str(i + 1)
		var b: Button = _make_choice_btn(glyph, str(choice.get("labelZh", "")))
		var idx: int = i
		b.mouse_entered.connect(func() -> void:
			if _awaiting_choice and not _choice_locked:
				select_choice(idx)
		)
		b.pressed.connect(func() -> void: _choose_choice(idx))
		_choice_box.add_child(b)
		_choice_buttons.append(b)


func _build_return_button(locked: bool) -> void:
	_return_button = _make_return_btn("告辞，回到桌上公路图志")
	_return_button.disabled = locked
	_return_button.pressed.connect(_on_return_pressed)
	_choice_box.add_child(_return_button)


func _on_return_pressed() -> void:
	if _awaiting_choice:
		return
	request_return_to_map.emit()


func select_choice(index: int) -> void:
	if _choices.is_empty():
		return
	var count: int = _choices.size()
	_selected_choice = posmod(index, count)
	for i in range(_choice_buttons.size()):
		var b: Button = _choice_buttons[i]
		var selected: bool = i == _selected_choice
		b.add_theme_stylebox_override("normal", _choice_style(selected, false, b.disabled))
		b.add_theme_color_override("font_color", Color(0.99, 0.88, 0.58) if selected else Color(0.94, 0.91, 0.85))


func confirm_selected_choice() -> void:
	if not _awaiting_choice or _choice_locked:
		return
	_choose_choice(_selected_choice)


func _choose_choice(index: int) -> void:
	if _choice_locked or not _awaiting_choice:
		return
	if index < 0 or index >= _choices.size():
		return
	_choice_locked = true
	for b in _choice_buttons:
		b.disabled = true
		b.add_theme_stylebox_override("normal", _choice_style(false, false, true))
	for i in range(_choice_buttons.size()):
		if i == index:
			_choice_buttons[i].add_theme_stylebox_override("disabled", _choice_style(true, false, true))
	var result: Dictionary = GameSession.resolve_pending_event(index)
	if bool(result.get("ok", false)):
		_awaiting_choice = false
		var outcome: String = ""
		for raw in result.get("events", []):
			var ev: Dictionary = raw
			if str(ev.get("type", "")) == "EVENT_RESOLVED":
				outcome = str(ev.get("outcomeTextZh", ""))
				break
		_last_outcome_text = outcome
		if outcome != "":
			set_dialogue(outcome, true)
		if _return_button:
			_return_button.disabled = false
	else:
		_awaiting_choice = false
		var msg: String = GameSession.get_last_feedback()
		if msg != "":
			set_dialogue(msg, false)
		if _return_button:
			_return_button.disabled = false


func _choice_style(selected: bool, _hovered: bool, disabled: bool) -> StyleBoxFlat:
	var fill: Color = Color(0.10, 0.11, 0.135, 0.88)
	var border: Color = Color(0.56, 0.48, 0.36, 0.52)
	var bw: int = 1
	if selected:
		fill = Color(0.16, 0.18, 0.16, 0.96)
		border = Color(0.95, 0.78, 0.44, 0.96)
		bw = 2
	if disabled:
		fill = Color(0.12, 0.12, 0.13, 0.72)
		border = Color(0.46, 0.42, 0.36, 0.42)
		bw = 1
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = fill
	sb.border_color = border
	sb.border_width_left = 4
	sb.border_width_right = bw
	sb.border_width_top = bw
	sb.border_width_bottom = bw
	sb.corner_radius_top_left = 2
	sb.corner_radius_top_right = 2
	sb.corner_radius_bottom_left = 2
	sb.corner_radius_bottom_right = 2
	sb.content_margin_left = 18
	sb.content_margin_right = 20
	sb.content_margin_top = 15
	sb.content_margin_bottom = 15
	sb.shadow_color = Color(0.01, 0.01, 0.02, 0.38)
	sb.shadow_size = 10
	sb.shadow_offset = Vector2(0, 4)
	return sb


func _make_choice_btn(index_glyph: String, label_str: String) -> Button:
	var b: Button = Button.new()
	b.text = "  %s   ｜   %s" % [index_glyph, label_str]
	b.focus_mode = Control.FOCUS_NONE
	b.alignment = HORIZONTAL_ALIGNMENT_LEFT
	b.add_theme_font_override("font", _serif_font)
	b.add_theme_font_size_override("font_size", 21)
	b.add_theme_color_override("font_color", Color(0.94, 0.91, 0.85))
	b.add_theme_color_override("font_hover_color", Color(0.99, 0.86, 0.56))
	b.add_theme_color_override("font_disabled_color", Color(0.74, 0.70, 0.63))
	b.add_theme_stylebox_override("normal", _choice_style(false, false, false))
	b.add_theme_stylebox_override("hover", _choice_style(true, true, false))
	b.add_theme_stylebox_override("pressed", _choice_style(true, true, false))
	b.add_theme_stylebox_override("disabled", _choice_style(false, false, true))
	return b


func _make_return_btn(label_str: String) -> Button:
	var b: Button = Button.new()
	b.text = label_str
	b.focus_mode = Control.FOCUS_NONE
	b.alignment = HORIZONTAL_ALIGNMENT_CENTER
	b.add_theme_font_override("font", _serif_font)
	b.add_theme_font_size_override("font_size", 20)
	b.add_theme_color_override("font_color", Color(0.94, 0.91, 0.85))
	b.add_theme_color_override("font_hover_color", Color(0.99, 0.86, 0.56))
	b.add_theme_color_override("font_disabled_color", Color(0.56, 0.53, 0.48))
	b.add_theme_stylebox_override("normal", _choice_style(false, false, false))
	b.add_theme_stylebox_override("hover", _choice_style(true, true, false))
	b.add_theme_stylebox_override("pressed", _choice_style(true, true, false))
	b.add_theme_stylebox_override("disabled", _choice_style(false, false, true))
	return b


func get_town_key() -> String:
	return _town_key


func get_current_npc_id() -> String:
	return _npc_id


func get_context() -> Dictionary:
	return _context


func get_choice_count() -> int:
	return _choices.size()


func get_choice_label(index: int) -> String:
	if index < 0 or index >= _choices.size():
		return ""
	return str((_choices[index] as Dictionary).get("labelZh", ""))


func is_awaiting_choice() -> bool:
	return _awaiting_choice


func is_choice_locked() -> bool:
	return _choice_locked


func get_selected_choice() -> int:
	return _selected_choice


func get_selected_choice_label() -> String:
	return get_choice_label(_selected_choice)


func get_displayed_text() -> String:
	return _full_text


func get_last_outcome_text() -> String:
	return _last_outcome_text


func get_location_text() -> String:
	return _loc_label.text if _loc_label != null else ""


func get_speaker_name() -> String:
	return _sp_name.text if _sp_name != null else ""


func get_speaker_role() -> String:
	return _sp_role.text if _sp_role != null else ""


func get_portrait_texture_path() -> String:
	if _portrait_rect == null or _portrait_rect.texture == null:
		return ""
	return _portrait_rect.texture.resource_path


func is_portrait_mul_blend() -> bool:
	if _portrait_rect == null or _portrait_rect.material == null:
		return false
	var mat: Material = _portrait_rect.material
	return mat is CanvasItemMaterial and (mat as CanvasItemMaterial).blend_mode == CanvasItemMaterial.BLEND_MODE_MUL


func is_portrait_card_visible() -> bool:
	return _portrait_card != null and _portrait_card.visible


func is_return_locked() -> bool:
	return _return_button != null and _return_button.disabled


func is_choice_button_disabled(index: int) -> bool:
	if index < 0 or index >= _choice_buttons.size():
		return true
	return _choice_buttons[index].disabled


# Compatibility shim for earlier capture scripts: the player path has no probe tabs.
func set_art_probe_mode(_mode_id: String) -> void:
	pass


func _draw_folio_ornament() -> void:
	_draw_editorial_frame(
		_folio_ornament,
		Color(0.78, 0.64, 0.40, 0.68),
		Color(0.78, 0.64, 0.40, 0.24),
		8.0,
		16.0
	)
	var sz: Vector2 = _folio_ornament.size
	var div_x: float = sz.x - 564.0
	_folio_ornament.draw_line(
		Vector2(div_x, 32.0),
		Vector2(div_x, sz.y - 32.0),
		Color(0.76, 0.62, 0.40, 0.26),
		1.0,
		true
	)


func _draw_editorial_frame(
	ctrl: Control,
	outer_col: Color,
	inner_col: Color,
	inset: float,
	corner_len: float
) -> void:
	var sz: Vector2 = ctrl.size
	if sz.x <= 4.0 or sz.y <= 4.0:
		return
	ctrl.draw_rect(Rect2(Vector2(0.5, 0.5), sz - Vector2(1.0, 1.0)), outer_col, false, 1.0)
	ctrl.draw_rect(
		Rect2(Vector2(inset, inset), sz - Vector2(inset * 2.0, inset * 2.0)),
		inner_col,
		false,
		1.0
	)
	var c_col: Color = Color(outer_col.r, outer_col.g, outer_col.b, minf(1.0, outer_col.a + 0.25))
	var o: float = inset
	var r: float = sz.x - inset
	var b: float = sz.y - inset
	ctrl.draw_line(Vector2(o, o), Vector2(o + corner_len, o), c_col, 2.0)
	ctrl.draw_line(Vector2(o, o), Vector2(o, o + corner_len), c_col, 2.0)
	ctrl.draw_line(Vector2(r, o), Vector2(r - corner_len, o), c_col, 2.0)
	ctrl.draw_line(Vector2(r, o), Vector2(r, o + corner_len), c_col, 2.0)
	ctrl.draw_line(Vector2(o, b), Vector2(o + corner_len, b), c_col, 2.0)
	ctrl.draw_line(Vector2(o, b), Vector2(o, b - corner_len), c_col, 2.0)
	ctrl.draw_line(Vector2(r, b), Vector2(r - corner_len, b), c_col, 2.0)
	ctrl.draw_line(Vector2(r, b), Vector2(r, b - corner_len), c_col, 2.0)


func _init_rain() -> void:
	_rain_drops.clear()
	for i in range(110):
		var depth: float = 0.5 + _rng.next_float() * 0.9
		_rain_drops.append({
			"x": _rng.next_float() * 1920.0,
			"y": _rng.next_float() * 1080.0,
			"vx": 120.0 * depth,
			"vy": 560.0 * depth,
			"len": 26.0 * depth,
			"alpha": 0.12 + 0.20 * depth,
		})


func _draw_rain() -> void:
	for r in _rain_drops:
		var p: Vector2 = Vector2(float(r["x"]), float(r["y"]))
		var l: float = float(r["len"])
		_rain_layer.draw_line(
			p,
			p + Vector2(-l * 0.22, l),
			Color(0.80, 0.88, 0.94, float(r["alpha"])),
			1.2,
			true
		)


func _textured_dark_box(ml: int, mr: int, mt: int, mb: int) -> StyleBox:
	if _dark_paper_tex:
		var st: StyleBoxTexture = StyleBoxTexture.new()
		st.texture = _dark_paper_tex
		st.modulate_color = Color(1.0, 1.0, 1.0, 0.94)
		st.content_margin_left = ml
		st.content_margin_right = mr
		st.content_margin_top = mt
		st.content_margin_bottom = mb
		return st
	return _flat_box(Color(0.06, 0.07, 0.09, 0.94), Color(0.75, 0.62, 0.40, 0.60), 1, 2, ml, mr, mt, mb)


func _flat_box(
	fill: Color,
	border: Color,
	bw: int,
	radius: int,
	ml: int,
	mr: int,
	mt: int,
	mb: int
) -> StyleBoxFlat:
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = fill
	sb.border_color = border
	sb.border_width_left = bw
	sb.border_width_right = bw
	sb.border_width_top = bw
	sb.border_width_bottom = bw
	sb.corner_radius_top_left = radius
	sb.corner_radius_top_right = radius
	sb.corner_radius_bottom_left = radius
	sb.corner_radius_bottom_right = radius
	sb.content_margin_left = ml
	sb.content_margin_right = mr
	sb.content_margin_top = mt
	sb.content_margin_bottom = mb
	sb.shadow_color = Color(0.01, 0.01, 0.02, 0.38)
	sb.shadow_size = 10
	sb.shadow_offset = Vector2(0, 4)
	return sb
