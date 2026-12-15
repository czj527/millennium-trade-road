extends Node3D
## First-person 1080p Forward+ Cinematic PBR 3D Era Desk ("时代之桌")
## with One-Take Seamless Camera Swoop onto Unfolded 2K Physical Paper Road Atlas.
## Follows ARCH-002 3D_ASSET_SPEC v2.0 canonical node names & auto-loads GPT 6.3 Astra's
## external `res://assets/models/desk_2000/desk_2000.glb` when present.

signal request_enter_map()
signal request_exit_map()
signal hover_prompt_changed(prompt_text: String)
signal focus_state_changed(focus_id: String)

const LON_MIN: float = 114.6
const LON_MAX: float = 122.4
const LAT_MIN: float = 27.6
const LAT_MAX: float = 31.8

const MAP_WORLD_W: float = 0.92
const MAP_WORLD_H: float = 0.5175 # exact 16:9

var _serif_font: Font
var _sans_font: Font

var _camera: Camera3D
var _cam_attrs: CameraAttributesPractical
var _spot_light: SpotLight3D
var _lamp_fill_light: OmniLight3D
var _rim_light: DirectionalLight3D
var _world_env: WorldEnvironment
var _lamp_shade_mat: StandardMaterial3D
var _lamp_bulb_mat: StandardMaterial3D
var _window_sky_mat: StandardMaterial3D

var _cam_anchors: Dictionary = {}
var _active_focus: String = "idle" # "idle" | "map" | "ledger" | "phone"
var _hovered_prop: String = ""
var _hovered_town_key: String = ""
var _selected_town_key: String = "yiwu"
var _mouse_norm: Vector2 = Vector2.ZERO
var _time: float = 0.0

# External GLB auto-slot (populated when GPT 6.3 Astra delivers desk_2000.glb)
var _external_glb_root: Node3D = null
var _external_anim_player: AnimationPlayer = null

# Interactive prop roots & animated pivots
var _map_root: Node3D
var _map_sheet_mesh: MeshInstance3D
var _map_left_pivot: Node3D
var _map_right_pivot: Node3D
var _map_surface_area: Area3D
var _ledger_root: Node3D
var _ledger_cover_pivot: Node3D
var _phone_root: Node3D
var _phone_home_pos: Vector3
var _phone_home_rot: Vector3
var _steam_nodes: Array[MeshInstance3D] = []
var _rain_nodes: Array[MeshInstance3D] = []
var _dust_nodes: Array[MeshInstance3D] = []

# High-Res Live SubViewport dynamic textures (ARCH-002 v2.0)
var _phone_vp: SubViewport
var _phone_label_top: Label
var _phone_label_body: Label
var _ledger_left_vp: SubViewport
var _ledger_right_vp: SubViewport
var _ledger_right_body: Label
var _ledger_page_idx: int = 0

# Live 2K Physical Paper Atlas SubViewport (Mat_MapPreview)
var _map_vp: SubViewport
var _map_overlay_canvas: Control
var _map_season_tint: ColorRect

# Smooth one-take vehicle animation directly on the unfolded 3D paper map
var _traveling: bool = false
var _travel_from_uv: Vector2 = Vector2.ZERO
var _travel_to_uv: Vector2 = Vector2.ZERO
var _travel_target_key: String = ""
var _travel_days: int = 1
var _travel_t: float = 0.0
var _van_uv: Vector2 = Vector2(0.5, 0.5)

var _map_unfold_progress: float = 0.0
var _ledger_open_progress: float = 0.0
var _phone_lift_progress: float = 0.0
var _target_map_unfold: float = 0.0
var _target_ledger_open: float = 0.0
var _target_phone_lift: float = 0.0


func _ready() -> void:
	_serif_font = GameSession.get_serif_font()
	_sans_font = GameSession.get_sans_font()

	_setup_environment_and_lights()
	_setup_cameras()
	_setup_live_subviewports()

	# Prefer GPT 6.3 Astra's Blender master GLB if dropped into models/desk_2000/desk_2000.glb
	if not _try_mount_external_desk_glb():
		_build_desk_environment()
		_build_prop_map_folded()
		_build_prop_ledger_book()
		_build_prop_phone_handset()
		_build_prop_desk_lamp()
		_build_prop_enamel_mug()
		_build_small_era_clutter()
		_build_lamp_dust_motes()

	_sync_van_to_current_town()
	apply_era(GameSession.get_era_info())
	_apply_season_to_map(GameSession.current_season)

	GameSession.era_changed.connect(func(_y: int, info: Dictionary) -> void: apply_era(info))
	GameSession.season_changed.connect(_apply_season_to_map)
	GameSession.state_updated.connect(_on_session_state_updated)
	GameSession.request_travel_visual.connect(_on_request_travel_visual)
	_refresh_dynamic_surfaces()


func _process(delta: float) -> void:
	_time += delta

	# Smooth critically-damped easing for prop kinematics
	var rate: float = clampf(delta * 5.6, 0.0, 1.0)
	_map_unfold_progress = lerpf(_map_unfold_progress, _target_map_unfold, rate)
	_ledger_open_progress = lerpf(_ledger_open_progress, _target_ledger_open, rate)
	_phone_lift_progress = lerpf(_phone_lift_progress, _target_phone_lift, rate)

	if _traveling:
		_travel_t += delta * 0.95
		if _travel_t >= 1.0:
			_traveling = false
			_travel_t = 0.0
			GameSession.complete_travel_to(_travel_target_key, _travel_days)
			_selected_town_key = _travel_target_key
			_sync_van_to_current_town()
			var arrived_uv: Vector2 = _town_uv(_selected_town_key)
			GameSession.select_town(_selected_town_key, arrived_uv.x)
		else:
			var eased: float = _smoothstep(_travel_t)
			_van_uv = _travel_from_uv.lerp(_travel_to_uv, eased)
		if _map_overlay_canvas:
			_map_overlay_canvas.queue_redraw()
	elif _active_focus == "map" and _map_overlay_canvas:
		# Subtle breathing pulse on current city ring
		_map_overlay_canvas.queue_redraw()

	_apply_prop_transforms()
	_update_camera_rig(delta)
	_animate_atmosphere(delta)


func _unhandled_input(event: InputEvent) -> void:
	if not visible:
		return
	if event is InputEventMouseMotion:
		var mm: InputEventMouseMotion = event
		var vp_size: Vector2 = get_viewport().get_visible_rect().size
		if vp_size.x > 0.0 and vp_size.y > 0.0:
			_mouse_norm = Vector2(
				clampf((mm.position.x / vp_size.x) * 2.0 - 1.0, -1.0, 1.0),
				clampf((mm.position.y / vp_size.y) * 2.0 - 1.0, -1.0, 1.0)
			)
		if _active_focus == "idle":
			_update_hover_pick(mm.position)
		elif _active_focus == "map":
			_update_map_hover_pick(mm.position)
	elif event is InputEventMouseButton:
		var mb: InputEventMouseButton = event
		if mb.button_index == MOUSE_BUTTON_LEFT and mb.pressed:
			if _active_focus == "idle":
				_update_hover_pick(mb.position)
				if _hovered_prop == "map":
					set_focus_state("map")
				elif _hovered_prop == "ledger":
					set_focus_state("ledger")
				elif _hovered_prop == "phone":
					set_focus_state("phone")
			elif _active_focus == "map":
				_handle_map_click(mb.position)
	elif event is InputEventKey:
		var ke: InputEventKey = event
		if ke.pressed and not ke.echo and ke.keycode == KEY_ESCAPE and _active_focus != "idle":
			set_focus_state("idle")


func set_focus_state(focus_id: String, instant: bool = false) -> void:
	var prev_focus: String = _active_focus
	if focus_id == "map_unfolding":
		focus_id = "map"
	_active_focus = focus_id
	_target_map_unfold = 1.0 if focus_id == "map" else 0.0
	_target_ledger_open = 1.0 if focus_id == "ledger" else 0.0
	_target_phone_lift = 1.0 if focus_id == "phone" else 0.0

	if _external_anim_player != null:
		_play_external_transition(prev_focus, focus_id)

	if instant:
		_map_unfold_progress = _target_map_unfold
		_ledger_open_progress = _target_ledger_open
		_phone_lift_progress = _target_phone_lift
		_apply_prop_transforms()
		_snap_camera_to_focus()

	# Toggle 3D map pick surface cleanly
	if _map_surface_area:
		_map_surface_area.monitoring = (focus_id == "map")
		_map_surface_area.monitorable = (focus_id == "map")

	if focus_id == "map":
		GameSession.set_mode(GameModeStateMachine.Mode.GRAND_MAP)
		request_enter_map.emit()
	elif focus_id == "ledger":
		if prev_focus == "map":
			request_exit_map.emit()
		GameSession.set_mode(GameModeStateMachine.Mode.LEDGER_BOOK)
	elif focus_id == "phone":
		if prev_focus == "map":
			request_exit_map.emit()
		GameSession.set_mode(GameModeStateMachine.Mode.HANDSET_VIEW)
	else:
		if prev_focus == "map":
			request_exit_map.emit()
		GameSession.set_mode(GameModeStateMachine.Mode.DESK_HUB)

	_refresh_dynamic_surfaces()
	if _map_overlay_canvas:
		_map_overlay_canvas.queue_redraw()
	focus_state_changed.emit(focus_id)
	hover_prompt_changed.emit("")


func select_town_on_map(town_key: String) -> void:
	_selected_town_key = town_key
	var uv: Vector2 = _town_uv(town_key)
	GameSession.select_town(town_key, uv.x)
	if _map_overlay_canvas:
		_map_overlay_canvas.queue_redraw()


