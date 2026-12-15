extends Control
## 1920x1080 Cinematic Rainy 2000 Town Visual Novel Stage ("按需切入的驻城照面舞台").
## Upgraded v4.1 Anti-AI Ink-Line & Flat-Wash Character Comparator (press Tab or click top-right tabs):
##   1. "ink_card_1":   老连环画蘸水笔淡彩 · 手记撕边棉纸速写卡 (Lianhuanhua dip-pen wash on rag-paper card)
##   2. "ink_cutout_2": 清线扁平块面 · 零白边直立绘 (Ligne Claire flat cel standing bust, dusk-tinted)
##   3. "ink_sketch_3": 粗墨线留白速写 · 手记撕边棉纸速写卡 (Literary journal dry-pen & 2-tone wash)
## Includes refined bookplate double-rule stationery dialogue UI & CJK-safe smart line wrapping.

signal request_return_to_map()

const MODE_ORDER: PackedStringArray = ["ink_card_1", "ink_cutout_2", "ink_sketch_3"]

var _serif_font: Font
var _sans_font: Font
var _dark_paper_tex: Texture2D
var _rain_layer: Control
var _body_label: Label
var _choice_box: VBoxContainer
var _portrait_roots: Dictionary = {}
var _mode_buttons: Dictionary = {}
var _mode_caption: Label
var _folio_ornament: Control
var _loc_ornament: Control

var _art_mode: String = "ink_card_1"
var _rain_drops: Array = []
var _rng: DeterministicRng = DeterministicRng.new(20001012)
var _full_text: String = ""
var _reveal_chars: float = 999.0


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	_serif_font = GameSession.get_serif_font()
	_sans_font = GameSession.get_sans_font()
	_dark_paper_tex = load("res://assets/hd/ui/folio_dark_paper.png")
	_build_stage()
	_init_rain()
	set_art_probe_mode("ink_card_1")
	set_dialogue(
		"强哥把搪瓷缸往潮湿的石阶上一墩，抬手抹了把额前的雨雾：\n「义乌老摊位这批货价钱松动了，往西拉到景德镇和南昌转手，扣掉过路费还能留一口气。你要是顺道，我把老车队的拼货位留一半给你。」",
		false
	)


