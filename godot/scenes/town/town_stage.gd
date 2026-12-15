extends Control
## 1920x1080 Cinematic Rainy 2000 Town Visual Novel Stage ("按需切入的驻城照面舞台").
## Includes a live A/B Art Direction Comparator (press Tab or click top-right switcher):
##   - Option A ("hd2d_a"): Modern crisp zero-fringe HD-2D pixel sprite over 1080p cinema stage
##   - Option B ("impasto_b"): Disco-Elysium-inspired framed literary impasto oil portrait (zero cutout)

signal request_return_to_map()

var _serif_font: Font
var _sans_font: Font
var _rain_layer: Control
var _body_label: Label
var _choice_box: VBoxContainer
var _portrait_a_root: Control
var _portrait_b_root: Control
var _btn_mode_a: Button
var _btn_mode_b: Button
var _mode_caption: Label

var _art_mode: String = "hd2d_a" # "hd2d_a" | "impasto_b"
var _rain_drops: Array = []
var _rng: DeterministicRng = DeterministicRng.new(20001012)
var _full_text: String = ""
var _reveal_chars: float = 999.0


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	_serif_font = GameSession.get_serif_font()
	_sans_font = GameSession.get_sans_font()
	_build_stage()
	_init_rain()
	set_art_probe_mode("hd2d_a")
	set_dialogue(
		"强哥把搪瓷缸往潮湿的石阶上一墩，抬手抹了把帽檐上的雨雾：\n「义乌老摊位这批货价钱松动了，往西拉到景德镇和南昌转手，扣掉过路费还能留一口气。你要是顺道，我把老车队的拼货位留一半给你。」",
		false
	)


func _unhandled_input(event: InputEvent) -> void:
	if not visible:
		return
	if event is InputEventKey:
		var ke: InputEventKey = event
		if ke.pressed and not ke.echo:
			if ke.keycode == KEY_TAB:
				set_art_probe_mode("impasto_b" if _art_mode == "hd2d_a" else "hd2d_a")
				get_viewport().set_input_as_handled()
			elif ke.keycode == KEY_ESCAPE:
				request_return_to_map.emit()
				get_viewport().set_input_as_handled()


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