func flip_ledger_page(delta_page: int) -> void:
	_ledger_page_idx = posmod(_ledger_page_idx + delta_page, 3)
	if _external_anim_player != null:
		var clip: String = "flip_next" if delta_page > 0 else "flip_prev"
		if _external_anim_player.has_animation(clip):
			_external_anim_player.play(clip)
	_refresh_dynamic_surfaces()


func apply_era(info: Dictionary) -> void:
	var lc: Color = info.get("lamp_color", Color(1.0, 0.77, 0.46))
	var le: float = float(info.get("lamp_energy", 4.2))
	if _spot_light:
		_spot_light.light_color = lc
		_spot_light.light_energy = le
	if _lamp_fill_light:
		_lamp_fill_light.light_color = lc
		_lamp_fill_light.light_energy = le * 0.16
	if _world_env and _world_env.environment:
		_world_env.environment.ambient_light_color = info.get("ambient_color", Color(0.14, 0.20, 0.27))
		_world_env.environment.ambient_light_energy = float(info.get("ambient_energy", 0.38))
		_world_env.environment.background_color = (info.get("ambient_color", Color(0.06, 0.08, 0.11)) as Color) * 0.42
	if _lamp_shade_mat:
		var sc: Color = info.get("shade_color", Color(0.09, 0.36, 0.24))
		_lamp_shade_mat.albedo_color = sc
		_lamp_shade_mat.emission = sc * 0.45
	if _lamp_bulb_mat:
		_lamp_bulb_mat.albedo_color = lc
		_lamp_bulb_mat.emission = lc
	if _window_sky_mat:
		var sky: Color = info.get("window_sky", Color(0.10, 0.17, 0.25))
		_window_sky_mat.albedo_color = sky
		_window_sky_mat.emission = sky * 0.95
	_refresh_dynamic_surfaces()


func _apply_season_to_map(season_idx: int) -> void:
	if _map_season_tint == null:
		return
	match season_idx:
		0: # Spring misty celadon
			_map_season_tint.color = Color(0.72, 0.88, 0.78, 0.08)
		1: # Summer warm sunlight
			_map_season_tint.color = Color(0.98, 0.88, 0.66, 0.08)
		2: # Autumn golden amber
			_map_season_tint.color = Color(0.92, 0.70, 0.42, 0.10)
		_: # Winter cool slate frost
			_map_season_tint.color = Color(0.68, 0.79, 0.92, 0.10)
	if _map_overlay_canvas:
		_map_overlay_canvas.queue_redraw()


func _on_session_state_updated() -> void:
	_refresh_dynamic_surfaces()
	if _map_overlay_canvas:
		_map_overlay_canvas.queue_redraw()


func _on_request_travel_visual(from_key: String, to_key: String, days_spent: int) -> void:
	if _traveling:
		return
	_traveling = true
	_travel_from_uv = _town_uv(from_key)
	_travel_to_uv = _town_uv(to_key)
	_travel_target_key = to_key
	_travel_days = days_spent
	_travel_t = 0.0


func _sync_van_to_current_town() -> void:
	_van_uv = _town_uv(GameSession.current_town_key)


func _try_mount_external_desk_glb() -> bool:
	var glb_path: String = "res://assets/models/desk_2000/desk_2000.glb"
	if not ResourceLoader.exists(glb_path):
		return false
	var packed: PackedScene = load(glb_path)
	if packed == null:
		return false
	var inst: Node = packed.instantiate()
	if not (inst is Node3D):
		inst.queue_free()
		return false
	_external_glb_root = inst
	_external_glb_root.name = "ExternalDeskGLB"
	add_child(_external_glb_root)
	_external_anim_player = _find_anim_player(_external_glb_root)
	_bind_external_subviewport_materials(_external_glb_root)
	_map_root = _external_glb_root.find_child("Prop_MapFolded", true, false) as Node3D
	_ledger_root = _external_glb_root.find_child("Prop_LedgerBook", true, false) as Node3D
	_phone_root = _external_glb_root.find_child("Prop_PhoneHandset", true, false) as Node3D
	if _map_root:
		_add_pick_collider(_map_root, "map", Vector3(0.32, 0.05, 0.36))
	if _ledger_root:
		_add_pick_collider(_ledger_root, "ledger", Vector3(0.28, 0.06, 0.34))
	if _phone_root:
		_add_pick_collider(_phone_root, "phone", Vector3(0.12, 0.05, 0.22))
	for cam_name in ["Cam_DeskIdle", "Cam_MapFocus", "Cam_LedgerFocus", "Cam_PhoneFocus"]:
		var ext_cam: Node3D = _external_glb_root.find_child(cam_name, true, false) as Node3D
		if ext_cam != null:
			_cam_anchors[cam_name] = ext_cam
	return true


func _find_anim_player(root: Node) -> AnimationPlayer:
	if root is AnimationPlayer:
		return root as AnimationPlayer
	for c in root.get_children():
		var found: AnimationPlayer = _find_anim_player(c)
		if found != null:
			return found
	return null


func _bind_external_subviewport_materials(node: Node) -> void:
	if node is MeshInstance3D:
		var mi: MeshInstance3D = node
		var m_count: int = mi.get_surface_override_material_count()
		for i in range(m_count):
			var mat: Material = mi.get_active_material(i)
			if mat == null:
				continue
			if mat.resource_name == "Mat_PhoneScreen":
				mi.set_surface_override_material(i, _make_phone_lcd_mat())
			elif mat.resource_name == "Mat_LedgerLeftPage":
				mi.set_surface_override_material(i, _make_ledger_page_mat(_ledger_left_vp.get_texture(), "Mat_LedgerLeftPage"))
			elif mat.resource_name == "Mat_LedgerRightPage":
				mi.set_surface_override_material(i, _make_ledger_page_mat(_ledger_right_vp.get_texture(), "Mat_LedgerRightPage"))
			elif mat.resource_name == "Mat_MapPreview":
				mi.set_surface_override_material(i, _make_unfolded_map_mat())
	for c in node.get_children():
		_bind_external_subviewport_materials(c)


func _play_external_transition(prev_focus: String, next_focus: String) -> void:
	if _external_anim_player == null:
		return
	if next_focus == "map" and _external_anim_player.has_animation("unfold_map"):
		_external_anim_player.play("unfold_map")
	elif prev_focus == "map" and _external_anim_player.has_animation("fold_map"):
		_external_anim_player.play("fold_map")
	elif next_focus == "ledger" and _external_anim_player.has_animation("open_ledger"):
		_external_anim_player.play("open_ledger")
	elif prev_focus == "ledger" and _external_anim_player.has_animation("close_ledger"):
		_external_anim_player.play("close_ledger")
	elif next_focus == "phone" and _external_anim_player.has_animation("pickup_phone"):
		_external_anim_player.play("pickup_phone")
	elif prev_focus == "phone" and _external_anim_player.has_animation("putdown_phone"):
		_external_anim_player.play("putdown_phone")


func _setup_environment_and_lights() -> void:
	_world_env = WorldEnvironment.new()
	_world_env.name = "DeskWorldEnvironment"
	var env: Environment = Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.055, 0.068, 0.090, 1.0)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.14, 0.20, 0.27, 1.0)
	env.ambient_light_energy = 0.38

	# Forward+ Cinema ACES Filmic + Controlled Tungsten Bloom (only bulbs/windows bloom, NEVER paper!)
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = 0.94
	env.tonemap_white = 6.0
	env.glow_enabled = true
	env.glow_intensity = 0.24
	env.glow_bloom = 0.06
	env.glow_hdr_threshold = 1.95
	env.ssao_enabled = true
	env.ssao_radius = 0.16
	env.ssao_intensity = 1.85
	env.ssil_enabled = true
	env.ssil_radius = 1.1
	env.ssil_intensity = 0.45
	_world_env.environment = env
	add_child(_world_env)

	# Warm banker's lamp tungsten key pool with soft Forward+ shadows (balanced so paper never blows out)
	_spot_light = SpotLight3D.new()
	_spot_light.name = "LampSpotLight"
	_spot_light.position = Vector3(-0.36, 0.44, -0.14)
	_spot_light.light_color = Color(1.0, 0.78, 0.48, 1.0)
	_spot_light.light_energy = 1.65
	_spot_light.spot_range = 3.8
	_spot_light.spot_angle = 70.0
	_spot_light.spot_attenuation = 0.82
	_spot_light.shadow_enabled = true
	_spot_light.shadow_bias = 0.015
	_spot_light.shadow_blur = 2.4
	add_child(_spot_light)
	_spot_light.look_at(Vector3(0.04, 0.0, 0.05), Vector3.UP)

	# Gentle overhead fill so unfolded 2K paper atlas reads crisply edge-to-edge without glare
	_lamp_fill_light = OmniLight3D.new()
	_lamp_fill_light.name = "LampWarmBounce"
	_lamp_fill_light.position = Vector3(0.06, 0.66, 0.10)
	_lamp_fill_light.light_color = Color(1.0, 0.88, 0.72, 1.0)
	_lamp_fill_light.light_energy = 0.36
	_lamp_fill_light.omni_range = 3.0
	_lamp_fill_light.omni_attenuation = 1.1
	_lamp_fill_light.shadow_enabled = false
	add_child(_lamp_fill_light)

	# Cool slate-blue night window rim light separating silhouettes cleanly
	_rim_light = DirectionalLight3D.new()
	_rim_light.name = "WindowRimLight"
	_rim_light.light_color = Color(0.50, 0.70, 0.88, 1.0)
	_rim_light.light_energy = 0.28
	_rim_light.shadow_enabled = false
	add_child(_rim_light)
	_rim_light.look_at_from_position(Vector3(0.28, 0.76, -0.95), Vector3(0.0, 0.0, 0.18), Vector3.UP)


