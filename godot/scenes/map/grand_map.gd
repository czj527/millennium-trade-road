extends Control
## Full-screen 640x360 Illustrated Pixel Grand Map ("精绘像素大地图" — main trading loop).
## Zero web navbar / zero web sidebar: diegetic corner ticket HUD + compact tactile cargo slip.

signal request_back_to_desk(focus_target: String)
signal request_enter_town_stage(town_key: String)

const LON_MIN: float = 114.6
const LON_MAX: float = 122.4
const LAT_MIN: float = 27.6
const LAT_MAX: float = 31.8

var _font: Font
var _map_tex_rect: TextureRect
var _map_shader_mat: ShaderMaterial
var _route_canvas: Control
var _weather_canvas: Control
var _van_sprite: TextureRect
var _hud_ticket_label: Label
var _cargo_slip: PanelContainer
var _slip_content: VBoxContainer
var _season_buttons: Array[Button] = []

var _selected_town_key: String = "yiwu"
var _traveling: bool = false
var _travel_from: Vector2 = Vector2.ZERO
var _travel_to: Vector2 = Vector2.ZERO
var _travel_target_key: String = ""
var _travel_days: int = 1
var _travel_t: float = 0.0
var _particles: Array = []
var _rng: DeterministicRng = DeterministicRng.new(20261214)


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	_font = load("res://assets/fonts/fusion-pixel-12px-proportional-zh_hans.ttf")
	_build_map_layer()
	_build_diegetic_hud()
	_build_cargo_slip()
	_init_weather_particles()

	GameSession.season_changed.connect(_on_season_changed)
	GameSession.state_updated.connect(_refresh_all)
	_on_season_changed(GameSession.current_season)
	_refresh_all()
	_place_van_at_current_town()


func _process(delta: float) -> void:
	if not visible:
		return
	if _traveling:
		_travel_t += delta * 1.15
		if _travel_t >= 1.0:
			_traveling = false
			_travel_t = 0.0
			GameSession.complete_travel_to(_travel_target_key, _travel_days)
			_selected_town_key = _travel_target_key
			_place_van_at_current_town()
			_refresh_all()
		else:
			var pos: Vector2 = _travel_from.lerp(_travel_to, _travel_t)
			_van_sprite.position = pos - Vector2(10, 10)
			_van_sprite.flip_h = _travel_to.x < _travel_from.x

	_step_weather_particles(delta)
	_weather_canvas.queue_redraw()


func open_slip_for_town(town_key: String) -> void:
	_selected_town_key = town_key
	var t: Dictionary = GameSession.get_town(town_key)
	if not t.is_empty():
		var p: Vector2 = _lonlat_to_px(float(t["lon"]), float(t["lat"]))
		# Place compact cargo slip on the OPPOSITE side of the selected town so town & van stay visible!
		if p.x > 340.0:
			_cargo_slip.position = Vector2(10, 34)
		else:
			_cargo_slip.position = Vector2(414, 12)
	_cargo_slip.visible = true
	_rebuild_cargo_slip()
	_route_canvas.queue_redraw()


func _build_map_layer() -> void:
	_map_tex_rect = TextureRect.new()
	_map_tex_rect.texture = load("res://assets/pixel/map/zhe_wan_gan_base.png")
	_map_tex_rect.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	_map_tex_rect.set_anchors_preset(Control.PRESET_FULL_RECT)
	_map_tex_rect.stretch_mode = TextureRect.STRETCH_SCALE

	var sh: Shader = load("res://shaders/map_season.gdshader")
	_map_shader_mat = ShaderMaterial.new()
	_map_shader_mat.shader = sh
	_map_tex_rect.material = _map_shader_mat
	add_child(_map_tex_rect)

	# Custom crisp pixel road network & town marker canvas
	_route_canvas = Control.new()
	_route_canvas.set_anchors_preset(Control.PRESET_FULL_RECT)
	_route_canvas.mouse_filter = Control.MOUSE_FILTER_PASS
	_route_canvas.draw.connect(_draw_routes_and_towns)
	_route_canvas.gui_input.connect(_on_map_gui_input)
	add_child(_route_canvas)

	# Pixel van sprite moving between towns
	_van_sprite = TextureRect.new()
	_van_sprite.texture = load("res://assets/pixel/map/van_2000.png")
	_van_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	_van_sprite.size = Vector2(20, 12)
	_van_sprite.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_van_sprite)

	# Animated weather overlay (spring drizzle / summer motes / autumn leaves / winter snow)
	_weather_canvas = Control.new()
	_weather_canvas.set_anchors_preset(Control.PRESET_FULL_RECT)
	_weather_canvas.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_weather_canvas.draw.connect(_draw_weather_particles)
	add_child(_weather_canvas)


