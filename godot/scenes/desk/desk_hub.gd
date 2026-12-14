extends Node3D
## First-person 3D Low-Poly Pixel Era Desk ("时代之桌") following ARCH-002 3D_ASSET_SPEC v1.0.
## Strictly uses ARCH-002 canonical node names (Prop_MapFolded, Prop_LedgerBook, Prop_PhoneHandset,
## Prop_DeskLamp, Prop_EnamelMug, Cam_DeskIdle, Cam_MapFocus, Cam_LedgerFocus, Cam_PhoneFocus).

signal request_enter_map()
signal hover_prompt_changed(prompt_text: String)
signal focus_state_changed(focus_id: String)

var _camera: Camera3D
var _spot_light: SpotLight3D
var _lamp_fill_light: OmniLight3D
var _rim_light: DirectionalLight3D
var _world_env: WorldEnvironment
var _lamp_shade_mat: StandardMaterial3D
var _lamp_bulb_mat: StandardMaterial3D
var _window_sky_mat: StandardMaterial3D

var _cam_anchors: Dictionary = {}
var _active_focus: String = "idle" # "idle" | "ledger" | "phone" | "map_unfolding"
var _hovered_prop: String = ""
var _time: float = 0.0

# Interactive prop roots & animated pivots
var _map_root: Node3D
var _map_left_pivot: Node3D
var _map_right_pivot: Node3D
var _ledger_root: Node3D
var _ledger_cover_pivot: Node3D
var _phone_root: Node3D
var _phone_home_pos: Vector3
var _phone_home_rot: Vector3
var _steam_nodes: Array[MeshInstance3D] = []
var _rain_nodes: Array[MeshInstance3D] = []

# Live SubViewport dynamic textures (ARCH-002 Mat_PhoneScreen / Mat_LedgerLeftPage / Mat_LedgerRightPage)
var _phone_vp: SubViewport
var _phone_label_top: Label
var _phone_label_body: Label
var _ledger_left_vp: SubViewport
var _ledger_right_vp: SubViewport
var _ledger_right_body: Label
var _ledger_page_idx: int = 0

var _map_unfold_progress: float = 0.0
var _ledger_open_progress: float = 0.0
var _phone_lift_progress: float = 0.0
var _target_map_unfold: float = 0.0
var _target_ledger_open: float = 0.0
var _target_phone_lift: float = 0.0


func _ready() -> void:
	_setup_environment_and_lights()
	_setup_cameras()
	_setup_live_subviewports()
	_build_desk_environment()
	_build_prop_map_folded()
	_build_prop_ledger_book()
	_build_prop_phone_handset()
	_build_prop_desk_lamp()
	_build_prop_enamel_mug()
	_build_small_era_clutter()

	apply_era(GameSession.get_era_info())
	GameSession.era_changed.connect(func(_y: int, info: Dictionary) -> void: apply_era(info))
	GameSession.state_updated.connect(_refresh_dynamic_surfaces)
	_refresh_dynamic_surfaces()


func _process(delta: float) -> void:
	_time += delta

	# Smooth animation interpolation for folding map, opening ledger, and lifting handset
	var rate: float = clampf(delta * 5.2, 0.0, 1.0)
	_map_unfold_progress = lerpf(_map_unfold_progress, _target_map_unfold, rate)
	_ledger_open_progress = lerpf(_ledger_open_progress, _target_ledger_open, rate)
	_phone_lift_progress = lerpf(_phone_lift_progress, _target_phone_lift, rate)

	_apply_prop_transforms()
	_update_camera_rig(delta)
	_animate_atmosphere(delta)


func _unhandled_input(event: InputEvent) -> void:
	if not visible:
		return
	if event is InputEventMouseMotion:
		if _active_focus == "idle":
			_update_hover_pick((event as InputEventMouseMotion).position)
	elif event is InputEventMouseButton:
		var mb: InputEventMouseButton = event
		if mb.button_index == MOUSE_BUTTON_LEFT and mb.pressed:
			if _active_focus == "idle":
				_update_hover_pick(mb.position)
				if _hovered_prop == "map":
					trigger_unfold_map(true)
				elif _hovered_prop == "ledger":
					set_focus_state("ledger")
				elif _hovered_prop == "phone":
					set_focus_state("phone")
	elif event is InputEventKey:
		var ke: InputEventKey = event
		if ke.pressed and not ke.echo and ke.keycode == KEY_ESCAPE and _active_focus != "idle":
			set_focus_state("idle")


func set_focus_state(focus_id: String, instant: bool = false) -> void:
	_active_focus = focus_id
	_target_map_unfold = 1.0 if focus_id == "map_unfolding" else 0.0
	_target_ledger_open = 1.0 if focus_id == "ledger" else 0.0
	_target_phone_lift = 1.0 if focus_id == "phone" else 0.0
	if instant:
		_map_unfold_progress = _target_map_unfold
		_ledger_open_progress = _target_ledger_open
		_phone_lift_progress = _target_phone_lift
		_apply_prop_transforms()
		_snap_camera_to_focus()
	if focus_id == "ledger":
		GameSession.set_mode(GameModeStateMachine.Mode.LEDGER_BOOK)
	elif focus_id == "phone":
		GameSession.set_mode(GameModeStateMachine.Mode.HANDSET_VIEW)
	elif focus_id == "idle":
		GameSession.set_mode(GameModeStateMachine.Mode.DESK_HUB)
	_refresh_dynamic_surfaces()
	focus_state_changed.emit(focus_id)
	hover_prompt_changed.emit("")


func trigger_unfold_map(enter_map_after: bool = true) -> void:
	set_focus_state("map_unfolding", false)
	if enter_map_after:
		var timer: SceneTreeTimer = get_tree().create_timer(0.82)
		timer.timeout.connect(func() -> void:
			if _active_focus == "map_unfolding":
				request_enter_map.emit()
		)