func _setup_cameras() -> void:
	_camera = Camera3D.new()
	_camera.name = "MainDeskCamera"
	_camera.fov = 40.0
	_camera.near = 0.04
	_camera.far = 25.0
	_cam_attrs = CameraAttributesPractical.new()
	_cam_attrs.dof_blur_far_enabled = true
	_cam_attrs.dof_blur_far_distance = 1.48
	_cam_attrs.dof_blur_far_transition = 0.85
	_cam_attrs.dof_blur_amount = 0.065
	_camera.attributes = _cam_attrs
	add_child(_camera)

	# Intimate seated angle + seamless overhead macro map framing + generous full-spread ledger focus
	_add_camera_anchor("Cam_DeskIdle", Vector3(0.00, 0.66, 0.88), Vector3(0.00, 0.07, -0.08))
	_add_camera_anchor("Cam_MapFocus", Vector3(0.02, 0.74, 0.15), Vector3(0.02, 0.015, 0.045))
	_add_camera_anchor("Cam_LedgerFocus", Vector3(-0.56, 0.56, 0.30), Vector3(-0.57, 0.02, 0.085))
	_add_camera_anchor("Cam_PhoneFocus", Vector3(0.32, 0.39, 0.50), Vector3(0.22, 0.30, 0.24))
	_snap_camera_to_focus()


func _add_camera_anchor(anchor_name: String, pos: Vector3, look_target: Vector3) -> void:
	var m: Marker3D = Marker3D.new()
	m.name = anchor_name
	add_child(m)
	m.look_at_from_position(pos, look_target, Vector3.UP)
	_cam_anchors[anchor_name] = m


func _setup_live_subviewports() -> void:
	# 1. Crisp 240x256 Phone Backlit Green Dot-Matrix LCD (Mat_PhoneScreen)
	_phone_vp = SubViewport.new()
	_phone_vp.name = "SubVP_PhoneScreen"
	_phone_vp.size = Vector2i(240, 256)
	_phone_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_phone_vp.transparent_bg = false
	add_child(_phone_vp)

	var pbg: ColorRect = ColorRect.new()
	pbg.color = Color(0.55, 0.68, 0.48, 1.0)
	pbg.set_anchors_preset(Control.PRESET_FULL_RECT)
	_phone_vp.add_child(pbg)

	var phdr: ColorRect = ColorRect.new()
	phdr.color = Color(0.13, 0.20, 0.13, 1.0)
	phdr.position = Vector2(0, 0)
	phdr.size = Vector2(240, 38)
	_phone_vp.add_child(phdr)

	_phone_label_top = Label.new()
	_phone_label_top.position = Vector2(12, 8)
	_phone_label_top.size = Vector2(216, 26)
	_phone_label_top.add_theme_font_override("font", _sans_font)
	_phone_label_top.add_theme_font_size_override("font_size", 16)
	_phone_label_top.add_theme_color_override("font_color", Color(0.68, 0.82, 0.58, 1.0))
	_phone_vp.add_child(_phone_label_top)

	_phone_label_body = Label.new()
	_phone_label_body.position = Vector2(12, 50)
	_phone_label_body.size = Vector2(216, 194)
	_phone_label_body.autowrap_mode = TextServer.AUTOWRAP_ARBITRARY
	_phone_label_body.add_theme_font_override("font", _sans_font)
	_phone_label_body.add_theme_font_size_override("font_size", 16)
	_phone_label_body.add_theme_color_override("font_color", Color(0.11, 0.18, 0.11, 1.0))
	_phone_vp.add_child(_phone_label_body)

	# 2. High-Res 512x640 Ledger Left Page (Mat_LedgerLeftPage) — crisp Noto Serif SC book printing!
	_ledger_left_vp = SubViewport.new()
	_ledger_left_vp.name = "SubVP_LedgerLeft"
	_ledger_left_vp.size = Vector2i(512, 640)
	_ledger_left_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	add_child(_ledger_left_vp)

	var lbg: ColorRect = ColorRect.new()
	lbg.color = Color(0.93, 0.89, 0.81, 1.0)
	lbg.set_anchors_preset(Control.PRESET_FULL_RECT)
	_ledger_left_vp.add_child(lbg)

	var lrule: ColorRect = ColorRect.new()
	lrule.color = Color(0.70, 0.25, 0.19, 1.0)
	lrule.position = Vector2(36, 36)
	lrule.size = Vector2(440, 4)
	_ledger_left_vp.add_child(lrule)

	var ltitle: Label = Label.new()
	ltitle.text = "千禧之梦\n行商手记"
	ltitle.position = Vector2(42, 62)
	ltitle.size = Vector2(428, 130)
	ltitle.add_theme_font_override("font", _serif_font)
	ltitle.add_theme_font_size_override("font_size", 46)
	ltitle.add_theme_color_override("font_color", Color(0.11, 0.10, 0.10, 1.0))
	_ledger_left_vp.add_child(ltitle)

	var lsub: Label = Label.new()
	lsub.text = "第一幕 · 2000–2005\n县乡公路上的第一桶金\n\n「人走过的地方，\n　账本记得住价钱，\n　心底记得住人。」"
	lsub.position = Vector2(42, 224)
	lsub.size = Vector2(428, 320)
	lsub.autowrap_mode = TextServer.AUTOWRAP_ARBITRARY
	lsub.add_theme_font_override("font", _serif_font)
	lsub.add_theme_font_size_override("font_size", 24)
	lsub.add_theme_color_override("font_color", Color(0.24, 0.21, 0.19, 1.0))
	_ledger_left_vp.add_child(lsub)

	var chop_bg: ColorRect = ColorRect.new()
	chop_bg.color = Color(0.72, 0.24, 0.18, 1.0)
	chop_bg.position = Vector2(382, 514)
	chop_bg.size = Vector2(78, 78)
	_ledger_left_vp.add_child(chop_bg)

	var chop_lbl: Label = Label.new()
	chop_lbl.text = "梦"
	chop_lbl.position = Vector2(398, 520)
	chop_lbl.add_theme_font_override("font", _serif_font)
	chop_lbl.add_theme_font_size_override("font_size", 46)
	chop_lbl.add_theme_color_override("font_color", Color(0.95, 0.91, 0.84, 1.0))
	_ledger_left_vp.add_child(chop_lbl)

	# 3. High-Res 512x640 Ledger Right Page (Mat_LedgerRightPage)
	_ledger_right_vp = SubViewport.new()
	_ledger_right_vp.name = "SubVP_LedgerRight"
	_ledger_right_vp.size = Vector2i(512, 640)
	_ledger_right_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	add_child(_ledger_right_vp)

	var rbg: ColorRect = ColorRect.new()
	rbg.color = Color(0.94, 0.91, 0.83, 1.0)
	rbg.set_anchors_preset(Control.PRESET_FULL_RECT)
	_ledger_right_vp.add_child(rbg)

	for row_y in range(96, 592, 46):
		var rule: ColorRect = ColorRect.new()
		rule.color = Color(0.82, 0.77, 0.68, 1.0)
		rule.position = Vector2(34, row_y)
		rule.size = Vector2(444, 2)
		_ledger_right_vp.add_child(rule)

	_ledger_right_body = Label.new()
	_ledger_right_body.position = Vector2(38, 42)
	_ledger_right_body.size = Vector2(436, 560)
	_ledger_right_body.autowrap_mode = TextServer.AUTOWRAP_ARBITRARY
	_ledger_right_body.add_theme_font_override("font", _serif_font)
	_ledger_right_body.add_theme_font_size_override("font_size", 22)
	_ledger_right_body.add_theme_color_override("font_color", Color(0.14, 0.13, 0.13, 1.0))
	_ledger_right_vp.add_child(_ledger_right_body)

	# 4. Crisp 1920x1080 Live Physical Paper Atlas SubViewport (Mat_MapPreview)
	_map_vp = SubViewport.new()
	_map_vp.name = "SubVP_AtlasMap2K"
	_map_vp.size = Vector2i(1920, 1080)
	_map_vp.msaa_2d = Viewport.MSAA_4X
	_map_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	add_child(_map_vp)

	var atlas_rect: TextureRect = TextureRect.new()
	atlas_rect.texture = load("res://assets/hd/map/zhe_wan_gan_atlas_2k.png")
	atlas_rect.set_anchors_preset(Control.PRESET_FULL_RECT)
	atlas_rect.stretch_mode = TextureRect.STRETCH_SCALE
	_map_vp.add_child(atlas_rect)

	_map_season_tint = ColorRect.new()
	_map_season_tint.set_anchors_preset(Control.PRESET_FULL_RECT)
	_map_season_tint.color = Color(0.76, 0.85, 0.95, 0.18)
	_map_vp.add_child(_map_season_tint)

	_map_overlay_canvas = Control.new()
	_map_overlay_canvas.set_anchors_preset(Control.PRESET_FULL_RECT)
	_map_overlay_canvas.draw.connect(_draw_atlas_routes_and_stamps)
	_map_vp.add_child(_map_overlay_canvas)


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
				"日期：%d年%d月%d日" % [GameSession.current_year, GameSession.current_month, GameSession.current_day],
				"现银：¥%d   载重：%d/%dkg" % [GameSession.cash, GameSession.get_used_weight(), GameSession.capacity_kg],
				"落脚：%s" % str(GameSession.get_current_town().get("name", "义乌")),
				"——————————————",
			]
			var start_i: int = maxi(0, GameSession.ledger_entries.size() - 4)
			for i in range(start_i, GameSession.ledger_entries.size()):
				lines.append("· " + str(GameSession.ledger_entries[i]))
			_ledger_right_body.text = "\n".join(lines)
		elif _ledger_page_idx == 1:
			_ledger_right_body.text = "【沿途故人 · 第 2 页】\n\n· 强哥（义乌长途客运站）\n  点头之交，雨夜留了半车拼货位。\n\n· 苏晓岚（景德镇老柴窑）\n  尚未照面，听闻仍在守窑。\n\n（交情凭事而记，不画数值进度条）"
		else:
			_ledger_right_body.text = "【时代剪报 · 第 3 页】\n\n· 2000：县县通公路号角吹响\n· 小商品沿国道省道外运兴起\n· 绿皮列车与中巴撑起客货脉络\n\n提示：按 1–4 键切换四幕年代光影\n进入城镇可按 Tab 对比 A/B 人物画风"


