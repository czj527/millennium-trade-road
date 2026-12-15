extends Node
## Root stage orchestrator for 《千禧之梦》 Godot 4 Forward+ Cinema Vertical Benchmark.
## Mounts the 1080p Forward+ 3D Era Desk directly inside the native Vulkan root viewport (zero pixel downsampling!),
## transitions in ONE UNBROKEN SHOT to the unfolded 2K physical paper road atlas on the walnut desk,
## and hosts the 1080p Rainy Coach Station A/B Character Comparator (`TOWN_STAGE`).

var _serif_font: Font
var _sans_font: Font
var _desk_hub: Node3D
var _ui_layer: CanvasLayer
var _grand_map: Control
var _town_stage: Control
var _desk_overlay: Control
var _title_stamp: Label
var _era_stamp: Label
var _hover_label: Label
var _focus_action_bar: HBoxContainer
var _fade_rect: ColorRect

var _capture_mode: bool = false


func _ready() -> void:
	_serif_font = GameSession.get_serif_font()
	_sans_font = GameSession.get_sans_font()
	_capture_mode = OS.get_cmdline_user_args().has("--capture-preview")

	_build_root_layers()
	_connect_signals()
	_show_desk("idle", true)

	if _capture_mode:
		_run_capture_preview_sequence()


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey:
		var ke: InputEventKey = event
		if ke.pressed and not ke.echo:
			match ke.keycode:
				KEY_1:
					GameSession.set_era_year(2000)
				KEY_2:
					GameSession.set_era_year(2008)
				KEY_3:
					GameSession.set_era_year(2013)
				KEY_4:
					GameSession.set_era_year(2018)


func _build_root_layers() -> void:
	# 1. Native Full-Resolution Forward+ 3D Era Desk (zero SubViewport downsampling, full Vulkan 4x MSAA + ACES + SSAO!)
	var desk_scene: PackedScene = load("res://scenes/desk/desk_hub.tscn")
	_desk_hub = desk_scene.instantiate()
	add_child(_desk_hub)

	# 2. 1080p High-Res CanvasLayer for diegetic overlays & full-screen Town VN Stage
	_ui_layer = CanvasLayer.new()
	_ui_layer.name = "CinemaUILayer"
	add_child(_ui_layer)

	# 2a. Minimal floating calligraphy stamp over dark shadow corner on Desk Hub (zero web navbar!)
	_desk_overlay = Control.new()
	_desk_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	_desk_overlay.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_ui_layer.add_child(_desk_overlay)

	var title_box: VBoxContainer = VBoxContainer.new()
	title_box.position = Vector2(46, 32)
	title_box.add_theme_constant_override("separation", 6)
	title_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_desk_overlay.add_child(title_box)

	_title_stamp = Label.new()
	_title_stamp.text = "千 禧 之 梦"
	_title_stamp.add_theme_font_override("font", _serif_font)
	_title_stamp.add_theme_font_size_override("font_size", 46)
	_title_stamp.add_theme_color_override("font_color", Color(0.96, 0.91, 0.80))
	_title_stamp.add_theme_color_override("font_outline_color", Color(0.05, 0.05, 0.06, 0.85))
	_title_stamp.add_theme_constant_override("outline_size", 6)
	title_box.add_child(_title_stamp)

	_era_stamp = Label.new()
	_era_stamp.text = "2000 · 钨丝与绿皮  （按 1–4 切年代光影）"
	_era_stamp.add_theme_font_override("font", _serif_font)
	_era_stamp.add_theme_font_size_override("font_size", 20)
	_era_stamp.add_theme_color_override("font_color", Color(0.88, 0.76, 0.54))
	_era_stamp.add_theme_color_override("font_outline_color", Color(0.05, 0.05, 0.06, 0.85))
	_era_stamp.add_theme_constant_override("outline_size", 4)
	title_box.add_child(_era_stamp)

	# Bottom-center quiet interactive hint ribbon
	_hover_label = Label.new()
	_hover_label.position = Vector2(360, 1012)
	_hover_label.size = Vector2(1200, 40)
	_hover_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_hover_label.text = "点击桌面物件：左「行商手记」 · 中「摊开公路图志」 · 右「2000 随身机」"
	_hover_label.add_theme_font_override("font", _serif_font)
	_hover_label.add_theme_font_size_override("font_size", 22)
	_hover_label.add_theme_color_override("font_color", Color(0.95, 0.90, 0.78))
	_hover_label.add_theme_color_override("font_outline_color", Color(0.04, 0.04, 0.05, 0.90))
	_hover_label.add_theme_constant_override("outline_size", 5)
	_desk_overlay.add_child(_hover_label)

	# Bottom focus action controls (visible when reading Ledger or holding Phone)
	_focus_action_bar = HBoxContainer.new()
	_focus_action_bar.position = Vector2(680, 996)
	_focus_action_bar.size = Vector2(560, 48)
	_focus_action_bar.alignment = BoxContainer.ALIGNMENT_CENTER
	_focus_action_bar.add_theme_constant_override("separation", 14)
	_focus_action_bar.visible = false
	_desk_overlay.add_child(_focus_action_bar)

	# 2b. Transparent 1080p Map-Table Overlay HUD (rides over the 3D unfolded physical paper map!)
	var map_scene: PackedScene = load("res://scenes/map/grand_map.tscn")
	_grand_map = map_scene.instantiate()
	_grand_map.visible = false
	_ui_layer.add_child(_grand_map)

	# 2c. Full-Screen 1080p Rainy Town Stage + Live A/B Art Direction Comparator
	var town_scene: PackedScene = load("res://scenes/town/town_stage.tscn")
	_town_stage = town_scene.instantiate()
	_town_stage.visible = false
	_ui_layer.add_child(_town_stage)

	# 2d. Silky cinema cross-dissolve curtain for Town Stage transitions
	_fade_rect = ColorRect.new()
	_fade_rect.set_anchors_preset(Control.PRESET_FULL_RECT)
	_fade_rect.color = Color(0.04, 0.05, 0.06, 0.0)
	_fade_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_ui_layer.add_child(_fade_rect)


