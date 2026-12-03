"""
Blender 5.3 Headless Hero 3D Scene & Prop Builder for 《一号员》/ Counterburn V1.1
Builds rich, beveled, high-detail 2.5D architectural environments & articulated props (ZERO flat boxes!):
1. xiaobei_garage_interior.glb  — 3-bay Xiaobei Fire Station garage (hose cabinets, hazard columns,
                                   turnout gear locker rack w/ coats & helmets, brass sliding pole,
                                   animated rolling shutter doors ShutterDoor_0/1/2, wall placards)
2. fire_truck_animated.glb      — 5+1 Foam Truck with separately pivoted CabDoorPivot & spinning wheels
3. interior_attack_room.glb     — Close-up smoke-scarred burning residential room (Yang video 234770f5)
                                   w/ left burning-pane door, center dark hallway, right shattered window,
                                   ceiling joists, overturned wooden table & charred debris
4. roadside_brush_scene.glb     — Urban-rural roadside embankment w/ 3D dry grass tufts, scrub bushes,
                                   W-beam highway guardrail, concrete utility poles + catenary power lines,
                                   and detailed timber/corrugated-iron East temporary construction shed

Run via:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python apps/godot/tools/build_v1_1_scenes.py
"""
import math
import os
import random
import bpy

OUT_DIR = "/Users/richardchow/workspace/Counterburn/apps/godot/assets/models"
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, base_color, roughness=0.78, metallic=0.08, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None and emission_strength > 0.0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def add_box(name, loc, dim, mat, rot=(0.0, 0.0, 0.0), bevel_width=0.0, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = dim
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel_width > 0.0:
        mod = obj.modifiers.new(name="Bevel", type="BEVEL")
        mod.width = bevel_width
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.cube_project(cube_size=2.0)
    bpy.ops.object.mode_set(mode="OBJECT")
    if parent is not None:
        obj.parent = parent
    return obj


def add_cyl(name, loc, radius, depth, mat, rot=(0.0, 0.0, 0.0), verts=16, parent=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)
    if parent is not None:
        obj.parent = parent
    return obj


def add_empty(name, loc):
    emp = bpy.data.objects.new(name, None)
    emp.location = loc
    bpy.context.collection.objects.link(emp)
    return emp


def export_glb(filepath):
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        export_materials="EXPORT",
        export_normals=True,
        export_texcoords=True,
        export_yup=True,
    )
    print(f"[V1.1 Blender] Exported: {filepath}")