func _build_desk_environment() -> void:
	var env_root: Node3D = Node3D.new()
	env_root.name = "DeskEnvironment"
	add_child(env_root)

	# Rich oiled walnut tabletop with real PBR Albedo + Normal + Roughness
	var wood_mat: StandardMaterial3D = _pbr_mat(
		"res://assets/models/desk_2000/pbr/desk_wood_albedo.png",
		"res://assets/models/desk_2000/pbr/desk_wood_normal.png",
		"res://assets/models/desk_2000/pbr/desk_wood_roughness.png",
		Color(0.95, 0.92, 0.88),
		0.52,
		0.0
	)
	wood_mat.normal_scale = 0.75

	# Tabletop strictly aligned at Y = 0.000
	_add_box(env_root, "TableTop", Vector3(1.72, 0.052, 0.94), Vector3(0.0, -0.026, 0.0), wood_mat)

	# Darker walnut beveled lip & drawer apron with subtle brass handles
	var trim_mat: StandardMaterial3D = _solid_pbr_mat(Color(0.14, 0.09, 0.06), 0.48, 0.0)
	var brass_mat: StandardMaterial3D = _solid_pbr_mat(Color(0.74, 0.58, 0.30), 0.28, 0.82)
	_add_box(env_root, "TableFrontTrim", Vector3(1.74, 0.058, 0.024), Vector3(0.0, -0.029, 0.475), trim_mat)
	_add_box(env_root, "TableApron", Vector3(1.58, 0.16, 0.82), Vector3(0.0, -0.132, -0.02), trim_mat)
	for hx in [-0.42, 0.42]:
		_add_box(env_root, "DrawerPull", Vector3(0.09, 0.012, 0.014), Vector3(hx, -0.11, 0.398), brass_mat)

	# Subtle dark matte desk blotter pad resting beneath the center work zone
	var blotter_mat: StandardMaterial3D = _solid_pbr_mat(Color(0.10, 0.14, 0.12), 0.86, 0.0)
	_add_box(env_root, "DeskBlotter", Vector3(1.06, 0.003, 0.60), Vector3(0.02, 0.0015, 0.045), blotter_mat)

	# Aged plaster room back wall with real plaster normal texture
	var wall_mat: StandardMaterial3D = _pbr_mat(
		"res://assets/models/desk_2000/pbr/plaster_wall_albedo.png",
		"res://assets/models/desk_2000/pbr/plaster_wall_normal.png",
		"",
		Color.WHITE,
		0.92,
		0.0
	)
	wall_mat.normal_scale = 0.65
	_add_box(env_root, "BackWallLeft", Vector3(0.92, 1.38, 0.07), Vector3(-0.58, 0.48, -0.50), wall_mat)
	_add_box(env_root, "BackWallRight", Vector3(0.62, 1.38, 0.07), Vector3(0.84, 0.48, -0.50), wall_mat)
	_add_box(env_root, "BackWallBottom", Vector3(1.90, 0.28, 0.07), Vector3(0.0, 0.02, -0.50), wall_mat)
	_add_box(env_root, "BackWallTop", Vector3(1.90, 0.42, 0.07), Vector3(0.0, 0.94, -0.50), wall_mat)

	# Rainy Night Window behind desk
	var win_frame_mat: StandardMaterial3D = _solid_pbr_mat(Color(0.18, 0.13, 0.10), 0.62, 0.0)
	_add_box(env_root, "WinSill", Vector3(0.82, 0.032, 0.13), Vector3(0.21, 0.145, -0.46), win_frame_mat)
	_add_box(env_root, "WinBarV", Vector3(0.026, 0.62, 0.044), Vector3(0.21, 0.45, -0.47), win_frame_mat)
	_add_box(env_root, "WinBarH", Vector3(0.74, 0.024, 0.044), Vector3(0.21, 0.47, -0.47), win_frame_mat)

	# Faint reflective rainy window glass pane
	var glass_mat: StandardMaterial3D = _solid_pbr_mat(Color(0.55, 0.70, 0.80, 0.10), 0.12, 0.05)
	glass_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_add_box(env_root, "WindowGlass", Vector3(0.74, 0.60, 0.004), Vector3(0.21, 0.45, -0.485), glass_mat)

	_window_sky_mat = _solid_pbr_mat(Color(0.09, 0.15, 0.22), 1.0, 0.0)
	_window_sky_mat.emission_enabled = true
	_window_sky_mat.emission = Color(0.08, 0.13, 0.20)
	_add_box(env_root, "WindowSkyBackdrop", Vector3(0.86, 0.68, 0.02), Vector3(0.21, 0.46, -0.64), _window_sky_mat)

	# Distant warm county apartment lights outside window (softly defocused by DoF)
	var bld_mat: StandardMaterial3D = _solid_pbr_mat(Color(0.05, 0.07, 0.10), 1.0, 0.0)
	var lit_mat: StandardMaterial3D = _solid_pbr_mat(Color(1.0, 0.78, 0.42), 0.2, 0.0)
	lit_mat.emission_enabled = true
	lit_mat.emission = Color(1.0, 0.74, 0.36)
	lit_mat.emission_energy_multiplier = 2.6

	_add_box(env_root, "DistBld1", Vector3(0.22, 0.34, 0.02), Vector3(0.01, 0.31, -0.60), bld_mat)
	_add_box(env_root, "DistBld2", Vector3(0.28, 0.42, 0.02), Vector3(0.37, 0.34, -0.60), bld_mat)
	for wp in [
		Vector3(-0.03, 0.38, -0.585), Vector3(0.04, 0.32, -0.585), Vector3(0.04, 0.24, -0.585),
		Vector3(0.30, 0.44, -0.585), Vector3(0.39, 0.37, -0.585), Vector3(0.43, 0.29, -0.585),
		Vector3(0.31, 0.25, -0.585),
	]:
		_add_box(env_root, "LitWin", Vector3(0.022, 0.028, 0.006), wp, lit_mat)

	# Fine falling window rain streaks (delicate glass mist lines)
	var rain_mat: StandardMaterial3D = _solid_pbr_mat(Color(0.75, 0.86, 0.95, 0.22), 0.2, 0.0)
	rain_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	rain_mat.emission_enabled = true
	rain_mat.emission = Color(0.35, 0.48, 0.60)
	for i in range(20):
		var drop: MeshInstance3D = _add_box(
			env_root,
			"RainStreak_%d" % i,
			Vector3(0.0009, 0.042, 0.0009),
			Vector3(-0.10 + float(i) * 0.034, 0.20 + fmod(float(i) * 0.11, 0.48), -0.495),
			rain_mat
		)
		drop.rotation_degrees.z = -11.0
		_rain_nodes.append(drop)


