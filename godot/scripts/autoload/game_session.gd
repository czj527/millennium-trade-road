extends Node
## Thin Autoload session bridge connecting pure core modules to 3D Desk, Grand Map, and Town Stage.

signal mode_changed(new_mode: GameModeStateMachine.Mode)
signal era_changed(year: int, era_info: Dictionary)
signal season_changed(season_idx: int)
signal state_updated()
signal town_selected(town_key: String, screen_norm_x: float)
signal request_travel_visual(from_key: String, to_key: String, days_spent: int)

const ERA_KEYFRAMES: Array = [
	{
		"year": 2000,
		"label": "2000 · 钨丝与绿皮",
		"lamp_color": Color(1.0, 0.78, 0.48, 1.0),
		"lamp_energy": 1.65,
		"ambient_color": Color(0.14, 0.20, 0.27, 1.0),
		"ambient_energy": 0.34,
		"window_sky": Color(0.08, 0.14, 0.22, 1.0),
		"era_tint": Color(1.02, 0.98, 0.91, 1.0),
		"shade_color": Color(0.08, 0.34, 0.22, 1.0),
		"phone_label": "移动梦网 · 2000.01",
		"phone_sms": "强哥: 义乌老摊位压了一批小百货，价钱松动，过路来车站门口找我。",
	},
	{
		"year": 2008,
		"label": "2008 · 烈日与脚手架",
		"lamp_color": Color(1.0, 0.89, 0.70, 1.0),
		"lamp_energy": 1.55,
		"ambient_color": Color(0.28, 0.26, 0.22, 1.0),
		"ambient_energy": 0.48,
		"window_sky": Color(0.36, 0.42, 0.46, 1.0),
		"era_tint": Color(1.04, 1.00, 0.94, 1.0),
		"shade_color": Color(0.16, 0.36, 0.50, 1.0),
		"phone_label": "彩屏塞班 · 2008.07",
		"phone_sms": "苏晓岚: 省道扩建绕行了，去景德镇改走新高速，早晚温差大别贪黑。",
	},
	{
		"year": 2013,
		"label": "2013 · 晚霞与初提速",
		"lamp_color": Color(0.96, 0.89, 0.80, 1.0),
		"lamp_energy": 1.50,
		"ambient_color": Color(0.22, 0.20, 0.25, 1.0),
		"ambient_energy": 0.44,
		"window_sky": Color(0.34, 0.20, 0.23, 1.0),
		"era_tint": Color(0.98, 0.99, 1.02, 1.0),
		"shade_color": Color(0.18, 0.38, 0.40, 1.0),
		"phone_label": "3G 触屏 · 2013.10",
		"phone_sms": "阿凯: 杭长线快通了，以前跑两天的瓷器，明年半天就能到省城。",
	},
	{
		"year": 2018,
		"label": "2018 · 灰白玻璃与回望",
		"lamp_color": Color(0.80, 0.90, 1.0, 1.0),
		"lamp_energy": 1.55,
		"ambient_color": Color(0.12, 0.18, 0.26, 1.0),
		"ambient_energy": 0.38,
		"window_sky": Color(0.08, 0.13, 0.22, 1.0),
		"era_tint": Color(0.93, 0.97, 1.03, 1.0),
		"shade_color": Color(0.24, 0.29, 0.36, 1.0),
		"phone_label": "4G 全屏 · 2018.11",
		"phone_sms": "强哥: 老汽车站上个月拆了。那本蓝皮账本你还留着吗？",
	},
]

const SEASON_NAMES: PackedStringArray = ["春季 · 细雨", "夏季 · 晴热", "秋季 · 高爽", "冬季 · 飘雪"]

