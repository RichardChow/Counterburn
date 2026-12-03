"""
Blender 5.3 Continuous Seamless 2.5D Action-Command Fireground Builder (replaced_fireground.glb)
Designed from scratch around 《REPLACED》's 4-layer parallax depth + backlit god-ray window mullions +
foreground dark Bokeh silhouettes + tactile door-breach/nozzle/rescue combat arenas!

Zones (left-to-right along X = -15 .. +21):
  Zone 0 (-15.0 .. -5.5): Rain-slicked street, streetlight, parked foreground sedan silhouette, barricades
  Zone 1 ( -5.5 .. +2.8): Overgrown roadside embankment w/ W-beam guardrail, utility poles & wires
  Zone 2 ( +2.8 .. +5.6): East Alley #14 House brick entry porch + separately hinged EntryDoorPivot (Breach/Backdraft!)
  Zone 3 ( +5.6 .. +14.2): Blazing Living Room w/ rear window mullion bars (for orange volumetric god-rays!), sofa, joists
  Zone 4 (+14.2 .. +20.8): Smoke-choked Master Bedroom w/ rear window mullions (for cool cyan moonlight god-rays!), bed, wardrobe
"""
import math
import os
import bpy

OUT_DIR = "/Users/richardchow/workspace/Counterburn/apps/godot/assets/models"
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, col, rough=0.80, metal=0.08, emit=None, emit_e=0.0):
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