func set_art_probe_mode(mode_id: String) -> void:
	_art_mode = "impasto_b" if mode_id == "impasto_b" else "hd2d_a"
	if _portrait_a_root:
		_portrait_a_root.visible = (_art_mode == "hd2d_a")
	if _portrait_b_root:
		_portrait_b_root.visible = (_art_mode == "impasto_b")
	if _btn_mode_a and _btn_mode_b:
		var a_on: bool = (_art_mode == "hd2d_a")
		_btn_mode_a.add_theme_stylebox_override("normal", _cinema_box(
			Color(0.68, 0.26, 0.19, 0.95) if a_on else Color(0.10, 0.11, 0.13, 0.85),
			Color(0.95, 0.80, 0.54, 0.90) if a_on else Color(0.45, 0.42, 0.38, 0.55), 1, 5
		))
		_btn_mode_b.add_theme_stylebox_override("normal", _cinema_box(
			Color(0.68, 0.26, 0.19, 0.95) if not a_on else Color(0.10, 0.11, 0.13, 0.85),
			Color(0.95, 0.80, 0.54, 0.90) if not a_on else Color(0.45, 0.42, 0.38, 0.55), 1, 5
		))
	if _mode_caption:
		if _art_mode == "hd2d_a":
			_mode_caption.text = "当前：方案 A · HD-2D 现代高精像素人物（整数倍锐利渲染，零白边）· 按 Tab 切换对照"
		else:
			_mode_caption.text = "当前：方案 B · 风格化厚涂油画肖像框（装帧融合，零抠图白边）· 按 Tab 切换对照"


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
	# 1. Full 1920x1080 cinematic rainy year-2000 county coach station backdrop
	var bg: TextureRect = TextureRect.new()
	bg.texture = load("res://assets/hd/towns/station_2000_rain_hd.png")
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	add_child(bg)

	# 2. Subtle atmospheric bottom cinema gradient scrim so portrait & dialogue breathe naturally
	var scrim: TextureRect = TextureRect.new()
	var grad: Gradient = Gradient.new()
	grad.colors = PackedColorArray([
		Color(0.05, 0.06, 0.08, 0.18),
		Color(0.05, 0.06, 0.08, 0.04),
		Color(0.04, 0.05, 0.07, 0.52),
		Color(0.03, 0.04, 0.06, 0.88),
	])
	grad.offsets = PackedFloat32Array([0.0, 0.35, 0.72, 1.0])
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

	# 3. Layered cinema diagonal rain streaks
	_rain_layer = Control.new()
	_rain_layer.set_anchors_preset(Control.PRESET_FULL_RECT)
	_rain_layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_rain_layer.draw.connect(_draw_rain)
	add_child(_rain_layer)

	# 4. Top-left calm editorial location plate
	var loc_panel: PanelContainer = PanelContainer.new()
	loc_panel.position = Vector2(44, 34)
	loc_panel.add_theme_stylebox_override("panel", _cinema_box(Color(0.07, 0.08, 0.10, 0.82), Color(0.78, 0.62, 0.38, 0.55), 1, 4))
	add_child(loc_panel)

	var loc_lbl: Label = Label.new()
	loc_lbl.text = "2000 年 1 月  ·  义乌长途汽车站  ·  雨后黄昏"
	loc_lbl.add_theme_font_override("font", _serif_font)
	loc_lbl.add_theme_font_size_override("font_size", 21)
	loc_lbl.add_theme_color_override("font_color", Color(0.94, 0.90, 0.82))
	loc_panel.add_child(loc_lbl)

	# 5. Top-right Live A/B Art Direction Probe Switcher
	var probe_col: VBoxContainer = VBoxContainer.new()
	probe_col.position = Vector2(1240, 32)
	probe_col.size = Vector2(636, 92)
	probe_col.add_theme_constant_override("separation", 6)
	add_child(probe_col)

	var probe_row: HBoxContainer = HBoxContainer.new()
	probe_row.alignment = BoxContainer.ALIGNMENT_END
	probe_row.add_theme_constant_override("separation", 10)
	probe_col.add_child(probe_row)

	_btn_mode_a = _make_probe_btn("方案 A · HD-2D 高精现代像素")
	_btn_mode_a.pressed.connect(func() -> void: set_art_probe_mode("hd2d_a"))
	probe_row.add_child(_btn_mode_a)

	_btn_mode_b = _make_probe_btn("方案 B · 厚涂油画肖像框")
	_btn_mode_b.pressed.connect(func() -> void: set_art_probe_mode("impasto_b"))
	probe_row.add_child(_btn_mode_b)

	_mode_caption = Label.new()
	_mode_caption.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_mode_caption.add_theme_font_override("font", _sans_font)
	_mode_caption.add_theme_font_size_override("font_size", 15)
	_mode_caption.add_theme_color_override("font_color", Color(0.88, 0.82, 0.72, 0.92))
	_mode_caption.add_theme_color_override("font_outline_color", Color(0.04, 0.05, 0.07, 0.9))
	_mode_caption.add_theme_constant_override("outline_size", 4)
	probe_col.add_child(_mode_caption)

	# 6A. Option A: Modern Zero-Fringe HD-2D Pixel Bust (exact 3x Nearest scale, stands cleanly in shadowed arcade)
	_portrait_a_root = Control.new()
	_portrait_a_root.name = "PortraitOptionA_HD2D"
	_portrait_a_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	_portrait_a_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_portrait_a_root)

	var px_tex: Texture2D = load("res://assets/hd/portraits/qiang_2000_hd2d_a.png")
	var portrait_a: TextureRect = TextureRect.new()
	portrait_a.texture = px_tex
	# CRITICAL: Nearest ONLY on the HD-2D pixel sprite so pixel clusters stay razor-sharp at 3x!
	portrait_a.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	portrait_a.stretch_mode = TextureRect.STRETCH_SCALE
	portrait_a.position = Vector2(96, 128)
	portrait_a.size = Vector2(px_tex.get_width() * 3.0, px_tex.get_height() * 3.0) if px_tex else Vector2(681, 711)
	_portrait_a_root.add_child(portrait_a)

	# 6B. Option B: Literary Impasto Oil Portrait inside Physical Dark-Walnut & Antique-Brass Frame (Disco Elysium spirit)
	_portrait_b_root = Control.new()
	_portrait_b_root.name = "PortraitOptionB_ImpastoFrame"
	_portrait_b_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	_portrait_b_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_portrait_b_root)

	var frame_outer: PanelContainer = PanelContainer.new()
	frame_outer.position = Vector2(96, 302)
	frame_outer.size = Vector2(404, 462)
	frame_outer.custom_minimum_size = Vector2(404, 462)
	var frame_sb: StyleBoxFlat = _cinema_box(Color(0.08, 0.07, 0.07, 0.96), Color(0.76, 0.60, 0.34, 0.85), 2, 3)
	frame_sb.content_margin_left = 14
	frame_sb.content_margin_right = 14
	frame_sb.content_margin_top = 14
	frame_sb.content_margin_bottom = 12
	frame_sb.shadow_size = 24
	frame_sb.shadow_offset = Vector2(0, 12)
	frame_outer.add_theme_stylebox_override("panel", frame_sb)
	_portrait_b_root.add_child(frame_outer)

	var frame_col: VBoxContainer = VBoxContainer.new()
	frame_col.add_theme_constant_override("separation", 10)
	frame_outer.add_child(frame_col)

	var portrait_b: TextureRect = TextureRect.new()
	portrait_b.texture = load("res://assets/hd/portraits/qiang_2000_impasto_b.png")
	portrait_b.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	portrait_b.custom_minimum_size = Vector2(376, 376)
	portrait_b.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	frame_col.add_child(portrait_b)

	var plate: Label = Label.new()
	plate.text = "强 哥  ·  义 乌 老 货 运"
	plate.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	plate.add_theme_font_override("font", _serif_font)
	plate.add_theme_font_size_override("font_size", 20)
	plate.add_theme_color_override("font_color", Color(0.88, 0.78, 0.58))
	frame_col.add_child(plate)

	# 7. Bottom Literary Cinema Dialogue Bar (full crisp 1080p Noto Serif SC typography)
	var dlg_box: PanelContainer = PanelContainer.new()
	dlg_box.position = Vector2(88, 788)
	dlg_box.size = Vector2(1744, 248)
	var dlg_sb: StyleBoxFlat = _cinema_box(Color(0.06, 0.07, 0.09, 0.92), Color(0.78, 0.64, 0.42, 0.62), 1, 6)
	dlg_sb.border_width_top = 2
	dlg_sb.content_margin_left = 34
	dlg_sb.content_margin_right = 34
	dlg_sb.content_margin_top = 24
	dlg_sb.content_margin_bottom = 24
	dlg_box.add_theme_stylebox_override("panel", dlg_sb)
	add_child(dlg_box)

	var hbox: HBoxContainer = HBoxContainer.new()
	hbox.add_theme_constant_override("separation", 36)
	dlg_box.add_child(hbox)

	var text_col: VBoxContainer = VBoxContainer.new()
	text_col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	text_col.add_theme_constant_override("separation", 12)
	hbox.add_child(text_col)

	var speaker: Label = Label.new()
	speaker.text = "强哥  ·  车站老货运"
	speaker.add_theme_font_override("font", _serif_font)
	speaker.add_theme_font_size_override("font_size", 24)
	speaker.add_theme_color_override("font_color", Color(0.95, 0.77, 0.44))
	text_col.add_child(speaker)

	_body_label = Label.new()
	_body_label.autowrap_mode = TextServer.AUTOWRAP_ARBITRARY
	_body_label.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_body_label.add_theme_font_override("font", _serif_font)
	_body_label.add_theme_font_size_override("font_size", 26)
	_body_label.add_theme_color_override("font_color", Color(0.94, 0.91, 0.85))
	text_col.add_child(_body_label)

	# Right-side refined narrative choices
	_choice_box = VBoxContainer.new()
	_choice_box.custom_minimum_size = Vector2(456, 0)
	_choice_box.alignment = BoxContainer.ALIGNMENT_CENTER
	_choice_box.add_theme_constant_override("separation", 14)
	hbox.add_child(_choice_box)

	var opt1: Button = _make_choice_btn("壹 · 接下这趟拼货（留一份人情）")
	opt1.pressed.connect(func() -> void:
		GameSession.ledger_entries.append("义乌客站雨夜：替强哥接了半车拼货，情分记在心头。")
		set_dialogue("强哥笑着拍了拍你的肩，转身朝货场大嗓门喊车：\n「爽快！这趟人情我记着。等到了景德镇，提我名字找窑口的苏晓岚，能省你半天问路功夫。」", true)
	)
	_choice_box.add_child(opt1)

	var opt2: Button = _make_choice_btn("贰 · 告辞，回到桌上公路图志")
	opt2.pressed.connect(func() -> void: request_return_to_map.emit())
	_choice_box.add_child(opt2)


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
			"alpha": 0.14 + 0.22 * depth,
		})