func _build_diegetic_hud() -> void:
	# Top-left vintage bus-ticket stub (NOT a full-width web navbar!)
	var ticket: PanelContainer = PanelContainer.new()
	ticket.position = Vector2(10, 8)
	ticket.add_theme_stylebox_override("panel", _pixel_box(Color(0.92, 0.89, 0.81, 0.96), Color(0.11, 0.10, 0.11), 2))
	add_child(ticket)

	var thb: HBoxContainer = HBoxContainer.new()
	thb.add_theme_constant_override("separation", 6)
	ticket.add_child(thb)

	var chop: Label = Label.new()
	chop.text = " 梦 "
	chop.add_theme_font_override("font", _font)
	chop.add_theme_font_size_override("font_size", 12)
	chop.add_theme_color_override("font_color", Color(0.95, 0.92, 0.86))
	var chop_panel: PanelContainer = PanelContainer.new()
	chop_panel.add_theme_stylebox_override("panel", _pixel_box(Color(0.71, 0.26, 0.20), Color(0.11, 0.10, 0.11), 1))
	chop_panel.add_child(chop)
	thb.add_child(chop_panel)

	_hud_ticket_label = Label.new()
	_hud_ticket_label.add_theme_font_override("font", _font)
	_hud_ticket_label.add_theme_font_size_override("font_size", 12)
	_hud_ticket_label.add_theme_color_override("font_color", Color(0.11, 0.10, 0.11))
	thb.add_child(_hud_ticket_label)

	# Bottom-left compact 4-season switcher stamp
	var season_bar: HBoxContainer = HBoxContainer.new()
	season_bar.position = Vector2(10, 330)
	season_bar.add_theme_constant_override("separation", 3)
	add_child(season_bar)

	var labels: PackedStringArray = ["春", "夏", "秋", "冬"]
	for i in range(4):
		var b: Button = _make_pixel_button(labels[i], Color(0.90, 0.86, 0.78), Color(0.11, 0.10, 0.11))
		var idx: int = i
		b.pressed.connect(func() -> void: GameSession.set_season(idx))
		season_bar.add_child(b)
		_season_buttons.append(b)

	# Bottom-right compact diegetic desk-object triggers (Return to Desk / Mini Phone / Mini Ledger)
	var desk_bar: HBoxContainer = HBoxContainer.new()
	desk_bar.position = Vector2(466, 330)
	desk_bar.add_theme_constant_override("separation", 4)
	add_child(desk_bar)

	var btn_phone: Button = _make_pixel_button("随身机", Color(0.24, 0.30, 0.28), Color(0.70, 0.86, 0.62))
	btn_phone.pressed.connect(func() -> void: request_back_to_desk.emit("phone"))
	desk_bar.add_child(btn_phone)

	var btn_ledger: Button = _make_pixel_button("账本", Color(0.20, 0.31, 0.43), Color(0.94, 0.91, 0.84))
	btn_ledger.pressed.connect(func() -> void: request_back_to_desk.emit("ledger"))
	desk_bar.add_child(btn_ledger)

	var btn_desk: Button = _make_pixel_button("回案头", Color(0.71, 0.26, 0.20), Color(0.96, 0.93, 0.86))
	btn_desk.pressed.connect(func() -> void: request_back_to_desk.emit("idle"))
	desk_bar.add_child(btn_desk)