# ==============================================================================
# 1. XIAOBEI FIRE STATION 3-BAY GARAGE INTERIOR (xiaobei_garage_interior.glb)
#    Coordinate convention in Blender: X = left/right (-9..+9), Y = depth (back=+3.8, front=-3.8), Z = height (0..5.2)
#    In Godot (export_yup=True): Blender X -> Godot X, Blender Z -> Godot Y, Blender Y -> Godot -Z!
# ==============================================================================
def build_xiaobei_garage():
    clear_scene()
    m_conc = make_mat("GarageConcrete", (0.14, 0.16, 0.19), roughness=0.82, metallic=0.05)
    m_conc_dark = make_mat("GarageWainscot", (0.09, 0.12, 0.14), roughness=0.72, metallic=0.08)
    m_steel = make_mat("GarageSteel", (0.20, 0.24, 0.28), roughness=0.45, metallic=0.75)
    m_shutter = make_mat("RollingShutter", (0.34, 0.39, 0.44), roughness=0.38, metallic=0.72)
    m_hazard_y = make_mat("HazardYellow", (0.86, 0.66, 0.08), roughness=0.42, metallic=0.10)
    m_hazard_b = make_mat("HazardBlack", (0.04, 0.05, 0.06), roughness=0.75, metallic=0.05)
    m_cab_red = make_mat("CabinetRed", (0.58, 0.09, 0.07), roughness=0.35, metallic=0.25)
    m_glass = make_mat("CabinetGlass", (0.10, 0.18, 0.24), roughness=0.10, metallic=0.20)
    m_brass = make_mat("BrassPole", (0.90, 0.72, 0.22), roughness=0.20, metallic=0.92, emission=(0.85, 0.62, 0.15), emission_strength=0.25)
    m_coat_dark = make_mat("TurnoutCoat", (0.08, 0.11, 0.16), roughness=0.85, metallic=0.04)
    m_coat_stripe = make_mat("HiVisStripe", (0.88, 0.90, 0.14), roughness=0.35, emission=(0.82, 0.86, 0.12), emission_strength=0.55)
    m_helmet_y = make_mat("HelmetYellow", (0.88, 0.56, 0.08), roughness=0.28, metallic=0.15)
    m_sign_red = make_mat("SignRed", (0.72, 0.12, 0.08), roughness=0.45, emission=(0.78, 0.16, 0.08), emission_strength=0.35)
    m_lamp_glow = make_mat("BayLampGlow", (1.0, 0.88, 0.68), roughness=0.1, emission=(1.0, 0.86, 0.62), emission_strength=5.5)
    m_hose_red = make_mat("ReelHoseRed", (0.76, 0.12, 0.08), roughness=0.55)

    # Garage back wall (Y = +4.0 in Blender => Z = -4.0 in Godot) + lower painted wainscoting + concrete base curb
    add_box("BackWallUpper", (0.0, 4.1, 3.3), (18.4, 0.35, 3.6), m_conc)
    add_box("BackWallLower", (0.0, 4.02, 0.75), (18.4, 0.42, 1.5), m_conc_dark)
    add_box("BackCurb", (0.0, 3.72, 0.14), (18.2, 0.35, 0.28), m_conc)

    # Right interior wall (X = +9.1) with red equipment cabinets & pipe risers (like Yang video bdaf9809!)
    add_box("RightWall", (9.1, 0.4, 2.55), (0.35, 7.6, 5.1), m_conc)
    # Left wall with 3 large rolling shutter bay openings (facing -X / rear exit or front bays)
    add_box("LeftWallTop", (-9.1, 0.4, 4.55), (0.35, 7.6, 1.1), m_conc)
    add_box("CeilingSlab", (0.0, 0.4, 5.05), (18.6, 7.8, 0.28), m_conc_dark)

    # Heavy structural steel ceiling I-beams & overhead warm industrial bay fixtures
    for bx in (-7.2, -3.6, 0.0, 3.6, 7.2):
        add_box(f"RoofBeam_{bx}", (bx, 0.4, 4.80), (0.28, 7.4, 0.34), m_steel)
        # Industrial bay fluorescent hood + glow bar
        add_box(f"LampHood_{bx}", (bx, 0.5, 4.58), (0.38, 1.8, 0.10), m_steel)
        add_box(f"LampTube_{bx}", (bx, 0.5, 4.50), (0.22, 1.65, 0.06), m_lamp_glow)

    # Structural concrete columns along back wall with yellow-black hazard chevrons!
    for idx, cx in enumerate((-8.4, -3.8, 0.8, 5.4)):
        add_box(f"Col_{idx}", (cx, 3.65, 2.55), (0.55, 0.55, 5.1), m_conc, bevel_width=0.02)
        for s in range(6):
            mat_s = m_hazard_y if s % 2 == 0 else m_hazard_b
            add_box(f"ColStripe_{idx}_{s}", (cx, 3.36, 0.25 + s * 0.24), (0.57, 0.04, 0.22), mat_s)

    # 3 Animated Rolling Shutter Bay Doors along back-left wall (Y=+3.9) OR front-left exit!
    # Put 3 iconic rolling shutter bays on the back wall (just like video 2471917e & bdaf9809!)
    # AND 1 hero exit shutter on the left side (X=-8.9) that rises when Truck #1 rolls out!
    for bi, bx in enumerate((-6.1, -1.5, 3.1)):
        # Frame tracks
        add_box(f"BayFrameL_{bi}", (bx - 1.72, 3.78, 2.15), (0.18, 0.26, 4.3), m_steel)
        add_box(f"BayFrameR_{bi}", (bx + 1.72, 3.78, 2.15), (0.18, 0.26, 4.3), m_steel)
        add_box(f"BayHeader_{bi}", (bx, 3.78, 4.25), (3.65, 0.32, 0.34), m_steel)
        # Animated Shutter Door pivot parent
        piv = add_empty(f"ShutterDoor_{bi}", (bx, 3.85, 0.0))
        add_box(f"ShutterPanel_{bi}", (0.0, 0.0, 2.05), (3.32, 0.12, 4.05), m_shutter, parent=piv)
        for sl in range(12):
            add_box(f"ShutterRib_{bi}_{sl}", (0.0, -0.07, 0.22 + sl * 0.33), (3.28, 0.03, 0.04), m_steel, parent=piv)
        # Yellow/black parking bay floor stripes!
        for side_s in (-1.55, 1.55):
            for seg in range(7):
                m_seg = m_hazard_y if seg % 2 == 0 else m_hazard_b
                add_box(f"BayFloorLine_{bi}_{side_s}_{seg}", (bx + side_s, 2.8 - seg * 0.85, 0.02), (0.14, 0.72, 0.02), m_seg)
        # Red overhead bay number placard
        add_box(f"BaySign_{bi}", (bx, 3.58, 4.25), (1.15, 0.06, 0.28), m_sign_red)

    # Red Wall-Mounted Fire Hose Reel & Extinguisher Cabinets on Right-Back Wall (X = +6.0 .. +8.4)
    for ci, cx in enumerate((6.2, 7.6)):
        add_box(f"HoseCab_{ci}", (cx, 3.66, 1.55), (0.98, 0.42, 1.55), m_cab_red, bevel_width=0.02)
        add_box(f"HoseCabGlass_{ci}", (cx, 3.43, 1.78), (0.72, 0.05, 0.68), m_glass)
        add_cyl(f"HoseReel_{ci}", (cx, 3.55, 1.78), 0.28, 0.16, m_hose_red, rot=(math.pi / 2, 0, 0))
        add_box(f"HoseCabHandle_{ci}", (cx + 0.36, 3.42, 1.48), (0.05, 0.06, 0.22), m_brass)
    # Red safety slogan banner above cabinets
    add_box("SafetyBanner", (7.0, 3.82, 3.15), (2.8, 0.08, 0.52), m_sign_red, bevel_width=0.01)
    add_box("SafetyBannerTrim", (7.0, 3.79, 3.15), (2.62, 0.04, 0.36), m_hazard_y)

    # Detailed Open Steel Turnout Gear Locker Rack (X = +4.4, Y = +3.35) — Hanging Coats, Helmets & Boots!
    gx = 4.6
    add_box("LockerBack", (gx, 3.72, 1.25), (2.15, 0.08, 2.45), m_steel)
    add_box("LockerTopShelf", (gx, 3.42, 2.22), (2.15, 0.65, 0.07), m_steel)
    add_box("LockerBootGrate", (gx, 3.42, 0.28), (2.15, 0.65, 0.06), m_steel)
    for div_x in (-1.05, -0.35, 0.35, 1.05):
        add_box(f"LockerDiv_{div_x}", (gx + div_x, 3.42, 1.25), (0.05, 0.65, 2.45), m_steel)
    # 3 Sets of Hanging Turnout Jackets + Hi-Vis Stripes + Fire Helmets + Boots
    for li, lx in enumerate((gx - 0.70, gx, gx + 0.70)):
        # Turnout jacket
        add_box(f"CoatBody_{li}", (lx, 3.46, 1.38), (0.48, 0.22, 0.92), m_coat_dark, bevel_width=0.02)
        add_box(f"CoatStripeA_{li}", (lx, 3.34, 1.28), (0.50, 0.04, 0.08), m_coat_stripe)
        add_box(f"CoatStripeB_{li}", (lx, 3.34, 1.02), (0.50, 0.04, 0.08), m_coat_stripe)
        # Helmet on upper shelf
        add_cyl(f"RackHelmet_{li}", (lx, 3.44, 2.38), 0.17, 0.22, m_helmet_y, verts=12)
        add_box(f"RackBrim_{li}", (lx, 3.42, 2.28), (0.40, 0.42, 0.04), m_helmet_y)
        # Pair of fire boots on bottom grate
        add_box(f"BootL_{li}", (lx - 0.11, 3.44, 0.48), (0.14, 0.28, 0.36), m_hazard_b)
        add_box(f"BootR_{li}", (lx + 0.11, 3.44, 0.48), (0.14, 0.28, 0.36), m_hazard_b)

    # Iconic Yellow Brass Fireman's Sliding Pole (foreground-right of bay 3, X = +5.2, Y = -0.6)
    add_cyl("SlidingPole", (5.2, -0.5, 2.65), 0.075, 5.3, m_brass, verts=16)
    add_cyl("PoleMatBase", (5.2, -0.5, 0.04), 0.58, 0.08, m_hazard_b, verts=20)
    add_cyl("PoleRingTop", (5.2, -0.5, 4.92), 0.62, 0.16, m_hazard_y, verts=20)

    # Floor drainage grates
    for dg in (-6.1, -1.5, 3.1):
        add_box(f"DrainGrate_{dg}", (dg, -1.6, 0.02), (2.2, 0.32, 0.03), m_steel)

    export_glb(os.path.join(OUT_DIR, "xiaobei_garage_interior.glb"))