func flip_ledger_page(delta_page: int) -> void:
	_ledger_page_idx = posmod(_ledger_page_idx + delta_page, 3)
	_refresh_dynamic_surfaces()


func apply_era(info: Dictionary) -> void:
	var lc: Color = info.get("lamp_color", Color(1.0, 0.76, 0.45))
	var le: float = float(info.get("lamp_energy", 1.65))
	if _spot_light:
		_spot_light.light_color = lc
		_spot_light.light_energy = le
	if _lamp_fill_light:
		_lamp_fill_light.light_color = lc
		_lamp_fill_light.light_energy = le * 0.18
	if _world_env and _world_env.environment:
		_world_env.environment.ambient_light_color = info.get("ambient_color", Color(0.14, 0.19, 0.24))
		_world_env.environment.ambient_light_energy = float(info.get("ambient_energy", 0.40))
		_world_env.environment.background_color = info.get("ambient_color", Color(0.08, 0.10, 0.13))
	if _lamp_shade_mat:
		_lamp_shade_mat.albedo_color = info.get("shade_color", Color(0.16, 0.36, 0.29))
	if _lamp_bulb_mat:
		_lamp_bulb_mat.albedo_color = lc
		_lamp_bulb_mat.emission = lc
	if _window_sky_mat:
		_window_sky_mat.albedo_color = info.get("window_sky", Color(0.11, 0.18, 0.25))
		_window_sky_mat.emission = (info.get("window_sky", Color(0.11, 0.18, 0.25)) as Color) * 0.85
	_refresh_dynamic_surfaces()


func _setup_environment_and_lights() -> void:
	_world_env = WorldEnvironment.new()
	_world_env.name = "DeskWorldEnvironment"
	var env: Environment = Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.08, 0.10, 0.13, 1.0)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.12, 0.17, 0.22, 1.0)
	env.ambient_light_energy = 0.50
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	_world_env.environment = env
	add_child(_world_env)

	# Warm tungsten pool positioned cleanly BELOW the banker shade rim so props cast crisp cozy shadows!
	_spot_light = SpotLight3D.new()
	_spot_light.name = "LampSpotLight"
	_spot_light.position = Vector3(-0.36, 0.40, -0.14)
	_spot_light.light_color = Color(1.0, 0.74, 0.42, 1.0)
	_spot_light.light_energy = 5.4
	_spot_light.spot_range = 3.6
	_spot_light.spot_angle = 72.0
	_spot_light.spot_attenuation = 0.65
	_spot_light.shadow_enabled = true
	_spot_light.shadow_bias = 0.012
	add_child(_spot_light)
	_spot_light.look_at(Vector3(0.04, 0.0, 0.06), Vector3.UP)

	# Soft warm bounce light under the desk lamp so open ledger & folded map glow gently
	_lamp_fill_light = OmniLight3D.new()
	_lamp_fill_light.name = "LampWarmBounce"
	_lamp_fill_light.position = Vector3(-0.18, 0.42, 0.05)
	_lamp_fill_light.light_color = Color(1.0, 0.76, 0.45, 1.0)
	_lamp_fill_light.light_energy = 1.1
	_lamp_fill_light.omni_range = 2.4
	_lamp_fill_light.omni_attenuation = 1.1
	_lamp_fill_light.shadow_enabled = false
	add_child(_lamp_fill_light)

	# Cool teal moonlight/rain window rim light for crisp 3D depth separation
	_rim_light = DirectionalLight3D.new()
	_rim_light.name = "WindowRimLight"
	_rim_light.light_color = Color(0.48, 0.68, 0.82, 1.0)
	_rim_light.light_energy = 0.26
	_rim_light.shadow_enabled = false
	add_child(_rim_light)
	_rim_light.look_at_from_position(Vector3(0.25, 0.72, -0.92), Vector3(0.0, 0.0, 0.15), Vector3.UP)


func _setup_cameras() -> void:
	_camera = Camera3D.new()
	_camera.name = "MainDeskCamera"
	_camera.fov = 42.0
	_camera.near = 0.05
	_camera.far = 25.0
	add_child(_camera)

	# Framed to showcase green desk lamp, rainy window, wooden desk, ledger, folded map, mug & phone!
	_add_camera_anchor("Cam_DeskIdle", Vector3(0.0, 0.72, 0.90), Vector3(0.0, 0.08, -0.08))
	_add_camera_anchor("Cam_MapFocus", Vector3(0.02, 0.50, 0.15), Vector3(0.02, 0.01, 0.04))
	_add_camera_anchor("Cam_LedgerFocus", Vector3(-0.50, 0.48, 0.27), Vector3(-0.51, 0.02, 0.09))
	_add_camera_anchor("Cam_PhoneFocus", Vector3(0.32, 0.42, 0.56), Vector3(0.22, 0.30, 0.24))

	_snap_camera_to_focus()


func _add_camera_anchor(anchor_name: String, pos: Vector3, look_target: Vector3) -> void:
	var m: Marker3D = Marker3D.new()
	m.name = anchor_name
	add_child(m)
	m.look_at_from_position(pos, look_target, Vector3.UP)
	_cam_anchors[anchor_name] = m


