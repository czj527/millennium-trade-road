extends Node
## Root stage orchestrator for 《千禧之梦》 Godot 4 Pixel-3D Prototype.
## Hosts the 640x360 pixel-dithered 3D Era Desk, Pixel Grand Map, and Full-Screen Town VN Stage,
## plus `--capture-preview` automated GPU multi-state screenshot verification.

var _font: Font
var _desk_container: SubViewportContainer
var _desk_viewport: SubViewport
var _desk_hub: Node3D
var _dither_mat: ShaderMaterial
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
	_font = load("res://assets/fonts/fusion-pixel-12px-proportional-zh_hans.ttf")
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
	# 1. 3D Desk SubViewportContainer with subtle 4x4 Bayer pixel dithering shader
	_desk_container = SubViewportContainer.new()
	_desk_container.name = "DeskViewportContainer"
	_desk_container.set_anchors_preset(Control.PRESET_FULL_RECT)
	_desk_container.stretch = true
	_desk_container.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST

	var dither_sh: Shader = load("res://shaders/pixel_dither.gdshader")
	_dither_mat = ShaderMaterial.new()
	_dither_mat.shader = dither_sh
	_desk_container.material = _dither_mat
	add_child(_desk_container)

	_desk_viewport = SubViewport.new()
	_desk_viewport.name = "Desk3DSubViewport"
	_desk_viewport.size = Vector2i(640, 360)
	_desk_viewport.handle_input_locally = true
	_desk_viewport.physics_object_picking = true
	_desk_viewport.msaa_3d = Viewport.MSAA_DISABLED
	_desk_container.add_child(_desk_viewport)

	var desk_scene: PackedScene = load("res://scenes/desk/desk_hub.tscn")
	_desk_hub = desk_scene.instantiate()
	_desk_viewport.add_child(_desk_hub)

	# 2. Minimal floating diegetic overlay on Desk Hub (ZERO web header / ZERO form box!)
	_desk_overlay = Control.new()
	_desk_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	_desk_overlay.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_desk_overlay)

	# Top-left sculpted game title calligraphy stamp floating directly over dark room corner
	var title_box: VBoxContainer = VBoxContainer.new()
	title_box.position = Vector2(14, 10)
	title_box.add_theme_constant_override("separation", 2)
	title_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_desk_overlay.add_child(title_box)

	_title_stamp = Label.new()
	_title_stamp.text = "千 禧 之 梦"
	_title_stamp.add_theme_font_override("font", _font)
	_title_stamp.add_theme_font_size_override("font_size", 24)
	_title_stamp.add_theme_color_override("font_color", Color(0.95, 0.90, 0.78))
	_title_stamp.add_theme_color_override("font_outline_color", Color(0.08, 0.07, 0.08))
	_title_stamp.add_theme_constant_override("outline_size", 4)
	title_box.add_child(_title_stamp)

	_era_stamp = Label.new()
	_era_stamp.text = "2000 · 钨丝与绿皮  （按 1-4 切年代）"
	_era_stamp.add_theme_font_override("font", _font)
	_era_stamp.add_theme_font_size_override("font_size", 12)
	_era_stamp.add_theme_color_override("font_color", Color(0.86, 0.76, 0.56))
	_era_stamp.add_theme_color_override("font_outline_color", Color(0.08, 0.07, 0.08))
	_era_stamp.add_theme_constant_override("outline_size", 3)
	title_box.add_child(_era_stamp)

	# Bottom-center quiet interactive hover / hint ribbon
	_hover_label = Label.new()
	_hover_label.position = Vector2(110, 336)
	_hover_label.size = Vector2(420, 18)
	_hover_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_hover_label.text = "点击桌面物件：左「蓝皮账本」 · 中「折叠地图」 · 右「随身机」"
	_hover_label.add_theme_font_override("font", _font)
	_hover_label.add_theme_font_size_override("font_size", 12)
	_hover_label.add_theme_color_override("font_color", Color(0.94, 0.89, 0.76))
	_hover_label.add_theme_color_override("font_outline_color", Color(0.07, 0.07, 0.08))
	_hover_label.add_theme_constant_override("outline_size", 3)
	_desk_overlay.add_child(_hover_label)

	# Bottom focus controls (visible only when inspecting open Ledger or lifted Phone)
	_focus_action_bar = HBoxContainer.new()
	_focus_action_bar.position = Vector2(215, 326)
	_focus_action_bar.add_theme_constant_override("separation", 6)
	_focus_action_bar.visible = false
	_desk_overlay.add_child(_focus_action_bar)

	# 3. Illustrated Pixel Grand Map Layer
	var map_scene: PackedScene = load("res://scenes/map/grand_map.tscn")
	_grand_map = map_scene.instantiate()
	_grand_map.visible = false
	add_child(_grand_map)

	# 4. Full-Screen Town VN Stage Layer
	var town_scene: PackedScene = load("res://scenes/town/town_stage.tscn")
	_town_stage = town_scene.instantiate()
	_town_stage.visible = false
	add_child(_town_stage)

	# 5. Subtle pixel fade curtain for transitions
	_fade_rect = ColorRect.new()
	_fade_rect.set_anchors_preset(Control.PRESET_FULL_RECT)
	_fade_rect.color = Color(0.07, 0.07, 0.08, 0.0)
	_fade_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_fade_rect)