func _build_cargo_slip() -> void:
	# Compact tactile paper cargo slip (fits strictly inside 640x360 with generous margin)
	_cargo_slip = PanelContainer.new()
	_cargo_slip.position = Vector2(10, 34)
	_cargo_slip.custom_minimum_size = Vector2(214, 0)
	_cargo_slip.size = Vector2(214, 0)
	_cargo_slip.add_theme_stylebox_override("panel", _pixel_box(Color(0.93, 0.90, 0.82, 0.96), Color(0.14, 0.12, 0.12), 2))
	add_child(_cargo_slip)

	_slip_content = VBoxContainer.new()
	_slip_content.add_theme_constant_override("separation", 4)
	_cargo_slip.add_child(_slip_content)


func _rebuild_cargo_slip() -> void:
	for child in _slip_content.get_children():
		child.queue_free()

	var t: Dictionary = GameSession.get_town(_selected_town_key)
	if t.is_empty():
		return

	var is_here: bool = _selected_town_key == GameSession.current_town_key
	var visited: bool = GameSession.is_town_visited(_selected_town_key)

	# Header line
	var hdr: HBoxContainer = HBoxContainer.new()
	_slip_content.add_child(hdr)

	var title: Label = Label.new()
	title.text = "%s · %s" % [str(t["name"]), str(t["belt"])]
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	title.add_theme_font_override("font", _font)
	title.add_theme_font_size_override("font_size", 12)
	title.add_theme_color_override("font_color", Color(0.11, 0.10, 0.11))
	hdr.add_child(title)

	var close_b: Button = _make_pixel_button("×", Color(0.84, 0.80, 0.72), Color(0.15, 0.13, 0.13))
	close_b.pressed.connect(func() -> void: _cargo_slip.visible = false)
	hdr.add_child(close_b)

	# Red stamped rule line
	var rule: ColorRect = ColorRect.new()
	rule.custom_minimum_size = Vector2(180, 2)
	rule.color = Color(0.71, 0.26, 0.20)
	_slip_content.add_child(rule)

	var dist_km: int = int(round(GameSession.distance_between_km(GameSession.current_town_key, _selected_town_key)))
	var meta: Label = Label.new()
	if is_here:
		meta.text = "当前落脚 · 货舱 %d/%dkg" % [GameSession.get_used_weight(), GameSession.capacity_kg]
	else:
		meta.text = "距当前约 %d 公里 · 预计 %d 日" % [dist_km, maxi(1, int(ceil(float(dist_km) / 140.0)))]
	meta.add_theme_font_override("font", _font)
	meta.add_theme_font_size_override("font_size", 12)
	meta.add_theme_color_override("font_color", Color(0.32, 0.29, 0.27))
	_slip_content.add_child(meta)

	if not visited:
		var fog_lbl: Label = Label.new()
		fog_lbl.text = "未访城镇（迷雾）\n不提前泄露精确货价，\n驱车抵达后方可见牌价。"
		fog_lbl.autowrap_mode = TextServer.AUTOWRAP_ARBITRARY
		fog_lbl.add_theme_font_override("font", _font)
		fog_lbl.add_theme_font_size_override("font_size", 12)
		fog_lbl.add_theme_color_override("font_color", Color(0.42, 0.36, 0.30))
		_slip_content.add_child(fog_lbl)
	else:
		for item_raw in GameSession.COMMODITIES:
			var item: Dictionary = item_raw
			var item_id: String = str(item["id"])
			var row: HBoxContainer = HBoxContainer.new()
			row.add_theme_constant_override("separation", 4)
			_slip_content.add_child(row)

			var ico: TextureRect = TextureRect.new()
			ico.texture = load(str(item["icon"]))
			ico.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
			ico.custom_minimum_size = Vector2(20, 20)
			ico.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
			row.add_child(ico)

			var buy_p: int = GameSession.get_buy_price(_selected_town_key, item_id)
			var sell_p: int = GameSession.get_sell_price(_selected_town_key, item_id)
			var held: int = int(GameSession.cargo.get(item_id, 0))
			var info_lbl: Label = Label.new()
			info_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			info_lbl.text = "%s ¥%d/%d [%d]" % [str(item["name"]), buy_p, sell_p, held]
			info_lbl.add_theme_font_override("font", _font)
			info_lbl.add_theme_font_size_override("font_size", 12)
			info_lbl.add_theme_color_override("font_color", Color(0.14, 0.13, 0.14))
			row.add_child(info_lbl)

			if is_here:
				var b_buy: Button = _make_pixel_button("进", Color(0.18, 0.37, 0.30), Color(0.95, 0.92, 0.86))
				b_buy.pressed.connect(func() -> void: GameSession.buy_one(item_id))
				row.add_child(b_buy)

				var b_sell: Button = _make_pixel_button("出", Color(0.71, 0.26, 0.20), Color(0.95, 0.92, 0.86))
				b_sell.disabled = held <= 0
				b_sell.pressed.connect(func() -> void: GameSession.sell_one(item_id))
				row.add_child(b_sell)

	# Bottom action buttons
	var act_row: HBoxContainer = HBoxContainer.new()
	act_row.add_theme_constant_override("separation", 4)
	_slip_content.add_child(act_row)

	if not is_here:
		var go_btn: Button = _make_pixel_button("驱车前往 %s" % str(t["name"]), Color(0.18, 0.37, 0.30), Color(0.95, 0.92, 0.86))
		go_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		go_btn.disabled = _traveling
		go_btn.pressed.connect(func() -> void: _start_travel_to(_selected_town_key))
		act_row.add_child(go_btn)
	elif bool(t.get("has_npc", false)):
		var town_btn: Button = _make_pixel_button("入城照面 · %s" % str(t.get("npc_name", "故人")), Color(0.71, 0.26, 0.20), Color(0.96, 0.93, 0.86))
		town_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		town_btn.pressed.connect(func() -> void: request_enter_town_stage.emit(_selected_town_key))
		act_row.add_child(town_btn)