func _setup_live_subviewports() -> void:
	var font_res: Font = load("res://assets/fonts/fusion-pixel-12px-proportional-zh_hans.ttf")

	# 1. Phone Live Dot-Matrix LCD SubViewport (Mat_PhoneScreen)
	_phone_vp = SubViewport.new()
	_phone_vp.name = "SubVP_PhoneScreen"
	_phone_vp.size = Vector2i(120, 128)
	_phone_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_phone_vp.transparent_bg = false
	add_child(_phone_vp)

	var pbg: ColorRect = ColorRect.new()
	pbg.color = Color(0.56, 0.69, 0.49, 1.0)
	pbg.set_anchors_preset(Control.PRESET_FULL_RECT)
	_phone_vp.add_child(pbg)

	var phdr: ColorRect = ColorRect.new()
	phdr.color = Color(0.14, 0.21, 0.14, 1.0)
	phdr.position = Vector2(0, 0)
	phdr.size = Vector2(120, 20)
	_phone_vp.add_child(phdr)

	_phone_label_top = Label.new()
	_phone_label_top.position = Vector2(5, 3)
	_phone_label_top.size = Vector2(110, 16)
	_phone_label_top.add_theme_font_override("font", font_res)
	_phone_label_top.add_theme_font_size_override("font_size", 12)
	_phone_label_top.add_theme_color_override("font_color", Color(0.64, 0.78, 0.56, 1.0))
	_phone_vp.add_child(_phone_label_top)

	_phone_label_body = Label.new()
	_phone_label_body.position = Vector2(6, 26)
	_phone_label_body.size = Vector2(108, 96)
	_phone_label_body.autowrap_mode = TextServer.AUTOWRAP_ARBITRARY
	_phone_label_body.add_theme_font_override("font", font_res)
	_phone_label_body.add_theme_font_size_override("font_size", 12)
	_phone_label_body.add_theme_color_override("font_color", Color(0.12, 0.19, 0.12, 1.0))
	_phone_vp.add_child(_phone_label_body)

	# 2. Ledger Left Page SubViewport (Mat_LedgerLeftPage)
	_ledger_left_vp = SubViewport.new()
	_ledger_left_vp.name = "SubVP_LedgerLeft"
	_ledger_left_vp.size = Vector2i(220, 280)
	_ledger_left_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	add_child(_ledger_left_vp)

	var lbg: ColorRect = ColorRect.new()
	lbg.color = Color(0.92, 0.89, 0.81, 1.0)
	lbg.set_anchors_preset(Control.PRESET_FULL_RECT)
	_ledger_left_vp.add_child(lbg)

	var lborder: ColorRect = ColorRect.new()
	lborder.color = Color(0.71, 0.26, 0.20, 1.0)
	lborder.position = Vector2(14, 14)
	lborder.size = Vector2(192, 2)
	_ledger_left_vp.add_child(lborder)

	var ltitle: Label = Label.new()
	ltitle.text = "千禧之梦\n行商手记"
	ltitle.position = Vector2(18, 26)
	ltitle.size = Vector2(184, 56)
	ltitle.add_theme_font_override("font", font_res)
	ltitle.add_theme_font_size_override("font_size", 24)
	ltitle.add_theme_color_override("font_color", Color(0.11, 0.10, 0.11, 1.0))
	_ledger_left_vp.add_child(ltitle)

	var lsub: Label = Label.new()
	lsub.text = "第一幕 · 2000-2005\n县乡公路上的第一桶金\n\n「人走过的地方，\n　账本记得住价钱，\n　心底记得住人。」"
	lsub.position = Vector2(18, 98)
	lsub.size = Vector2(184, 148)
	lsub.autowrap_mode = TextServer.AUTOWRAP_ARBITRARY
	lsub.add_theme_font_override("font", font_res)
	lsub.add_theme_font_size_override("font_size", 12)
	lsub.add_theme_color_override("font_color", Color(0.24, 0.22, 0.21, 1.0))
	_ledger_left_vp.add_child(lsub)

	var chop_bg: ColorRect = ColorRect.new()
	chop_bg.color = Color(0.71, 0.26, 0.20, 1.0)
	chop_bg.position = Vector2(160, 224)
	chop_bg.size = Vector2(36, 36)
	_ledger_left_vp.add_child(chop_bg)

	var chop_lbl: Label = Label.new()
	chop_lbl.text = "梦"
	chop_lbl.position = Vector2(166, 228)
	chop_lbl.add_theme_font_override("font", font_res)
	chop_lbl.add_theme_font_size_override("font_size", 24)
	chop_lbl.add_theme_color_override("font_color", Color(0.95, 0.92, 0.86, 1.0))
	_ledger_left_vp.add_child(chop_lbl)

	# 3. Ledger Right Page SubViewport (Mat_LedgerRightPage)
	_ledger_right_vp = SubViewport.new()
	_ledger_right_vp.name = "SubVP_LedgerRight"
	_ledger_right_vp.size = Vector2i(220, 280)
	_ledger_right_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	add_child(_ledger_right_vp)

	var rbg: ColorRect = ColorRect.new()
	rbg.color = Color(0.93, 0.90, 0.83, 1.0)
	rbg.set_anchors_preset(Control.PRESET_FULL_RECT)
	_ledger_right_vp.add_child(rbg)

	for row_y in range(44, 260, 24):
		var rule: ColorRect = ColorRect.new()
		rule.color = Color(0.80, 0.75, 0.66, 1.0)
		rule.position = Vector2(14, row_y)
		rule.size = Vector2(192, 1)
		_ledger_right_vp.add_child(rule)

	_ledger_right_body = Label.new()
	_ledger_right_body.position = Vector2(16, 18)
	_ledger_right_body.size = Vector2(188, 246)
	_ledger_right_body.autowrap_mode = TextServer.AUTOWRAP_ARBITRARY
	_ledger_right_body.add_theme_font_override("font", font_res)
	_ledger_right_body.add_theme_font_size_override("font_size", 12)
	_ledger_right_body.add_theme_color_override("font_color", Color(0.14, 0.13, 0.14, 1.0))
	_ledger_right_vp.add_child(_ledger_right_body)