func _connect_signals() -> void:
	_desk_hub.connect("request_enter_map", _on_enter_map_overhead)
	_desk_hub.connect("request_exit_map", _on_exit_map_overhead)
	_desk_hub.connect("hover_prompt_changed", _on_hover_prompt)
	_desk_hub.connect("focus_state_changed", _on_desk_focus_changed)
	_grand_map.connect("request_back_to_desk", _on_back_to_desk)
	_grand_map.connect("request_enter_town_stage", _on_enter_town_stage)
	_town_stage.connect("request_return_to_map", _on_return_from_town_stage)
	GameSession.era_changed.connect(_on_era_changed)


func _on_era_changed(_year: int, info: Dictionary) -> void:
	_era_stamp.text = "%s  （按 1–4 切年代光影）" % str(info.get("label", "2000"))


func _on_hover_prompt(text_str: String) -> void:
	if text_str == "":
		_hover_label.text = "点击桌面物件：左「行商手记」 · 中「摊开公路图志」 · 右「2000 随身机」"
	else:
		_hover_label.text = text_str


func _on_desk_focus_changed(focus_id: String) -> void:
	for c in _focus_action_bar.get_children():
		c.queue_free()

	if focus_id == "ledger":
		_hover_label.visible = false
		_focus_action_bar.visible = true
		_add_action_btn("上一页", func() -> void: _desk_hub.call("flip_ledger_page", -1))
		_add_action_btn("下一页", func() -> void: _desk_hub.call("flip_ledger_page", 1))
		_add_action_btn("合上账本", func() -> void: _desk_hub.call("set_focus_state", "idle"))
	elif focus_id == "phone":
		_hover_label.visible = false
		_focus_action_bar.visible = true
		_add_action_btn("摊开大地图", func() -> void: _desk_hub.call("set_focus_state", "map"))
		_add_action_btn("放下随身机", func() -> void: _desk_hub.call("set_focus_state", "idle"))
	else:
		_hover_label.visible = (focus_id == "idle")
		_focus_action_bar.visible = false


func _on_enter_map_overhead() -> void:
	# ONE-TAKE SEAMLESS TRANSITION: DeskHub remains 100% live & visible as camera glides overhead!
	_desk_overlay.visible = false
	_town_stage.visible = false
	_grand_map.visible = true


func _on_exit_map_overhead() -> void:
	_grand_map.visible = false
	_desk_overlay.visible = true


func _on_back_to_desk(focus_target: String) -> void:
	_show_desk(focus_target, false)


func _on_enter_town_stage(_town_key: String) -> void:
	GameSession.set_mode(GameModeStateMachine.Mode.TOWN_STAGE)
	if _capture_mode:
		_desk_overlay.visible = false
		_grand_map.visible = false
		_town_stage.visible = true
		return
	var tw: Tween = create_tween()
	tw.tween_property(_fade_rect, "color:a", 1.0, 0.22).set_trans(Tween.TRANS_SINE)
	tw.tween_callback(func() -> void:
		_desk_overlay.visible = false
		_grand_map.visible = false
		_town_stage.visible = true
	)
	tw.tween_property(_fade_rect, "color:a", 0.0, 0.28).set_trans(Tween.TRANS_SINE)


func _on_return_from_town_stage() -> void:
	GameSession.set_mode(GameModeStateMachine.Mode.GRAND_MAP)
	if _capture_mode:
		_town_stage.visible = false
		_grand_map.visible = true
		return
	var tw: Tween = create_tween()
	tw.tween_property(_fade_rect, "color:a", 1.0, 0.20).set_trans(Tween.TRANS_SINE)
	tw.tween_callback(func() -> void:
		_town_stage.visible = false
		_grand_map.visible = true
	)
	tw.tween_property(_fade_rect, "color:a", 0.0, 0.26).set_trans(Tween.TRANS_SINE)


