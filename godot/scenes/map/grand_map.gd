extends Control
## 1080p Transparent Diegetic Map-Table Overlay HUD over the One-Take 3D Unfolded Paper Atlas.
## All trade, travel, price and date values now come from the pure Godot core engine via GameSession.

signal request_back_to_desk(focus_target: String)
signal request_enter_town_stage(town_key: String)

var _serif_font: Font
var _sans_font: Font
var _warm_paper_tex: Texture2D
var _hud_ticket_label: Label
var _cargo_slip: PanelContainer
var _slip_root: VBoxContainer
var _slip_content: VBoxContainer
var _feedback_label: Label
var _season_buttons: Array[Button] = []
var _stage_button: Button
var _selected_town_key: String = "jinhua"
var _feedback_text: String = ""
var _feedback_ok: bool = true


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_serif_font = GameSession.get_serif_font()
	_sans_font = GameSession.get_sans_font()
	_warm_paper_tex = load("res://assets/hd/ui/ticket_warm_paper.png")
	_selected_town_key = GameSession.current_town_key

	_build_diegetic_hud()
	_build_cargo_slip()

	GameSession.season_changed.connect(_on_season_changed)
	GameSession.state_updated.connect(_refresh_all)
	GameSession.town_selected.connect(_on_town_selected)
	GameSession.action_feedback.connect(_on_action_feedback)
	_on_season_changed(GameSession.current_season)
	_refresh_all()


func _unhandled_input(event: InputEvent) -> void:
	if not visible:
		return
	if event is InputEventKey:
		var ke: InputEventKey = event
		if ke.pressed and not ke.echo:
			if ke.keycode == KEY_ESCAPE:
				request_back_to_desk.emit("idle")
				get_viewport().set_input_as_handled()
			elif ke.keycode == KEY_LEFT:
				_cycle_town(-1)
				get_viewport().set_input_as_handled()
			elif ke.keycode == KEY_RIGHT:
				_cycle_town(1)
				get_viewport().set_input_as_handled()
			elif ke.keycode == KEY_ENTER or ke.keycode == KEY_KP_ENTER:
				_confirm_keyboard_selection()
				get_viewport().set_input_as_handled()


func _cycle_town(delta_idx: int) -> void:
	if GameSession.is_traveling():
		return
	var count: int = GameSession.corridor_towns.size()
	if count <= 0:
		return
	var current_idx: int = 0
	for i in range(count):
		if str((GameSession.corridor_towns[i] as Dictionary).get("key", "")) == _selected_town_key:
			current_idx = i
			break
	var next_idx: int = posmod(current_idx + delta_idx, count)
	var next_key: String = str((GameSession.corridor_towns[next_idx] as Dictionary).get("key", ""))
	GameSession.select_town(next_key, 0.5)


func _confirm_keyboard_selection() -> void:
	if GameSession.is_traveling():
		return
	if _selected_town_key == GameSession.current_town_key:
		request_enter_town_stage.emit(GameSession.current_town_key)
	else:
		var preview: Dictionary = GameSession.preview_travel_to(_selected_town_key)
		if not preview.is_empty() and bool(preview.get("inRange", false)) and bool(preview.get("canAfford", false)):
			GameSession.start_travel(_selected_town_key, 0, "highway")


func open_slip_for_town(town_key: String, norm_x: float = 0.72) -> void:
	if GameSession.is_traveling():
		town_key = GameSession.travel_target_key
	_selected_town_key = town_key
	if norm_x > 0.52:
		_cargo_slip.position = Vector2(36, 108)
	else:
		_cargo_slip.position = Vector2(1434, 96)
	_cargo_slip.visible = true
	_rebuild_cargo_slip()


func _on_town_selected(town_key: String, norm_x: float) -> void:
	if GameSession.is_traveling() and town_key != GameSession.travel_target_key:
		return
	open_slip_for_town(town_key, norm_x)


func _on_action_feedback(message: String, ok: bool) -> void:
	_feedback_text = message
	_feedback_ok = ok
	_update_feedback_label()