# SLICE-2000 10-town Zhe-Wan-Gan corridor (resolved against towns-cn.json coordinates)
const CORRIDOR_SPECS: Array = [
	{"key": "yiwu", "name": "义乌", "fallback_lon": 120.075, "fallback_lat": 29.306, "belt": "浙中小百货带", "has_npc": true, "npc_name": "强哥", "prices": {"sundries": 12, "porcelain": 54, "tea": 44, "peach": 19, "walkman": 78}},
	{"key": "jinhua", "name": "金华", "fallback_lon": 119.647, "fallback_lat": 29.079, "belt": "浙中交通枢纽", "has_npc": false, "prices": {"sundries": 15, "porcelain": 50, "tea": 42, "peach": 15, "walkman": 82}},
	{"key": "quzhou", "name": "衢州", "fallback_lon": 118.859, "fallback_lat": 28.970, "belt": "浙西丘陵果园", "has_npc": false, "prices": {"sundries": 19, "porcelain": 46, "tea": 39, "peach": 12, "walkman": 86}},
	{"key": "shangrao", "name": "上饶", "fallback_lon": 117.943, "fallback_lat": 28.455, "belt": "赣东北山货口", "has_npc": false, "prices": {"sundries": 23, "porcelain": 40, "tea": 35, "peach": 16, "walkman": 91}},
	{"key": "jingdezhen", "name": "景德镇", "fallback_lon": 117.178, "fallback_lat": 29.268, "belt": "千年瓷窑产区", "has_npc": true, "npc_name": "苏晓岚", "prices": {"sundries": 25, "porcelain": 32, "tea": 38, "peach": 20, "walkman": 94}},
	{"key": "nanchang", "name": "南昌", "fallback_lon": 115.858, "fallback_lat": 28.683, "belt": "赣江省会商埠", "has_npc": false, "prices": {"sundries": 29, "porcelain": 48, "tea": 47, "peach": 24, "walkman": 88}},
	{"key": "jiujiang", "name": "九江", "fallback_lon": 116.001, "fallback_lat": 29.705, "belt": "长江水陆码头", "has_npc": false, "prices": {"sundries": 27, "porcelain": 44, "tea": 41, "peach": 21, "walkman": 85}},
	{"key": "huangshan", "name": "黄山", "fallback_lon": 118.337, "fallback_lat": 29.715, "belt": "徽州茶山产区", "has_npc": false, "prices": {"sundries": 22, "porcelain": 43, "tea": 26, "peach": 18, "walkman": 92}},
	{"key": "xuancheng", "name": "宣城", "fallback_lon": 118.759, "fallback_lat": 30.940, "belt": "皖南文房农贸", "has_npc": false, "prices": {"sundries": 20, "porcelain": 49, "tea": 33, "peach": 17, "walkman": 84}},
	{"key": "hangzhou", "name": "杭州", "fallback_lon": 120.155, "fallback_lat": 30.274, "belt": "钱塘省城销地", "has_npc": false, "prices": {"sundries": 21, "porcelain": 62, "tea": 56, "peach": 26, "walkman": 72}},
]

const CORRIDOR_ROADS: Array = [
	["hangzhou", "yiwu", "rail"],
	["yiwu", "jinhua", "rail"],
	["jinhua", "quzhou", "rail"],
	["quzhou", "shangrao", "rail"],
	["shangrao", "nanchang", "rail"],
	["nanchang", "jiujiang", "rail"],
	["shangrao", "jingdezhen", "highway"],
	["jingdezhen", "jiujiang", "highway"],
	["jingdezhen", "huangshan", "highway"],
	["quzhou", "huangshan", "highway"],
	["huangshan", "xuancheng", "highway"],
	["xuancheng", "hangzhou", "highway"],
]

const COMMODITIES: Array = [
	{"id": "sundries", "name": "小百货", "weight": 4, "icon": "res://assets/pixel/items/yiwu_sundries.png"},
	{"id": "porcelain", "name": "青花瓷", "weight": 5, "icon": "res://assets/pixel/items/jingdezhen_porcelain.png"},
	{"id": "tea", "name": "毛峰春茶", "weight": 3, "icon": "res://assets/pixel/items/spring_tea.png"},
	{"id": "peach", "name": "山果蜜桃", "weight": 6, "icon": "res://assets/pixel/items/county_peach.png"},
	{"id": "walkman", "name": "磁带机", "weight": 2, "icon": "res://assets/pixel/items/walkman_2000.png"},
]

