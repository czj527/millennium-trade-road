shader_type canvas_item;
// Subtle 4x4 ordered Bayer dithering + warm/cool era tint + soft lamp vignette
// Applied to the 640x360 3D Desk viewport to lock Low-Poly 3D into crisp retro pixel aesthetic.

uniform float color_steps : hint_range(8.0, 48.0) = 22.0;
uniform float dither_strength : hint_range(0.0, 1.0) = 0.32;
uniform vec3 era_tint : source_color = vec3(1.02, 0.98, 0.90);
uniform float vignette_strength : hint_range(0.0, 0.7) = 0.24;

float bayer4(ivec2 pos) {
	int x = pos.x & 3;
	int y = pos.y & 3;
	int idx = y * 4 + x;
	const float m[16] = float[16](
		0.0,  8.0,  2.0, 10.0,
		12.0, 4.0, 14.0,  6.0,
		3.0, 11.0,  1.0,  9.0,
		15.0, 7.0, 13.0,  5.0
	);
	return (m[idx] / 16.0) - 0.5;
}

void fragment() {
	vec4 tex = texture(TEXTURE, UV);
	ivec2 px = ivec2(floor(UV / TEXTURE_PIXEL_SIZE));
	float b = bayer4(px);

	vec3 col = tex.rgb * era_tint;
	// Subtle corner vignette focusing eye on the desk pool of light
	vec2 centered = (UV - vec2(0.5)) * vec2(1.15, 1.0);
	float dist = length(centered);
	float vig = 1.0 - smoothstep(0.45, 0.92, dist) * vignette_strength;
	col *= vig;

	// Quantize with ordered Bayer dither for authentic pixel-3D shadow banding
	col += vec3(b * (dither_strength / color_steps));
	col = floor(col * color_steps + 0.5) / color_steps;
	COLOR = vec4(clamp(col, 0.0, 1.0), tex.a);
}