def add_box(name, loc, dim, mat, rot=(0.0, 0.0, 0.0), bevel_w=0.0, parent=None, uv_scale=2.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = dim
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel_w > 0.0:
        mod = obj.modifiers.new(name="Bevel", type="BEVEL")
        mod.width = bevel_w
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.data.materials.append(mat)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.cube_project(cube_size=uv_scale)
    bpy.ops.object.mode_set(mode="OBJECT")
    if parent is not None:
        obj.parent = parent
    return obj


def add_cyl(name, loc, r, d, mat, rot=(0.0, 0.0, 0.0), verts=14, parent=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=d, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    if parent is not None:
        obj.parent = parent
    return obj


def add_empty(name, loc):
    emp = bpy.data.objects.new(name, None)
    emp.location = loc
    bpy.context.collection.objects.link(emp)
    return emp


def build_stage():
    clear_scene()
    # Named materials so Godot immediately swaps in our gritty v2 pixel PBR textures!
    m_brick = make_mat("MAT_BrickWall", (0.28, 0.18, 0.15), rough=0.88)
    m_char_wall = make_mat("MAT_CharredWall", (0.20, 0.19, 0.17), rough=0.90)
    m_char_wood = make_mat("MAT_CharredWood", (0.16, 0.11, 0.08), rough=0.86)
    m_shutter = make_mat("MAT_GalvSteel", (0.36, 0.40, 0.45), rough=0.42, metal=0.72)
    m_dark_sil = make_mat("MAT_FgSilhouette", (0.025, 0.03, 0.04), rough=0.92, metal=0.15)
    m_soil = make_mat("MAT_Embankment", (0.12, 0.11, 0.08), rough=0.95)
    m_concrete = make_mat("MAT_Concrete", (0.22, 0.24, 0.27), rough=0.84)
    m_neon_sign = make_mat("MAT_AlleySign", (1.0, 0.42, 0.10), rough=0.2, emit=(1.0, 0.38, 0.08), emit_e=4.2)
    m_tail_red = make_mat("MAT_CarTailRed", (1.0, 0.08, 0.06), rough=0.15, emit=(1.0, 0.08, 0.05), emit_e=5.0)
    m_fabric = make_mat("MAT_SofaFabric", (0.30, 0.16, 0.12), rough=0.92)

    # ==========================================================================
    # ZONE 0 & 1: STREET CURB, GUARDRAIL, UTILITY POLES & POWER WIRES (-15 .. +3)
    # (Remember: Blender Y = -Z in Godot! So Y < 0 is FOREGROUND closer to camera, Y > 0 is BACKGROUND!)
    # ==========================================================================
    add_box("SidewalkCurb", (3.5, 0.4, 0.09), (38.0, 5.6, 0.18), m_concrete, uv_scale=3.0)
    add_box("BrushBerm", (-1.4, 1.6, 0.24), (8.6, 3.8, 0.36), m_soil, uv_scale=2.5)

    # W-Beam Roadside Guardrail (X = -5.6 .. +2.4, Y = -1.85 => foreground shoulder!)
    add_box("GuardrailBeam", (-1.6, -1.85, 0.66), (8.2, 0.10, 0.26), m_shutter, bevel_w=0.02)
    for gx in (-5.4, -3.5, -1.6, 0.3, 2.2):
        add_box(f"GuardPost_{gx}", (gx, -1.80, 0.38), (0.12, 0.12, 0.76), m_shutter)

    # Utility Poles & Sagging Overhead Alley Power Cables (signature REPLACED 00:06/00:08 detail!)
    pole_xs = (-10.8, -1.8, 4.8)
    for pi, px in enumerate(pole_xs):
        add_cyl(f"AlleyPole_{pi}", (px, 2.8, 3.8), 0.14, 7.6, m_concrete)
        add_box(f"PoleArm_{pi}", (px, 2.8, 6.9), (1.8, 0.12, 0.12), m_shutter)
    for seg in range(2):
        x0, x1 = pole_xs[seg], pole_xs[seg + 1]
        for wz in (6.92, 6.25):
            for st in range(8):
                t0, t1 = st / 8.0, (st + 1) / 8.0
                xm = x0 + (x1 - x0) * (t0 + t1) * 0.5
                s0, s1 = math.sin(t0 * math.pi) * 0.42, math.sin(t1 * math.pi) * 0.42
                zm = wz - (s0 + s1) * 0.5
                dx, dz = (x1 - x0) / 8.0, -(s1 - s0)
                add_box(f"Cable_{seg}_{wz}_{st}", (xm, 2.8, zm), (math.hypot(dx, dz) + 0.03, 0.028, 0.028),
                        m_dark_sil, rot=(0.0, -math.atan2(dz, dx), 0.0))

    # ==========================================================================
    # ZONE 2, 3, 4: EAST ALLEY #14 RESIDENTIAL HOUSE CUTAWAY (X = +3.2 .. +20.8)
    # ==========================================================================
    # Raised house floor foundation
    add_box("HouseFoundation", (12.0, 0.5, 0.18), (17.8, 5.2, 0.36), m_concrete, uv_scale=2.5)
    # Roof structure, parapet & charred ceiling joists!
    add_box("HouseRoofSlab", (12.0, 0.5, 4.08), (18.2, 5.5, 0.32), m_concrete, uv_scale=3.0)
    add_box("RoofParapet", (12.0, -2.1, 4.42), (18.4, 0.28, 0.42), m_brick, uv_scale=2.0)
    for jx in range(4, 21, 2):
        add_box(f"Joist_{jx}", (float(jx), 0.5, 3.84), (0.18, 4.9, 0.22), m_char_wood)

    # Exterior Left Facade Wall (X = +3.2) with Heavy Locked Entry Doorway + Corrugated Rain Awning!
    add_box("EntryWallTop", (3.25, 0.5, 3.25), (0.36, 5.0, 1.45), m_brick)
    add_box("EntryWallBack", (3.25, 2.05, 1.45), (0.36, 1.9, 2.25), m_brick)
    add_box("EntryWallFront", (3.25, -1.25, 1.45), (0.36, 1.5, 2.25), m_brick)
    add_box("RainAwning", (2.65, 0.3, 2.74), (1.25, 2.35, 0.10), m_shutter, rot=(0.0, -0.18, 0.0))
    # Glowing retro-orange house number sign "14" plaque beside entry door!
    add_box("HousePlaque14", (3.04, -0.75, 2.08), (0.06, 0.42, 0.28), m_neon_sign)

    # ANIMATED BREACHABLE ENTRY DOOR PIVOT (EntryDoorPivot at X=+3.25, Y=+0.95)
    entry_piv = add_empty("EntryDoorPivot", (3.25, 0.95, 1.42))
    add_box("EntryDoorSlab", (0.0, -0.58, 0.0), (0.14, 1.16, 2.18), m_char_wood, bevel_w=0.02, parent=entry_piv)
    add_box("EntryDoorBar", (-0.09, -0.58, 0.15), (0.04, 1.05, 0.12), m_shutter, parent=entry_piv)

    # Entry Hallway -> Living Room Partition Wall (X = +5.8, open arch doorway so player sees fire ahead!)
    add_box("HallDivTop", (5.8, 0.5, 3.22), (0.28, 5.0, 1.45), m_char_wall)
    add_box("HallDivBack", (5.8, 2.15, 1.42), (0.28, 1.7, 2.20), m_char_wall)

    # Living Room Back Wall (X = +5.8 .. +14.2, Y = +2.9) WITH LARGE MULLIONED REAR WINDOW FOR VOLUMETRIC GOD-RAYS!
    add_box("LivBackLeft", (7.1, 2.95, 2.15), (2.6, 0.32, 3.65), m_char_wall)
    add_box("LivBackRight", (12.9, 2.95, 2.15), (2.6, 0.32, 3.65), m_char_wall)
    add_box("LivBackLow", (10.0, 2.95, 0.78), (3.4, 0.32, 0.95), m_char_wall)
    add_box("LivBackHigh", (10.0, 2.95, 3.55), (3.4, 0.32, 0.85), m_char_wall)
    # Window Mullion Bars (cast dramatic striped volumetric god-ray shadows across the smoke!! REPLACED 00:15/00:26!)
    for mx in (9.1, 10.0, 10.9):
        add_box(f"LivMullionV_{mx}", (mx, 2.95, 2.20), (0.09, 0.14, 1.95), m_char_wood)
    add_box("LivMullionH", (10.0, 2.95, 2.22), (3.3, 0.14, 0.09), m_char_wood)

    # Living Room Props: Burning Sofa, Space Heater (fire origin!), Overturned Table & Fallen Beams
    add_box("SofaBase", (10.2, 1.65, 0.62), (2.45, 0.92, 0.52), m_fabric, bevel_w=0.04)
    add_box("SofaBack", (10.2, 2.02, 1.08), (2.45, 0.26, 0.65), m_fabric, bevel_w=0.04)
    add_box("SofaArmL", (9.05, 1.65, 0.82), (0.26, 0.92, 0.55), m_fabric)
    add_box("SofaArmR", (11.35, 1.65, 0.82), (0.26, 0.92, 0.55), m_fabric)
    add_box("OverturnedTable", (8.1, -0.35, 0.65), (1.25, 0.12, 0.88), m_char_wood, rot=(0.2, 0.42, 0.35))
    add_box("SpaceHeaterOrigin", (11.85, 1.45, 0.58), (0.36, 0.24, 0.44), m_neon_sign)

    # Living Room -> Master Bedroom Partition Wall (X = +14.2) + Interior Doorway
    add_box("BedDivTop", (14.2, 0.5, 3.22), (0.28, 5.0, 1.45), m_char_wall)
    add_box("BedDivBack", (14.2, 2.15, 1.42), (0.28, 1.7, 2.20), m_char_wall)
    bed_piv = add_empty("BedroomDoorPivot", (14.2, 0.95, 1.42))
    add_box("BedroomDoorSlab", (0.0, -0.55, 0.0), (0.11, 1.10, 2.15), m_char_wood, parent=bed_piv)

    # Master Bedroom (X = +14.2 .. +20.8) w/ Rear Mullioned Window (for Cool Cyan Moonlight God-Rays!)
    add_box("BedBackLeft", (15.4, 2.95, 2.15), (2.4, 0.32, 3.65), m_char_wall)
    add_box("BedBackRight", (19.6, 2.95, 2.15), (2.4, 0.32, 3.65), m_char_wall)
    add_box("BedBackLow", (17.5, 2.95, 0.78), (2.0, 0.32, 0.95), m_char_wall)
    add_box("BedBackHigh", (17.5, 2.95, 3.55), (2.0, 0.32, 0.85), m_char_wall)
    for bmx in (17.0, 18.0):
        add_box(f"BedMullionV_{bmx}", (bmx, 2.95, 2.20), (0.08, 0.12, 1.95), m_char_wood)
    add_box("RightEndWall", (20.75, 0.5, 2.15), (0.36, 5.2, 3.75), m_brick)
    # Bed & Wardrobe inside Master Bedroom
    add_box("MasterBed", (17.8, 1.65, 0.62), (2.2, 1.35, 0.48), m_fabric, bevel_w=0.03)
    add_box("MasterHeadboard", (18.85, 1.65, 1.05), (0.16, 1.35, 0.85), m_char_wood)
    add_box("Wardrobe", (15.3, 1.95, 1.42), (1.15, 0.68, 2.12), m_char_wood, bevel_w=0.02)

    # ==========================================================================
    # LAYER 3: DARK FOREGROUND BOKEH SILHOUETTES (Y = -3.4 .. -4.2 => Godot Z = +3.4 .. +4.2!)
    # Directly recreates REPLACED 00:08 / 00:10 / 00:25 foreground framing depth!
    # ==========================================================================
    # Foreground parked car silhouette on far left street + glowing red taillights!
    add_box("FgCarBody", (-12.4, -3.85, 0.58), (3.8, 1.55, 0.68), m_dark_sil, bevel_w=0.08)
    add_box("FgCarCabin", (-12.5, -3.85, 1.12), (2.0, 1.38, 0.54), m_dark_sil, bevel_w=0.08)
    add_box("FgCarTail", (-10.48, -3.45, 0.68), (0.08, 0.28, 0.14), m_tail_red)
    # Foreground steel utility post & fire-line stanchion
    add_cyl("FgStreetPost", (-3.8, -3.65, 2.2), 0.13, 4.4, m_dark_sil)
    add_box("FgSignBox", (-3.65, -3.65, 3.1), (0.45, 0.12, 0.58), m_dark_sil)
    # Foreground cutaway structural pillar silhouettes framing the doorway & rooms
    add_box("FgCutawayBeam1", (3.25, -2.15, 2.15), (0.34, 0.28, 4.0), m_dark_sil)
    add_box("FgCutawayBeam2", (14.2, -2.15, 2.15), (0.28, 0.26, 4.0), m_dark_sil)

    # Distant City Skyline Silhouettes (Y = +13.0 => Godot Z = -13.0)
    for si in range(10):
        sx = -18.0 + si * 4.8
        sh = 7.5 + ((si * 5 + 3) % 9) * 1.4
        add_box(f"BgTower_{si}", (sx, 13.5, sh * 0.5), (3.8, 2.4, sh), m_dark_sil)

    out_p = os.path.join(OUT_DIR, "replaced_fireground.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_p,
        export_format="GLB",
        export_materials="EXPORT",
        export_normals=True,
        export_texcoords=True,
        export_yup=True,
    )
    print(f"[v2 Blender] Exported seamless REPLACED fireground: {out_p}")


if __name__ == "__main__":
    build_stage()
