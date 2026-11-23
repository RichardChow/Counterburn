shader_type spatial;
render_mode blend_add, depth_draw_never, cull_disabled, unshaded;

uniform float intensity : hint_range(0.0, 1.5) = 0.85;
uniform float seed = 1.7;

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
	if (intensity <= 0.02) {
		discard;
	}
	// Flip UV.y so 0 is floor and 1 is ceiling
	vec2 uv = vec2(UV.x, 1.0 - UV.y);
	// REPLACED-style crisp pixel quantization for flame tongues!
	vec2 p = floor(uv * vec2(52.0, 64.0)) / vec2(52.0, 64.0);
	float t = TIME;

	float n1 = noise(vec2(p.x * 7.5 + seed, p.y * 4.8 - t * 8.4));
	float n2 = noise(vec2(p.x * 16.0 - seed, p.y * 10.5 - t * 13.2));
	float turb = n1 * 0.62 + n2 * 0.38;

	float tongues = 0.72 + 0.28 * sin(p.x * 19.0 + t * 4.2 + seed);
	float center_dist = abs(p.x - 0.5) * 2.0;
	float h_limit = clamp((0.32 + intensity * 0.62) * tongues, 0.22, 0.98);
	float h_mask = 1.0 - smoothstep(0.0, h_limit, p.y);
	float w_at_y = mix(0.92, 0.14, pow(p.y, 0.8));
	float shape = (1.0 - smoothstep(w_at_y * 0.24, w_at_y, center_dist + (turb - 0.5) * 0.44)) * h_mask;
	float core = smoothstep(0.22, 0.84, shape * (0.74 + 0.56 * turb));

	if (core < 0.10) {
		discard;
	}

	// HDR emissive pixel fire palette triggering Godot Forward+ Glow/Bloom!
	vec3 outer_col = vec3(1.15, 0.18, 0.02);
	vec3 mid_col   = vec3(1.85, 0.62, 0.06);
	vec3 core_col  = vec3(2.80, 1.95, 0.78);

	vec3 col = outer_col;
	if (core > 0.36) col = mid_col;
	if (core > 0.70 && p.y < 0.55) col = core_col;

	ALBEDO = col;
	ALPHA = clamp(core * 1.15, 0.0, 0.96);
}