func _build_prop_map_folded() -> void:
	_map_root = Node3D.new()
	_map_root.name = "Prop_MapFolded"
	_map_root.position = Vector3(0.02, 0.006, 0.045)
	add_child(_map_root)

	var cover_mat: StandardMaterial3D = _pbr_mat(
		"res://assets/models/desk_2000/pbr/map_cover_hd_albedo.png",
		"res://assets/models/desk_2000/pbr/map_cover_hd_normal.png",
		"",
		Color(0.78, 0.76, 0.72),
		0.92,
		0.0
	)
	cover_mat.normal_scale = 0.55
	var paper_edge_mat: StandardMaterial3D = _solid_pbr_mat(Color(0.86, 0.82, 0.73), 0.92, 0.0)

	# Folded thick map stack base (0.24 x 0.31)
	_add_box(_map_root, "CenterBase", Vector3(0.24, 0.005, 0.31), Vector3(0.0, 0.0, 0.0), paper_edge_mat)

	# Large Unfolded 2K Physical Paper Atlas sheet (0.92m x 0.5175m) with real paper-crease normal map!
	_map_sheet_mesh = MeshInstance3D.new()
	_map_sheet_mesh.name = "InnerAtlasSheet"
	var pm: PlaneMesh = PlaneMesh.new()
	pm.size = Vector2(MAP_WORLD_W, MAP_WORLD_H)
	pm.subdivide_width = 8
	pm.subdivide_depth = 4
	_map_sheet_mesh.mesh = pm
	_map_sheet_mesh.material_override = _make_unfolded_map_mat()
	_map_sheet_mesh.position = Vector3(0.0, 0.003, 0.0)
	_map_sheet_mesh.scale = Vector3(0.25, 1.0, 0.58)
	_map_sheet_mesh.visible = false
	_map_root.add_child(_map_sheet_mesh)

	# Left & right hinged cover flaps (displaying the crisp printed atlas cover when folded)
	_map_left_pivot = Node3D.new()
	_map_left_pivot.name = "LeftWingPivot"
	_map_left_pivot.position = Vector3(-0.12, 0.004, 0.0)
	_map_root.add_child(_map_left_pivot)
	var cover_top: MeshInstance3D = MeshInstance3D.new()
	cover_top.name = "CoverFacePlane"
	var cpm: PlaneMesh = PlaneMesh.new()
	cpm.size = Vector2(0.24, 0.31)
	cover_top.mesh = cpm
	cover_top.material_override = cover_mat
	cover_top.position = Vector3(0.12, 0.0045, 0.0)
	_map_left_pivot.add_child(cover_top)
	_add_box(_map_left_pivot, "LeftWingBacking", Vector3(0.24, 0.004, 0.31), Vector3(0.12, 0.002, 0.0), paper_edge_mat)

	_map_right_pivot = Node3D.new()
	_map_right_pivot.name = "RightWingPivot"
	_map_right_pivot.position = Vector3(0.12, 0.002, 0.0)
	_map_root.add_child(_map_right_pivot)
	_add_box(_map_right_pivot, "RightWingMesh", Vector3(0.12, 0.003, 0.31), Vector3(-0.06, 0.001, 0.0), paper_edge_mat)

	# Desk-idle pick collider (when folded)
	_add_pick_collider(_map_root, "map", Vector3(0.28, 0.04, 0.35))

	# Full-size unfolded map surface collider (for clicking real cities directly on the 3D desk map!)
	_map_surface_area = Area3D.new()
	_map_surface_area.name = "MapSurfacePickArea"
	_map_surface_area.set_meta("prop_id", "map_surface")
	var mcs: CollisionShape3D = CollisionShape3D.new()
	var mshape: BoxShape3D = BoxShape3D.new()
	mshape.size = Vector3(MAP_WORLD_W, 0.012, MAP_WORLD_H)
	mcs.shape = mshape
	mcs.position = Vector3(0.0, 0.014, 0.0)
	_map_surface_area.add_child(mcs)
	_map_surface_area.monitoring = false
	_map_surface_area.monitorable = false
	_map_root.add_child(_map_surface_area)


func _build_prop_ledger_book() -> void:
	_ledger_root = Node3D.new()
	_ledger_root.name = "Prop_LedgerBook"
	_ledger_root.position = Vector3(-0.49, 0.003, 0.085)
	_ledger_root.rotation_degrees.y = 10.0
	add_child(_ledger_root)

	var cover_mat: StandardMaterial3D = _pbr_mat(
		"res://assets/models/desk_2000/pbr/ledger_cloth_albedo.png",
		"res://assets/models/desk_2000/pbr/ledger_cloth_normal.png",
		"",
		Color.WHITE,
		0.84,
		0.0
	)
	cover_mat.normal_scale = 0.70
	var spine_mat: StandardMaterial3D = _solid_pbr_mat(Color(0.09, 0.14, 0.22), 0.82, 0.0)
	var pages_mat: StandardMaterial3D = _solid_pbr_mat(Color(0.90, 0.86, 0.77), 0.94, 0.0)
	var ribbon_mat: StandardMaterial3D = _solid_pbr_mat(Color(0.66, 0.18, 0.15), 0.78, 0.0)

	_add_box(_ledger_root, "BackCover", Vector3(0.23, 0.006, 0.295), Vector3(0.0, 0.003, 0.0), spine_mat)
	_add_box(_ledger_root, "PageBlock", Vector3(0.214, 0.019, 0.278), Vector3(0.004, 0.0155, 0.0), pages_mat)

	# Smooth rounded cloth spine cylinder
	var spine_cyl: MeshInstance3D = MeshInstance3D.new()
	spine_cyl.name = "RoundedSpine"
	var scm: CylinderMesh = CylinderMesh.new()
	scm.top_radius = 0.015
	scm.bottom_radius = 0.015
	scm.height = 0.295
	scm.radial_segments = 24
	spine_cyl.mesh = scm
	spine_cyl.material_override = spine_mat
	spine_cyl.position = Vector3(-0.114, 0.015, 0.0)
	spine_cyl.rotation_degrees.x = 90.0
	_ledger_root.add_child(spine_cyl)

	_add_box(_ledger_root, "RibbonTail", Vector3(0.015, 0.002, 0.062), Vector3(0.025, 0.002, 0.172), ribbon_mat)

	# Right high-res live page
	var right_plane: MeshInstance3D = MeshInstance3D.new()
	right_plane.name = "RightLivePage"
	var rpm: PlaneMesh = PlaneMesh.new()
	rpm.size = Vector2(0.206, 0.268)
	right_plane.mesh = rpm
	right_plane.material_override = _make_ledger_page_mat(_ledger_right_vp.get_texture(), "Mat_LedgerRightPage")
	right_plane.position = Vector3(0.004, 0.0256, 0.0)
	_ledger_root.add_child(right_plane)

	# Hinged front cover pivot
	_ledger_cover_pivot = Node3D.new()
	_ledger_cover_pivot.name = "FrontCoverPivot"
	_ledger_cover_pivot.position = Vector3(-0.114, 0.027, 0.0)
	_ledger_root.add_child(_ledger_cover_pivot)

	_add_box(_ledger_cover_pivot, "FrontCoverMesh", Vector3(0.23, 0.006, 0.295), Vector3(0.115, 0.003, 0.0), spine_mat)
	var cover_face: MeshInstance3D = MeshInstance3D.new()
	cover_face.name = "FrontCoverCloth"
	var fpm: PlaneMesh = PlaneMesh.new()
	fpm.size = Vector2(0.228, 0.293)
	cover_face.mesh = fpm
	cover_face.material_override = cover_mat
	cover_face.position = Vector3(0.115, 0.0064, 0.0)
	_ledger_cover_pivot.add_child(cover_face)

	# Left high-res live page on inside of front cover
	var left_plane: MeshInstance3D = MeshInstance3D.new()
	left_plane.name = "LeftLivePage"
	var lpm: PlaneMesh = PlaneMesh.new()
	lpm.size = Vector2(0.206, 0.268)
	left_plane.mesh = lpm
	left_plane.material_override = _make_ledger_page_mat(_ledger_left_vp.get_texture(), "Mat_LedgerLeftPage")
	left_plane.position = Vector3(0.115, -0.0006, 0.0)
	left_plane.rotation_degrees.z = 180.0
	_ledger_cover_pivot.add_child(left_plane)

	_add_pick_collider(_ledger_root, "ledger", Vector3(0.26, 0.05, 0.32))


func _build_prop_phone_handset() -> void:
	_phone_root = Node3D.new()
	_phone_root.name = "Prop_PhoneHandset"
	_phone_home_pos = Vector3(0.50, 0.014, 0.13)
	_phone_home_rot = Vector3(0.0, -16.0, 0.0)
	_phone_root.position = _phone_home_pos
	_phone_root.rotation_degrees = _phone_home_rot
	add_child(_phone_root)

	var body_mat: StandardMaterial3D = _pbr_mat(
		"res://assets/models/desk_2000/pbr/phone_face_hd.png",
		"",
		"",
		Color.WHITE,
		0.42,
		0.08
	)
	var plastic_dark: StandardMaterial3D = _solid_pbr_mat(Color(0.12, 0.14, 0.16), 0.44, 0.05)

	_add_box(_phone_root, "PhoneCasing", Vector3(0.072, 0.022, 0.156), Vector3(0.0, 0.0, 0.0), plastic_dark)
	var face_plane: MeshInstance3D = MeshInstance3D.new()
	face_plane.name = "PhoneFaceplate"
	var fpm: PlaneMesh = PlaneMesh.new()
	fpm.size = Vector2(0.070, 0.153)
	face_plane.mesh = fpm
	face_plane.material_override = body_mat
	face_plane.position = Vector3(0.0, 0.0114, 0.0)
	_phone_root.add_child(face_plane)

	# Smooth 24-segment stubby 2000 antenna with rounded tip
	var ant: MeshInstance3D = MeshInstance3D.new()
	ant.name = "Antenna"
	var cm: CylinderMesh = CylinderMesh.new()
	cm.top_radius = 0.0045
	cm.bottom_radius = 0.007
	cm.height = 0.044
	cm.radial_segments = 24
	ant.mesh = cm
	ant.material_override = plastic_dark
	ant.position = Vector3(0.022, 0.002, -0.096)
	ant.rotation_degrees.x = 90.0
	_phone_root.add_child(ant)

	# Live high-res glowing backlit green LCD overlay (Mat_PhoneScreen)
	var lcd_plane: MeshInstance3D = MeshInstance3D.new()
	lcd_plane.name = "PhoneLiveLCD"
	var lpm: PlaneMesh = PlaneMesh.new()
	lpm.size = Vector2(0.048, 0.049)
	lcd_plane.mesh = lpm
	lcd_plane.material_override = _make_phone_lcd_mat()
	lcd_plane.position = Vector3(0.0, 0.0119, -0.031)
	_phone_root.add_child(lcd_plane)

	_add_pick_collider(_phone_root, "phone", Vector3(0.11, 0.05, 0.20))