func _connect_signals() -> void:
	_desk_hub.connect("request_enter_map", _on_enter_map)
	_desk_hub.connect("hover_prompt_changed", _on_hover_prompt)
	_desk_hub.connect("focus_state_changed", _on_desk_focus_changed)
	_grand_map.connect("request_back_to_desk", _on_back_to_desk)
	_grand_map.connect("request_enter_town_stage", _on_enter_town_stage)
	_town_stage.connect("request_return_to_map", _on_enter_map)
	GameSession.era_changed.connect(_on_era_changed)


func _on_era_changed(_year: int, info: Dictionary) -> void:
	_era_stamp.text = "%s  （按 1-4 切年代）" % str(info.get("label", "2000"))
	var tint: Color = info.get("era_tint", Color(1.02, 0.98, 0.90))
	_dither_mat.set_shader_parameter("era_tint", Vector3(tint.r, tint.g, tint.b))


func _on_hover_prompt(text_str: String) -> void:
	if text_str == "":
		_hover_label.text = "点击桌面物件：左「蓝皮账本」 · 中「折叠地图」 · 右「随身机」"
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
		_add_action_btn("展开大地图", func() -> void: _on_enter_map())
		_add_action_btn("放下随身机", func() -> void: _desk_hub.call("set_focus_state", "idle"))
	else:
		_hover_label.visible = (focus_id == "idle")
		_focus_action_bar.visible = false


func _on_enter_map() -> void:
	GameSession.set_mode(GameModeStateMachine.Mode.GRAND_MAP)
	_desk_container.visible = false
	_desk_overlay.visible = false
	_town_stage.visible = false
	_grand_map.visible = true


func _on_back_to_desk(focus_target: String) -> void:
	_show_desk(focus_target, false)


func _on_enter_town_stage(_town_key: String) -> void:
	GameSession.set_mode(GameModeStateMachine.Mode.TOWN_STAGE)
	_desk_container.visible = false
	_desk_overlay.visible = false
	_grand_map.visible = false
	_town_stage.visible = true


func _show_desk(focus_target: String, instant: bool) -> void:
	_grand_map.visible = false
	_town_stage.visible = false
	_desk_container.visible = true
	_desk_overlay.visible = true
	_desk_hub.call("set_focus_state", focus_target, instant)


func _add_action_btn(label_str: String, callback: Callable) -> void:
	var b: Button = Button.new()
	b.text = " " + label_str + " "
	b.focus_mode = Control.FOCUS_NONE
	b.add_theme_font_override("font", _font)
	b.add_theme_font_size_override("font_size", 12)
	b.add_theme_color_override("font_color", Color(0.95, 0.92, 0.84))
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = Color(0.14, 0.14, 0.16, 0.94)
	sb.border_color = Color(0.84, 0.78, 0.66)
	sb.border_width_left = 1
	sb.border_width_right = 1
	sb.border_width_top = 1
	sb.border_width_bottom = 1
	sb.content_margin_left = 6
	sb.content_margin_right = 6
	sb.content_margin_top = 2
	sb.content_margin_bottom = 2
	sb.anti_aliasing = false
	b.add_theme_stylebox_override("normal", sb)
	b.add_theme_stylebox_override("hover", sb)
	b.pressed.connect(callback)
	_focus_action_bar.add_child(b)


func _run_capture_preview_sequence() -> void:
	var out_dir: String = ProjectSettings.globalize_path("res://../.local-evidence/godot-preview")
	DirAccess.make_dir_recursive_absolute(out_dir)

	# 1. 2000 3D Pixel Era Desk Idle
	GameSession.set_era_year(2000)
	_show_desk("idle", true)
	await _wait_frames(8)
	_save_frame(out_dir.path_join("01-desk-2000-idle.png"))

	# 2. 2000 3D Opened Stitched Ledger with live Chinese pixel pages
	_show_desk("ledger", true)
	await _wait_frames(8)
	_save_frame(out_dir.path_join("02-desk-2000-ledger-open.png"))

	# 3. 2000 3D Folded Road Map unfolding on the desk
	_show_desk("map_unfolding", true)
	await _wait_frames(8)
	_save_frame(out_dir.path_join("03-desk-2000-map-unfolding.png"))

	# 4. Illustrated Pixel Grand Map (Winter snow + 10 real towns + compact paper Cargo Slip)
	_on_enter_map()
	GameSession.set_season(3)
	_grand_map.call("open_slip_for_town", "yiwu")
	await _wait_frames(8)
	_save_frame(out_dir.path_join("04-grand-map-winter.png"))

	# 5. Full-screen Pixel Town Visual Novel Stage (Rainy county bus station + Qiang-ge portrait)
	_on_enter_town_stage("yiwu")
	await _wait_frames(8)
	_save_frame(out_dir.path_join("05-town-stage-vn.png"))

	# 6. 2018 Era Shift on 3D Desk (Cool steel glass night lighting contrast)
	GameSession.set_era_year(2018)
	_show_desk("idle", true)
	await _wait_frames(8)
	_save_frame(out_dir.path_join("06-desk-2018-era.png"))

	print("CAPTURE_PREVIEW_OK dir=" + out_dir)
	get_tree().quit(0)


func _wait_frames(count: int) -> void:
	for _i in range(count):
		await get_tree().process_frame


func _save_frame(abs_path: String) -> void:
	var img: Image = get_viewport().get_texture().get_image()
	# Save crisp 2x integer-upscaled 1280x720 preview for easy human review
	var out_img: Image = img.duplicate()
	out_img.resize(1280, 720, Image.INTERPOLATE_NEAREST)
	var err: Error = out_img.save_png(abs_path)
	print("SAVED_FRAME path=%s err=%d size=%dx%d" % [abs_path, err, out_img.get_width(), out_img.get_height()])