func _unhandled_input(event: InputEvent) -> void:
	if not visible:
		return
	if event is InputEventKey:
		var ke: InputEventKey = event
		if ke.pressed and not ke.echo:
			if ke.keycode == KEY_TAB:
				var idx: int = MODE_ORDER.find(_art_mode)
				var next_mode: String = MODE_ORDER[(idx + 1) % MODE_ORDER.size()]
				set_art_probe_mode(next_mode)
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
	if not MODE_ORDER.has(mode_id):
		mode_id = "ink_card_1"
	_art_mode = mode_id

	for key in MODE_ORDER:
		var root_node: Control = _portrait_roots.get(key)
		if root_node:
			root_node.visible = (key == _art_mode)
		var btn: Button = _mode_buttons.get(key)
		if btn:
			var active: bool = (key == _art_mode)
			btn.add_theme_stylebox_override("normal", _bookmark_tab_style(active))
			btn.add_theme_color_override(
				"font_color",
				Color(0.98, 0.94, 0.85) if active else Color(0.76, 0.72, 0.65)
			)

	if _mode_caption:
		match _art_mode:
			"ink_card_1":
				_mode_caption.text = "当前：壹 · 老连环画蘸水笔淡彩（撕边棉纸手记卡，零抠图违和）· 按 Tab 切换"
			"ink_cutout_2":
				_mode_caption.text = "当前：贰 · 清线扁平块面直立绘（《80 Days》/《三伏》风，冷雨环境融光）· 按 Tab 切换"
			_:
				_mode_caption.text = "当前：叁 · 粗墨线留白速写（旧文学刊物插画，棉纸本色作面光）· 按 Tab 切换"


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

	# 2. Atmospheric bottom + subtle top cinema gradient scrim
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

	# 3. Layered cinema diagonal rain streaks (rendered behind paper card & UI folio)
	_rain_layer = Control.new()
	_rain_layer.set_anchors_preset(Control.PRESET_FULL_RECT)
	_rain_layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_rain_layer.draw.connect(_draw_rain)
	add_child(_rain_layer)

	# 4. Portraits (placed cleanly BEFORE the bottom dialogue folio so cutout hem tucks naturally behind it!)
	_build_portrait_probes()

	# 5. Top-left refined editorial location plate (zero-margin outer frame + generous inner MarginContainer)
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

	var loc_lbl: Label = Label.new()
	loc_lbl.text = "二〇〇〇年一月  ·  义乌长途汽车站  ·  雨后黄昏"
	loc_lbl.add_theme_font_override("font", _serif_font)
	loc_lbl.add_theme_font_size_override("font_size", 20)
	loc_lbl.add_theme_color_override("font_color", Color(0.93, 0.89, 0.80))
	loc_row.add_child(loc_lbl)

	_loc_ornament = Control.new()
	_loc_ornament.set_anchors_preset(Control.PRESET_FULL_RECT)
	_loc_ornament.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_loc_ornament.draw.connect(func() -> void:
		_draw_editorial_frame(_loc_ornament, Color(0.75, 0.62, 0.40, 0.58), Color(0.75, 0.62, 0.40, 0.22), 5.0, 9.0)
	)
	loc_panel.add_child(_loc_ornament)

	# 6. Top-right refined 3-tab bookmark probe switcher
	var probe_col: VBoxContainer = VBoxContainer.new()
	probe_col.position = Vector2(1136, 28)
	probe_col.size = Vector2(740, 92)
	probe_col.add_theme_constant_override("separation", 8)
	add_child(probe_col)

	var probe_row: HBoxContainer = HBoxContainer.new()
	probe_row.alignment = BoxContainer.ALIGNMENT_END
	probe_row.add_theme_constant_override("separation", 8)
	probe_col.add_child(probe_row)

	var tab_defs: Array = [
		["ink_card_1", "壹 · 连环画淡彩卡"],
		["ink_cutout_2", "贰 · 清线净边立绘"],
		["ink_sketch_3", "叁 · 粗墨留白速写"],
	]
	for td in tab_defs:
		var mode_key: String = str(td[0])
		var b: Button = _make_probe_btn(str(td[1]))
		b.pressed.connect(func() -> void: set_art_probe_mode(mode_key))
		probe_row.add_child(b)
		_mode_buttons[mode_key] = b

	_mode_caption = Label.new()
	_mode_caption.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_mode_caption.add_theme_font_override("font", _sans_font)
	_mode_caption.add_theme_font_size_override("font_size", 15)
	_mode_caption.add_theme_color_override("font_color", Color(0.86, 0.81, 0.72, 0.92))
	_mode_caption.add_theme_color_override("font_outline_color", Color(0.03, 0.04, 0.06, 0.92))
	_mode_caption.add_theme_constant_override("outline_size", 4)
	probe_col.add_child(_mode_caption)

	# 7. Refined Editorial Bookplate Narrative Folio (zero-margin outer panel + inner MarginContainer so brass frame NEVER clips text!)
	var dlg_box: PanelContainer = PanelContainer.new()
	dlg_box.position = Vector2(84, 774)
	dlg_box.size = Vector2(1752, 260)
	dlg_box.add_theme_stylebox_override("panel", _textured_dark_box(0, 0, 0, 0))
	add_child(dlg_box)

	var dlg_margin: MarginContainer = MarginContainer.new()
	dlg_margin.add_theme_constant_override("margin_left", 48)
	dlg_margin.add_theme_constant_override("margin_right", 42)
	dlg_margin.add_theme_constant_override("margin_top", 38)
	dlg_margin.add_theme_constant_override("margin_bottom", 30)
	dlg_box.add_child(dlg_margin)

	# Delicate double hairline brass frame + L-corner brackets + column hairline along TRUE outer edges
	_folio_ornament = Control.new()
	_folio_ornament.set_anchors_preset(Control.PRESET_FULL_RECT)
	_folio_ornament.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_folio_ornament.draw.connect(_draw_folio_ornament)
	dlg_box.add_child(_folio_ornament)

	var hbox: HBoxContainer = HBoxContainer.new()
	hbox.add_theme_constant_override("separation", 64)
	dlg_margin.add_child(hbox)

	var text_col: VBoxContainer = VBoxContainer.new()
	text_col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	text_col.alignment = BoxContainer.ALIGNMENT_CENTER
	text_col.add_theme_constant_override("separation", 10)
	hbox.add_child(text_col)

	_body_label = Label.new()
	# CRITICAL: AUTOWRAP_WORD_SMART respects CJK kinsoku punctuation rules so commas/periods NEVER start a line!
	_body_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_body_label.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_body_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_body_label.add_theme_font_override("font", _serif_font)
	_body_label.add_theme_font_size_override("font_size", 25)
	_body_label.add_theme_constant_override("line_spacing", 12)
	_body_label.add_theme_color_override("font_color", Color(0.94, 0.91, 0.85))
	text_col.add_child(_body_label)

	# Right-side refined narrative choice strips (editorial book-strip aesthetic, zero plain web buttons)
	_choice_box = VBoxContainer.new()
	_choice_box.custom_minimum_size = Vector2(490, 0)
	_choice_box.alignment = BoxContainer.ALIGNMENT_CENTER
	_choice_box.add_theme_constant_override("separation", 16)
	hbox.add_child(_choice_box)

	var opt1: Button = _make_choice_btn("壹", "接下这趟拼货（留一份人情）")
	opt1.pressed.connect(func() -> void:
		GameSession.ledger_entries.append("义乌客站雨夜：替强哥接了半车拼货，情分记在心头。")
		set_dialogue("强哥把搪瓷缸揣回兜里，转身朝雨里的货场挥了挥手：\n「爽快！这趟人情我记着。等到了景德镇，提我名字找窑口的苏晓岚，能省你半天问路功夫。」", true)
	)
	_choice_box.add_child(opt1)

	var opt2: Button = _make_choice_btn("贰", "告辞，回到桌上公路图志")
	opt2.pressed.connect(func() -> void: request_return_to_map.emit())
	_choice_box.add_child(opt2)

	# 8. Overlapping Bookplate Speaker Nameplate Tab perched cleanly on top-left ridge of dialogue folio
	var plate_box: PanelContainer = PanelContainer.new()
	plate_box.position = Vector2(120, 742)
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
	plate_box.add_theme_stylebox_override("panel", plate_sb)
	add_child(plate_box)

	var plate_row: HBoxContainer = HBoxContainer.new()
	plate_row.add_theme_constant_override("separation", 14)
	plate_box.add_child(plate_row)

	var seal_bar: ColorRect = ColorRect.new()
	seal_bar.custom_minimum_size = Vector2(4, 26)
	seal_bar.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	seal_bar.color = Color(0.76, 0.28, 0.20, 0.96)
	plate_row.add_child(seal_bar)

	var sp_name: Label = Label.new()
	sp_name.text = "强 哥"
	sp_name.add_theme_font_override("font", _serif_font)
	sp_name.add_theme_font_size_override("font_size", 25)
	sp_name.add_theme_color_override("font_color", Color(0.96, 0.84, 0.56))
	plate_row.add_child(sp_name)

	var sp_role: Label = Label.new()
	sp_role.text = "·   车站老货运"
	sp_role.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	sp_role.add_theme_font_override("font", _serif_font)
	sp_role.add_theme_font_size_override("font_size", 19)
	sp_role.add_theme_color_override("font_color", Color(0.76, 0.72, 0.65))
	plate_row.add_child(sp_role)