func _build_prop_desk_lamp() -> void:
	var lamp: Node3D = Node3D.new()
	lamp.name = "Prop_DeskLamp"
	lamp.position = Vector3(-0.58, 0.0, -0.26)
	add_child(lamp)

	# Antique brushed brass & cast-iron base + glossy translucent emerald banker's shade
	var brass_mat: StandardMaterial3D = _solid_pbr_mat(Color(0.76, 0.60, 0.30), 0.26, 0.86)
	var base_mat: StandardMaterial3D = _solid_pbr_mat(Color(0.13, 0.12, 0.11), 0.42, 0.45)
	_lamp_shade_mat = _solid_pbr_mat(Color(0.09, 0.36, 0.24), 0.18, 0.06)
	_lamp_shade_mat.emission_enabled = true
	_lamp_shade_mat.emission = Color(0.05, 0.22, 0.12)
	_lamp_shade_mat.emission_energy_multiplier = 0.55
	_lamp_bulb_mat = _solid_pbr_mat(Color(1.0, 0.86, 0.54), 0.15, 0.0)
	_lamp_bulb_mat.emission_enabled = true
	_lamp_bulb_mat.emission = Color(1.0, 0.80, 0.46)
	_lamp_bulb_mat.emission_energy_multiplier = 3.8

	# Stepped turned cast-iron + brass weighted pedestal (36 smooth segments!)
	_add_cyl(lamp, "BaseBottom", 0.088, 0.098, 0.022, 36, Vector3(0.0, 0.011, 0.0), base_mat)
	_add_cyl(lamp, "BaseCollar", 0.056, 0.076, 0.018, 36, Vector3(0.0, 0.030, 0.0), brass_mat)

	# Smooth turned brass articulated arms + knuckle joint
	var arm1: MeshInstance3D = _add_cyl(lamp, "ArmLower", 0.0085, 0.0095, 0.34, 24, Vector3(0.025, 0.195, 0.0), brass_mat)
	arm1.rotation_degrees.z = -10.0
	var joint: MeshInstance3D = MeshInstance3D.new()
	var js: SphereMesh = SphereMesh.new()
	js.radius = 0.015
	js.height = 0.030
	js.radial_segments = 24
	js.rings = 12
	joint.mesh = js
	joint.material_override = brass_mat
	joint.position = Vector3(0.054, 0.358, 0.0)
	lamp.add_child(joint)

	var arm2: MeshInstance3D = _add_cyl(lamp, "ArmUpper", 0.0075, 0.0085, 0.22, 24, Vector3(0.115, 0.435, 0.042), brass_mat)
	arm2.rotation_degrees = Vector3(16.0, 0.0, -48.0)

	# Glossy emerald conical shade (36 segments, shadow casting off so key pool illuminates cleanly)
	var shade: MeshInstance3D = _add_cyl(lamp, "LampShade", 0.044, 0.132, 0.115, 36, Vector3(0.185, 0.465, 0.088), _lamp_shade_mat)
	shade.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	shade.rotation_degrees = Vector3(18.0, 0.0, -28.0)

	# Brass finial cap atop shade
	var finial: MeshInstance3D = _add_cyl(lamp, "ShadeCap", 0.022, 0.045, 0.022, 28, Vector3(0.156, 0.520, 0.070), brass_mat)
	finial.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	finial.rotation_degrees = Vector3(18.0, 0.0, -28.0)

	# Glowing tungsten filament bulb tucked inside shade
	var bulb: MeshInstance3D = MeshInstance3D.new()
	bulb.name = "LampBulb"
	var bs: SphereMesh = SphereMesh.new()
	bs.radius = 0.030
	bs.height = 0.060
	bs.radial_segments = 24
	bs.rings = 14
	bulb.mesh = bs
	bulb.material_override = _lamp_bulb_mat
	bulb.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	bulb.position = Vector3(0.195, 0.432, 0.098)
	lamp.add_child(bulb)


func _build_prop_enamel_mug() -> void:
	var mug: Node3D = Node3D.new()
	mug.name = "Prop_EnamelMug"
	mug.position = Vector3(0.45, 0.0, -0.22)
	mug.rotation_degrees.y = -36.0
	add_child(mug)

	var mug_mat: StandardMaterial3D = _pbr_mat(
		"res://assets/models/desk_2000/pbr/enamel_mug_hd.png",
		"",
		"",
		Color.WHITE,
		0.24,
		0.05
	)
	var rim_mat: StandardMaterial3D = _solid_pbr_mat(Color(0.10, 0.19, 0.34), 0.22, 0.08)
	var tea_mat: StandardMaterial3D = _solid_pbr_mat(Color(0.20, 0.12, 0.06), 0.08, 0.05)

	# Smooth 36-segment enamel cylinder + rolled rim torus + glossy dark tea meniscus + curved handle
	_add_cyl(mug, "MugBody", 0.045, 0.043, 0.095, 36, Vector3(0.0, 0.0475, 0.0), mug_mat)
	var rim: MeshInstance3D = MeshInstance3D.new()
	var rtm: TorusMesh = TorusMesh.new()
	rtm.inner_radius = 0.041
	rtm.outer_radius = 0.047
	rtm.rings = 32
	rtm.ring_segments = 16
	rim.mesh = rtm
	rim.material_override = rim_mat
	rim.position = Vector3(0.0, 0.095, 0.0)
	mug.add_child(rim)

	# Dark glossy steeped tea sitting cleanly above cylinder top inside the rolled enamel rim
	_add_cyl(mug, "TeaSurface", 0.042, 0.042, 0.004, 36, Vector3(0.0, 0.0955, 0.0), tea_mat)

	var handle: MeshInstance3D = MeshInstance3D.new()
	var htm: TorusMesh = TorusMesh.new()
	htm.inner_radius = 0.020
	htm.outer_radius = 0.028
	htm.rings = 28
	htm.ring_segments = 14
	handle.mesh = htm
	handle.material_override = _solid_pbr_mat(Color(0.84, 0.82, 0.76), 0.26, 0.05)
	handle.position = Vector3(0.048, 0.049, 0.0)
	handle.rotation_degrees.x = 90.0
	mug.add_child(handle)

	# Soft radial-feathered billboarded steam wisps (zero hard bubble edges!)
	var steam_grad: Gradient = Gradient.new()
	steam_grad.colors = PackedColorArray([Color(0.96, 0.93, 0.88, 0.24), Color(0.96, 0.93, 0.88, 0.0)])
	var steam_tex: GradientTexture2D = GradientTexture2D.new()
	steam_tex.gradient = steam_grad
	steam_tex.fill = GradientTexture2D.FILL_RADIAL
	steam_tex.fill_from = Vector2(0.5, 0.5)
	steam_tex.fill_to = Vector2(0.5, 0.0)
	steam_tex.width = 64
	steam_tex.height = 64
	var steam_mat: StandardMaterial3D = StandardMaterial3D.new()
	steam_mat.albedo_texture = steam_tex
	steam_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	steam_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	steam_mat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	steam_mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	for i in range(4):
		var puff: MeshInstance3D = MeshInstance3D.new()
		puff.name = "Steam_%d" % i
		var qm: QuadMesh = QuadMesh.new()
		qm.size = Vector2(0.055, 0.075)
		puff.mesh = qm
		puff.material_override = steam_mat
		puff.position = Vector3(0.0, 0.12 + float(i) * 0.036, 0.0)
		mug.add_child(puff)
		_steam_nodes.append(puff)


func _build_small_era_clutter() -> void:
	var clutter: Node3D = Node3D.new()
	clutter.name = "EraClutter"
	add_child(clutter)

	# Crisp 2000 Zhejiang coach bus ticket tucked near map (physically matte paper reflectance)
	var tk_mat: StandardMaterial3D = _pbr_mat(
		"res://assets/models/desk_2000/pbr/bus_ticket_hd.png",
		"",
		"",
		Color(0.76, 0.74, 0.70),
		0.94,
		0.0
	)
	var tk: MeshInstance3D = MeshInstance3D.new()
	var pm: PlaneMesh = PlaneMesh.new()
	pm.size = Vector2(0.105, 0.052)
	tk.mesh = pm
	tk.material_override = tk_mat
	tk.position = Vector3(0.27, 0.004, 0.24)
	tk.rotation_degrees.y = -22.0
	clutter.add_child(tk)

	# Classic Hero-style green & brass fountain pen beside ledger
	var pen_body_mat: StandardMaterial3D = _solid_pbr_mat(Color(0.08, 0.24, 0.19), 0.24, 0.10)
	var gold_mat: StandardMaterial3D = _solid_pbr_mat(Color(0.84, 0.68, 0.32), 0.20, 0.90)
	var pen_root: Node3D = Node3D.new()
	pen_root.name = "FountainPen"
	pen_root.position = Vector3(-0.27, 0.006, 0.17)
	pen_root.rotation_degrees.y = 14.0
	clutter.add_child(pen_root)
	var barrel: MeshInstance3D = _add_cyl(pen_root, "PenBarrel", 0.0052, 0.0048, 0.138, 20, Vector3.ZERO, pen_body_mat)
	barrel.rotation_degrees.x = 90.0
	var ring: MeshInstance3D = _add_cyl(pen_root, "PenGoldRing", 0.0057, 0.0057, 0.010, 20, Vector3(0.0, 0.0, -0.018), gold_mat)
	ring.rotation_degrees.x = 90.0


func _build_lamp_dust_motes() -> void:
	var dust_mat: StandardMaterial3D = _solid_pbr_mat(Color(1.0, 0.88, 0.64, 0.22), 1.0, 0.0)
	dust_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	dust_mat.emission_enabled = true
	dust_mat.emission = Color(1.0, 0.82, 0.50)
	dust_mat.emission_energy_multiplier = 0.9
	var rng: DeterministicRng = DeterministicRng.new(20000112)
	for i in range(14):
		var m: MeshInstance3D = MeshInstance3D.new()
		m.name = "DustMote_%d" % i
		var s: SphereMesh = SphereMesh.new()
		s.radius = 0.0007 + rng.next_float() * 0.0006
		s.height = s.radius * 2.0
		s.radial_segments = 8
		s.rings = 4
		m.mesh = s
		m.material_override = dust_mat
		m.position = Vector3(
			-0.46 + rng.next_float() * 0.72,
			0.10 + rng.next_float() * 0.30,
			-0.18 + rng.next_float() * 0.38
		)
		m.set_meta("base_pos", m.position)
		m.set_meta("phase", rng.next_float() * TAU)
		add_child(m)
		_dust_nodes.append(m)