func _start_travel_to(target_key: String) -> void:
	if _traveling or target_key == GameSession.current_town_key:
		return
	var from_t: Dictionary = GameSession.get_current_town()
	var to_t: Dictionary = GameSession.get_town(target_key)
	_travel_from = _lonlat_to_px(float(from_t["lon"]), float(from_t["lat"]))
	_travel_to = _lonlat_to_px(float(to_t["lon"]), float(to_t["lat"]))
	_travel_target_key = target_key
	var km: float = GameSession.distance_between_km(GameSession.current_town_key, target_key)
	_travel_days = maxi(1, int(ceil(km / 140.0)))
	_travel_t = 0.0
	_traveling = true


func _place_van_at_current_town() -> void:
	var cur: Dictionary = GameSession.get_current_town()
	if not cur.is_empty():
		var p: Vector2 = _lonlat_to_px(float(cur["lon"]), float(cur["lat"]))
		_van_sprite.position = p - Vector2(10, 14)


func _lonlat_to_px(lon: float, lat: float) -> Vector2:
	var u: float = (lon - LON_MIN) / (LON_MAX - LON_MIN)
	var v: float = 1.0 - (lat - LAT_MIN) / (LAT_MAX - LAT_MIN)
	return Vector2(round(u * 639.0), round(v * 359.0))


