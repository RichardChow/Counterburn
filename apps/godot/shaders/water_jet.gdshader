shader_type spatial;
render_mode blend_add, depth_draw_never, cull_disabled, unshaded;

// Pressurized Pixel-Art Water Stream Shader (echoes Yang video 234770f5 + REPLACED glow!)
uniform float flow_speed = 9.5;
uniform float stream_mode = 0.0; // 0.0 = jet (tight), 1.0 = cone (medium), 2.0 = spray (wide mist)
uniform float active_strength : hint_range(0.0, 1.5) = 1.0;

float hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
		mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
		f.y
	);
}

void fragment() {
	if (active_strength <= 0.02) {
		discard;
	}
	// Pixel-quantized UV along the nozzle beam (UV.x = 0 at nozzle tip -> 1 at impact wall)
	vec2 q_uv = floor(UV * vec2(72.0, 28.0)) / vec2(72.0, 28.0);
	float dist_edge = abs(q_uv.y - 0.5) * 2.0;

	// High-velocity pressurized streaks scrolling away from nozzle
	float streak1 = noise(vec2(q_uv.x * 14.0 - TIME * flow_speed, q_uv.y * 12.0));
	float streak2 = noise(vec2(q_uv.x * 26.0 - TIME * flow_speed * 1.45, q_uv.y * 20.0 + 3.1));
	float foam = streak1 * 0.6 + streak2 * 0.4;

	// Taper tighter near nozzle tip, flare into spray droplets toward impact point
	float flare = mix(0.24, 0.96, pow(q_uv.x, 0.65));
	float mask = 1.0 - smoothstep(flare * 0.45, flare, dist_edge + (foam - 0.5) * 0.25);
	float impact_bloom = smoothstep(0.74, 1.0, q_uv.x) * (0.65 + 0.35 * foam);

	float alpha = clamp((mask * (0.62 + 0.48 * foam) + impact_bloom * 0.45) * active_strength, 0.0, 0.96);
	if (alpha < 0.10) {
		discard;
	}

	vec3 core_col = vec3(1.55, 1.85, 2.15);
	vec3 outer_col = vec3(0.55, 0.95, 1.35);
	vec3 mist_col = vec3(1.25, 1.38, 1.48);

	vec3 col = mix(outer_col, core_col, smoothstep(0.45, 0.90, mask * foam * 1.3));
	col = mix(col, mist_col, clamp(stream_mode * 0.32 + impact_bloom * 0.55, 0.0, 0.85));

	ALBEDO = col;
	ALPHA = alpha;
}