func _apply_prop_transforms() -> void:
	if _external_glb_root != null:
		return

	var map_eased: float = _smoothstep(_map_unfold_progress)
	var ledger_eased: float = _smoothstep(_ledger_open_progress)
	var phone_eased: float = _smoothstep(_phone_lift_progress)

	# 1. One-Take Folded -> Unfolded 2K Physical Paper Atlas on the walnut desk
	if _map_root:
		var hover_y: float = 0.009 if (_hovered_prop == "map" and _active_focus == "idle") else 0.0
		_map_root.position.y = lerpf(_map_root.position.y, 0.006 + hover_y, 0.22)
		if _map_sheet_mesh:
			_map_sheet_mesh.visible = map_eased > 0.08
			_map_sheet_mesh.scale = Vector3(
				lerpf(0.25, 1.0, map_eased),
				1.0,
				lerpf(0.58, 1.0, map_eased)
			)
			_map_sheet_mesh.position.y = lerpf(0.004, 0.015, map_eased)
	if _map_left_pivot:
		_map_left_pivot.rotation_degrees.z = lerpf(0.0, 179.0, map_eased)
		_map_left_pivot.visible = map_eased < 0.72
	if _map_right_pivot:
		_map_right_pivot.rotation_degrees.z = lerpf(0.0, -179.0, map_eased)
		_map_right_pivot.visible = map_eased < 0.72

	# 2. Stitched Ledger hinged cover opening
	if _ledger_root:
		var hover_y: float = 0.009 if (_hovered_prop == "ledger" and _active_focus == "idle") else 0.0
		_ledger_root.position.y = lerpf(_ledger_root.position.y, 0.003 + hover_y, 0.22)
	if _ledger_cover_pivot:
		_ledger_cover_pivot.rotation_degrees.z = lerpf(0.0, 168.0, ledger_eased)

	# 3. 2000 Handset lifting smoothly to lens
	if _phone_root:
		var hover_y: float = 0.010 if (_hovered_prop == "phone" and _active_focus == "idle") else 0.0
		var lifted_pos: Vector3 = Vector3(0.22, 0.30, 0.24)
		var lifted_rot: Vector3 = Vector3(68.0, -14.0, 0.0)
		var rest_pos: Vector3 = _phone_home_pos + Vector3(0.0, hover_y, 0.0)
		_phone_root.position = rest_pos.lerp(lifted_pos, phone_eased)
		_phone_root.rotation_degrees = _phone_home_rot.lerp(lifted_rot, phone_eased)


func _update_camera_rig(delta: float) -> void:
	var target_anchor_name: String = "Cam_DeskIdle"
	if _active_focus == "map":
		target_anchor_name = "Cam_MapFocus"
	elif _active_focus == "ledger":
		target_anchor_name = "Cam_LedgerFocus"
	elif _active_focus == "phone":
		target_anchor_name = "Cam_PhoneFocus"

	var anchor: Node3D = _cam_anchors.get(target_anchor_name)
	if anchor == null:
		return
	var target_xf: Transform3D = anchor.global_transform
	if _active_focus == "idle":
		# Subtle seated parallax & gentle breathing motion
		target_xf.origin.x += sin(_time * 0.55) * 0.006 + _mouse_norm.x * 0.018
		target_xf.origin.y += cos(_time * 0.42) * 0.004 - _mouse_norm.y * 0.010
	elif _active_focus == "map":
		# Micro tactile drift while examining the unfolded paper map
		target_xf.origin.x += _mouse_norm.x * 0.010
		target_xf.origin.z += _mouse_norm.y * 0.008

	_camera.global_transform = _camera.global_transform.interpolate_with(target_xf, clampf(delta * 4.8, 0.0, 1.0))

	# Keep DoF razor-sharp over the unfolded map, softly cinematic at the desk & close-ups
	if _cam_attrs:
		var target_dof: float = 0.015 if _active_focus == "map" else 0.068
		_cam_attrs.dof_blur_amount = lerpf(_cam_attrs.dof_blur_amount, target_dof, clampf(delta * 5.0, 0.0, 1.0))


func _snap_camera_to_focus() -> void:
	var target_anchor_name: String = "Cam_DeskIdle"
	if _active_focus == "map":
		target_anchor_name = "Cam_MapFocus"
	elif _active_focus == "ledger":
		target_anchor_name = "Cam_LedgerFocus"
	elif _active_focus == "phone":
		target_anchor_name = "Cam_PhoneFocus"
	var anchor: Node3D = _cam_anchors.get(target_anchor_name)
	if anchor:
		_camera.global_transform = anchor.global_transform
	if _cam_attrs:
		_cam_attrs.dof_blur_amount = 0.012 if _active_focus == "map" else 0.068


func _animate_atmosphere(delta: float) -> void:
	for i in range(_steam_nodes.size()):
		var puff: MeshInstance3D = _steam_nodes[i]
		var cycle: float = fmod(_time * 0.30 + float(i) * 0.20, 1.0)
		puff.position.y = 0.105 + cycle * 0.13
		puff.position.x = sin(_time * 1.2 + float(i) * 1.6) * 0.014
		var s: float = lerpf(0.55, 1.45, sin(cycle * PI))
		puff.scale = Vector3(s, s * 1.2, s)

	for i in range(_rain_nodes.size()):
		var drop: MeshInstance3D = _rain_nodes[i]
		drop.position.y -= delta * (0.46 + float(i % 3) * 0.14)
		if drop.position.y < 0.16:
			drop.position.y = 0.74

	for m in _dust_nodes:
		var bp: Vector3 = m.get_meta("base_pos")
		var ph: float = float(m.get_meta("phase"))
		m.position = bp + Vector3(
			sin(_time * 0.45 + ph) * 0.018,
			cos(_time * 0.35 + ph * 1.3) * 0.012,
			sin(_time * 0.30 + ph * 0.7) * 0.014
		)


func _update_hover_pick(screen_pos: Vector2) -> void:
	var hit: Dictionary = _raycast_areas(screen_pos)
	var next_hover: String = ""
	if not hit.is_empty():
		var col: Object = hit.get("collider")
		if col is Node and (col as Node).has_meta("prop_id"):
			var pid: String = str((col as Node).get_meta("prop_id"))
			if pid != "map_surface":
				next_hover = pid
	if next_hover != _hovered_prop:
		_hovered_prop = next_hover
		match _hovered_prop:
			"map":
				hover_prompt_changed.emit("点击摊开「中国分省公路图志」· 一镜到底进入大地图")
			"ledger":
				hover_prompt_changed.emit("点击翻开「行商手记」· 查账与五年纪事")
			"phone":
				hover_prompt_changed.emit("点击拿起「2000 随身机」· 读短信与故人消息")
			_:
				hover_prompt_changed.emit("")


func _update_map_hover_pick(screen_pos: Vector2) -> void:
	var uv: Vector2 = _pick_map_surface_uv(screen_pos)
	if uv.x < 0.0:
		if _hovered_town_key != "":
			_hovered_town_key = ""
			if _map_overlay_canvas:
				_map_overlay_canvas.queue_redraw()
		return
	var nearest: String = _find_nearest_town_uv(uv, 0.055)
	if nearest != _hovered_town_key:
		_hovered_town_key = nearest
		if _map_overlay_canvas:
			_map_overlay_canvas.queue_redraw()


func _handle_map_click(screen_pos: Vector2) -> void:
	var uv: Vector2 = _pick_map_surface_uv(screen_pos)
	if uv.x < 0.0:
		return
	var nearest: String = _find_nearest_town_uv(uv, 0.065)
	if nearest != "":
		select_town_on_map(nearest)


func _pick_map_surface_uv(screen_pos: Vector2) -> Vector2:
	if _map_root == null or _camera == null:
		return Vector2(-1.0, -1.0)
	var origin: Vector3 = _camera.project_ray_origin(screen_pos)
	var dir: Vector3 = _camera.project_ray_normal(screen_pos)
	# Intersect horizontal plane of unfolded map directly (ultra reliable regardless of angle)
	var plane_y: float = _map_root.global_position.y + 0.015
	if absf(dir.y) < 0.0001:
		return Vector2(-1.0, -1.0)
	var t: float = (plane_y - origin.y) / dir.y
	if t <= 0.0:
		return Vector2(-1.0, -1.0)
	var hit_world: Vector3 = origin + dir * t
	var local: Vector3 = _map_root.to_local(hit_world)
	var u: float = (local.x / MAP_WORLD_W) + 0.5
	var v: float = (local.z / MAP_WORLD_H) + 0.5
	if u < 0.0 or u > 1.0 or v < 0.0 or v > 1.0:
		return Vector2(-1.0, -1.0)
	return Vector2(u, v)


func _find_nearest_town_uv(uv: Vector2, max_dist: float) -> String:
	var best_key: String = ""
	var best_d: float = max_dist
	for t_raw in GameSession.corridor_towns:
		var t: Dictionary = t_raw
		var key: String = str(t["key"])
		var tuv: Vector2 = _lonlat_to_uv(float(t["lon"]), float(t["lat"]))
		var d: float = uv.distance_to(tuv)
		if d < best_d:
			best_d = d
			best_key = key
	return best_key