func _refresh_dynamic_surfaces() -> void:
	var info: Dictionary = GameSession.get_era_info()
	if _phone_label_top:
		_phone_label_top.text = str(info.get("phone_label", "2000.01"))
	if _phone_label_body:
		_phone_label_body.text = "%s\n\n[现银 ¥%d]\n[在城 %s]" % [
			str(info.get("phone_sms", "")),
			GameSession.cash,
			str(GameSession.get_current_town().get("name", "义乌")),
		]

	if _ledger_right_body:
		if _ledger_page_idx == 0:
			var lines: PackedStringArray = [
				"【现时账目 · 第 1 页】",
				"年份：%d年%d月%d日" % [GameSession.current_year, GameSession.current_month, GameSession.current_day],
				"现银：¥%d   载重：%d/%dkg" % [GameSession.cash, GameSession.get_used_weight(), GameSession.capacity_kg],
				"落脚：%s" % str(GameSession.get_current_town().get("name", "义乌")),
				"————————————",
			]
			var start_i: int = maxi(0, GameSession.ledger_entries.size() - 4)
			for i in range(start_i, GameSession.ledger_entries.size()):
				lines.append("· " + str(GameSession.ledger_entries[i]))
			_ledger_right_body.text = "\n".join(lines)
		elif _ledger_page_idx == 1:
			_ledger_right_body.text = "【沿途故人 · 第 2 页】\n\n· 强哥（义乌长途站）\n  点头之交，留过半车拼货位。\n\n· 苏晓岚（景德镇窑口）\n  尚未照面，听闻守着老柴窑。\n\n（交情凭事而记，不画数值条）"
		else:
			_ledger_right_body.text = "【时代剪报 · 第 3 页】\n\n· 2000：县县通公路号角吹响\n· 小商品沿省道外运兴起\n· 绿皮火车与中巴撑起客运\n\n提示：按 1-4 键可预览\n2000→2018 桌面时代演进。"


func _build_desk_environment() -> void:
	var env_root: Node3D = Node3D.new()
	env_root.name = "DeskEnvironment"
	add_child(env_root)

	var wood_tex: Texture2D = load("res://assets/models/desk_2000/textures/desk_wood.png")
	var wood_mat: StandardMaterial3D = _pixel_mat(wood_tex, Color.WHITE, 0.88)

	# Tabletop strictly aligned at Y = 0.000 (thickness 0.05m -> center at Y = -0.025)
	_add_box(env_root, "TableTop", Vector3(1.66, 0.05, 0.90), Vector3(0.0, -0.025, 0.0), wood_mat)
	# Darker bevelled trim strip along front and sides
	var trim_mat: StandardMaterial3D = _pixel_mat(null, Color(0.18, 0.12, 0.09), 0.90)
	_add_box(env_root, "TableFrontTrim", Vector3(1.68, 0.055, 0.022), Vector3(0.0, -0.028, 0.455), trim_mat)
	# Desk drawer apron underneath
	_add_box(env_root, "TableApron", Vector3(1.52, 0.16, 0.78), Vector3(0.0, -0.13, -0.02), trim_mat)

	# Aged room back wall
	var wall_mat: StandardMaterial3D = _pixel_mat(null, Color(0.17, 0.21, 0.22), 0.95)
	_add_box(env_root, "BackWallLeft", Vector3(0.86, 1.30, 0.06), Vector3(-0.56, 0.45, -0.48), wall_mat)
	_add_box(env_root, "BackWallRight", Vector3(0.55, 1.30, 0.06), Vector3(0.82, 0.45, -0.48), wall_mat)
	_add_box(env_root, "BackWallBottom", Vector3(1.80, 0.26, 0.06), Vector3(0.0, 0.02, -0.48), wall_mat)
	_add_box(env_root, "BackWallTop", Vector3(1.80, 0.40, 0.06), Vector3(0.0, 0.92, -0.48), wall_mat)

	# Rainy Night Window behind desk (X: -0.13 .. 0.55, Y: 0.15 .. 0.72)
	var win_frame_mat: StandardMaterial3D = _pixel_mat(null, Color(0.24, 0.18, 0.14), 0.85)
	_add_box(env_root, "WinSill", Vector3(0.76, 0.03, 0.11), Vector3(0.21, 0.14, -0.45), win_frame_mat)
	_add_box(env_root, "WinBarV", Vector3(0.024, 0.60, 0.04), Vector3(0.21, 0.44, -0.46), win_frame_mat)
	_add_box(env_root, "WinBarH", Vector3(0.70, 0.022, 0.04), Vector3(0.21, 0.46, -0.46), win_frame_mat)

	_window_sky_mat = _pixel_mat(null, Color(0.10, 0.16, 0.22), 1.0)
	_window_sky_mat.emission_enabled = true
	_window_sky_mat.emission = Color(0.08, 0.13, 0.18)
	_add_box(env_root, "WindowSkyBackdrop", Vector3(0.76, 0.64, 0.02), Vector3(0.21, 0.45, -0.56), _window_sky_mat)

	# Distant county apartment silhouettes + warm lit pinpoints outside the window
	var bld_mat: StandardMaterial3D = _pixel_mat(null, Color(0.07, 0.09, 0.12), 1.0)
	var lit_mat: StandardMaterial3D = _pixel_mat(null, Color(0.95, 0.72, 0.36), 1.0)
	lit_mat.emission_enabled = true
	lit_mat.emission = Color(0.95, 0.70, 0.32)
	lit_mat.emission_energy_multiplier = 1.6

	_add_box(env_root, "DistBld1", Vector3(0.20, 0.30, 0.02), Vector3(0.02, 0.30, -0.53), bld_mat)
	_add_box(env_root, "DistBld2", Vector3(0.24, 0.38, 0.02), Vector3(0.36, 0.33, -0.53), bld_mat)
	for wp in [
		Vector3(-0.02, 0.36, -0.515), Vector3(0.04, 0.31, -0.515), Vector3(0.04, 0.24, -0.515),
		Vector3(0.30, 0.42, -0.515), Vector3(0.38, 0.36, -0.515), Vector3(0.42, 0.28, -0.515),
		Vector3(0.30, 0.25, -0.515),
	]:
		_add_box(env_root, "LitWin", Vector3(0.024, 0.028, 0.008), wp, lit_mat)

	# Animated falling rain streaks on window plane
	var rain_mat: StandardMaterial3D = _pixel_mat(null, Color(0.68, 0.80, 0.88, 0.65), 0.3)
	rain_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	rain_mat.emission_enabled = true
	rain_mat.emission = Color(0.42, 0.56, 0.64)
	for i in range(14):
		var drop: MeshInstance3D = _add_box(
			env_root,
			"RainStreak_%d" % i,
			Vector3(0.004, 0.042, 0.004),
			Vector3(-0.08 + float(i) * 0.045, 0.20 + fmod(float(i) * 0.13, 0.48), -0.475),
			rain_mat
		)
		drop.rotation_degrees.z = -10.0
		_rain_nodes.append(drop)