# ==============================================================================
# 2. ANIMATED 5+1 FOAM FIRE TRUCK (fire_truck_animated.glb)
#    Includes hinged CabDoorPivot (opens when firefighter climbs in!) & Wheel_0..3!
# ==============================================================================
def build_animated_fire_truck():
    clear_scene()
    m_red = make_mat("TruckRed", (0.56, 0.06, 0.05), roughness=0.36, metallic=0.25)
    m_red_dark = make_mat("TruckRedDark", (0.36, 0.04, 0.04), roughness=0.45, metallic=0.20)
    m_shutter = make_mat("TruckShutter", (0.50, 0.56, 0.62), roughness=0.30, metallic=0.75)
    m_chrome = make_mat("TruckChrome", (0.80, 0.84, 0.88), roughness=0.18, metallic=0.92)
    m_dark = make_mat("TruckChassis", (0.06, 0.08, 0.10), roughness=0.78, metallic=0.30)
    m_tire = make_mat("TruckTire", (0.04, 0.05, 0.06), roughness=0.88, metallic=0.05)
    m_glass = make_mat("TruckGlass", (0.05, 0.12, 0.18), roughness=0.06, metallic=0.28)
    m_stripe = make_mat("TruckStripe", (0.94, 0.80, 0.10), roughness=0.32, emission=(0.95, 0.80, 0.10), emission_strength=0.45)
    m_head = make_mat("TruckHeadlight", (1.0, 0.94, 0.74), roughness=0.08, emission=(1.0, 0.90, 0.65), emission_strength=7.5)
    m_tail = make_mat("TruckTaillight", (0.95, 0.08, 0.05), roughness=0.10, emission=(1.0, 0.10, 0.04), emission_strength=4.8)
    m_siren_r = make_mat("SirenRed", (1.0, 0.08, 0.04), roughness=0.08, emission=(1.0, 0.08, 0.04), emission_strength=9.5)
    m_siren_b = make_mat("SirenBlue", (0.06, 0.55, 1.0), roughness=0.08, emission=(0.06, 0.55, 1.0), emission_strength=9.5)

    # Facing +X (front nose at +2.85, rear at -2.75)
    add_box("Chassis", (0.0, 0.0, 0.58), (5.5, 1.85, 0.34), m_dark)
    add_box("RearBody", (-0.98, 0.0, 1.52), (3.45, 2.02, 1.58), m_red, bevel_width=0.04)
    for i, bx in enumerate([-2.1, -1.0, 0.1]):
        for side in (-1, 1):
            add_box(f"Shutter_{i}_{side}", (bx, side * 1.01, 1.46), (0.88, 0.06, 1.12), m_shutter)
            for s in range(5):
                add_box(f"Slat_{i}_{side}_{s}", (bx, side * 1.045, 1.05 + s * 0.2), (0.84, 0.02, 0.03), m_dark)

    add_box("PumpPanel", (0.92, 0.0, 1.44), (0.38, 1.98, 1.42), m_dark)
    add_cyl("HoseOutlet", (0.92, -1.02, 1.12), 0.11, 0.12, m_chrome, rot=(math.pi / 2, 0, 0))

    # Crew Cab with hollow recessed cabin interior + HINGED ANIMATED DOOR on camera-facing side (-Y in Blender = +Z in Godot!)
    add_box("CabBackHalf", (1.42, 0.0, 1.50), (0.68, 2.04, 1.56), m_red, bevel_width=0.04)
    add_box("CabFloor", (2.22, 0.0, 0.86), (1.02, 2.02, 0.28), m_dark)
    add_box("CabFrontNose", (2.68, 0.0, 1.24), (0.18, 2.02, 0.88), m_red, bevel_width=0.03)
    add_box("CabRoofCap", (1.92, 0.0, 2.30), (1.64, 1.96, 0.14), m_red_dark, bevel_width=0.02)
    add_box("CabFarSide", (2.22, 0.98, 1.50), (0.98, 0.08, 1.52), m_red)
    add_box("Windshield", (2.74, 0.0, 1.84), (0.06, 1.72, 0.66), m_glass)
    add_box("CabWinR_Front", (1.46, -1.02, 1.76), (0.48, 0.05, 0.60), m_glass)

    # Hinged Camera-Side Cab Door Pivot (hinge at front pillar X=+2.64, Y=-1.02)
    door_piv = add_empty("CabDoorPivot", (2.64, -1.02, 1.48))
    add_box("CabDoorLower", (-0.44, 0.0, -0.26), (0.86, 0.08, 0.82), m_red, bevel_width=0.02, parent=door_piv)
    add_box("CabDoorFrameT", (-0.44, 0.0, 0.56), (0.86, 0.08, 0.12), m_red, parent=door_piv)
    add_box("CabDoorFrameB", (-0.82, 0.0, 0.25), (0.10, 0.08, 0.66), m_red, parent=door_piv)
    add_box("CabDoorGlass", (-0.44, 0.0, 0.28), (0.72, 0.04, 0.56), m_glass, parent=door_piv)
    add_box("CabDoorStripe", (-0.44, -0.05, -0.52), (0.86, 0.03, 0.13), m_stripe, parent=door_piv)
    add_box("CabDoorHandle", (-0.74, -0.06, -0.10), (0.14, 0.04, 0.05), m_chrome, parent=door_piv)

    # Reflective stripe along rear & far side
    add_box("Stripe_NearRear", (-0.48, -1.03, 0.96), (4.42, 0.03, 0.13), m_stripe)
    add_box("Stripe_Far", (0.02, 1.03, 0.96), (5.45, 0.03, 0.13), m_stripe)

    # Front bumper, grille, headlights, roof ladder & lightbar
    add_box("FrontBumper", (2.82, 0.0, 0.68), (0.22, 2.10, 0.26), m_chrome, bevel_width=0.03)
    add_box("FrontGrille", (2.77, 0.0, 1.12), (0.08, 1.38, 0.44), m_chrome)
    for sy in (-0.72, 0.72):
        add_box(f"Headlight_{sy}", (2.78, sy, 1.02), (0.08, 0.28, 0.18), m_head)
        add_box(f"Taillight_{sy}", (-2.72, sy, 0.96), (0.08, 0.22, 0.26), m_tail)

    for sy in (-0.42, 0.42):
        add_box(f"LadderRail_{sy}", (-0.85, sy, 2.42), (3.55, 0.07, 0.12), m_chrome)
    for r in range(11):
        add_box(f"LadderRung_{r}", (-2.45 + r * 0.32, 0.0, 2.42), (0.05, 0.84, 0.05), m_chrome)

    add_box("LightbarBase", (2.15, 0.0, 2.42), (0.32, 1.48, 0.12), m_dark)
    add_box("SirenRedPod", (2.15, -0.45, 2.50), (0.28, 0.56, 0.14), m_siren_r)
    add_box("SirenBluePod", (2.15, 0.45, 2.50), (0.28, 0.56, 0.14), m_siren_b)

    # 4 Spinning Wheel Pivots
    wi = 0
    for wx in (-1.62, 1.95):
        for wy in (-0.98, 0.98):
            wp = add_empty(f"WheelPivot_{wi}", (wx, wy, 0.46))
            add_cyl(f"Tire_{wi}", (0.0, 0.0, 0.0), 0.46, 0.34, m_tire, rot=(math.pi / 2, 0, 0), verts=20, parent=wp)
            add_cyl(f"Rim_{wi}", (0.0, 0.03 * (-1 if wy < 0 else 1), 0.0), 0.25, 0.32, m_chrome, rot=(math.pi / 2, 0, 0), verts=16, parent=wp)
            add_box(f"LugBar_{wi}", (0.0, 0.17 * (-1 if wy < 0 else 1), 0.0), (0.40, 0.04, 0.06), m_dark, parent=wp)
            wi += 1

    export_glb(os.path.join(OUT_DIR, "fire_truck_animated.glb"))


