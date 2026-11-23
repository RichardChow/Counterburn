shader_type spatial;
render_mode blend_mix, depth_draw_never, cull_disabled, unshaded;

uniform float smoke_height_ratio : hint_range(0.05, 1.0) = 0.72;
uniform float smoke_temp_c = 265.0;
uniform float fire_glow : hint_range(0.0, 1.5) = 0.5;
uniform float danger_height_ratio = 0.535;
uniform float thermal_mode = 0.0;
uniform float seed = 1.3;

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

float fbm(vec2 p) {
	float v = 0.0;
	float amp = 0.52;
	for (int i = 0; i < 4; i++) {
		v += amp * noise(p);
		p = p * 2.03 + vec2(1.7, 9.2);
		amp *= 0.5;
	}
	return v;
}

vec3 ironbow(float t) {
	t = clamp(t, 0.0, 1.0);
	vec3 c0 = vec3(0.04, 0.02, 0.16);
	vec3 c1 = vec3(0.32, 0.05, 0.48);
	vec3 c2 = vec3(0.82, 0.16, 0.28);
	vec3 c3 = vec3(0.98, 0.56, 0.08);
	vec3 c4 = vec3(1.00, 0.98, 0.76);
	if (t < 0.25) return mix(c0, c1, t / 0.25);
	if (t < 0.52) return mix(c1, c2, (t - 0.25) / 0.27);
	if (t < 0.80) return mix(c2, c3, (t - 0.52) / 0.28);
	return mix(c3, c4, (t - 0.80) / 0.20);
}

void fragment() {
	vec2 uv = vec2(UV.x, 1.0 - UV.y);
	vec2 q_uv = floor(uv * vec2(96.0, 64.0)) / vec2(96.0, 64.0);
	vec2 s_uv = mix(uv, q_uv, 0.48);

	float wave = (noise(vec2(s_uv.x * 5.0 + seed, TIME * 0.65)) - 0.5) * 0.02;
	float iface_y = clamp(smoke_height_ratio + wave, 0.06, 0.99);
	float dist_above = uv.y - iface_y;

	if (dist_above < -0.025) {
		discard;
	}

	vec2 flow_uv = vec2(s_uv.x * 3.8 + TIME * 0.18 + seed, s_uv.y * 2.6 - TIME * 0.10);
	float n = fbm(flow_uv);
	float n2 = fbm(flow_uv * 1.9 - vec2(TIME * 0.24, 0.0));
	float density = smoothstep(-0.01, 0.13, dist_above) * (0.64 + 0.36 * n);
	float thickness = clamp(1.0 - smoke_height_ratio, 0.05, 0.95);
	float alpha = clamp(density * (0.44 + thickness * 0.46), 0.0, 0.86);

	float hot_mid = clamp((smoke_temp_c - 110.0) / 240.0, 0.0, 1.0);
	float hot_flash = clamp((smoke_temp_c - 360.0) / 260.0, 0.0, 1.0);

	vec3 cool_col = vec3(0.35, 0.43, 0.52);
	vec3 mid_col  = vec3(0.10, 0.12, 0.16);
	vec3 hot_col  = vec3(0.90, 0.26, 0.06);

	vec3 col = mix(cool_col, mid_col, hot_mid);
	col = mix(col, hot_col, hot_flash * (0.55 + 0.45 * n2));

	// Warm orange firelight bounce along underside of smoke ceiling
	float under = exp(-max(0.0, dist_above) * 8.5) * fire_glow;
	col += vec3(1.55, 0.55, 0.12) * under * 0.75;

	// GDD §8.1 Hard Constraint 1: Crisp glowing smoke interface line
	float line_dist = abs(dist_above);
	float line_core = exp(-line_dist * 145.0);
	float line_halo = exp(-line_dist * 42.0) * 0.35;
	vec3 line_col = vec3(0.78, 0.96, 1.15);
	if (smoke_temp_c >= 550.0) {
		line_col = vec3(2.2, 0.45, 0.15);
	} else if (smoke_height_ratio < danger_height_ratio) {
		line_col = vec3(1.85, 1.15, 0.22);
	}

	if (thermal_mode > 0.5) {
		float heat_norm = clamp((smoke_temp_c - 25.0) / 620.0, 0.05, 1.0);
		col = ironbow(heat_norm * (0.8 + 0.2 * n)) * 1.4;
		line_col = vec3(1.8, 1.8, 1.5);
	}

	col = mix(col, line_col, clamp(line_core * 0.95, 0.0, 1.0));
	col += line_col * line_halo * 0.4;
	alpha = max(alpha, clamp((line_core + line_halo) * 0.92, 0.0, 1.0));

	ALBEDO = col;
	ALPHA = alpha;
}
