"""
Blender 5.3 Articulated Realistic-Proportion Firefighter -> Crisp Pixel-Art Multi-Frame Sprite Sheet & CG Renderer!
Generates TRUE, butter-smooth, realistic-proportion 《REPLACED》-style pixel-art animation frames
(ZERO cartoon thick outlines, ZERO magenta fringe, 100% consistent character height & baseline!):
  1. ff_run_0..7.png           (8-frame full sprint cycle)
  2. ff_pole_slide_0..3.png    (4-frame sliding down brass fire pole)
  3. ff_don_gear_0..5.png      (6-frame putting on fire helmet & SCBA mask)
  4. ff_hose_throw_0..5.png    (6-frame winding up & pitching red 65mm hose coil + crouching to couple)
  5. ff_nozzle_0..5.png        (6-frame crouched braced 2-man nozzle attack recoil cycle w/ glowing headlamp)
  6. cg_visor_fire_0..5.png    (6-frame iconic close-up of firefighter helmet & glass visor reflecting blazing flames!)
  7. cg_cigarette_grass.png    (Cause CG Plate 1: glowing cigarette ember igniting winter dry grass)
  8. cg_space_heater.png       (Cause CG Plate 2: electric space heater scorching fallen jacket by sofa)

Run via:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python apps/godot/tools/build_v1_1_sprites_blender.py
"""
import math
import os
import bpy

OUT_DIR = "/Users/richardchow/workspace/Counterburn/apps/godot/assets/textures/v11"
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, col, rough=0.72, metal=0.08, emit=None, emit_e=0.0):
    m = bpy.data.materials.new(name=name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*col, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emit is not None and emit_e > 0.0 and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emit, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit_e
    return m


def configure_pixel_render(res_x, res_y, transparent=True):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 16
    sc.cycles.max_bounces = 3
    sc.cycles.use_denoising = False
    sc.cycles.pixel_filter_type = "BOX"
    sc.cycles.filter_width = 0.01  # Razor-sharp pixel edges, zero anti-aliasing blur!
    sc.render.resolution_x = res_x
    sc.render.resolution_y = res_y
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = transparent
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "Medium High Contrast"


def make_part(name, shape, loc, dim, mat, parent=None, rot=(0.0, 0.0, 0.0)):
    if shape == "box":
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
        obj = bpy.context.active_object
        obj.scale = dim
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    elif shape == "cyl":
        bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=dim[0], depth=dim[1], location=loc, rotation=rot)
        obj = bpy.context.active_object
    else:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=dim[0], location=loc)
        obj = bpy.context.active_object
        obj.scale = dim[1] if len(dim) > 1 else (1.0, 1.0, 1.0)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.name = name
    obj.data.materials.append(mat)
    if parent is not None:
        obj.parent = parent
    return obj


def make_pivot(name, loc, parent=None):
    emp = bpy.data.objects.new(name, None)
    emp.location = loc
    bpy.context.collection.objects.link(emp)
    if parent is not None:
        emp.parent = parent
    return emp


