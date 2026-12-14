extends Control
## Full-screen 640x360 Pixel Town Visual Novel Stage ("按需切入的驻城照面舞台").
## Full-bleed pixel town scene + animated pixel rain + transparent half-body pixel portrait + bottom VN bar.

signal request_return_to_map()

var _font: Font
var _rain_layer: Control
var _body_label: Label
var _choice_box: VBoxContainer
var _rain_drops: Array = []
var _rng: DeterministicRng = DeterministicRng.new(20001012)
var _full_text: String = ""
var _reveal_chars: float = 999.0


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	_font = load("res://assets/fonts/fusion-pixel-12px-proportional-zh_hans.ttf")
	_build_stage()
	_init_rain()
	set_dialogue(
		"强哥把搪瓷缸往石阶上一墩，抹了把雨雾：\n「义乌老摊位这批货价钱松了，往西拉到景德镇和南昌转手，扣掉过路费还能留一口气。你要是顺道，我把老车队的拼货位留一半给你。」",
		false
	)


func _process(delta: float) -> void:
	if not visible:
		return
	if _reveal_chars < float(_full_text.length()):
		_reveal_chars = minf(float(_full_text.length()), _reveal_chars + delta * 34.0)
		_body_label.visible_characters = int(_reveal_chars)

	for r in _rain_drops:
		r["x"] = fposmod(float(r["x"]) - delta * 42.0, 640.0)
		r["y"] = fposmod(float(r["y"]) + delta * float(r["sp"]), 360.0)
	_rain_layer.queue_redraw()


func set_dialogue(text_str: String, animate: bool = true) -> void:
	_full_text = text_str
	_body_label.text = _full_text
	if animate:
		_reveal_chars = 0.0
		_body_label.visible_characters = 0
	else:
		_reveal_chars = float(_full_text.length())
		_body_label.visible_characters = -1


func _build_stage() -> void:
	# 1. Full-screen pixel county bus station backdrop
	var bg: TextureRect = TextureRect.new()
	bg.texture = load("res://assets/pixel/towns/station_2000_rain.png")
	bg.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.stretch_mode = TextureRect.STRETCH_SCALE
	add_child(bg)

	# 2. Live slanted pixel rain layer over backdrop
	_rain_layer = Control.new()
	_rain_layer.set_anchors_preset(Control.PRESET_FULL_RECT)
	_rain_layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_rain_layer.draw.connect(_draw_rain)
	add_child(_rain_layer)

	# 3. Top-left minimal scene location stamp (NOT a web header!)
	var loc_panel: PanelContainer = PanelContainer.new()
	loc_panel.position = Vector2(12, 10)
	loc_panel.add_theme_stylebox_override("panel", _pixel_box(Color(0.11, 0.11, 0.13, 0.88), Color(0.71, 0.26, 0.20), 1))
	add_child(loc_panel)

	var loc_lbl: Label = Label.new()
	loc_lbl.text = " 2000年1月 · 义乌长途汽车站 · 雨后黄昏 "
	loc_lbl.add_theme_font_override("font", _font)
	loc_lbl.add_theme_font_size_override("font_size", 12)
	loc_lbl.add_theme_color_override("font_color", Color(0.93, 0.90, 0.82))
	loc_panel.add_child(loc_lbl)

	# 4. Large pixel half-body portrait standing directly IN the scene (zero passport-photo box!)
	var portrait: TextureRect = TextureRect.new()
	portrait.texture = load("res://assets/pixel/portraits/qiang_2000.png")
	portrait.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	portrait.position = Vector2(22, 100)
	portrait.size = Vector2(128, 160)
	portrait.stretch_mode = TextureRect.STRETCH_KEEP
	add_child(portrait)

	# 5. Bottom cinema / VN pixel dialogue box (high contrast warm paper ink on dark cinema backing)
	var dlg_box: PanelContainer = PanelContainer.new()
	dlg_box.position = Vector2(14, 248)
	dlg_box.size = Vector2(612, 100)
	dlg_box.add_theme_stylebox_override("panel", _pixel_box(Color(0.10, 0.10, 0.12, 0.93), Color(0.84, 0.78, 0.66), 2))
	add_child(dlg_box)

	var hbox: HBoxContainer = HBoxContainer.new()
	hbox.add_theme_constant_override("separation", 10)
	dlg_box.add_child(hbox)

	var text_col: VBoxContainer = VBoxContainer.new()
	text_col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	text_col.add_theme_constant_override("separation", 4)
	hbox.add_child(text_col)

	var speaker: Label = Label.new()
	speaker.text = "【 强哥 · 车站老货运 】"
	speaker.add_theme_font_override("font", _font)
	speaker.add_theme_font_size_override("font_size", 12)
	speaker.add_theme_color_override("font_color", Color(0.95, 0.76, 0.42))
	text_col.add_child(speaker)

	_body_label = Label.new()
	_body_label.autowrap_mode = TextServer.AUTOWRAP_ARBITRARY
	_body_label.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_body_label.add_theme_font_override("font", _font)
	_body_label.add_theme_font_size_override("font_size", 12)
	_body_label.add_theme_color_override("font_color", Color(0.94, 0.91, 0.85))
	text_col.add_child(_body_label)

	# Right-side tactile choices inside bottom bar
	_choice_box = VBoxContainer.new()
	_choice_box.custom_minimum_size = Vector2(182, 0)
	_choice_box.alignment = BoxContainer.ALIGNMENT_CENTER
	_choice_box.add_theme_constant_override("separation", 6)
	hbox.add_child(_choice_box)

	var opt1: Button = _make_choice_btn("壹 · 接下这趟拼货（+人情）")
	opt1.pressed.connect(func() -> void:
		GameSession.ledger_entries.append("义乌客站雨夜：替强哥接了半车拼货，情分记在心头。")
		set_dialogue("强哥拍了拍你的肩膀，转身往货场喊车：\n「爽快！这趟人情我记着。等到了景德镇，拿我名字找窑口的苏晓岚，能省你半天问路功夫。」", true)
	)
	_choice_box.add_child(opt1)

	var opt2: Button = _make_choice_btn("贰 · 告辞，回到公路图志")
	opt2.pressed.connect(func() -> void: request_return_to_map.emit())
	_choice_box.add_child(opt2)