func _raycast_areas(screen_pos: Vector2) -> Dictionary:
	var vp: Viewport = get_viewport()
	if vp == null or _camera == null:
		return {}
	var origin: Vector3 = _camera.project_ray_origin(screen_pos)
	var dir: Vector3 = _camera.project_ray_normal(screen_pos)
	var query: PhysicsRayQueryParameters3D = PhysicsRayQueryParameters3D.create(origin, origin + dir * 6.0)
	query.collide_with_areas = true
	query.collide_with_bodies = false
	return get_world_3d().direct_space_state.intersect_ray(query)


func _lonlat_to_uv(lon: float, lat: float) -> Vector2:
	var u: float = clampf((lon - LON_MIN) / (LON_MAX - LON_MIN), 0.08, 0.92)
	var v: float = clampf(1.0 - (lat - LAT_MIN) / (LAT_MAX - LAT_MIN), 0.11, 0.89)
	return Vector2(u, v)


func _town_uv(town_key: String) -> Vector2:
	var t: Dictionary = GameSession.get_town(town_key)
	if t.is_empty():
		return Vector2(0.5, 0.5)
	return _lonlat_to_uv(float(t["lon"]), float(t["lat"]))


func _draw_atlas_routes_and_stamps() -> void:
	var sz: Vector2 = Vector2(1920.0, 1080.0)
	# Subtle vintage engraved inner neatline border on the paper atlas
	_map_overlay_canvas.draw_rect(Rect2(26, 26, sz.x - 52, sz.y - 52), Color(0.24, 0.21, 0.17, 0.55), false, 3.0)
	_map_overlay_canvas.draw_rect(Rect2(34, 34, sz.x - 68, sz.y - 68), Color(0.68, 0.25, 0.19, 0.42), false, 1.5)

	# 1. Cartographic inked highways & railway lines
	for edge_raw in GameSession.CORRIDOR_ROADS:
		var edge: Array = edge_raw
		var a: Dictionary = GameSession.get_town(str(edge[0]))
		var b: Dictionary = GameSession.get_town(str(edge[1]))
		if a.is_empty() or b.is_empty():
			continue
		var pa: Vector2 = _lonlat_to_uv(float(a["lon"]), float(a["lat"])) * sz
		var pb: Vector2 = _lonlat_to_uv(float(b["lon"]), float(b["lat"])) * sz
		if str(edge[2]) == "rail":
			# Classic double-inked railway track line
			_map_overlay_canvas.draw_line(pa, pb, Color(0.16, 0.20, 0.19, 0.72), 5.0, true)
			_map_overlay_canvas.draw_dashed_line(pa, pb, Color(0.94, 0.90, 0.80, 0.85), 2.5, 16.0, true)
		else:
			# Vintage provincial terracotta highway ink
			_map_overlay_canvas.draw_line(pa, pb, Color(0.72, 0.28, 0.20, 0.34), 7.0, true)
			_map_overlay_canvas.draw_line(pa, pb, Color(0.70, 0.24, 0.17, 0.84), 3.2, true)

	# 2. Town stamps & crisp Noto Serif SC place labels
	for t_raw in GameSession.corridor_towns:
		var t: Dictionary = t_raw
		var key: String = str(t["key"])
		var p: Vector2 = _lonlat_to_uv(float(t["lon"]), float(t["lat"])) * sz
		var visited: bool = GameSession.is_town_visited(key)
		var is_here: bool = key == GameSession.current_town_key
		var is_sel: bool = key == _selected_town_key
		var is_hov: bool = key == _hovered_town_key

		if is_here:
			var pulse_r: float = 22.0 + sin(_time * 2.8) * 3.5
			_map_overlay_canvas.draw_arc(p, pulse_r, 0.0, TAU, 36, Color(0.76, 0.22, 0.16, 0.55), 3.0, true)
		if is_sel or is_hov:
			_map_overlay_canvas.draw_arc(p, 18.0, 0.0, TAU, 32, Color(0.86, 0.62, 0.18, 0.90), 3.0, true)

		# Cartographic ink seal dot
		var fill: Color = Color(0.74, 0.24, 0.18) if visited else Color(0.36, 0.42, 0.44)
		_map_overlay_canvas.draw_circle(p, 10.5, Color(0.96, 0.92, 0.84))
		_map_overlay_canvas.draw_circle(p, 8.0, fill)
		if visited:
			_map_overlay_canvas.draw_circle(p, 3.2, Color(0.98, 0.94, 0.86))

		# Subtle warm paper backing behind city calligraphy so it reads sharply over mountains
		var name_str: String = str(t["name"])
		var label_pos: Vector2 = p + Vector2(16, 9)
		var badge_w: float = float(name_str.length()) * 27.0 + 18.0
		_map_overlay_canvas.draw_rect(
			Rect2(label_pos.x - 8, label_pos.y - 26, badge_w, 34),
			Color(0.95, 0.91, 0.83, 0.84),
			true
		)
		_map_overlay_canvas.draw_rect(
			Rect2(label_pos.x - 8, label_pos.y - 26, badge_w, 34),
			Color(0.34, 0.28, 0.22, 0.35),
			false,
			1.5
		)
		_map_overlay_canvas.draw_string(
			_serif_font,
			label_pos,
			name_str,
			HORIZONTAL_ALIGNMENT_LEFT,
			-1,
			26,
			Color(0.12, 0.10, 0.10) if visited else Color(0.32, 0.34, 0.35)
		)

		# Story encounter red seal dot on towns with resident NPCs
		if bool(t.get("has_npc", false)):
			var npc_pos: Vector2 = Vector2(label_pos.x + badge_w + 2, label_pos.y - 22)
			_map_overlay_canvas.draw_rect(Rect2(npc_pos, Vector2(48, 26)), Color(0.72, 0.22, 0.17, 0.92), true)
			_map_overlay_canvas.draw_string(
				_sans_font,
				npc_pos + Vector2(6, 19),
				"故人",
				HORIZONTAL_ALIGNMENT_LEFT,
				-1,
				17,
				Color(0.98, 0.94, 0.86)
			)

	# 3. Brass-and-vermilion miniature vehicle pin gliding on the paper map
	var vp_pos: Vector2 = _van_uv * sz
	_map_overlay_canvas.draw_circle(vp_pos + Vector2(2, 4), 15.0, Color(0.08, 0.06, 0.05, 0.32))
	_map_overlay_canvas.draw_circle(vp_pos, 14.0, Color(0.84, 0.66, 0.28))
	_map_overlay_canvas.draw_circle(vp_pos, 10.0, Color(0.16, 0.34, 0.28))
	_map_overlay_canvas.draw_circle(vp_pos, 4.0, Color(0.98, 0.92, 0.78))


func _make_unfolded_map_mat() -> StandardMaterial3D:
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.resource_name = "Mat_MapPreview"
	mat.albedo_texture = _map_vp.get_texture()
	mat.albedo_color = Color(0.76, 0.75, 0.72)
	var norm_tex: Texture2D = load("res://assets/hd/map/zhe_wan_gan_atlas_normal.png")
	if norm_tex != null:
		mat.normal_enabled = true
		mat.normal_texture = norm_tex
		mat.normal_scale = 0.65
	mat.roughness = 0.94
	mat.metallic = 0.0
	return mat


func _make_ledger_page_mat(tex: Texture2D, mat_name: String) -> StandardMaterial3D:
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.resource_name = mat_name
	mat.albedo_texture = tex
	mat.albedo_color = Color(0.76, 0.75, 0.72)
	mat.roughness = 0.95
	mat.metallic = 0.0
	return mat


func _make_phone_lcd_mat() -> StandardMaterial3D:
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.resource_name = "Mat_PhoneScreen"
	mat.albedo_texture = _phone_vp.get_texture()
	mat.roughness = 0.28
	mat.emission_enabled = true
	mat.emission_texture = _phone_vp.get_texture()
	mat.emission_energy_multiplier = 0.85
	return mat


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


func _add_cyl(parent: Node3D, mesh_name: String, top_r: float, bot_r: float, h: float, segs: int, pos: Vector3, mat: Material) -> MeshInstance3D:
	var mi: MeshInstance3D = MeshInstance3D.new()
	mi.name = mesh_name
	var cm: CylinderMesh = CylinderMesh.new()
	cm.top_radius = top_r
	cm.bottom_radius = bot_r
	cm.height = h
	cm.radial_segments = segs
	mi.mesh = cm
	mi.material_override = mat
	mi.position = pos
	parent.add_child(mi)
	return mi


func _pbr_mat(albedo_path: String, normal_path: String, rough_path: String, tint: Color, rough_val: float, metal_val: float) -> StandardMaterial3D:
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.albedo_color = tint
	if albedo_path != "" and ResourceLoader.exists(albedo_path):
		mat.albedo_texture = load(albedo_path)
	if normal_path != "" and ResourceLoader.exists(normal_path):
		mat.normal_enabled = true
		mat.normal_texture = load(normal_path)
	if rough_path != "" and ResourceLoader.exists(rough_path):
		mat.roughness_texture = load(rough_path)
		mat.roughness = 1.0
	else:
		mat.roughness = rough_val
	mat.metallic = metal_val
	return mat


func _solid_pbr_mat(tint: Color, rough_val: float, metal_val: float) -> StandardMaterial3D:
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.albedo_color = tint
	mat.roughness = rough_val
	mat.metallic = metal_val
	return mat


func _smoothstep(t: float) -> float:
	var c: float = clampf(t, 0.0, 1.0)
	return c * c * (3.0 - 2.0 * c)