def build_firefighter_rig(khaki_variant=False):
    # Gritty REPLACED palette: dark charcoal-navy OR soot-khaki turnout coat + crisp hi-vis stripes
    coat_rgb = (0.34, 0.29, 0.20) if khaki_variant else (0.10, 0.13, 0.19)
    pant_rgb = (0.28, 0.24, 0.16) if khaki_variant else (0.08, 0.10, 0.15)
    m_coat = make_mat("Coat", coat_rgb, rough=0.84)
    m_pant = make_mat("Pant", pant_rgb, rough=0.88)
    m_stripe = make_mat("HiVis", (0.94, 0.90, 0.16), rough=0.32, emit=(0.88, 0.85, 0.14), emit_e=0.7)
    m_silver = make_mat("ReflSilver", (0.78, 0.84, 0.88), rough=0.25, metal=0.65, emit=(0.55, 0.62, 0.68), emit_e=0.3)
    m_boot = make_mat("Boot", (0.04, 0.05, 0.06), rough=0.72, metal=0.1)
    m_helmet = make_mat("Helmet", (0.16, 0.17, 0.19) if khaki_variant else (0.86, 0.56, 0.08), rough=0.28, metal=0.2)
    m_visor = make_mat("Visor", (0.14, 0.24, 0.34), rough=0.08, metal=0.4, emit=(0.22, 0.38, 0.55), emit_e=0.35)
    m_lamp = make_mat("Headlamp", (1.0, 0.96, 0.82), rough=0.05, emit=(1.0, 0.94, 0.72), emit_e=9.0)
    m_tank = make_mat("SCBATank", (0.84, 0.72, 0.12), rough=0.30, metal=0.45)
    m_metal = make_mat("NozzleMetal", (0.58, 0.64, 0.70), rough=0.24, metal=0.88)
    m_hose_r = make_mat("RedCoil", (0.82, 0.12, 0.08), rough=0.48)
    m_hose_w = make_mat("WhiteHose", (0.68, 0.70, 0.66), rough=0.72)
    m_skin = make_mat("FaceDark", (0.48, 0.36, 0.28), rough=0.78)

    rig = {}
    root = make_pivot("FF_Root", (0.0, 0.0, 0.0))
    pelvis = make_pivot("Pelvis", (0.0, 0.0, 0.92), root)
    rig["root"] = root
    rig["pelvis"] = pelvis

    # Pelvis block
    make_part("HipBlock", "box", (0.0, 0.0, 0.0), (0.24, 0.32, 0.18), m_pant, pelvis)

    # Spine & Torso
    torso = make_pivot("Torso", (0.0, 0.0, 0.10), pelvis)
    rig["torso"] = torso
    make_part("Chest", "box", (0.0, 0.0, 0.26), (0.27, 0.38, 0.50), m_coat, torso)
    make_part("JacketSkirt", "box", (0.0, 0.0, -0.02), (0.28, 0.37, 0.14), m_coat, torso)
    make_part("StripeWaist", "box", (0.0, 0.0, 0.06), (0.29, 0.39, 0.06), m_stripe, torso)
    make_part("StripeChest", "box", (0.0, 0.0, 0.32), (0.29, 0.39, 0.05), m_silver, torso)
    make_part("Collar", "box", (0.0, 0.0, 0.52), (0.22, 0.24, 0.08), m_coat, torso)

    # SCBA Oxygen Tank on back (-X side; character faces +X!)
    make_part("SCBAFrame", "box", (-0.17, 0.0, 0.26), (0.06, 0.26, 0.44), m_boot, torso)
    make_part("SCBACyl", "cyl", (-0.23, 0.0, 0.28), (0.075, 0.44), m_tank, torso)
    make_part("SCBAValve", "cyl", (-0.23, 0.0, 0.04), (0.04, 0.08), m_metal, torso)

    # Head & Helmet (separate helmet pivot so ff_don_gear can lift & place it on head!)
    head = make_pivot("Head", (0.02, 0.0, 0.56), torso)
    rig["head"] = head
    make_part("Skull", "sphere", (0.0, 0.0, 0.12), (0.115, (1.0, 0.92, 1.08)), m_skin, head)
    make_part("Mask", "box", (0.08, 0.0, 0.10), (0.10, 0.16, 0.14), m_visor, head)

    helmet = make_pivot("HelmetPiv", (0.0, 0.0, 0.14), head)
    rig["helmet"] = helmet
    make_part("HelmetDome", "sphere", (-0.01, 0.0, 0.04), (0.145, (1.05, 0.95, 0.85)), m_helmet, helmet)
    make_part("HelmetBrim", "box", (-0.03, 0.0, -0.02), (0.34, 0.28, 0.035), m_helmet, helmet)
    make_part("HelmetCrest", "box", (0.0, 0.0, 0.13), (0.22, 0.05, 0.06), m_stripe, helmet)
    make_part("HeadlampBox", "box", (0.14, 0.0, 0.05), (0.06, 0.07, 0.05), m_lamp, helmet)

    # Articulated Arms (L = +Y far side, R = -Y camera-facing near side)
    for side_k, sy in (("arm_l", 0.23), ("arm_r", -0.23)):
        sh = make_pivot(f"{side_k}_sh", (0.02, sy, 0.44), torso)
        make_part(f"{side_k}_up", "box", (0.0, 0.0, -0.14), (0.12, 0.12, 0.30), m_coat, sh)
        el = make_pivot(f"{side_k}_el", (0.0, 0.0, -0.28), sh)
        make_part(f"{side_k}_lo", "box", (0.0, 0.0, -0.13), (0.11, 0.11, 0.26), m_coat, el)
        make_part(f"{side_k}_cuff", "box", (0.0, 0.0, -0.21), (0.12, 0.12, 0.05), m_stripe, el)
        make_part(f"{side_k}_glove", "box", (0.0, 0.0, -0.28), (0.09, 0.09, 0.10), m_boot, el)
        rig[f"{side_k}_sh"] = sh
        rig[f"{side_k}_el"] = el

    # Articulated Legs
    for side_k, sy in (("leg_l", 0.11), ("leg_r", -0.11)):
        hip = make_pivot(f"{side_k}_hip", (0.0, sy, -0.04), pelvis)
        make_part(f"{side_k}_thigh", "box", (0.0, 0.0, -0.21), (0.15, 0.14, 0.44), m_pant, hip)
        kn = make_pivot(f"{side_k}_kn", (0.0, 0.0, -0.43), hip)
        make_part(f"{side_k}_shin", "box", (0.0, 0.0, -0.20), (0.13, 0.13, 0.40), m_pant, kn)
        make_part(f"{side_k}_stripe", "box", (0.0, 0.0, -0.28), (0.14, 0.14, 0.06), m_stripe, kn)
        make_part(f"{side_k}_boot", "box", (0.05, 0.0, -0.42), (0.24, 0.14, 0.14), m_boot, kn)
        rig[f"{side_k}_hip"] = hip
        rig[f"{side_k}_kn"] = kn

    # Optional Prop 1: Rolled Red Hose Coil attached to Right Hand
    coil = make_pivot("HoseCoilProp", (0.04, 0.0, -0.32), rig["arm_r_el"])
    make_part("CoilDisc", "cyl", (0.0, 0.0, 0.0), (0.17, 0.09), m_hose_r, coil, rot=(math.pi / 2, 0, 0))
    make_part("CoilHub", "cyl", (0.0, 0.0, 0.0), (0.06, 0.11), m_metal, coil, rot=(math.pi / 2, 0, 0))
    coil.hide_render = True
    for ch in coil.children:
        ch.hide_render = True
    rig["hose_coil"] = coil

    # Optional Prop 2: Pressurized Fire Nozzle + Trailing Hose attached to Right Hand
    noz = make_pivot("NozzleProp", (0.0, 0.0, -0.28), rig["arm_r_el"])
    make_part("NozzlePipe", "cyl", (0.24, 0.0, 0.02), (0.045, 0.54), m_metal, noz, rot=(0.0, math.pi / 2, 0.0))
    make_part("NozzleTip", "cyl", (0.50, 0.0, 0.02), (0.062, 0.12), m_boot, noz, rot=(0.0, math.pi / 2, 0.0))
    make_part("NozzleTrail1", "cyl", (-0.18, 0.04, -0.14), (0.05, 0.45), m_hose_w, noz, rot=(0.0, 0.95, 0.0))
    make_part("NozzleTrail2", "cyl", (-0.52, 0.08, -0.34), (0.05, 0.55), m_hose_w, noz, rot=(0.0, 1.35, 0.0))
    noz.hide_render = True
    for ch in noz.children:
        ch.hide_render = True
    rig["nozzle"] = noz

    # Optional Prop 3: Heavy Steel Fire Axe / Halligan attached to Right Hand!
    axe = make_pivot("AxeProp", (0.02, 0.0, -0.28), rig["arm_r_el"])
    make_part("AxeHandle", "cyl", (0.22, 0.0, 0.0), (0.022, 0.62), make_mat("WoodHandle", (0.48, 0.28, 0.12), rough=0.75), axe, rot=(0.0, math.pi / 2, 0.0))
    make_part("AxeBlade", "box", (0.48, 0.0, -0.06), (0.12, 0.03, 0.18), make_mat("RedAxeHead", (0.85, 0.16, 0.08), rough=0.35, metal=0.6), axe)
    make_part("AxeEdge", "box", (0.48, 0.0, -0.15), (0.13, 0.02, 0.04), m_silver, axe)
    axe.hide_render = True
    for ch in axe.children:
        ch.hide_render = True
    rig["axe"] = axe

    # Optional Prop 4:Carried Survivor across Shoulders!
    vic = make_pivot("CarriedVictim", (0.04, -0.06, 0.50), torso)
    m_vic_cloth = make_mat("VicCloth", (0.46, 0.42, 0.34), rough=0.88)
    make_part("VicTorso", "box", (0.04, 0.0, 0.04), (0.38, 0.24, 0.18), m_vic_cloth, vic, rot=(0.0, 0.25, 0.0))
    make_part("VicLegs", "box", (-0.20, -0.04, -0.10), (0.28, 0.18, 0.15), m_pant, vic, rot=(0.0, 0.65, 0.0))
    make_part("VicHead", "sphere", (0.24, 0.0, -0.02), (0.095, (1.0, 0.9, 1.0)), m_skin, vic)
    vic.hide_render = True
    for ch in vic.children:
        ch.hide_render = True
    rig["victim"] = vic

    return rig