func _build_prop_map_folded() -> void:
	_map_root = Node3D.new()
	_map_root.name = "Prop_MapFolded"
	_map_root.position = Vector3(0.02, 0.008, 0.04)
	add_child(_map_root)

	var cover_tex: Texture2D = load("res://assets/models/desk_2000/textures/map_cover.png")
	var map_inner_tex: Texture2D = load("res://assets/pixel/map/zhe_wan_gan_base.png")
	var cover_mat: StandardMaterial3D = _pixel_mat(cover_tex, Color(0.76, 0.75, 0.72), 0.95)
	var inner_mat: StandardMaterial3D = _pixel_mat(map_inner_tex, Color(0.76, 0.75, 0.72), 0.96)
	inner_mat.resource_name = "Mat_MapPreview"
	var paper_edge_mat: StandardMaterial3D = _pixel_mat(null, Color(0.88, 0.84, 0.75), 0.94)

	# Center base sheet (0.24 x 0.30)
	_add_box(_map_root, "CenterBase", Vector3(0.24, 0.006, 0.30), Vector3(0.0, 0.0, 0.0), paper_edge_mat)
	# Full inner road map quad (sits cleanly ABOVE opened wings as map unfurls!)
	var full_map_plane: MeshInstance3D = MeshInstance3D.new()
	full_map_plane.name = "InnerAtlasSheet"
	var pm: PlaneMesh = PlaneMesh.new()
	pm.size = Vector2(0.54, 0.304)
	full_map_plane.mesh = pm
	full_map_plane.material_override = inner_mat
	full_map_plane.position = Vector3(0.0, 0.004, 0.0)
	full_map_plane.scale = Vector3(0.42, 1.0, 0.96)
	_map_root.add_child(full_map_plane)

	# Left folding panel pivot (sits folded across left half, opens outward to -X)
	_map_left_pivot = Node3D.new()
	_map_left_pivot.name = "LeftWingPivot"
	_map_left_pivot.position = Vector3(-0.12, 0.005, 0.0)
	_map_root.add_child(_map_left_pivot)
	_add_box(_map_left_pivot, "LeftWingMesh", Vector3(0.12, 0.004, 0.30), Vector3(0.06, 0.002, 0.0), cover_mat)

	# Right folding panel pivot (sits folded across right half, opens outward to +X)
	_map_right_pivot = Node3D.new()
	_map_right_pivot.name = "RightWingPivot"
	_map_right_pivot.position = Vector3(0.12, 0.007, 0.0)
	_map_root.add_child(_map_right_pivot)
	_add_box(_map_right_pivot, "RightWingMesh", Vector3(0.12, 0.004, 0.30), Vector3(-0.06, 0.002, 0.0), cover_mat)

	_add_pick_collider(_map_root, "map", Vector3(0.28, 0.04, 0.34))


func _build_prop_ledger_book() -> void:
	_ledger_root = Node3D.new()
	_ledger_root.name = "Prop_LedgerBook"
	_ledger_root.position = Vector3(-0.43, 0.002, 0.08)
	_ledger_root.rotation_degrees.y = 11.0
	add_child(_ledger_root)

	var cover_tex: Texture2D = load("res://assets/models/desk_2000/textures/ledger_cover.png")
	var cover_mat: StandardMaterial3D = _pixel_mat(cover_tex, Color.WHITE, 0.88)
	var spine_mat: StandardMaterial3D = _pixel_mat(null, Color(0.14, 0.22, 0.31), 0.90)
	var pages_mat: StandardMaterial3D = _pixel_mat(null, Color(0.90, 0.86, 0.77), 0.95)
	var ribbon_mat: StandardMaterial3D = _pixel_mat(null, Color(0.71, 0.24, 0.19), 0.85)

	# Back cover + stacked ivory pages block
	_add_box(_ledger_root, "BackCover", Vector3(0.23, 0.006, 0.29), Vector3(0.0, 0.003, 0.0), spine_mat)
	_add_box(_ledger_root, "PageBlock", Vector3(0.215, 0.018, 0.275), Vector3(0.004, 0.015, 0.0), pages_mat)
	_add_box(_ledger_root, "Spine", Vector3(0.014, 0.028, 0.292), Vector3(-0.112, 0.014, 0.0), spine_mat)
	# Red silk bookmark ribbon sticking out bottom edge
	_add_box(_ledger_root, "RibbonTail", Vector3(0.016, 0.002, 0.055), Vector3(0.02, 0.002, 0.165), ribbon_mat)

	# Right live page texture lying on top of page block (Mat_LedgerRightPage)
	var right_page_mat: StandardMaterial3D = _pixel_mat(_ledger_right_vp.get_texture(), Color(0.76, 0.75, 0.72), 0.96)
	right_page_mat.resource_name = "Mat_LedgerRightPage"
	var right_plane: MeshInstance3D = MeshInstance3D.new()
	right_plane.name = "RightLivePage"
	var rpm: PlaneMesh = PlaneMesh.new()
	rpm.size = Vector2(0.205, 0.265)
	right_plane.mesh = rpm
	right_plane.material_override = right_page_mat
	right_plane.position = Vector3(0.004, 0.0246, 0.0)
	_ledger_root.add_child(right_plane)

	# Hinged front cover pivot along left spine
	_ledger_cover_pivot = Node3D.new()
	_ledger_cover_pivot.name = "FrontCoverPivot"
	_ledger_cover_pivot.position = Vector3(-0.112, 0.026, 0.0)
	_ledger_root.add_child(_ledger_cover_pivot)

	_add_box(_ledger_cover_pivot, "FrontCoverMesh", Vector3(0.23, 0.006, 0.29), Vector3(0.115, 0.003, 0.0), cover_mat)

	# Left live page glued to the underside of the front cover (visible once cover flips open!)
	var left_page_mat: StandardMaterial3D = _pixel_mat(_ledger_left_vp.get_texture(), Color(0.76, 0.75, 0.72), 0.96)
	left_page_mat.resource_name = "Mat_LedgerLeftPage"
	var left_plane: MeshInstance3D = MeshInstance3D.new()
	left_plane.name = "LeftLivePage"
	var lpm: PlaneMesh = PlaneMesh.new()
	lpm.size = Vector2(0.205, 0.265)
	left_plane.mesh = lpm
	left_plane.material_override = left_page_mat
	left_plane.position = Vector3(0.115, -0.0005, 0.0)
	left_plane.rotation_degrees.z = 180.0
	_ledger_cover_pivot.add_child(left_plane)

	_add_pick_collider(_ledger_root, "ledger", Vector3(0.26, 0.05, 0.32))