var state_machine: GameModeStateMachine = GameModeStateMachine.new()
var geo_index: GeoIndex = GeoIndex.new()
var corridor_towns: Array = []
var town_lookup: Dictionary = {}

var current_year: int = 2000
var current_month: int = 1
var current_day: int = 12
var current_season: int = 3 # Winter (Jan)
var current_town_key: String = "yiwu"
var cash: int = 600
var capacity_kg: int = 120
var cargo: Dictionary = {"sundries": 6}
var visited_towns: Dictionary = {"yiwu": true, "jinhua": true, "hangzhou": true}
var ledger_entries: Array = [
	"正月十二 · 义乌老站进货小百货 6 件，花去 ¥72。",
	"正月十二 · 强哥传话：雨夜客站门口留了半车拼货位。",
	"未访城镇牌价按规矩不提前透底，跑到了才算真数。",
]

var _serif_font_cache: Font
var _sans_font_cache: Font


func get_serif_font() -> Font:
	if _serif_font_cache != null:
		return _serif_font_cache
	var sf: SystemFont = SystemFont.new()
	sf.font_names = PackedStringArray(["Noto Serif SC", "Source Han Serif SC", "STSong", "SimSun", "FangSong", "Microsoft YaHei"])
	sf.antialiasing = TextServer.FONT_ANTIALIASING_GRAY
	sf.subpixel_positioning = TextServer.SUBPIXEL_POSITIONING_AUTO
	sf.oversampling = 2.0
	_serif_font_cache = sf
	return _serif_font_cache


func get_sans_font() -> Font:
	if _sans_font_cache != null:
		return _sans_font_cache
	var sf: SystemFont = SystemFont.new()
	sf.font_names = PackedStringArray(["Noto Sans SC", "Microsoft YaHei", "DengXian", "SimHei"])
	sf.antialiasing = TextServer.FONT_ANTIALIASING_GRAY
	sf.subpixel_positioning = TextServer.SUBPIXEL_POSITIONING_AUTO
	sf.oversampling = 2.0
	_sans_font_cache = sf
	return _sans_font_cache


func select_town(town_key: String, screen_norm_x: float = 0.5) -> void:
	town_selected.emit(town_key, screen_norm_x)


func start_travel(target_key: String, days_spent: int) -> void:
	request_travel_visual.emit(current_town_key, target_key, days_spent)


func _ready() -> void:
	_load_geo_database()
	_build_corridor_towns()


func _load_geo_database() -> void:
	var geo_path: String = "res://data/towns-cn.json"
	if FileAccess.file_exists(geo_path):
		var raw: String = FileAccess.get_file_as_string(geo_path)
		geo_index.load_from_json_text(raw)


func _build_corridor_towns() -> void:
	corridor_towns.clear()
	town_lookup.clear()
	for spec_raw in CORRIDOR_SPECS:
		var spec: Dictionary = (spec_raw as Dictionary).duplicate(true)
		var f_lon: float = float(spec["fallback_lon"])
		var f_lat: float = float(spec["fallback_lat"])
		var matched: Dictionary = geo_index.find_by_name_prefix(str(spec["name"]), f_lon, f_lat)
		if matched.is_empty():
			matched = geo_index.find_by_name_prefix(str(spec["key"]), f_lon, f_lat)
		if not matched.is_empty():
			var m_lon: float = float(matched.get("lon", f_lon))
			var m_lat: float = float(matched.get("lat", f_lat))
			# Guard against ambiguous homonym towns in other provinces (> 120 km away)
			if GeoIndex.haversine_km(m_lat, m_lon, f_lat, f_lon) <= 120.0:
				spec["lon"] = m_lon
				spec["lat"] = m_lat
				spec["province"] = str(matched.get("province", matched.get("adm", "华东")))
			else:
				spec["lon"] = f_lon
				spec["lat"] = f_lat
				spec["province"] = "华东"
		else:
			spec["lon"] = f_lon
			spec["lat"] = f_lat
			spec["province"] = "华东"
		corridor_towns.append(spec)
		town_lookup[str(spec["key"])] = spec


