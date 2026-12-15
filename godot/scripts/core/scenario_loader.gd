class_name ScenarioPackLoader
extends RefCounted
## Pure JSON scenario pack loader shared by tests and the GameSession bridge.

static func from_json_text(raw: String) -> Dictionary:
	var parsed: Variant = JSON.parse_string(raw)
	if parsed is Dictionary:
		return parsed
	push_error("ScenarioPackLoader: 剧本 JSON 结构异常")
	return {}


static func from_file(path: String) -> Dictionary:
	if not FileAccess.file_exists(path):
		push_error("ScenarioPackLoader: 缺少剧本文件 %s" % path)
		return {}
	return from_json_text(FileAccess.get_file_as_string(path))