func _build_prop_phone_handset() -> void:
	_phone_root = Node3D.new()
	_phone_root.name = "Prop_PhoneHandset"
	_phone_home_pos = Vector3(0.44, 0.013, 0.12)
	_phone_home_rot = Vector3(0.0, -15.0, 0.0)
	_phone_root.position = _phone_home_pos
	_phone_root.rotation_degrees = _phone_home_rot
	add_child(_phone_root)

	var body_tex: Texture2D = load("res://assets/models/desk_2000/textures/phone_body.png")
	var body_mat: StandardMaterial3D = _pixel_mat(body_tex, Color.WHITE, 0.48)
	var plastic_dark: StandardMaterial3D = _pixel_mat(null, Color(0.15, 0.17, 0.19), 0.50)

	# Chunky 2000 candybar body + stubby antenna
	_add_box(_phone_root, "PhoneCasing", Vector3(0.072, 0.022, 0.155), Vector3(0.0, 0.0, 0.0), plastic_dark)
	var face_plane: MeshInstance3D = MeshInstance3D.new()
	face_plane.name = "PhoneFaceplate"
	var fpm: PlaneMesh = PlaneMesh.new()
	fpm.size = Vector2(0.070, 0.152)
	face_plane.mesh = fpm
	face_plane.material_override = body_mat
	face_plane.position = Vector3(0.0, 0.0114, 0.0)
	_phone_root.add_child(face_plane)

	var ant: MeshInstance3D = MeshInstance3D.new()
	ant.name = "Antenna"
	var cm: CylinderMesh = CylinderMesh.new()
	cm.top_radius = 0.005
	cm.bottom_radius = 0.007
	cm.height = 0.042
	cm.radial_segments = 8
	ant.mesh = cm
	ant.material_override = plastic_dark
	ant.position = Vector3(0.022, 0.002, -0.095)
	ant.rotation_degrees.x = 90.0
	_phone_root.add_child(ant)

	# Live glowing green dot-matrix LCD overlay (Mat_PhoneScreen)
	var lcd_mat: StandardMaterial3D = _pixel_mat(_phone_vp.get_texture(), Color.WHITE, 0.35)
	lcd_mat.resource_name = "Mat_PhoneScreen"
	lcd_mat.emission_enabled = true
	lcd_mat.emission_texture = _phone_vp.get_texture()
	lcd_mat.emission_energy_multiplier = 0.65
	var lcd_plane: MeshInstance3D = MeshInstance3D.new()
	lcd_plane.name = "PhoneLiveLCD"
	var lpm: PlaneMesh = PlaneMesh.new()
	lpm.size = Vector2(0.048, 0.052)
	lcd_plane.mesh = lpm
	lcd_plane.material_override = lcd_mat
	lcd_plane.position = Vector3(0.0, 0.0119, -0.030)
	_phone_root.add_child(lcd_plane)

	_add_pick_collider(_phone_root, "phone", Vector3(0.11, 0.05, 0.20))


func _build_prop_desk_lamp() -> void:
	var lamp: Node3D = Node3D.new()
	lamp.name = "Prop_DeskLamp"
	lamp.position = Vector3(-0.56, 0.0, -0.25)
	add_child(lamp)

	var brass_mat: StandardMaterial3D = _pixel_mat(null, Color(0.68, 0.54, 0.30), 0.38)
	brass_mat.metallic = 0.45
	var base_mat: StandardMaterial3D = _pixel_mat(null, Color(0.18, 0.16, 0.14), 0.65)
	_lamp_shade_mat = _pixel_mat(null, Color(0.16, 0.36, 0.29), 0.42)
	_lamp_bulb_mat = _pixel_mat(null, Color(1.0, 0.84, 0.52), 0.2)
	_lamp_bulb_mat.emission_enabled = true
	_lamp_bulb_mat.emission = Color(1.0, 0.78, 0.44)
	_lamp_bulb_mat.emission_energy_multiplier = 2.4

	# Weighted base
	var base_m: MeshInstance3D = MeshInstance3D.new()
	var bc: CylinderMesh = CylinderMesh.new()
	bc.top_radius = 0.075
	bc.bottom_radius = 0.095
	bc.height = 0.028
	bc.radial_segments = 10
	base_m.mesh = bc
	base_m.material_override = base_mat
	base_m.position = Vector3(0.0, 0.014, 0.0)
	lamp.add_child(base_m)

	# Brass lower & upper articulated arm
	_add_box(lamp, "ArmLower", Vector3(0.018, 0.34, 0.018), Vector3(0.01, 0.18, 0.0), brass_mat).rotation_degrees.z = -10.0
	_add_box(lamp, "ArmUpper", Vector3(0.016, 0.24, 0.016), Vector3(0.09, 0.42, 0.03), brass_mat).rotation_degrees = Vector3(12.0, 0.0, -48.0)

	# Iconic green enamel conical shade (disable shadow casting so bulb light floods desk freely)
	var shade: MeshInstance3D = MeshInstance3D.new()
	shade.name = "LampShade"
	var sc: CylinderMesh = CylinderMesh.new()
	sc.top_radius = 0.045
	sc.bottom_radius = 0.125
	sc.height = 0.11
	sc.radial_segments = 10
	shade.mesh = sc
	shade.material_override = _lamp_shade_mat
	shade.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	shade.position = Vector3(0.16, 0.44, 0.07)
	shade.rotation_degrees = Vector3(18.0, 0.0, -28.0)
	lamp.add_child(shade)

	# Glowing tungsten bulb tucked inside shade
	var bulb: MeshInstance3D = MeshInstance3D.new()
	bulb.name = "LampBulb"
	var bs: SphereMesh = SphereMesh.new()
	bs.radius = 0.032
	bs.height = 0.064
	bs.radial_segments = 8
	bs.rings = 4
	bulb.mesh = bs
	bulb.material_override = _lamp_bulb_mat
	bulb.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	bulb.position = Vector3(0.17, 0.41, 0.08)
	lamp.add_child(bulb)