func _init_rain() -> void:
	_rain_drops.clear()
	for i in range(48):
		_rain_drops.append({
			"x": _rng.next_float() * 640.0,
			"y": _rng.next_float() * 360.0,
			"sp": 110.0 + _rng.next_float() * 90.0,
		})


func _draw_rain() -> void:
	for r in _rain_drops:
		var p: Vector2 = Vector2(floor(float(r["x"])), floor(float(r["y"])))
		_rain_layer.draw_line(p, p + Vector2(-4, 11), Color(0.78, 0.86, 0.90, 0.38), 1.0)


func _make_choice_btn(label_str: String) -> Button:
	var b: Button = Button.new()
	b.text = label_str
	b.focus_mode = Control.FOCUS_NONE
	b.alignment = HORIZONTAL_ALIGNMENT_LEFT
	b.add_theme_font_override("font", _font)
	b.add_theme_font_size_override("font_size", 12)
	b.add_theme_color_override("font_color", Color(0.95, 0.92, 0.84))
	b.add_theme_color_override("font_hover_color", Color(0.98, 0.84, 0.52))
	b.add_theme_stylebox_override("normal", _pixel_box(Color(0.17, 0.21, 0.22), Color(0.55, 0.52, 0.45), 1))
	b.add_theme_stylebox_override("hover", _pixel_box(Color(0.24, 0.34, 0.30), Color(0.95, 0.76, 0.42), 1))
	b.add_theme_stylebox_override("pressed", _pixel_box(Color(0.71, 0.26, 0.20), Color(0.95, 0.92, 0.84), 1))
	return b


func _pixel_box(fill: Color, border: Color, bw: int) -> StyleBoxFlat:
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = fill
	sb.border_color = border
	sb.border_width_left = bw
	sb.border_width_right = bw
	sb.border_width_top = bw
	sb.border_width_bottom = bw
	sb.content_margin_left = 8
	sb.content_margin_right = 8
	sb.content_margin_top = 6
	sb.content_margin_bottom = 6
	sb.anti_aliasing = false
	return sb