# ==============================================================================
# 3. CLOSE-UP BURNING RESIDENTIAL ROOM (interior_attack_room.glb)
#    Directly echoes Yang video 234770f5 in gritty REPLACED 3D depth!
#    Left broken door w/ fire pane | Center recessed dark hallway | Right blown-out blazing window
# ==============================================================================
def build_interior_attack_room():
    clear_scene()
    m_plaster = make_mat("CharredPlaster", (0.22, 0.21, 0.18), roughness=0.92, metallic=0.02)
    m_soot = make_mat("SootCeiling", (0.07, 0.07, 0.08), roughness=0.96, metallic=0.02)
    m_wood_burn = make_mat("CharredWood", (0.14, 0.10, 0.07), roughness=0.88, metallic=0.04)
    m_wood_trim = make_mat("DoorFrameWood", (0.24, 0.18, 0.12), roughness=0.82, metallic=0.05)
    m_floor_ash = make_mat("AshFloor", (0.15, 0.14, 0.13), roughness=0.65, metallic=0.06)
    m_metal_pipe = make_mat("ConduitPipe", (0.26, 0.28, 0.30), roughness=0.50, metallic=0.70)
    m_rubble = make_mat("RubbleChunk", (0.18, 0.16, 0.14), roughness=0.94)

    # Floor & Soot-Blackened Ceiling with Exposed Charred Joists
    add_box("RoomFloor", (0.0, 0.0, -0.10), (11.6, 7.2, 0.20), m_floor_ash)
    add_box("RoomCeiling", (0.0, 0.0, 3.65), (11.6, 7.2, 0.22), m_soot)
    for jx in (-4.4, -2.6, -0.8, 1.0, 2.8, 4.6):
        add_box(f"CeilingJoist_{jx}", (jx, 0.2, 3.42), (0.22, 6.8, 0.24), m_wood_burn)

    # Back Wall (Y=+2.8 in Blender => Z=-2.8 in Godot) split to create Center Dark Hallway Doorway!
    add_box("BackWallLeft", (-3.2, 2.85, 1.8), (5.2, 0.30, 3.6), m_plaster)
    add_box("BackWallRight", (3.6, 2.85, 1.8), (4.4, 0.30, 3.6), m_plaster)
    add_box("BackWallHeader", (0.4, 2.85, 3.05), (2.2, 0.30, 1.1), m_plaster)
    # Recessed dark hallway behind center doorway (deep 3D perspective!)
    add_box("HallwayBack", (0.4, 5.2, 1.8), (2.8, 0.25, 3.6), m_soot)
    add_box("HallwaySideL", (-0.75, 4.0, 1.8), (0.20, 2.5, 3.6), m_plaster)
    add_box("HallwaySideR", (1.55, 4.0, 1.8), (0.20, 2.5, 3.6), m_plaster)
    # Center doorway warped trim
    add_box("CenterTrimL", (-0.62, 2.68, 1.32), (0.14, 0.24, 2.64), m_wood_trim)
    add_box("CenterTrimR", (1.42, 2.68, 1.32), (0.14, 0.24, 2.64), m_wood_trim)
    add_box("CenterTrimT", (0.40, 2.68, 2.58), (2.22, 0.24, 0.16), m_wood_trim)

    # Left Interior Door with Shattered Upper Window Pane (fire glows behind it, just like video 234770f5!)
    add_box("LeftDoorFrameL", (-4.15, 2.64, 1.28), (0.14, 0.22, 2.56), m_wood_trim)
    add_box("LeftDoorFrameR", (-2.45, 2.64, 1.28), (0.14, 0.22, 2.56), m_wood_trim)
    add_box("LeftDoorFrameT", (-3.30, 2.64, 2.52), (1.84, 0.22, 0.14), m_wood_trim)
    add_box("LeftDoorLower", (-3.30, 2.70, 0.65), (1.56, 0.12, 1.30), m_wood_burn, bevel_width=0.02)
    add_box("LeftDoorSideL", (-3.92, 2.70, 1.88), (0.30, 0.12, 1.18), m_wood_burn)
    add_box("LeftDoorSideR", (-2.68, 2.70, 1.88), (0.30, 0.12, 1.18), m_wood_burn)
    add_box("LeftDoorTop", (-3.30, 2.70, 2.38), (1.56, 0.12, 0.20), m_wood_burn)
    add_box("LeftDoorKnob", (-2.64, 2.58, 1.05), (0.08, 0.12, 0.08), m_metal_pipe)

    # Right Wall (X = +4.4) with BLOWN-OUT CHARRED WINDOW OPENING (water stream slams right into this blaze!)
    add_box("RightWallLower", (4.45, 0.4, 0.55), (0.38, 6.2, 1.10), m_plaster)
    add_box("RightWallUpper", (4.45, 0.4, 3.15), (0.38, 6.2, 1.00), m_soot)
    add_box("RightWallBack", (4.45, 2.35, 1.85), (0.38, 1.8, 1.65), m_plaster)
    add_box("RightWallFront", (4.45, -1.65, 1.85), (0.38, 1.8, 1.65), m_plaster)
    # Jagged charred window sill & broken vertical studs
    add_box("WinSill", (4.42, 0.35, 1.12), (0.48, 2.35, 0.12), m_wood_burn)
    add_box("WinHeader", (4.42, 0.35, 2.66), (0.48, 2.35, 0.14), m_wood_burn)
    add_box("BrokenStud1", (4.35, 1.15, 1.52), (0.10, 0.12, 0.72), m_wood_burn, rot=(0.18, 0.12, 0.0))
    add_box("BrokenStud2", (4.35, -0.45, 2.32), (0.10, 0.12, 0.65), m_wood_burn, rot=(-0.22, -0.08, 0.0))

    # Overturned Foreground Wooden Table (bottom-left silhouette framing, echoing 234770f5!)
    add_box("OverturnedTableTop", (-4.2, -1.75, 0.55), (1.45, 0.12, 1.15), m_wood_trim, rot=(0.15, 0.45, 0.42), bevel_width=0.02)
    add_box("OverturnedLeg1", (-4.6, -1.55, 0.35), (0.09, 0.68, 0.09), m_wood_burn, rot=(0.2, 0.45, 0.4))
    add_box("OverturnedLeg2", (-3.8, -1.42, 0.28), (0.09, 0.68, 0.09), m_wood_burn, rot=(-0.1, 0.45, 0.4))

    # Fallen Planks, Charred Debris Pile under Right Window & Exposed Pipe Conduits
    add_box("DebrisPlank1", (2.65, 0.65, 0.26), (1.65, 0.32, 0.08), m_wood_burn, rot=(0.12, -0.35, 0.25))
    add_box("DebrisPlank2", (3.25, -0.25, 0.42), (1.35, 0.28, 0.09), m_wood_trim, rot=(-0.22, 0.55, -0.38))
    add_box("DebrisBlock1", (2.85, 0.25, 0.22), (0.72, 0.55, 0.42), m_rubble, rot=(0.08, 0.12, 0.4))
    add_box("DebrisBlock2", (3.65, 0.85, 0.32), (0.68, 0.62, 0.58), m_rubble, rot=(-0.1, -0.15, 0.8))
    add_box("DebrisBlock3", (-1.15, 1.85, 0.14), (0.55, 0.42, 0.22), m_rubble, rot=(0.0, 0.0, 0.6))

    # Wall piping & broken electrical box
    add_cyl("PipeVertical", (-1.65, 2.65, 1.8), 0.04, 3.5, m_metal_pipe)
    add_cyl("PipeHoriz", (0.2, 2.65, 3.12), 0.035, 7.2, m_metal_pipe, rot=(0.0, math.pi / 2, 0.0))
    add_box("FuseBox", (-1.42, 2.66, 1.68), (0.36, 0.14, 0.48), m_metal_pipe, bevel_width=0.01)

    export_glb(os.path.join(OUT_DIR, "interior_attack_room.glb"))