func set_mode(target: GameModeStateMachine.Mode) -> bool:
	if state_machine.transition(target):
		mode_changed.emit(target)
		return true
	return false


func set_era_year(year: int) -> void:
	current_year = year
	era_changed.emit(current_year, get_era_info())


func get_era_info() -> Dictionary:
	return EraPaletteSpec.interpolate_keyframes(current_year, ERA_KEYFRAMES)


func set_season(season_idx: int) -> void:
	current_season = clampi(season_idx, 0, 3)
	season_changed.emit(current_season)


func get_town(key: String) -> Dictionary:
	return town_lookup.get(key, {})


func get_current_town() -> Dictionary:
	return get_town(current_town_key)


func is_town_visited(key: String) -> bool:
	return visited_towns.has(key)


func get_used_weight() -> int:
	var total: int = 0
	for item_raw in COMMODITIES:
		var item: Dictionary = item_raw
		var qty: int = int(cargo.get(item["id"], 0))
		total += qty * int(item["weight"])
	return total


func get_buy_price(town_key: String, item_id: String) -> int:
	if not is_town_visited(town_key):
		return -1
	var t: Dictionary = get_town(town_key)
	var prices: Dictionary = t.get("prices", {})
	return int(prices.get(item_id, 20))


func get_sell_price(town_key: String, item_id: String) -> int:
	var buy_p: int = get_buy_price(town_key, item_id)
	if buy_p < 0:
		return -1
	# Strict anti-arbitrage rule: same-town sell is always below buy
	return maxi(1, int(floor(float(buy_p) * 0.90)))


func buy_one(item_id: String) -> bool:
	var price: int = get_buy_price(current_town_key, item_id)
	if price < 0 or cash < price:
		return false
	var w: int = _item_weight(item_id)
	if get_used_weight() + w > capacity_kg:
		return false
	cash -= price
	cargo[item_id] = int(cargo.get(item_id, 0)) + 1
	ledger_entries.append("%d月%d日 · %s进货 1 件（-¥%d）" % [current_month, current_day, str(get_current_town().get("name", "")), price])
	state_updated.emit()
	return true


func sell_one(item_id: String) -> bool:
	var held: int = int(cargo.get(item_id, 0))
	var price: int = get_sell_price(current_town_key, item_id)
	if held <= 0 or price < 0:
		return false
	cash += price
	cargo[item_id] = held - 1
	ledger_entries.append("%d月%d日 · %s出货 1 件（+¥%d）" % [current_month, current_day, str(get_current_town().get("name", "")), price])
	state_updated.emit()
	return true


func complete_travel_to(target_key: String, days_spent: int) -> void:
	current_town_key = target_key
	visited_towns[target_key] = true
	current_day += maxi(1, days_spent)
	while current_day > 30:
		current_day -= 30
		current_month += 1
		if current_month > 12:
			current_month = 1
			current_year += 1
	var target_name: String = str(get_town(target_key).get("name", target_key))
	ledger_entries.append("%d月%d日 · 抵达%s，行程 %d 日。" % [current_month, current_day, target_name, maxi(1, days_spent)])
	state_updated.emit()


func distance_between_km(key_a: String, key_b: String) -> float:
	var a: Dictionary = get_town(key_a)
	var b: Dictionary = get_town(key_b)
	if a.is_empty() or b.is_empty():
		return 100.0
	return GeoIndex.haversine_km(float(a["lat"]), float(a["lon"]), float(b["lat"]), float(b["lon"]))


func _item_weight(item_id: String) -> int:
	for item_raw in COMMODITIES:
		var item: Dictionary = item_raw
		if str(item["id"]) == item_id:
			return int(item["weight"])
	return 4