def set_prop_visible(piv, vis):
    piv.hide_render = not vis
    for ch in piv.children:
        ch.hide_render = not vis


def setup_sprite_camera_and_lights():
    cam_data = bpy.data.cameras.new("OrthoCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 2.35
    cam = bpy.data.objects.new("OrthoCam", cam_data)
    # Camera looks from -Y toward +Y (slight 3/4 oblique angle for rich 2.5D volume!)
    cam.location = (0.18, -5.0, 0.98)
    cam.rotation_euler = (math.pi / 2, 0.0, 0.03)
    bpy.context.collection.objects.link(cam)
    bpy.context.scene.camera = cam

    # Warm orange firelight rim from front-right + cool cyan-slate fill from left (REPLACED palette!)
    l_key = bpy.data.lights.new("KeyLight", type="SUN")
    l_key.energy = 3.2
    l_key.color = (1.0, 0.86, 0.72)
    o_key = bpy.data.objects.new("KeyLight", l_key)
    o_key.rotation_euler = (0.7, 0.3, -0.8)
    bpy.context.collection.objects.link(o_key)

    l_rim = bpy.data.lights.new("FireRim", type="POINT")
    l_rim.energy = 260.0
    l_rim.color = (1.0, 0.48, 0.14)
    o_rim = bpy.data.objects.new("FireRim", l_rim)
    o_rim.location = (1.8, -1.6, 1.4)
    bpy.context.collection.objects.link(o_rim)

    l_cool = bpy.data.lights.new("CoolFill", type="POINT")
    l_cool.energy = 140.0
    l_cool.color = (0.42, 0.68, 1.0)
    o_cool = bpy.data.objects.new("CoolFill", l_cool)
    o_cool.location = (-2.0, -1.8, 1.8)
    bpy.context.collection.objects.link(o_cool)


def render_crisp_pixel_sprite(out_png, raw_res=84, pixel_res=84):
    bpy.context.scene.render.resolution_x = pixel_res
    bpy.context.scene.render.resolution_y = pixel_res
    bpy.context.scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)