func _draw_rain() -> void:
	for r in _rain_drops:
		var p: Vector2 = Vector2(float(r["x"]), float(r["y"]))
		var l: float = float(r["len"])
		_rain_layer.draw_line(
			p,
			p + Vector2(-l * 0.22, l),
			Color(0.80, 0.88, 0.94, float(r["alpha"])),
			1.3,
			true
		)


func _make_probe_btn(label_str: String) -> Button:
	var b: Button = Button.new()
	b.text = label_str
	b.focus_mode = Control.FOCUS_NONE
	b.add_theme_font_override("font", _sans_font)
	b.add_theme_font_size_override("font_size", 17)
	b.add_theme_color_override("font_color", Color(0.96, 0.93, 0.86))
	b.add_theme_stylebox_override("normal", _cinema_box(Color(0.10, 0.11, 0.13, 0.86), Color(0.55, 0.50, 0.42, 0.65), 1, 5))
	b.add_theme_stylebox_override("hover", _cinema_box(Color(0.22, 0.20, 0.18, 0.92), Color(0.95, 0.80, 0.54), 1, 5))
	return b


func _make_choice_btn(label_str: String) -> Button:
	var b: Button = Button.new()
	b.text = label_str
	b.focus_mode = Control.FOCUS_NONE
	b.alignment = HORIZONTAL_ALIGNMENT_LEFT
	b.add_theme_font_override("font", _serif_font)
	b.add_theme_font_size_override("font_size", 21)
	b.add_theme_color_override("font_color", Color(0.95, 0.92, 0.86))
	b.add_theme_color_override("font_hover_color", Color(1.0, 0.85, 0.54))
	b.add_theme_stylebox_override("normal", _cinema_box(Color(0.12, 0.14, 0.16, 0.92), Color(0.52, 0.46, 0.38, 0.70), 1, 5))
	b.add_theme_stylebox_override("hover", _cinema_box(Color(0.20, 0.28, 0.25, 0.96), Color(0.95, 0.77, 0.44), 1, 5))
	b.add_theme_stylebox_override("pressed", _cinema_box(Color(0.68, 0.26, 0.19), Color(0.98, 0.94, 0.88), 1, 5))
	return b


func _cinema_box(fill: Color, border: Color, bw: int, radius: int) -> StyleBoxFlat:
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
	sb.content_margin_left = 18
	sb.content_margin_right = 18
	sb.content_margin_top = 12
	sb.content_margin_bottom = 12
	sb.shadow_color = Color(0.02, 0.02, 0.03, 0.45)
	sb.shadow_size = 12
	sb.shadow_offset = Vector2(0, 5)
	return sb