func _build_portrait_probes() -> void:
	# Probe 1: Lianhuanhua dip-pen wash on organic deckled cotton rag-paper sketchbook card
	var root1: Control = Control.new()
	root1.name = "PortraitProbe1_InkCard"
	root1.set_anchors_preset(Control.PRESET_FULL_RECT)
	root1.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root1)

	var card1: TextureRect = TextureRect.new()
	card1.texture = load("res://assets/hd/portraits/qiang_2000_ink_card_1.png")
	card1.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	card1.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	card1.position = Vector2(78, 108)
	card1.size = Vector2(496, 624)
	card1.pivot_offset = card1.size * 0.5
	card1.rotation = deg_to_rad(-1.15)
	# Subtle dusk ambience integration so warm cotton paper sits naturally inside rainy twilight
	card1.modulate = Color(0.93, 0.94, 0.96, 1.0)
	root1.add_child(card1)
	_portrait_roots["ink_card_1"] = root1

	# Probe 2: Ligne Claire flat cel zero-fringe standing bust tucked behind dialogue folio rim
	var root2: Control = Control.new()
	root2.name = "PortraitProbe2_InkCutout"
	root2.set_anchors_preset(Control.PRESET_FULL_RECT)
	root2.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root2)

	var cut2: TextureRect = TextureRect.new()
	cut2.texture = load("res://assets/hd/portraits/qiang_2000_ink_cutout_2.png")
	cut2.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	cut2.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	cut2.position = Vector2(90, 232)
	cut2.size = Vector2(562, 648)
	# Harmonize flat cel colors with cool rainy twilight so character belongs to the scene!
	cut2.modulate = Color(0.84, 0.89, 0.94, 1.0)
	root2.add_child(cut2)
	_portrait_roots["ink_cutout_2"] = root2

	# Probe 3: Literary journal dry-pen & 2-tone wash on deckled rag-paper sketchbook card
	var root3: Control = Control.new()
	root3.name = "PortraitProbe3_InkSketch"
	root3.set_anchors_preset(Control.PRESET_FULL_RECT)
	root3.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root3)

	var card3: TextureRect = TextureRect.new()
	card3.texture = load("res://assets/hd/portraits/qiang_2000_ink_sketch_3.png")
	card3.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	card3.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	card3.position = Vector2(78, 108)
	card3.size = Vector2(496, 624)
	card3.pivot_offset = card3.size * 0.5
	card3.rotation = deg_to_rad(-1.15)
	card3.modulate = Color(0.93, 0.95, 0.97, 1.0)
	root3.add_child(card3)
	_portrait_roots["ink_sketch_3"] = root3