def reset_pose(rig):
    rig["pelvis"].location = (0.0, 0.0, 0.92)
    rig["pelvis"].rotation_euler = (0.0, 0.0, 0.0)
    rig["torso"].rotation_euler = (0.0, 0.0, 0.0)
    rig["head"].rotation_euler = (0.0, 0.0, 0.0)
    rig["helmet"].location = (0.0, 0.0, 0.14)
    rig["helmet"].rotation_euler = (0.0, 0.0, 0.0)
    for k in ("arm_l_sh", "arm_l_el", "arm_r_sh", "arm_r_el", "leg_l_hip", "leg_l_kn", "leg_r_hip", "leg_r_kn"):
        rig[k].rotation_euler = (0.0, 0.0, 0.0)
    set_prop_visible(rig["hose_coil"], False)
    set_prop_visible(rig["nozzle"], False)
    if "axe" in rig:
        set_prop_visible(rig["axe"], False)
    if "victim" in rig:
        set_prop_visible(rig["victim"], False)


def render_all_character_animations():
    clear_scene()
    configure_pixel_render(96, 96, transparent=True)
    setup_sprite_camera_and_lights()
    rig = build_firefighter_rig(khaki_variant=False)

    # 1. 8-Frame Sprint Cycle (ff_run_0..7.png)
    for i in range(8):
        reset_pose(rig)
        ph = (i / 8.0) * math.tau
        s = math.sin(ph)
        c = math.cos(ph)
        rig["pelvis"].location.z = 0.89 + abs(c) * 0.07
        rig["torso"].rotation_euler.y = 0.24  # Lean forward sprinting (+Y rotates torso forward toward +X!)
        rig["head"].rotation_euler.y = -0.14
        rig["leg_r_hip"].rotation_euler.y = -s * 0.85
        rig["leg_r_kn"].rotation_euler.y = max(0.08, (0.55 - c * 0.55) * 1.15)
        rig["leg_l_hip"].rotation_euler.y = s * 0.85
        rig["leg_l_kn"].rotation_euler.y = max(0.08, (0.55 + c * 0.55) * 1.15)
        rig["arm_r_sh"].rotation_euler.y = s * 0.78
        rig["arm_r_el"].rotation_euler.y = -1.15
        rig["arm_l_sh"].rotation_euler.y = -s * 0.78
        rig["arm_l_el"].rotation_euler.y = -1.15
        render_crisp_pixel_sprite(os.path.join(OUT_DIR, f"ff_run_{i}.png"))
    print("[Sprites] Rendered 8 frames: ff_run_0..7.png")

    # 2. 4-Frame Brass Pole Slide (ff_pole_slide_0..3.png)
    for i in range(4):
        reset_pose(rig)
        bob = math.sin((i / 4.0) * math.tau) * 0.04
        rig["pelvis"].location.z = 0.95 + bob
        rig["torso"].rotation_euler.y = -0.06
        rig["arm_r_sh"].rotation_euler.y = -2.25 + bob
        rig["arm_r_el"].rotation_euler.y = -0.65
        rig["arm_l_sh"].rotation_euler.y = -2.05 - bob
        rig["arm_l_el"].rotation_euler.y = -0.75
        rig["leg_r_hip"].rotation_euler.y = -0.55
        rig["leg_r_kn"].rotation_euler.y = 1.05
        rig["leg_l_hip"].rotation_euler.y = -0.35
        rig["leg_l_kn"].rotation_euler.y = 0.90
        render_crisp_pixel_sprite(os.path.join(OUT_DIR, f"ff_pole_slide_{i}.png"))
    print("[Sprites] Rendered 4 frames: ff_pole_slide_0..3.png")

    # 3. 6-Frame Putting On Helmet & Fastening Gear (ff_don_gear_0..5.png)
    helmet_heights = [0.46, 0.38, 0.28, 0.18, 0.14, 0.14]
    arm_raises = [-1.4, -2.1, -2.5, -2.2, -1.2, -0.5]
    for i in range(6):
        reset_pose(rig)
        rig["torso"].rotation_euler.y = 0.08 if i < 3 else 0.04
        rig["helmet"].location = (0.14 * max(0.0, 1.0 - i / 3.0), 0.0, helmet_heights[i])
        rig["arm_r_sh"].rotation_euler.y = arm_raises[i]
        rig["arm_r_el"].rotation_euler.y = -1.15
        rig["arm_l_sh"].rotation_euler.y = arm_raises[i] * 0.92
        rig["arm_l_el"].rotation_euler.y = -1.10
        render_crisp_pixel_sprite(os.path.join(OUT_DIR, f"ff_don_gear_{i}.png"))
    print("[Sprites] Rendered 6 frames: ff_don_gear_0..5.png")

    # 4. 6-Frame Hose Coil Bowling Pitch & Coupling (ff_hose_throw_0..5.png)
    # 0: hold coil ready | 1: deep backswing | 2: forward lunge swing | 3: release pitch | 4: follow-through | 5: crouch coupling
    throw_poses = [
        # (pelvis_z, torso_y, arm_r_sh, arm_r_el, leg_r_hip, leg_r_kn, leg_l_hip, leg_l_kn, show_coil)
        (0.90, 0.12, -0.35, -0.65, -0.10, 0.15, 0.10, 0.12, True),
        (0.84, 0.28,  0.95, -0.25, -0.25, 0.45, 0.35, 0.35, True),
        (0.76, 0.45,  0.15, -0.15, -0.75, 0.78, 0.55, 0.35, True),
        (0.74, 0.52, -1.15, -0.15, -0.82, 0.85, 0.65, 0.25, True),
        (0.78, 0.36, -1.35, -0.45, -0.62, 0.68, 0.48, 0.25, False),
        (0.60, 0.65, -0.88, -0.55, -1.10, 1.45, 0.35, 1.35, False),
    ]
    for i, tp in enumerate(throw_poses):
        reset_pose(rig)
        rig["pelvis"].location.z = tp[0]
        rig["torso"].rotation_euler.y = tp[1]
        rig["arm_r_sh"].rotation_euler.y = tp[2]
        rig["arm_r_el"].rotation_euler.y = tp[3]
        rig["arm_l_sh"].rotation_euler.y = -tp[2] * 0.45
        rig["arm_l_el"].rotation_euler.y = -0.85
        rig["leg_r_hip"].rotation_euler.y = tp[4]
        rig["leg_r_kn"].rotation_euler.y = tp[5]
        rig["leg_l_hip"].rotation_euler.y = tp[6]
        rig["leg_l_kn"].rotation_euler.y = tp[7]
        set_prop_visible(rig["hose_coil"], tp[8])
        render_crisp_pixel_sprite(os.path.join(OUT_DIR, f"ff_hose_throw_{i}.png"))
    print("[Sprites] Rendered 6 frames: ff_hose_throw_0..5.png")

    # 5. 6-Frame Crouched Braced 2-Man Nozzle Attack (ff_nozzle_0..5.png — echoes Yang video 234770f5!)
    clear_scene()
    configure_pixel_render(112, 112, transparent=True)
    setup_sprite_camera_and_lights()
    bpy.context.scene.camera.data.ortho_scale = 2.05
    bpy.context.scene.camera.location = (0.14, -5.0, 0.78)
    rig_k = build_firefighter_rig(khaki_variant=True)
    for i in range(6):
        reset_pose(rig_k)
        recoil = math.sin((i / 6.0) * math.tau)
        rig_k["pelvis"].location = (-0.03 * recoil, 0.0, 0.56 + 0.015 * abs(recoil))
        rig_k["torso"].rotation_euler.y = 0.34 - 0.05 * recoil
        rig_k["head"].rotation_euler.y = -0.26
        # Deep stable one-knee firefighter nozzle brace!
        rig_k["leg_r_hip"].rotation_euler.y = -1.18
        rig_k["leg_r_kn"].rotation_euler.y = 1.48
        rig_k["leg_l_hip"].rotation_euler.y = 0.28
        rig_k["leg_l_kn"].rotation_euler.y = 1.52
        # Both arms gripping pressurized nozzle aimed +16 deg upward right!
        rig_k["arm_r_sh"].rotation_euler.y = -0.68 + 0.06 * recoil
        rig_k["arm_r_el"].rotation_euler.y = -0.82
        rig_k["arm_l_sh"].rotation_euler.y = -1.05 + 0.05 * recoil
        rig_k["arm_l_el"].rotation_euler.y = -0.58
        set_prop_visible(rig_k["nozzle"], True)
        rig_k["nozzle"].rotation_euler.y = 1.12 - 0.04 * recoil
        render_crisp_pixel_sprite(os.path.join(OUT_DIR, f"ff_nozzle_{i}.png"), raw_res=112, pixel_res=96)
    # 6. 4-Frame Ready Breathing Idle (ff_idle_0..3.png)
    for i in range(4):
        reset_pose(rig_k)
        br = math.sin((i / 4.0) * math.tau) * 0.018
        rig_k["pelvis"].location = (0.0, 0.0, 0.90 + br)
        rig_k["torso"].rotation_euler.y = 0.08 + br * 0.6
        rig_k["arm_r_sh"].rotation_euler.y = -0.35 + br
        rig_k["arm_r_el"].rotation_euler.y = -0.75
        rig_k["arm_l_sh"].rotation_euler.y = -0.20 - br
        rig_k["arm_l_el"].rotation_euler.y = -0.65
        rig_k["leg_r_hip"].rotation_euler.y = -0.14
        rig_k["leg_r_kn"].rotation_euler.y = 0.16
        rig_k["leg_l_hip"].rotation_euler.y = 0.14
        rig_k["leg_l_kn"].rotation_euler.y = 0.12
        render_crisp_pixel_sprite(os.path.join(OUT_DIR, f"ff_idle_{i}.png"), raw_res=104, pixel_res=104)
    print("[Sprites] Rendered 4 frames: ff_idle_0..3.png")

    # 7. 6-Frame Heavy Fire-Axe Door Breach Combat Swing! (ff_axe_breach_0..5.png — REPLACED melee weight!)
    axe_poses = [
        (0.88, -0.05, -0.95, -0.85, -0.15, 0.20,  0.15, 0.15), # 0: grip axe ready
        (0.92, -0.28, -2.55, -0.45,  0.10, 0.15, -0.25, 0.35), # 1: high overhead wind-up!
        (0.94, -0.36, -2.85, -0.35,  0.18, 0.12, -0.32, 0.42), # 2: peak coil anticipation!
        (0.76,  0.48, -0.65, -0.15, -0.85, 0.95,  0.55, 0.35), # 3: VIOLENT DOWNWARD SMASH!
        (0.72,  0.56, -0.35, -0.25, -0.95, 1.05,  0.62, 0.40), # 4: deep impact follow-through (hit-stop frame!)
        (0.82,  0.24, -0.72, -0.65, -0.48, 0.55,  0.30, 0.25), # 5: wrench axe free
    ]
    for i, ap in enumerate(axe_poses):
        reset_pose(rig_k)
        rig_k["pelvis"].location.z = ap[0]
        rig_k["torso"].rotation_euler.y = ap[1]
        rig_k["arm_r_sh"].rotation_euler.y = ap[2]
        rig_k["arm_r_el"].rotation_euler.y = ap[3]
        rig_k["arm_l_sh"].rotation_euler.y = ap[2] * 0.92
        rig_k["arm_l_el"].rotation_euler.y = ap[3] * 1.05
        rig_k["leg_r_hip"].rotation_euler.y = ap[4]
        rig_k["leg_r_kn"].rotation_euler.y = ap[5]
        rig_k["leg_l_hip"].rotation_euler.y = ap[6]
        rig_k["leg_l_kn"].rotation_euler.y = ap[7]
        set_prop_visible(rig_k["axe"], True)
        render_crisp_pixel_sprite(os.path.join(OUT_DIR, f"ff_axe_breach_{i}.png"), raw_res=104, pixel_res=104)
    print("[Sprites] Rendered 6 frames: ff_axe_breach_0..5.png")

    # 8. 4-Frame Low Tactical Dive-Crouch Under Backdraft / Rollover! (ff_crouch_0..3.png)
    for i in range(4):
        reset_pose(rig_k)
        sh = math.sin((i / 4.0) * math.tau) * 0.02
        rig_k["pelvis"].location = (-0.04, 0.0, 0.46 + sh)
        rig_k["torso"].rotation_euler.y = 0.72
        rig_k["head"].rotation_euler.y = -0.35
        rig_k["arm_r_sh"].rotation_euler.y = -1.65 + sh
        rig_k["arm_r_el"].rotation_euler.y = -1.35
        rig_k["arm_l_sh"].rotation_euler.y = -1.55 - sh
        rig_k["arm_l_el"].rotation_euler.y = -1.25
        rig_k["leg_r_hip"].rotation_euler.y = -1.35
        rig_k["leg_r_kn"].rotation_euler.y = 1.85
        rig_k["leg_l_hip"].rotation_euler.y = -0.55
        rig_k["leg_l_kn"].rotation_euler.y = 1.75
        render_crisp_pixel_sprite(os.path.join(OUT_DIR, f"ff_crouch_{i}.png"), raw_res=104, pixel_res=104)
    print("[Sprites] Rendered 4 frames: ff_crouch_0..3.png")

    # 9. 6-Frame Heavy Victim Shoulder Carry Walk! (ff_carry_0..5.png)
    for i in range(6):
        reset_pose(rig_k)
        ph = (i / 6.0) * math.tau
        s, c = math.sin(ph), math.cos(ph)
        rig_k["pelvis"].location.z = 0.84 + abs(c) * 0.04
        rig_k["torso"].rotation_euler.y = 0.30 # Heavy forward lean under victim weight!
        rig_k["arm_r_sh"].rotation_euler.y = -1.45
        rig_k["arm_r_el"].rotation_euler.y = -1.15
        rig_k["arm_l_sh"].rotation_euler.y = -1.25
        rig_k["arm_l_el"].rotation_euler.y = -1.05
        rig_k["leg_r_hip"].rotation_euler.y = -s * 0.52
        rig_k["leg_r_kn"].rotation_euler.y = max(0.12, (0.45 - c * 0.4) * 0.95)
        rig_k["leg_l_hip"].rotation_euler.y = s * 0.52
        rig_k["leg_l_kn"].rotation_euler.y = max(0.12, (0.45 + c * 0.4) * 0.95)
        set_prop_visible(rig_k["victim"], True)
        render_crisp_pixel_sprite(os.path.join(OUT_DIR, f"ff_carry_{i}.png"), raw_res=104, pixel_res=104)
    print("[Sprites] Rendered 6 frames: ff_carry_0..5.png")