func _update_feedback_label() -> void:
	if _feedback_label == null:
		return
	_feedback_label.text = _feedback_text
	_feedback_label.visible = _feedback_text != ""
	_feedback_label.add_theme_color_override(
		"font_color",
		Color(0.16, 0.36, 0.24) if _feedback_ok else Color(0.68, 0.18, 0.14)
	)


func _build_diegetic_hud() -> void:
	var ticket: PanelContainer = PanelContainer.new()
	ticket.position = Vector2(34, 26)
	ticket.add_theme_stylebox_override("panel", _textured_paper_box(0, 0, 0, 0))
	add_child(ticket)

	var ticket_margin: MarginContainer = MarginContainer.new()
	ticket_margin.add_theme_constant_override("margin_left", 18)
	ticket_margin.add_theme_constant_override("margin_right", 22)
	ticket_margin.add_theme_constant_override("margin_top", 11)
	ticket_margin.add_theme_constant_override("margin_bottom", 11)
	ticket.add_child(ticket_margin)

	var ticket_orn: Control = Control.new()
	ticket_orn.set_anchors_preset(Control.PRESET_FULL_RECT)
	ticket_orn.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ticket_orn.draw.connect(func() -> void:
		var sz: Vector2 = ticket_orn.size
		ticket_orn.draw_rect(Rect2(Vector2(0.5, 0.5), sz - Vector2(1.0, 1.0)), Color(0.28, 0.22, 0.18, 0.72), false, 1.0)
		ticket_orn.draw_rect(Rect2(Vector2(4.0, 4.0), sz - Vector2(8.0, 8.0)), Color(0.71, 0.25, 0.19, 0.35), false, 1.0)
	)
	ticket.add_child(ticket_orn)

	var thb: HBoxContainer = HBoxContainer.new()
	thb.add_theme_constant_override("separation", 14)
	ticket_margin.add_child(thb)

	var chop_panel: PanelContainer = PanelContainer.new()
	chop_panel.add_theme_stylebox_override("panel", _paper_panel(Color(0.71, 0.24, 0.18), Color(0.55, 0.16, 0.12), 1, 3))
	var chop: Label = Label.new()
	chop.text = " 梦 "
	chop.add_theme_font_override("font", _serif_font)
	chop.add_theme_font_size_override("font_size", 20)
	chop.add_theme_color_override("font_color", Color(0.97, 0.94, 0.88))
	chop_panel.add_child(chop)
	thb.add_child(chop_panel)

	_hud_ticket_label = Label.new()
	_hud_ticket_label.add_theme_font_override("font", _serif_font)
	_hud_ticket_label.add_theme_font_size_override("font_size", 20)
	_hud_ticket_label.add_theme_color_override("font_color", Color(0.14, 0.12, 0.11))
	thb.add_child(_hud_ticket_label)

	var season_bar: HBoxContainer = HBoxContainer.new()
	season_bar.position = Vector2(34, 998)
	season_bar.add_theme_constant_override("separation", 8)
	add_child(season_bar)

	var season_labels: PackedStringArray = ["春 · 细雨", "夏 · 晴热", "秋 · 高爽", "冬 · 飘雪"]
	for i in range(4):
		var b: Button = _make_stamp_btn(season_labels[i], Color(0.15, 0.14, 0.13, 0.86), Color(0.92, 0.88, 0.80))
		b.disabled = true
		b.focus_mode = Control.FOCUS_NONE
		season_bar.add_child(b)
		_season_buttons.append(b)

	var desk_bar: HBoxContainer = HBoxContainer.new()
	desk_bar.position = Vector2(1262, 998)
	desk_bar.add_theme_constant_override("separation", 10)
	add_child(desk_bar)

	_stage_button = _make_stamp_btn("入城照面", Color(0.68, 0.25, 0.18, 0.94), Color(0.98, 0.94, 0.88))
	_stage_button.pressed.connect(_on_stage_button_pressed)
	desk_bar.add_child(_stage_button)

	var btn_phone: Button = _make_stamp_btn("随身机", Color(0.16, 0.24, 0.20, 0.90), Color(0.76, 0.90, 0.68))
	btn_phone.pressed.connect(func() -> void: request_back_to_desk.emit("phone"))
	desk_bar.add_child(btn_phone)

	var btn_ledger: Button = _make_stamp_btn("账本", Color(0.14, 0.23, 0.34, 0.90), Color(0.94, 0.91, 0.84))
	btn_ledger.pressed.connect(func() -> void: request_back_to_desk.emit("ledger"))
	desk_bar.add_child(btn_ledger)

	var btn_desk: Button = _make_stamp_btn("折回案头", Color(0.16, 0.14, 0.13, 0.90), Color(0.94, 0.89, 0.78))
	btn_desk.pressed.connect(func() -> void: request_back_to_desk.emit("idle"))
	desk_bar.add_child(btn_desk)