func _show_desk(focus_target: String, instant: bool) -> void:
	_town_stage.visible = false
	_desk_hub.visible = true
	_desk_overlay.visible = (focus_target != "map")
	_grand_map.visible = (focus_target == "map")
	_desk_hub.call("set_focus_state", focus_target, instant)


func _add_action_btn(label_str: String, callback: Callable) -> void:
	var b: Button = Button.new()
	b.text = label_str
	b.focus_mode = Control.FOCUS_NONE
	b.add_theme_font_override("font", _serif_font)
	b.add_theme_font_size_override("font_size", 20)
	b.add_theme_color_override("font_color", Color(0.96, 0.93, 0.86))
	b.add_theme_color_override("font_hover_color", Color(1.0, 0.86, 0.56))
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = Color(0.09, 0.10, 0.12, 0.88)
	sb.border_color = Color(0.80, 0.68, 0.46, 0.72)
	sb.border_width_left = 1
	sb.border_width_right = 1
	sb.border_width_top = 1
	sb.border_width_bottom = 1
	sb.corner_radius_top_left = 5
	sb.corner_radius_top_right = 5
	sb.corner_radius_bottom_left = 5
	sb.corner_radius_bottom_right = 5
	sb.content_margin_left = 20
	sb.content_margin_right = 20
	sb.content_margin_top = 8
	sb.content_margin_bottom = 8
	b.add_theme_stylebox_override("normal", sb)
	var sb_h: StyleBoxFlat = sb.duplicate()
	sb_h.bg_color = Color(0.18, 0.22, 0.20, 0.94)
	sb_h.border_color = Color(0.96, 0.82, 0.52)
	b.add_theme_stylebox_override("hover", sb_h)
	b.pressed.connect(callback)
	_focus_action_bar.add_child(b)


func _run_capture_preview_sequence() -> void:
	var out_dir: String = ProjectSettings.globalize_path("res://../.local-evidence/godot-preview")
	DirAccess.make_dir_recursive_absolute(out_dir)

	# 1. 2000 Forward+ Cinematic PBR 3D Era Desk Idle
	GameSession.set_era_year(2000)
	_show_desk("idle", true)
	await _wait_frames(12)
	_save_frame(out_dir.path_join("01-desk-2000-idle.png"))

	# 2. 2000 3D Opened Indigo Cloth Stitched Ledger (High-res Noto Serif SC pages)
	_show_desk("ledger", true)
	await _wait_frames(10)
	_save_frame(out_dir.path_join("02-desk-2000-ledger-open.png"))

	# 3. 2000 3D Lifted Feature Phone close-up
	_show_desk("phone", true)
	await _wait_frames(10)
	_save_frame(out_dir.path_join("03-desk-2000-phone-focus.png"))

	# 4. ONE-TAKE Unfolded 2K Physical Paper Zhe-Wan-Gan Atlas on 3D Walnut Desk + Cargo Slip
	_show_desk("map", true)
	GameSession.set_season(3)
	_desk_hub.call("select_town_on_map", "yiwu")
	await _wait_frames(12)
	_save_frame(out_dir.path_join("04-desk-map-one-take.png"))

	# 5A. Probe 1: 1080p Rainy 2000 Coach Station + Lianhuanhua Dip-Pen Wash Sketch Card
	_on_enter_town_stage("yiwu")
	_town_stage.call("set_art_probe_mode", "ink_card_1")
	await _wait_frames(10)
	_save_frame(out_dir.path_join("05a-town-stage-ink-card.png"))

	# 5B. Probe 2: 1080p Rainy 2000 Coach Station + Ligne Claire Flat-Color Zero-Fringe Cutout
	_town_stage.call("set_art_probe_mode", "ink_cutout_2")
	await _wait_frames(10)
	_save_frame(out_dir.path_join("05b-town-stage-ink-cutout.png"))

	# 5C. Probe 3: 1080p Rainy 2000 Coach Station + Editorial Dry-Pen 2-Tone Sketch Card
	_town_stage.call("set_art_probe_mode", "ink_sketch_3")
	await _wait_frames(10)
	_save_frame(out_dir.path_join("05c-town-stage-ink-sketch.png"))

	# 6. 2018 Era Shift on Forward+ 3D Desk (Cool steel night lighting contrast)
	GameSession.set_era_year(2018)
	_show_desk("idle", true)
	await _wait_frames(12)
	_save_frame(out_dir.path_join("06-desk-2018-era.png"))

	print("CAPTURE_PREVIEW_OK dir=" + out_dir)
	get_tree().quit(0)


func _wait_frames(count: int) -> void:
	for _i in range(count):
		await get_tree().process_frame


func _save_frame(abs_path: String) -> void:
	var img: Image = get_viewport().get_texture().get_image()
	var err: Error = img.save_png(abs_path)
	print("SAVED_FRAME path=%s err=%d size=%dx%d" % [abs_path, err, img.get_width(), img.get_height()])
