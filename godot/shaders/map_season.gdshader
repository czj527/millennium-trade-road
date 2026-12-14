shader_type canvas_item;
// Dynamic seasonal color grading for the 640x360 pixel Grand Map.
// season_index: 0=Spring, 1=Summer, 2=Autumn, 3=Winter

uniform int season_index = 3;
uniform float paper_grain = 0.03;

void fragment() {
	vec4 tex = texture(TEXTURE, UV);
	vec3 col = tex.rgb;
	ivec2 px = ivec2(floor(UV / TEXTURE_PIXEL_SIZE));

	// Distinguish vegetation/hill green from river/sea blue & paper plains
	float greenness = col.g - max(col.r, col.b);
	float is_hill = smoothstep(-0.02, 0.05, greenness) * (1.0 - smoothstep(0.10, 0.22, col.b - col.r));

	if (season_index == 0) {
		// Spring: fresh misty jade-green hills
		col = mix(col, col * vec3(0.95, 1.06, 0.98), 0.7);
		col = mix(col, vec3(col.r * 0.86, col.g * 1.12, col.b * 0.92), is_hill * 0.65);
	} else if (season_index == 1) {
		// Summer: warm sunlit deep emerald & golden plains
		col = mix(col, col * vec3(1.04, 1.03, 0.92), 0.7);
		col = mix(col, vec3(col.r * 0.80, col.g * 1.10, col.b * 0.82), is_hill * 0.7);
	} else if (season_index == 2) {
		// Autumn: warm ochre-terracotta hills & crisp amber light
		col = mix(col, col * vec3(1.06, 0.98, 0.88), 0.75);
		col = mix(col, vec3(col.r * 1.24, col.g * 0.92, col.b * 0.74), is_hill * 0.85);
	} else {
		// Winter: cool frosted slate-blue tint & snow-dusted ridges
		col = mix(col, col * vec3(0.93, 0.96, 1.04), 0.8);
		col = mix(col, mix(col, vec3(0.84, 0.87, 0.91), 0.42), is_hill * 0.8);
	}

	// Deterministic subtle pixel paper texture
	float grain = (float((px.x * 13 + px.y * 29) & 7) / 7.0 - 0.5) * paper_grain;
	COLOR = vec4(clamp(col + vec3(grain), 0.0, 1.0), tex.a);
}