func _draw_routes_and_towns() -> void:
	# 1. Draw highways & trunk railways
	for edge_raw in GameSession.CORRIDOR_ROADS:
		var edge: Array = edge_raw
		var a: Dictionary = GameSession.get_town(str(edge[0]))
		var b: Dictionary = GameSession.get_town(str(edge[1]))
		if a.is_empty() or b.is_empty():
			continue
		var pa: Vector2 = _lonlat_to_px(float(a["lon"]), float(a["lat"]))
		var pb: Vector2 = _lonlat_to_px(float(b["lon"]), float(b["lat"]))
		if str(edge[2]) == "rail":
			_route_canvas.draw_line(pa, pb, Color(0.14, 0.13, 0.14), 3.0)
			_route_canvas.draw_dashed_line(pa, pb, Color(0.93, 0.90, 0.83), 1.0, 6.0)
		else:
			_route_canvas.draw_line(pa, pb, Color(0.24, 0.18, 0.15), 3.0)
			_route_canvas.draw_line(pa, pb, Color(0.72, 0.34, 0.24), 1.0)

	# 2. Draw crisp pixel town pins & readable pixel labels
	for town_raw in GameSession.corridor_towns:
		var t: Dictionary = town_raw
		var key: String = str(t["key"])
		var p: Vector2 = _lonlat_to_px(float(t["lon"]), float(t["lat"]))
		var is_here: bool = key == GameSession.current_town_key
		var is_sel: bool = key == _selected_town_key
		var visited: bool = GameSession.is_town_visited(key)

		if is_sel:
			_route_canvas.draw_rect(Rect2(p - Vector2(6, 6), Vector2(12, 12)), Color(0.71, 0.26, 0.20, 0.35), true)
			_route_canvas.draw_rect(Rect2(p - Vector2(6, 6), Vector2(12, 12)), Color(0.71, 0.26, 0.20), false, 1.0)

		var fill_col: Color = Color(0.71, 0.26, 0.20) if is_here else (Color(0.92, 0.88, 0.78) if visited else Color(0.62, 0.60, 0.54))
		_route_canvas.draw_rect(Rect2(p - Vector2(4, 4), Vector2(8, 8)), Color(0.11, 0.10, 0.11), true)
		_route_canvas.draw_rect(Rect2(p - Vector2(3, 3), Vector2(6, 6)), fill_col, true)

		# Small amber lantern dot if town has an active NPC encounter
		if bool(t.get("has_npc", false)):
			_route_canvas.draw_rect(Rect2(p + Vector2(4, -6), Vector2(4, 4)), Color(0.11, 0.10, 0.11), true)
			_route_canvas.draw_rect(Rect2(p + Vector2(5, -5), Vector2(2, 2)), Color(0.96, 0.76, 0.34), true)

		# Crisp pixel nameplate tag beneath pin
		var nm: String = str(t["name"])
		var label_pos: Vector2 = p + Vector2(-float(nm.length()) * 6.0, 14.0)
		var bg_rect: Rect2 = Rect2(label_pos.x - 2.0, label_pos.y - 10.0, float(nm.length()) * 12.0 + 4.0, 13.0)
		_route_canvas.draw_rect(bg_rect, Color(0.93, 0.90, 0.82, 0.88) if visited else Color(0.84, 0.82, 0.76, 0.78), true)
		_route_canvas.draw_rect(bg_rect, Color(0.16, 0.14, 0.14, 0.75), false, 1.0)
		_route_canvas.draw_string(_font, label_pos, nm, HORIZONTAL_ALIGNMENT_LEFT, -1, 12, Color(0.11, 0.10, 0.11))


func _on_map_gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		var mb: InputEventMouseButton = event
		if mb.button_index == MOUSE_BUTTON_LEFT and mb.pressed:
			var best_key: String = ""
			var best_d: float = 20.0
			for town_raw in GameSession.corridor_towns:
				var t: Dictionary = town_raw
				var p: Vector2 = _lonlat_to_px(float(t["lon"]), float(t["lat"]))
				var d: float = p.distance_to(mb.position)
				if d < best_d:
					best_d = d
					best_key = str(t["key"])
			if best_key != "":
				open_slip_for_town(best_key)


func _on_season_changed(season_idx: int) -> void:
	if _map_shader_mat:
		_map_shader_mat.set_shader_parameter("season_index", season_idx)
	for i in range(_season_buttons.size()):
		var active: bool = i == season_idx
		_season_buttons[i].add_theme_stylebox_override(
			"normal",
			_pixel_box(Color(0.18, 0.37, 0.30) if active else Color(0.90, 0.86, 0.78), Color(0.11, 0.10, 0.11), 1)
		)
		_season_buttons[i].add_theme_color_override(
			"font_color",
			Color(0.96, 0.93, 0.86) if active else Color(0.11, 0.10, 0.11)
		)
	_refresh_hud_text()


func _refresh_all() -> void:
	_refresh_hud_text()
	_rebuild_cargo_slip()
	_route_canvas.queue_redraw()


