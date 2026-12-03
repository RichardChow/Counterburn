shader_type canvas_item;

// Iconic Firefighter Helmet & Reflective Visor Fire-Blaze Close-Up CG Shader
// Directly honors Yang video 2471917e final shot, reimagined in gritty 《REPLACED》 high-density pixel art!

uniform float blaze_intensity : hint_range(0.0, 1.5) = 1.15;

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
	float a = 0.5;
	for (int i = 0; i < 4; i++) {
		v += a * noise(p);
		p = p * 2.04 + vec2(3.1, 7.7);
		a *= 0.5;
	}
	return v;
}

float sd_round_box(vec2 p, vec2 b, float r) {
	vec2 q = abs(p) - b + vec2(r);
	return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

void fragment() {
	// Crisp 240x135 high-density pixel-art grid (REPLACED proportion, ZERO blurry gradients!)
	vec2 px = floor(UV * vec2(240.0, 135.0)) / vec2(240.0, 135.0);
	vec2 p = (px - vec2(0.5, 0.52)) * vec2(1.777, 1.0);
	float t = TIME;

	float flicker = 0.88 + 0.12 * sin(t * 14.0) + 0.07 * sin(t * 23.0);
	float fire_energy = blaze_intensity * flicker;

	// Background: dark turbulent smoke billowing behind the firefighter
	float sm = fbm(vec2(px.x * 5.0 + t * 0.14, px.y * 4.0 + t * 0.22));
	float sm2 = fbm(vec2(px.x * 9.0 - t * 0.20, px.y * 6.0 + t * 0.35));
	vec3 bg = mix(vec3(0.025, 0.028, 0.038), vec3(0.11, 0.06, 0.04), sm * 0.8);
	// Subtle orange ambient glow bleeding from below
	bg += vec3(0.45, 0.14, 0.03) * smoothstep(0.95, 0.2, px.y) * sm2 * 0.45 * fire_energy;

	vec3 col = bg;

	// Shoulders & Turnout Collar (orange/charcoal protective jacket with hi-vis trim)
	float collar_d = sd_round_box(p - vec2(0.0, 0.42), vec2(0.56, 0.18), 0.08);
	if (collar_d < 0.0) {
		float sh_grad = smoothstep(0.55, 0.08, abs(p.x));
		vec3 coat = mix(vec3(0.08, 0.09, 0.12), vec3(0.58, 0.20, 0.05), sh_grad * 0.78);
		// Reflective collar stripes
		if (abs(p.y - 0.36) < 0.025 && abs(p.x) > 0.18) {
			coat = vec3(0.86, 0.78, 0.16) * (0.75 + 0.25 * fire_energy);
		}
		// Firelight bounce across chest collar
		coat += vec3(0.42, 0.15, 0.03) * exp(-abs(p.x) * 3.5) * fire_energy;
		col = coat;
	}

	// Main Helmet Dome & Cheek Shell
	float dome = length((p - vec2(0.0, -0.05)) * vec2(1.05, 0.92)) - 0.43;
	float brim = sd_round_box(p - vec2(0.0, -0.14), vec2(0.47, 0.045), 0.02);
	float jaw = sd_round_box(p - vec2(0.0, 0.16), vec2(0.32, 0.20), 0.09);
	float helmet_d = min(min(dome, brim), jaw);

	if (helmet_d < 0.0) {
		// Directional orange firelight from bottom-front hitting scratched dark helmet shell
		float n_scratch = noise(px * vec2(85.0, 45.0));
		float spec = smoothstep(0.42, 0.0, length(p - vec2(0.0, -0.18))) * 0.35;
		float edge_fire = smoothstep(0.18, -0.02, helmet_d) * smoothstep(-0.35, 0.25, p.y);
		vec3 shell = vec3(0.07, 0.08, 0.10) + vec3(0.04) * n_scratch;
		// Yellow reflective helmet band across upper brow
		if (p.y > -0.32 && p.y < -0.24 && abs(p.x) < 0.36) {
			shell = vec3(0.84, 0.56, 0.08);
		}
		// Warm fiery rim bounce on brow rim and jaw edges
		shell += vec3(0.92, 0.36, 0.06) * (spec + edge_fire * 0.48) * fire_energy;
		col = shell;
	}

	// Rubber SCBA Respirator Gasket Frame
	float mask_frame = sd_round_box(p - vec2(0.0, 0.05), vec2(0.30, 0.19), 0.065);
	if (mask_frame < 0.0) {
		col = vec3(0.04, 0.045, 0.055) + vec3(0.28, 0.10, 0.02) * smoothstep(0.26, 0.0, abs(p.x)) * fire_energy * 0.4;
	}

	// Curved Glossy Polycarbonate Visor Glass — RAGING FIRE REFLECTION!
	float visor_d = sd_round_box(p - vec2(0.0, 0.015), vec2(0.255, 0.132), 0.048);
	if (visor_d < 0.0) {
		// Visor local UV (0..1 left-to-right, 0 bottom -> 1 top)
		vec2 vuv = vec2((p.x + 0.255) / 0.51, 1.0 - (p.y + 0.117) / 0.264);
		// Barrel distortion simulating curved polycarbonate glass!
		vec2 centered = vuv - vec2(0.5);
		vec2 curved = vuv + centered * dot(centered, centered) * 0.42;

		// Roaring multi-octave pixel flames reflected inside the glass!
		float fn1 = fbm(vec2(curved.x * 6.5, curved.y * 4.5 - t * 3.4));
		float fn2 = fbm(vec2(curved.x * 13.0 + 2.1, curved.y * 8.5 - t * 5.6));
		float flames = fn1 * 0.62 + fn2 * 0.38;
		float tongues = 0.68 + 0.32 * sin(curved.x * 14.0 + t * 4.0) * cos(curved.x * 7.0 - t * 2.3);
		float height_fade = 1.0 - smoothstep(0.05, 0.92 * tongues, curved.y - (flames - 0.45) * 0.65);
		float core = clamp(height_fade * (0.72 + 0.68 * flames) * fire_energy, 0.0, 1.4);

		vec3 glass_dark = vec3(0.05, 0.03, 0.03);
		// Faint silhouetted eyes behind visor glass (human tension!)
		float eye_l = length((vuv - vec2(0.36, 0.58)) * vec2(1.0, 1.8));
		float eye_r = length((vuv - vec2(0.64, 0.58)) * vec2(1.0, 1.8));
		if (eye_l < 0.055 || eye_r < 0.055) {
			glass_dark = vec3(0.16, 0.10, 0.07);
		}

		vec3 f_outer = vec3(0.88, 0.16, 0.02);
		vec3 f_mid   = vec3(1.00, 0.46, 0.05);
		vec3 f_core  = vec3(1.00, 0.90, 0.48);

		vec3 refl = glass_dark;
		if (core > 0.22) refl = f_outer;
		if (core > 0.52) refl = f_mid;
		if (core > 0.84 && curved.y < 0.55) refl = f_core;

		// Rising bright pixel embers across visor
		vec2 em_cell = floor(vec2(curved.x * 26.0, curved.y * 18.0 - t * 6.5));
		if (hash(em_cell) > 0.968 && curved.y > 0.35) {
			refl = vec3(1.0, 0.86, 0.42);
		}

		// Curved glass specular highlight streak at upper-left corner
		float glass_hi = smoothstep(0.022, 0.0, abs((vuv.y - 0.82) + (vuv.x - 0.22) * 0.45)) * step(vuv.x, 0.46);
		refl += vec3(0.55, 0.45, 0.35) * glass_hi;

		// Inner dark rim vignette inside rubber seal
		float rim_v = smoothstep(-0.025, 0.0, visor_d);
		col = mix(refl, vec3(0.03, 0.02, 0.02), rim_v * 0.72);
	}

	// Lower SCBA Breathing Regulator / Nose Cone Valve
	float reg = sd_round_box(p - vec2(0.0, 0.21), vec2(0.11, 0.085), 0.03);
	if (reg < 0.0) {
		col = vec3(0.06, 0.07, 0.09);
		if (abs(p.x) < 0.06 && abs(p.y - 0.215) < 0.025) {
			col = vec3(0.28, 0.14, 0.06) * fire_energy;
		}
	}

	// Quantize color slightly for razor-crisp pixel art look + subtle cinematic vignette
	col = floor(col * 28.0) / 28.0;
	float vig = 1.0 - smoothstep(0.52, 1.08, length(p * vec2(0.75, 1.15)));
	COLOR = vec4(col * (0.45 + 0.55 * vig), 1.0);
}