# ==============================================================================
# 6. ICONIC 6-FRAME ANIMATED VISOR FIRE REFLECTION CLOSE-UP (cg_visor_fire_0..5.png)
#    Directly honors Yang video 2471917e final shot, reimagined in REPLACED realistic pixel lighting!
# ==============================================================================
def render_visor_fire_closeup():
    clear_scene()
    configure_pixel_render(384, 216, transparent=False)
    bpy.context.scene.world = bpy.data.worlds.new("DarkSmokeWorld")
    bpy.context.scene.world.use_nodes = True
    bg = bpy.context.scene.world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.02, 0.02, 0.03, 1.0)

    m_shell = make_mat("HeroHelmet", (0.14, 0.16, 0.19), rough=0.32, metal=0.25)
    m_stripe = make_mat("HeroStripe", (0.94, 0.72, 0.12), rough=0.28, emit=(0.85, 0.56, 0.08), emit_e=0.6)
    m_rubber = make_mat("MaskRubber", (0.04, 0.05, 0.06), rough=0.72)
    m_collar = make_mat("HeroCollar", (0.72, 0.24, 0.06), rough=0.78)
    m_visor_glass = make_mat("ReflectiveVisor", (0.05, 0.04, 0.04), rough=0.05, metal=0.35)
    m_flame_hi = make_mat("FlameHi", (1.0, 0.88, 0.35), rough=0.1, emit=(1.0, 0.84, 0.28), emit_e=7.5)
    m_flame_mid = make_mat("FlameMid", (1.0, 0.42, 0.06), rough=0.1, emit=(1.0, 0.38, 0.04), emit_e=5.5)
    m_flame_lo = make_mat("FlameLo", (0.85, 0.14, 0.02), rough=0.1, emit=(0.88, 0.14, 0.02), emit_e=3.5)

    # Front-facing Helmet & Respirator Silhouette
    make_part("CollarL", "box", (-0.52, 0.12, -0.58), (0.62, 0.36, 0.38), m_collar, rot=(0.0, 0.25, 0.0))
    make_part("CollarR", "box", (0.52, 0.12, -0.58), (0.62, 0.36, 0.38), m_collar, rot=(0.0, -0.25, 0.0))
    make_part("HelmetTop", "sphere", (0.0, 0.08, 0.22), (0.66, (1.06, 0.92, 0.84)), m_shell)
    make_part("HelmetRim", "box", (0.0, 0.0, 0.24), (1.42, 0.52, 0.11), m_shell)
    make_part("HelmetBand", "box", (0.0, -0.34, 0.38), (1.16, 0.12, 0.09), m_stripe)
    make_part("MaskFrame", "box", (0.0, -0.22, -0.05), (0.98, 0.32, 0.68), m_rubber)
    make_part("RespNose", "box", (0.0, -0.44, -0.34), (0.36, 0.28, 0.28), m_rubber)
    make_part("VisorPlate", "box", (0.0, -0.38, 0.02), (0.82, 0.08, 0.42), m_visor_glass)

    # Reflected Fire Tongues embedded across the curved glass visor plane!
    tongues = []
    for ti in range(11):
        tx = -0.34 + ti * 0.068
        base_h = 0.16 + 0.14 * math.sin((ti / 10.0) * math.pi)
        t_lo = make_part(f"RefLo_{ti}", "box", (tx, -0.425, -0.14 + base_h * 0.5), (0.075, 0.02, base_h), m_flame_lo)
        t_mid = make_part(f"RefMid_{ti}", "box", (tx, -0.432, -0.15 + base_h * 0.42), (0.058, 0.02, base_h * 0.76), m_flame_mid)
        t_hi = make_part(f"RefHi_{ti}", "box", (tx, -0.438, -0.16 + base_h * 0.28), (0.042, 0.02, base_h * 0.48), m_flame_hi)
        tongues.append((ti, tx, base_h, t_lo, t_mid, t_hi))

    cam_d = bpy.data.cameras.new("VisorCam")
    cam_d.lens = 42.0
    cam = bpy.data.objects.new("VisorCam", cam_d)
    cam.location = (0.0, -2.35, 0.04)
    cam.rotation_euler = (math.pi / 2, 0.0, 0.0)
    bpy.context.collection.objects.link(cam)
    bpy.context.scene.camera = cam

    l_fire = bpy.data.lights.new("BlazeLight", type="POINT")
    l_fire.energy = 180.0
    l_fire.color = (1.0, 0.44, 0.08)
    o_fire = bpy.data.objects.new("BlazeLight", l_fire)
    o_fire.location = (0.0, -1.6, -0.1)
    bpy.context.collection.objects.link(o_fire)

    for fi in range(6):
        ph = (fi / 6.0) * math.tau
        l_fire.energy = 165.0 + 35.0 * math.sin(ph * 2.0)
        for ti, tx, bh, t_lo, t_mid, t_hi in tongues:
            flicker = 0.78 + 0.34 * math.sin(ph + ti * 1.15)
            h_cur = bh * flicker
            t_lo.scale.z = flicker
            t_mid.scale.z = flicker * (0.9 + 0.15 * math.cos(ph + ti))
            t_hi.scale.z = flicker * (0.85 + 0.2 * math.sin(ph * 2.0 + ti))
        out_v = os.path.join(OUT_DIR, f"cg_visor_fire_{fi}.png")
        bpy.context.scene.render.resolution_x = 256
        bpy.context.scene.render.resolution_y = 144
        bpy.context.scene.render.filepath = out_v
        bpy.ops.render.render(write_still=True)
    print("[CG] Rendered 6 frames: cg_visor_fire_0..5.png")


def main():
    render_all_character_animations()
    render_visor_fire_closeup()


if __name__ == "__main__":
    main()