func _on_stage_button_pressed() -> void:
	if GameSession.is_traveling():
		return
	request_enter_town_stage.emit(GameSession.current_town_key)


func get_hud_text() -> String:
	return _hud_ticket_label.text if _hud_ticket_label != null else ""


func get_feedback_text() -> String:
	return _feedback_text


func get_selected_town_key() -> String:
	return _selected_town_key


func is_feedback_visible() -> bool:
	return _feedback_label != null and _feedback_label.visible


func _build_cargo_slip() -> void:
	_cargo_slip = PanelContainer.new()
	_cargo_slip.position = Vector2(36, 108)
	_cargo_slip.custom_minimum_size = Vector2(458, 0)
	_cargo_slip.add_theme_stylebox_override("panel", _textured_paper_box(0, 0, 0, 0))
	_cargo_slip.visible = false
	add_child(_cargo_slip)

	var slip_margin: MarginContainer = MarginContainer.new()
	slip_margin.add_theme_constant_override("margin_left", 24)
	slip_margin.add_theme_constant_override("margin_right", 24)
	slip_margin.add_theme_constant_override("margin_top", 20)
	slip_margin.add_theme_constant_override("margin_bottom", 20)
	_cargo_slip.add_child(slip_margin)

	var slip_orn: Control = Control.new()
	slip_orn.set_anchors_preset(Control.PRESET_FULL_RECT)
	slip_orn.mouse_filter = Control.MOUSE_FILTER_IGNORE
	slip_orn.draw.connect(func() -> void:
		var sz: Vector2 = slip_orn.size
		slip_orn.draw_rect(Rect2(Vector2(0.5, 0.5), sz - Vector2(1.0, 1.0)), Color(0.24, 0.20, 0.16, 0.78), false, 1.5)
		slip_orn.draw_rect(Rect2(Vector2(6.0, 6.0), sz - Vector2(12.0, 12.0)), Color(0.71, 0.25, 0.19, 0.34), false, 1.0)
	)
	_cargo_slip.add_child(slip_orn)

	_slip_root = VBoxContainer.new()
	_slip_root.add_theme_constant_override("separation", 8)
	slip_margin.add_child(_slip_root)

	_slip_content = VBoxContainer.new()
	_slip_content.add_theme_constant_override("separation", 10)
	_slip_root.add_child(_slip_content)

	_feedback_label = Label.new()
	_feedback_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_feedback_label.add_theme_font_override("font", _sans_font)
	_feedback_label.add_theme_font_size_override("font_size", 17)
	_feedback_label.visible = false
	_slip_root.add_child(_feedback_label)