func _build_prop_enamel_mug() -> void:
	var mug: Node3D = Node3D.new()
	mug.name = "Prop_EnamelMug"
	mug.position = Vector3(0.39, 0.0, -0.19)
	mug.rotation_degrees.y = -32.0
	add_child(mug)

	var mug_tex: Texture2D = load("res://assets/models/desk_2000/textures/enamel_mug.png")
	var mug_mat: StandardMaterial3D = _pixel_mat(mug_tex, Color.WHITE, 0.42)
	var tea_mat: StandardMaterial3D = _pixel_mat(null, Color(0.24, 0.16, 0.09), 0.30)

	var body: MeshInstance3D = MeshInstance3D.new()
	var cm: CylinderMesh = CylinderMesh.new()
	cm.top_radius = 0.046
	cm.bottom_radius = 0.044
	cm.height = 0.096
	cm.radial_segments = 12
	body.mesh = cm
	body.material_override = mug_mat
	body.position = Vector3(0.0, 0.048, 0.0)
	mug.add_child(body)

	# Dark tea top surface
	var tea: MeshInstance3D = MeshInstance3D.new()
	var tc: CylinderMesh = CylinderMesh.new()
	tc.top_radius = 0.040
	tc.bottom_radius = 0.040
	tc.height = 0.004
	tc.radial_segments = 10
	tea.mesh = tc
	tea.material_override = tea_mat
	tea.position = Vector3(0.0, 0.088, 0.0)
	mug.add_child(tea)

	# Chunky C-handle
	var handle_mat: StandardMaterial3D = _pixel_mat(null, Color(0.90, 0.87, 0.80), 0.45)
	_add_box(mug, "HandleTop", Vector3(0.032, 0.010, 0.012), Vector3(0.056, 0.072, 0.0), handle_mat)
	_add_box(mug, "HandleBot", Vector3(0.032, 0.010, 0.012), Vector3(0.056, 0.026, 0.0), handle_mat)
	_add_box(mug, "HandleOut", Vector3(0.010, 0.054, 0.012), Vector3(0.070, 0.049, 0.0), handle_mat)

	# Gentle rising pixel steam wisps
	var steam_mat: StandardMaterial3D = _pixel_mat(null, Color(0.92, 0.90, 0.84, 0.32), 1.0)
	steam_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	for i in range(4):
		var puff: MeshInstance3D = _add_box(
			mug,
			"Steam_%d" % i,
			Vector3(0.014, 0.014, 0.014),
			Vector3(0.0, 0.11 + float(i) * 0.032, 0.0),
			steam_mat
		)
		_steam_nodes.append(puff)


func _build_small_era_clutter() -> void:
	var clutter: Node3D = Node3D.new()
	clutter.name = "EraClutter"
	add_child(clutter)

	# Vintage red bus ticket tucked near map
	var tk_tex: Texture2D = load("res://assets/models/desk_2000/textures/bus_ticket.png")
	var tk_mat: StandardMaterial3D = _pixel_mat(tk_tex, Color.WHITE, 0.92)
	var tk: MeshInstance3D = MeshInstance3D.new()
	var pm: PlaneMesh = PlaneMesh.new()
	pm.size = Vector2(0.095, 0.048)
	tk.mesh = pm
	tk.material_override = tk_mat
	tk.position = Vector3(0.24, 0.002, 0.19)
	tk.rotation_degrees.y = -24.0
	clutter.add_child(tk)

	# Simple 2000 pen lying beside ledger
	var pen_mat: StandardMaterial3D = _pixel_mat(null, Color(0.18, 0.32, 0.28), 0.5)
	_add_box(clutter, "FountainPen", Vector3(0.009, 0.009, 0.145), Vector3(-0.24, 0.005, 0.15), pen_mat).rotation_degrees.y = 8.0