func _refresh_hud_text() -> void:
	var season_str: String = GameSession.SEASON_NAMES[clampi(GameSession.current_season, 0, 3)]
	var town_str: String = str(GameSession.get_current_town().get("name", "义乌"))
	_hud_ticket_label.text = "%d年%d月%d日 · %s · %s · 现银 ¥%d " % [
		GameSession.current_year,
		GameSession.current_month,
		GameSession.current_day,
		season_str,
		town_str,
		GameSession.cash,
	]


func _init_weather_particles() -> void:
	_particles.clear()
	for i in range(44):
		_particles.append({
			"x": _rng.next_float() * 640.0,
			"y": _rng.next_float() * 360.0,
			"sp": 18.0 + _rng.next_float() * 34.0,
			"sz": 2.0 if (i % 3 == 0) else 1.0,
		})


func _step_weather_particles(delta: float) -> void:
	var s: int = GameSession.current_season
	for p in _particles:
		if s == 0: # Spring rain
			p["x"] = fposmod(float(p["x"]) - delta * 26.0, 640.0)
			p["y"] = fposmod(float(p["y"]) + delta * (float(p["sp"]) * 2.4), 360.0)
		elif s == 1: # Summer warm motes
			p["x"] = fposmod(float(p["x"]) + delta * 8.0, 640.0)
			p["y"] = fposmod(float(p["y"]) - delta * 6.0, 360.0)
		elif s == 2: # Autumn drifting leaves
			p["x"] = fposmod(float(p["x"]) + delta * 22.0, 640.0)
			p["y"] = fposmod(float(p["y"]) + delta * (float(p["sp"]) * 0.6), 360.0)
		else: # Winter snow
			p["x"] = fposmod(float(p["x"]) - delta * 10.0, 640.0)
			p["y"] = fposmod(float(p["y"]) + delta * (float(p["sp"]) * 0.7), 360.0)


func _draw_weather_particles() -> void:
	var s: int = GameSession.current_season
	for p in _particles:
		var pos: Vector2 = Vector2(floor(float(p["x"])), floor(float(p["y"])))
		var sz: float = float(p["sz"])
		if s == 0:
			_weather_canvas.draw_line(pos, pos + Vector2(-3, 7), Color(0.76, 0.86, 0.90, 0.65), 1.0)
		elif s == 1:
			_weather_canvas.draw_rect(Rect2(pos, Vector2(sz, sz)), Color(0.98, 0.88, 0.58, 0.45), true)
		elif s == 2:
			_weather_canvas.draw_rect(Rect2(pos, Vector2(3, 2)), Color(0.76, 0.36, 0.22, 0.78), true)
		else:
			_weather_canvas.draw_rect(Rect2(pos, Vector2(sz + 1.0, sz + 1.0)), Color(0.96, 0.97, 0.99, 0.82), true)


func _make_pixel_button(text_str: String, bg: Color, fg: Color) -> Button:
	var b: Button = Button.new()
	b.text = " " + text_str + " "
	b.focus_mode = Control.FOCUS_NONE
	b.add_theme_font_override("font", _font)
	b.add_theme_font_size_override("font_size", 12)
	b.add_theme_color_override("font_color", fg)
	b.add_theme_color_override("font_hover_color", fg)
	b.add_theme_color_override("font_pressed_color", fg)
	b.add_theme_stylebox_override("normal", _pixel_box(bg, Color(0.11, 0.10, 0.11), 1))
	b.add_theme_stylebox_override("hover", _pixel_box(bg.lightened(0.08), Color(0.11, 0.10, 0.11), 1))
	b.add_theme_stylebox_override("pressed", _pixel_box(bg.darkened(0.12), Color(0.11, 0.10, 0.11), 1))
	return b


func _pixel_box(fill: Color, border: Color, bw: int) -> StyleBoxFlat:
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = fill
	sb.border_color = border
	sb.border_width_left = bw
	sb.border_width_right = bw
	sb.border_width_top = bw
	sb.border_width_bottom = bw
	sb.content_margin_left = 4
	sb.content_margin_right = 4
	sb.content_margin_top = 2
	sb.content_margin_bottom = 2
	sb.anti_aliasing = false
	return sb