func _rebuild_cargo_slip() -> void:
	for child in _slip_content.get_children():
		child.queue_free()
	_update_feedback_label()

	if GameSession.is_traveling():
		_selected_town_key = GameSession.travel_target_key
	var t: Dictionary = GameSession.get_town(_selected_town_key)
	if t.is_empty():
		return

	var traveling_now: bool = GameSession.is_traveling()
	var is_here: bool = _selected_town_key == GameSession.current_town_key
	var visited: bool = GameSession.is_town_visited(_selected_town_key)

	var hdr: HBoxContainer = HBoxContainer.new()
	_slip_content.add_child(hdr)

	var title: Label = Label.new()
	title.text = "%s · %s" % [str(t.get("name", "")), str(t.get("belt_name", t.get("belt", "")))]
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	title.add_theme_font_override("font", _serif_font)
	title.add_theme_font_size_override("font_size", 24)
	title.add_theme_color_override("font_color", Color(0.12, 0.10, 0.10))
	hdr.add_child(title)

	var close_b: Button = _make_small_btn("关闭", Color(0.86, 0.82, 0.74), Color(0.20, 0.18, 0.16))
	close_b.pressed.connect(func() -> void: _cargo_slip.visible = false)
	hdr.add_child(close_b)

	var rule: ColorRect = ColorRect.new()
	rule.custom_minimum_size = Vector2(400, 2)
	rule.color = Color(0.71, 0.25, 0.19, 0.85)
	_slip_content.add_child(rule)

	var meta: Label = Label.new()
	if traveling_now:
		meta.text = "正在赶路，抵达后再定下一站"
	elif is_here:
		meta.text = "当前落脚 · 货舱 %d / %d kg" % [GameSession.get_used_weight(), GameSession.capacity_kg]
	else:
		var preview: Dictionary = GameSession.preview_travel_to(_selected_town_key, "highway")
		var dist_km: int = int(round(float(preview.get("distanceKm", GameSession.distance_between_km(GameSession.current_town_key, _selected_town_key)))))
		var est_days: int = int(preview.get("estimatedDays", maxi(1, int(ceil(float(dist_km) / 140.0)))))
		meta.text = "距当前约 %d 公里 · 公路预计 %d 日" % [dist_km, est_days]
	meta.add_theme_font_override("font", _sans_font)
	meta.add_theme_font_size_override("font_size", 17)
	meta.add_theme_color_override("font_color", Color(0.36, 0.31, 0.27))
	_slip_content.add_child(meta)

	if not visited:
		var fog_box: PanelContainer = PanelContainer.new()
		fog_box.add_theme_stylebox_override("panel", _paper_panel(Color(0.90, 0.86, 0.78), Color(0.68, 0.62, 0.52), 1, 4))
		var fog_lbl: Label = Label.new()
		fog_lbl.text = "未访城镇（迷雾）\n按商路规矩不提前透出精确货价，驱车抵达后方可见当日实盘。"
		fog_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		fog_lbl.add_theme_constant_override("line_spacing", 6)
		fog_lbl.add_theme_font_override("font", _serif_font)
		fog_lbl.add_theme_font_size_override("font_size", 18)
		fog_lbl.add_theme_color_override("font_color", Color(0.36, 0.31, 0.26))
		fog_box.add_child(fog_lbl)
		_slip_content.add_child(fog_box)
	else:
		for item_raw in GameSession.COMMODITIES:
			var item: Dictionary = item_raw
			var item_id: String = str(item.get("id", ""))
			var quote: Dictionary = GameSession.get_quote(_selected_town_key, item_id)
			if quote.is_empty():
				continue
			var buy_p: int = int(quote.get("buyPrice", -1))
			var sell_p: int = int(quote.get("sellPrice", -1))
			var held: int = int(GameSession.cargo.get(item_id, 0))
			var display_name: String = str(quote.get("displayNameZh", item.get("name", "")))
			var weight_kg: int = int(round(float(quote.get("weightKg", item.get("weight", 0)))))

			var row: HBoxContainer = HBoxContainer.new()
			row.add_theme_constant_override("separation", 10)
			_slip_content.add_child(row)

			var info_lbl: Label = Label.new()
			info_lbl.text = "%s（%dkg）  买 ¥%d / 卖 ¥%d   持 %d" % [
				display_name, weight_kg, buy_p, sell_p, held
			]
			info_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			info_lbl.add_theme_font_override("font", _sans_font)
			info_lbl.add_theme_font_size_override("font_size", 17)
			info_lbl.add_theme_color_override("font_color", Color(0.16, 0.14, 0.13))
			row.add_child(info_lbl)

			if is_here and not traveling_now:
				var buy_b: Button = _make_small_btn("买", Color(0.18, 0.40, 0.31), Color(0.96, 0.94, 0.88))
				buy_b.pressed.connect(func() -> void: GameSession.buy_one(item_id))
				row.add_child(buy_b)

				var sell_b: Button = _make_small_btn("卖", Color(0.71, 0.25, 0.19), Color(0.96, 0.94, 0.88))
				sell_b.pressed.connect(func() -> void: GameSession.sell_one(item_id))
				row.add_child(sell_b)

	var sep: ColorRect = ColorRect.new()
	sep.custom_minimum_size = Vector2(400, 1)
	sep.color = Color(0.76, 0.71, 0.62)
	_slip_content.add_child(sep)

	var act_row: HBoxContainer = HBoxContainer.new()
	act_row.add_theme_constant_override("separation", 10)
	_slip_content.add_child(act_row)

	if traveling_now:
		var busy_b: Button = _make_stamp_btn("正在赶路", Color(0.20, 0.22, 0.22), Color(0.78, 0.76, 0.70))
		busy_b.disabled = true
		busy_b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		act_row.add_child(busy_b)
	elif not is_here:
		var preview_go: Dictionary = GameSession.preview_travel_to(_selected_town_key, "highway")
		var dist_go: int = int(round(float(preview_go.get("distanceKm", GameSession.distance_between_km(GameSession.current_town_key, _selected_town_key)))))
		var est_go: int = int(preview_go.get("estimatedDays", maxi(1, int(ceil(float(dist_go) / 140.0)))))
		var go_b: Button = _make_stamp_btn("驱车前往 %s（约 %d 日）" % [str(t.get("name", "")), est_go], Color(0.18, 0.40, 0.31), Color(0.97, 0.94, 0.88))
		go_b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		go_b.pressed.connect(func() -> void: _on_travel_pressed(_selected_town_key))
		act_row.add_child(go_b)
	else:
		var ctx: Dictionary = GameSession.get_town_stage_context(GameSession.current_town_key)
		var npc_name: String = str(ctx.get("npc_name", ""))
		var enter_text: String = "入城照面 · 见%s" % npc_name if npc_name != "" else "入城照面"
		var enter_b: Button = _make_stamp_btn(enter_text, Color(0.71, 0.25, 0.19), Color(0.98, 0.95, 0.88))
		enter_b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		enter_b.pressed.connect(func() -> void: request_enter_town_stage.emit(GameSession.current_town_key))
		act_row.add_child(enter_b)