func _apply_prop_transforms() -> void:
	# 1. Folded Map unfolding wings + hover lift
	if _map_root:
		var hover_y: float = 0.010 if (_hovered_prop == "map" and _active_focus == "idle") else 0.0
		_map_root.position.y = lerpf(_map_root.position.y, 0.008 + hover_y, 0.25)
		var inner_sheet: Node3D = _map_root.get_node_or_null("InnerAtlasSheet")
		if inner_sheet:
			inner_sheet.scale.x = lerpf(0.42, 1.0, _map_unfold_progress)
			inner_sheet.position.y = lerpf(0.004, 0.014, _map_unfold_progress)
	if _map_left_pivot:
		_map_left_pivot.rotation_degrees.z = lerpf(0.0, 179.0, _map_unfold_progress)
	if _map_right_pivot:
		_map_right_pivot.rotation_degrees.z = lerpf(0.0, -179.0, _map_unfold_progress)

	# 2. Stitched Ledger hinged front cover opening
	if _ledger_root:
		var hover_y: float = 0.010 if (_hovered_prop == "ledger" and _active_focus == "idle") else 0.0
		_ledger_root.position.y = lerpf(_ledger_root.position.y, 0.002 + hover_y, 0.25)
	if _ledger_cover_pivot:
		_ledger_cover_pivot.rotation_degrees.z = lerpf(0.0, 168.0, _ledger_open_progress)

	# 3. Feature Phone lifting up cleanly to camera when inspected
	if _phone_root:
		var hover_y: float = 0.012 if (_hovered_prop == "phone" and _active_focus == "idle") else 0.0
		var lifted_pos: Vector3 = Vector3(0.22, 0.30, 0.24)
		var lifted_rot: Vector3 = Vector3(68.0, -14.0, 0.0)
		var rest_pos: Vector3 = _phone_home_pos + Vector3(0.0, hover_y, 0.0)
		_phone_root.position = rest_pos.lerp(lifted_pos, _phone_lift_progress)
		_phone_root.rotation_degrees = _phone_home_rot.lerp(lifted_rot, _phone_lift_progress)


func _update_camera_rig(delta: float) -> void:
	var target_anchor_name: String = "Cam_DeskIdle"
	if _active_focus == "map_unfolding":
		target_anchor_name = "Cam_MapFocus"
	elif _active_focus == "ledger":
		target_anchor_name = "Cam_LedgerFocus"
	elif _active_focus == "phone":
		target_anchor_name = "Cam_PhoneFocus"

	var anchor: Marker3D = _cam_anchors.get(target_anchor_name)
	if anchor == null:
		return
	var target_xf: Transform3D = anchor.global_transform
	if _active_focus == "idle":
		# Subtle breathing seated sway so the desk feels alive
		target_xf.origin.x += sin(_time * 0.65) * 0.008
		target_xf.origin.y += cos(_time * 0.45) * 0.005
	_camera.global_transform = _camera.global_transform.interpolate_with(target_xf, clampf(delta * 4.5, 0.0, 1.0))


func _snap_camera_to_focus() -> void:
	var target_anchor_name: String = "Cam_DeskIdle"
	if _active_focus == "map_unfolding":
		target_anchor_name = "Cam_MapFocus"
	elif _active_focus == "ledger":
		target_anchor_name = "Cam_LedgerFocus"
	elif _active_focus == "phone":
		target_anchor_name = "Cam_PhoneFocus"
	var anchor: Marker3D = _cam_anchors.get(target_anchor_name)
	if anchor:
		_camera.global_transform = anchor.global_transform


func _animate_atmosphere(delta: float) -> void:
	for i in range(_steam_nodes.size()):
		var puff: MeshInstance3D = _steam_nodes[i]
		var cycle: float = fmod(_time * 0.35 + float(i) * 0.25, 1.0)
		puff.position.y = 0.105 + cycle * 0.11
		puff.position.x = sin(_time * 1.4 + float(i) * 1.7) * 0.012
		var s: float = lerpf(0.6, 1.3, sin(cycle * PI))
		puff.scale = Vector3(s, s, s)

	for i in range(_rain_nodes.size()):
		var drop: MeshInstance3D = _rain_nodes[i]
		drop.position.y -= delta * (0.42 + float(i % 3) * 0.12)
		if drop.position.y < 0.17:
			drop.position.y = 0.72


func _update_hover_pick(screen_pos: Vector2) -> void:
	var vp: Viewport = get_viewport()
	if vp == null or _camera == null:
		return
	var origin: Vector3 = _camera.project_ray_origin(screen_pos)
	var dir: Vector3 = _camera.project_ray_normal(screen_pos)
	var query: PhysicsRayQueryParameters3D = PhysicsRayQueryParameters3D.create(origin, origin + dir * 6.0)
	query.collide_with_areas = true
	query.collide_with_bodies = false
	var hit: Dictionary = get_world_3d().direct_space_state.intersect_ray(query)
	var next_hover: String = ""
	if not hit.is_empty():
		var col: Object = hit.get("collider")
		if col is Node and (col as Node).has_meta("prop_id"):
			next_hover = str((col as Node).get_meta("prop_id"))
	if next_hover != _hovered_prop:
		_hovered_prop = next_hover
		match _hovered_prop:
			"map":
				hover_prompt_changed.emit("点击摊开「中国公路图志」· 进入跑商大地图")
			"ledger":
				hover_prompt_changed.emit("点击翻开「蓝皮线装账本」· 查账与五年纪事")
			"phone":
				hover_prompt_changed.emit("点击拿起「2000 随身机」· 读短信与老友消息")
			_:
				hover_prompt_changed.emit("")


func _add_pick_collider(parent: Node3D, prop_id: String, box_size: Vector3) -> void:
	var area: Area3D = Area3D.new()
	area.name = "PickArea_" + prop_id
	area.set_meta("prop_id", prop_id)
	var cs: CollisionShape3D = CollisionShape3D.new()
	var shape: BoxShape3D = BoxShape3D.new()
	shape.size = box_size
	cs.shape = shape
	area.add_child(cs)
	parent.add_child(area)


func _add_box(parent: Node3D, mesh_name: String, box_size: Vector3, pos: Vector3, mat: Material) -> MeshInstance3D:
	var mi: MeshInstance3D = MeshInstance3D.new()
	mi.name = mesh_name
	var bm: BoxMesh = BoxMesh.new()
	bm.size = box_size
	mi.mesh = bm
	mi.material_override = mat
	mi.position = pos
	parent.add_child(mi)
	return mi


func _pixel_mat(tex: Texture2D, tint: Color, roughness_val: float) -> StandardMaterial3D:
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.albedo_color = tint
	if tex != null:
		mat.albedo_texture = tex
	mat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	mat.roughness = roughness_val
	mat.metallic = 0.0
	return mat