func _draw_folio_ornament() -> void:
	_draw_editorial_frame(
		_folio_ornament,
		Color(0.78, 0.64, 0.40, 0.68),
		Color(0.78, 0.64, 0.40, 0.24),
		8.0,
		16.0
	)
	# Subtle vertical brass hairline separating prose column and right choice strips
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
	# Crisp outer hairline + subtle inset inner bookplate rule
	ctrl.draw_rect(Rect2(Vector2(0.5, 0.5), sz - Vector2(1.0, 1.0)), outer_col, false, 1.0)
	ctrl.draw_rect(
		Rect2(Vector2(inset, inset), sz - Vector2(inset * 2.0, inset * 2.0)),
		inner_col,
		false,
		1.0
	)
	# Traditional delicate brass corner brackets
	var c_col: Color = Color(outer_col.r, outer_col.g, outer_col.b, minf(1.0, outer_col.a + 0.25))
	var o: float = inset
	var r: float = sz.x - inset
	var b: float = sz.y - inset
	# Top-left
	ctrl.draw_line(Vector2(o, o), Vector2(o + corner_len, o), c_col, 2.0)
	ctrl.draw_line(Vector2(o, o), Vector2(o, o + corner_len), c_col, 2.0)
	# Top-right
	ctrl.draw_line(Vector2(r, o), Vector2(r - corner_len, o), c_col, 2.0)
	ctrl.draw_line(Vector2(r, o), Vector2(r, o + corner_len), c_col, 2.0)
	# Bottom-left
	ctrl.draw_line(Vector2(o, b), Vector2(o + corner_len, b), c_col, 2.0)
	ctrl.draw_line(Vector2(o, b), Vector2(o, b - corner_len), c_col, 2.0)
	# Bottom-right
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


func _bookmark_tab_style(active: bool) -> StyleBoxFlat:
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = Color(0.11, 0.12, 0.14, 0.94) if active else Color(0.06, 0.07, 0.09, 0.80)
	sb.border_color = Color(0.76, 0.30, 0.22, 0.96) if active else Color(0.45, 0.41, 0.35, 0.45)
	sb.border_width_top = 3 if active else 1
	sb.border_width_bottom = 1
	sb.border_width_left = 1
	sb.border_width_right = 1
	sb.content_margin_left = 16
	sb.content_margin_right = 16
	sb.content_margin_top = 9
	sb.content_margin_bottom = 9
	return sb


func _make_probe_btn(label_str: String) -> Button:
	var b: Button = Button.new()
	b.text = label_str
	b.focus_mode = Control.FOCUS_NONE
	b.add_theme_font_override("font", _serif_font)
	b.add_theme_font_size_override("font_size", 17)
	b.add_theme_color_override("font_color", Color(0.92, 0.89, 0.82))
	b.add_theme_color_override("font_hover_color", Color(1.0, 0.92, 0.72))
	b.add_theme_stylebox_override("normal", _bookmark_tab_style(false))
	var hv: StyleBoxFlat = _bookmark_tab_style(false)
	hv.bg_color = Color(0.14, 0.15, 0.17, 0.92)
	hv.border_color = Color(0.84, 0.68, 0.42, 0.85)
	b.add_theme_stylebox_override("hover", hv)
	return b


func _make_choice_btn(index_glyph: String, label_str: String) -> Button:
	var b: Button = Button.new()
	b.text = "  %s   ｜   %s" % [index_glyph, label_str]
	b.focus_mode = Control.FOCUS_NONE
	b.alignment = HORIZONTAL_ALIGNMENT_LEFT
	b.add_theme_font_override("font", _serif_font)
	b.add_theme_font_size_override("font_size", 21)
	b.add_theme_color_override("font_color", Color(0.94, 0.91, 0.85))
	b.add_theme_color_override("font_hover_color", Color(0.99, 0.86, 0.56))

	var sb_n: StyleBoxFlat = _flat_box(
		Color(0.10, 0.11, 0.135, 0.88),
		Color(0.56, 0.48, 0.36, 0.52),
		1,
		2,
		18,
		20,
		15,
		15
	)
	sb_n.border_width_left = 4
	sb_n.border_color = Color(0.74, 0.30, 0.21, 0.85)

	var sb_h: StyleBoxFlat = sb_n.duplicate()
	sb_h.bg_color = Color(0.16, 0.19, 0.18, 0.96)
	sb_h.border_color = Color(0.95, 0.78, 0.44, 0.96)

	var sb_p: StyleBoxFlat = sb_n.duplicate()
	sb_p.bg_color = Color(0.42, 0.18, 0.14, 0.96)
	sb_p.border_color = Color(0.98, 0.90, 0.76)

	b.add_theme_stylebox_override("normal", sb_n)
	b.add_theme_stylebox_override("hover", sb_h)
	b.add_theme_stylebox_override("pressed", sb_p)
	return b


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