func _on_travel_pressed(target_key: String) -> void:
	if GameSession.is_traveling():
		return
	var result: Dictionary = GameSession.start_travel(target_key, 0, "highway")
	if not bool(result.get("ok", false)):
		return
	_selected_town_key = GameSession.travel_target_key
	_rebuild_cargo_slip()


func _on_season_changed(season_idx: int) -> void:
	for i in range(_season_buttons.size()):
		var active: bool = (i == season_idx)
		var bg: Color = Color(0.71, 0.25, 0.19, 0.95) if active else Color(0.14, 0.14, 0.15, 0.84)
		var fg: Color = Color(0.98, 0.95, 0.88) if active else Color(0.84, 0.80, 0.72)
		var sb: StyleBoxFlat = _paper_panel(bg, Color(0.78, 0.68, 0.50, 0.55), 1, 5)
		_season_buttons[i].add_theme_stylebox_override("normal", sb)
		_season_buttons[i].add_theme_stylebox_override("disabled", sb)
		_season_buttons[i].add_theme_color_override("font_color", fg)
		_season_buttons[i].add_theme_color_override("font_disabled_color", fg)
	_refresh_all()


func _refresh_all() -> void:
	if _hud_ticket_label:
		_hud_ticket_label.text = "%d年%d月%d日  ·  %s  ·  现银 ¥%d  ·  落脚 %s  ·  货舱 %d/%dkg" % [
			GameSession.current_year,
			GameSession.current_month,
			GameSession.current_day,
			GameSession.SEASON_NAMES[GameSession.current_season],
			GameSession.cash,
			str(GameSession.get_current_town().get("name", "")),
			GameSession.get_used_weight(),
			GameSession.capacity_kg,
		]
	if GameSession.is_traveling() and _selected_town_key != GameSession.travel_target_key:
		_selected_town_key = GameSession.travel_target_key
	if _cargo_slip and _cargo_slip.visible:
		if GameSession.is_traveling():
			_selected_town_key = GameSession.travel_target_key
		_rebuild_cargo_slip()