# ==============================================================================
# 4. ROADSIDE URBAN-RURAL BRUSHFIRE SCENE (roadside_brush_scene.glb)
#    Replaces flat beige squares with 3D dry winter grass tufts, bushes,
#    W-beam steel guardrail, concrete utility poles + power lines, & East wooden shed!
# ==============================================================================
def build_roadside_brush_scene():
    clear_scene()
    rng = random.Random(202611)
    m_soil = make_mat("DryEarth", (0.14, 0.13, 0.09), roughness=0.95)
    m_grass_a = make_mat("DryGrassA", (0.32, 0.27, 0.12), roughness=0.92)
    m_grass_b = make_mat("DryGrassB", (0.24, 0.22, 0.10), roughness=0.94)
    m_bush = make_mat("ScrubBush", (0.17, 0.18, 0.10), roughness=0.95)
    m_galv = make_mat("GuardrailSteel", (0.42, 0.46, 0.50), roughness=0.40, metallic=0.78)
    m_pole_c = make_mat("UtilityConcrete", (0.34, 0.35, 0.36), roughness=0.86, metallic=0.05)
    m_wire = make_mat("PowerWire", (0.06, 0.07, 0.09), roughness=0.6, metallic=0.5)
    m_timber = make_mat("ShedTimber", (0.34, 0.22, 0.13), roughness=0.88)
    m_ply = make_mat("ShedPlywood", (0.44, 0.32, 0.20), roughness=0.90)
    m_corrug = make_mat("ShedMetalRoof", (0.18, 0.29, 0.42), roughness=0.45, metallic=0.65)
    m_lamp = make_mat("ShedWorkLamp", (1.0, 0.80, 0.36), roughness=0.1, emission=(1.0, 0.78, 0.34), emission_strength=6.5)

    # Sloped earthen embankment behind wet asphalt shoulder (X = -6.5 .. +15.0, Y = -3.8 .. +4.8)
    add_box("EmbankmentBase", (4.0, 0.8, 0.08), (22.5, 9.2, 0.24), m_soil)
    add_box("BackBerm", (4.0, 4.6, 0.55), (24.0, 2.6, 1.15), m_soil, rot=(0.24, 0.0, 0.0))

    # W-Beam Steel Highway Guardrail running along the road shoulder (foreground edge Y = -3.4 => Godot Z = +3.4)
    add_box("GuardrailBeam", (2.2, -3.55, 0.68), (20.8, 0.12, 0.28), m_galv, bevel_width=0.02)
    for gx in range(-7, 13, 2):
        add_box(f"RailPost_{gx}", (float(gx), -3.48, 0.42), (0.12, 0.12, 0.84), m_galv)

    # 85 Clumps of 3D Winter Dry Grass Blades & Scrub Bushes across the embankment!
    for i in range(85):
        tx = rng.uniform(-5.8, 10.6)
        ty = rng.uniform(-2.8, 3.6)
        bh = rng.uniform(0.32, 0.95)
        mat_g = m_grass_a if i % 2 == 0 else m_grass_b
        # 3 criss-crossing tilted grass blades per clump
        for k in range(3):
            ang_z = rng.uniform(0.0, math.pi)
            tilt = rng.uniform(0.10, 0.32)
            add_box(f"Grass_{i}_{k}", (tx + rng.uniform(-0.18, 0.18), ty + rng.uniform(-0.18, 0.18), bh * 0.48),
                    (0.07, 0.26, bh), mat_g, rot=(tilt, 0.0, ang_z))
    for bi in range(18):
        bx = rng.uniform(-4.8, 9.8)
        by = rng.uniform(1.8, 4.4)
        add_box(f"Bush_{bi}", (bx, by, 0.55), (rng.uniform(0.7, 1.4), rng.uniform(0.6, 1.1), rng.uniform(0.6, 1.1)),
                m_bush, rot=(0.0, 0.0, rng.uniform(0.0, 3.14)), bevel_width=0.14)

    # 3 Weathered Concrete Utility Poles + Steel Crossarms + Catenary Wires!
    pole_xs = (-6.2, 3.4, 12.8)
    for pi, px in enumerate(pole_xs):
        add_cyl(f"UtilityPole_{pi}", (px, 4.4, 4.2), 0.14, 8.4, m_pole_c, verts=12)
        add_box(f"CrossArm_{pi}", (px, 4.4, 7.6), (2.2, 0.12, 0.12), m_galv)
        add_box(f"CrossArmLow_{pi}", (px, 4.4, 6.7), (1.7, 0.10, 0.10), m_galv)
    # Power lines connecting poles
    for seg in range(2):
        x0, x1 = pole_xs[seg], pole_xs[seg + 1]
        for wire_z in (7.62, 6.72):
            for step in range(8):
                t0 = step / 8.0
                t1 = (step + 1) / 8.0
                xm = (x0 + (x1 - x0) * (t0 + t1) * 0.5)
                sag0 = math.sin(t0 * math.pi) * 0.48
                sag1 = math.sin(t1 * math.pi) * 0.48
                zm = wire_z - (sag0 + sag1) * 0.5
                dx = (x1 - x0) / 8.0
                dz = -(sag1 - sag0)
                length = math.hypot(dx, dz)
                angle_y = -math.atan2(dz, dx)
                add_box(f"Wire_{seg}_{wire_z}_{step}", (xm, 4.4, zm), (length + 0.04, 0.03, 0.03), m_wire, rot=(0.0, angle_y, 0.0))

    # Detailed East Temporary Construction Shed (X = +13.2) — Target to Protect!
    sx = 13.0
    add_box("ShedWallBody", (sx, 0.2, 1.38), (3.4, 4.8, 2.65), m_ply, bevel_width=0.02)
    # Exterior vertical timber studs & doorway
    for sy in (-2.2, -0.8, 0.8, 2.2):
        add_box(f"ShedStud_{sy}", (sx - 1.72, 0.2 + sy, 1.38), (0.14, 0.14, 2.68), m_timber)
    add_box("ShedDoor", (sx - 1.72, 0.2, 1.05), (0.10, 0.96, 2.05), m_timber)
    # Sloped Corrugated Steel Roof with individual ribs
    add_box("ShedRoofBase", (sx, 0.2, 2.86), (4.0, 5.4, 0.14), m_corrug, rot=(0.0, 0.10, 0.0))
    for ri in range(11):
        add_box(f"RoofRib_{ri}", (sx, -2.2 + ri * 0.48, 2.95), (3.95, 0.08, 0.07), m_corrug, rot=(0.0, 0.10, 0.0))
    # Stacked wooden lumber pile beside shed (makes clear WHY fire reaching it is fatal!)
    for li in range(5):
        add_box(f"Lumber_{li}", (sx - 2.35, -1.2 + li * 0.28, 0.28), (1.1, 0.22, 0.44), m_timber)
    # Glowing exterior work lamp above shed door
    add_box("ShedLamp", (sx - 1.84, 0.2, 2.32), (0.18, 0.26, 0.18), m_lamp)

    export_glb(os.path.join(OUT_DIR, "roadside_brush_scene.glb"))


def main():
    build_xiaobei_garage()
    build_animated_fire_truck()
    build_interior_attack_room()
    build_roadside_brush_scene()


if __name__ == "__main__":
    main()