func _make_stamp_btn(label_str: String, fill: Color, fg: Color) -> Button:
	var b: Button = Button.new()
	b.text = label_str
	b.focus_mode = Control.FOCUS_ALL
	b.add_theme_font_override("font", _serif_font)
	b.add_theme_font_size_override("font_size", 18)
	b.add_theme_color_override("font_color", fg)
	b.add_theme_color_override("font_hover_color", Color(1.0, 0.95, 0.82))
	b.add_theme_stylebox_override("normal", _paper_panel(fill, Color(0.80, 0.70, 0.52, 0.55), 1, 5))
	b.add_theme_stylebox_override("hover", _paper_panel(fill.lightened(0.12), Color(0.95, 0.82, 0.55, 0.85), 1, 5))
	b.add_theme_stylebox_override("focus", _paper_panel(fill.lightened(0.12), Color(0.98, 0.86, 0.50), 2, 5))
	b.add_theme_stylebox_override("pressed", _paper_panel(fill.darkened(0.12), Color(0.95, 0.82, 0.55), 1, 5))
	return b


func _make_small_btn(label_str: String, fill: Color, fg: Color) -> Button:
	var b: Button = Button.new()
	b.text = label_str
	b.focus_mode = Control.FOCUS_ALL
	b.add_theme_font_override("font", _sans_font)
	b.add_theme_font_size_override("font_size", 16)
	b.add_theme_color_override("font_color", fg)
	b.add_theme_color_override("font_disabled_color", Color(0.56, 0.50, 0.44, 0.85))
	b.add_theme_stylebox_override("normal", _paper_panel(fill, Color(0.28, 0.24, 0.20, 0.45), 1, 4))
	b.add_theme_stylebox_override("hover", _paper_panel(fill.lightened(0.12), Color(0.68, 0.56, 0.36), 1, 4))
	b.add_theme_stylebox_override("focus", _paper_panel(fill.lightened(0.12), Color(0.98, 0.86, 0.50), 2, 4))
	b.add_theme_stylebox_override("disabled", _paper_panel(Color(0.88, 0.84, 0.76, 0.85), Color(0.62, 0.56, 0.48, 0.45), 1, 4))
	return b


func _textured_paper_box(ml: int, mr: int, mt: int, mb: int) -> StyleBox:
	if _warm_paper_tex:
		var st: StyleBoxTexture = StyleBoxTexture.new()
		st.texture = _warm_paper_tex
		st.modulate_color = Color(1.0, 1.0, 1.0, 0.96)
		st.content_margin_left = ml
		st.content_margin_right = mr
		st.content_margin_top = mt
		st.content_margin_bottom = mb
		return st
	return _paper_panel(Color(0.95, 0.92, 0.85, 0.95), Color(0.24, 0.20, 0.16, 0.72), 1, 3)


func _paper_panel(fill: Color, border: Color, bw: int, radius: int) -> StyleBoxFlat:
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
	sb.content_margin_left = 14
	sb.content_margin_right = 14
	sb.content_margin_top = 8
	sb.content_margin_bottom = 8
	sb.shadow_color = Color(0.03, 0.03, 0.04, 0.35)
	sb.shadow_size = 10
	sb.shadow_offset = Vector2(0, 4)
	return sb
