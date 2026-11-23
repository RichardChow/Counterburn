"""
Blender 5.3 Headless 3D Asset Builder for Counterburn (逆火而行) — Godot 4 REPLACED-Style 2.5D Pipeline.
Builds genuine beveled, multi-part 3D architectural, fire-truck, furniture, and street-context GLB models
that receive crisp nearest-filtered pixel-art PBR textures, real 3D shadows, volumetric fog & Bokeh DoF in Godot 4!

Run via:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python apps/godot/tools/build_level03_assets.py
"""
import math
import os
import bpy

OUT_DIR = "/Users/richardchow/workspace/Counterburn/apps/godot/assets/models"
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, base_color, roughness=0.75, metallic=0.05, emission=None, emission_strength=0.0):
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


def add_box(name, loc, dim, mat, rot=(0.0, 0.0, 0.0), bevel_width=0.0):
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
    # Generate clean Box-projected UVs so Godot pixel-art PBR textures tile cleanly without stretching!
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.cube_project(cube_size=2.0)
    bpy.ops.object.mode_set(mode="OBJECT")
    return obj


def add_cyl(name, loc, radius, depth, mat, rot=(0.0, 0.0, 0.0), verts=16):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)
    return obj


def export_glb(filepath):
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        export_materials="EXPORT",
        export_normals=True,
        export_texcoords=True,
        export_yup=True,
    )
    print(f"[Counterburn Blender] Exported: {filepath}")


# ==============================================================================
# 1. HERO 3D FIRE ENGINE (fire_truck.glb) — Detailed 1990s/2000s Chinese Pumper Truck
#    Facing +X (toward burning house), grounded at Y=0 in Godot (Z=0 in Blender)
# ==============================================================================
def build_fire_truck():
    clear_scene()
    m_red = make_mat("TruckRed", (0.52, 0.06, 0.05), roughness=0.38, metallic=0.25)
    m_red_dark = make_mat("TruckRedDark", (0.34, 0.04, 0.04), roughness=0.45, metallic=0.2)
    m_shutter = make_mat("TruckShutter", (0.48, 0.54, 0.60), roughness=0.32, metallic=0.72)
    m_chrome = make_mat("TruckChrome", (0.78, 0.82, 0.86), roughness=0.18, metallic=0.92)
    m_dark = make_mat("TruckChassis", (0.07, 0.09, 0.11), roughness=0.78, metallic=0.3)
    m_tire = make_mat("TruckTire", (0.04, 0.05, 0.06), roughness=0.88, metallic=0.05)
    m_glass = make_mat("TruckGlass", (0.04, 0.09, 0.14), roughness=0.08, metallic=0.25)
    m_stripe = make_mat("TruckStripe", (0.92, 0.78, 0.08), roughness=0.35, metallic=0.1, emission=(0.95, 0.8, 0.1), emission_strength=0.35)
    m_head = make_mat("TruckHeadlight", (1.0, 0.92, 0.72), roughness=0.1, emission=(1.0, 0.88, 0.62), emission_strength=6.0)
    m_tail = make_mat("TruckTaillight", (0.95, 0.08, 0.05), roughness=0.1, emission=(1.0, 0.1, 0.04), emission_strength=4.5)
    m_siren_r = make_mat("SirenRed", (1.0, 0.08, 0.04), roughness=0.1, emission=(1.0, 0.08, 0.04), emission_strength=8.0)
    m_siren_b = make_mat("SirenBlue", (0.06, 0.55, 1.0), roughness=0.1, emission=(0.06, 0.55, 1.0), emission_strength=8.0)

    # Chassis & Underbody
    add_box("Chassis", (0.0, 0.0, 0.58), (5.5, 1.85, 0.34), m_dark)
    # Rear Equipment Body (left side, X = -2.7 to +0.75)
    add_box("RearBody", (-0.98, 0.0, 1.52), (3.45, 2.02, 1.58), m_red, bevel_width=0.04)
    # Recessed Roller Shutter Compartments (3 bays on front & back Y faces)
    for i, bx in enumerate([-2.1, -1.0, 0.1]):
        for side in (-1, 1):
            add_box(f"Shutter_{i}_{side}", (bx, side * 1.01, 1.46), (0.88, 0.06, 1.12), m_shutter)
            # Horizontal shutter slats
            for s in range(5):
                add_box(f"Slat_{i}_{side}_{s}", (bx, side * 1.045, 1.05 + s * 0.2), (0.84, 0.02, 0.03), m_dark)

    # Pump Control Panel between rear body and cab
    add_box("PumpPanel", (0.92, 0.0, 1.44), (0.38, 1.98, 1.42), m_dark)
    add_cyl("HoseOutlet", (0.92, -1.02, 1.12), 0.11, 0.12, m_chrome, rot=(math.pi / 2, 0, 0))

    # Forward Crew Cab (X = +1.15 to +2.75)
    add_box("CrewCab", (1.92, 0.0, 1.50), (1.65, 2.04, 1.56), m_red, bevel_width=0.05)
    add_box("CabRoofCap", (1.90, 0.0, 2.31), (1.56, 1.92, 0.10), m_red_dark, bevel_width=0.02)
    # Recessed Windshield & Side Windows
    add_box("Windshield", (2.74, 0.0, 1.72), (0.06, 1.72, 0.66), m_glass)
    for side in (-1, 1):
        add_box(f"CabWinF_{side}", (2.22, side * 1.02, 1.74), (0.72, 0.05, 0.62), m_glass)
        add_box(f"CabWinR_{side}", (1.46, side * 1.02, 1.74), (0.54, 0.05, 0.62), m_glass)

    # High-Vis Reflective Yellow Stripe running full length
    for side in (-1, 1):
        add_box(f"Stripe_{side}", (0.02, side * 1.03, 0.96), (5.45, 0.03, 0.13), m_stripe)

    # Chrome Front Bumper, Grille & Glowing Headlights
    add_box("FrontBumper", (2.82, 0.0, 0.68), (0.22, 2.10, 0.26), m_chrome, bevel_width=0.03)
    add_box("FrontGrille", (2.75, 0.0, 1.12), (0.08, 1.38, 0.44), m_chrome)
    for sy in (-0.72, 0.72):
        add_box(f"Headlight_{sy}", (2.77, sy, 1.02), (0.08, 0.28, 0.18), m_head)
        add_box(f"Taillight_{sy}", (-2.72, sy, 0.96), (0.08, 0.22, 0.26), m_tail)

    # Roof Extension Ladder Rack + Individual Rungs!
    for sy in (-0.42, 0.42):
        add_box(f"LadderRail_{sy}", (-0.85, sy, 2.42), (3.55, 0.07, 0.12), m_chrome)
    for r in range(11):
        add_box(f"LadderRung_{r}", (-2.45 + r * 0.32, 0.0, 2.42), (0.05, 0.84, 0.05), m_chrome)

    # Roof Emergency Red/Blue Lightbar on Cab
    add_box("LightbarBase", (2.15, 0.0, 2.42), (0.32, 1.48, 0.12), m_dark)
    add_box("SirenRedPod", (2.15, -0.45, 2.50), (0.28, 0.56, 0.14), m_siren_r)
    add_box("SirenBluePod", (2.15, 0.45, 2.50), (0.28, 0.56, 0.14), m_siren_b)
    add_box("RearBeacon", (-2.45, 0.0, 2.44), (0.24, 0.32, 0.18), m_siren_r)

    # 4 Heavy 3D Wheels + Steel Rims + Wheel Arch Fenders
    for wx in (-1.62, 1.95):
        for wy in (-0.98, 0.98):
            add_cyl(f"Tire_{wx}_{wy}", (wx, wy, 0.46), 0.46, 0.34, m_tire, rot=(math.pi / 2, 0, 0), verts=20)
            add_cyl(f"Rim_{wx}_{wy}", (wx, wy * 1.03, 0.46), 0.25, 0.32, m_chrome, rot=(math.pi / 2, 0, 0), verts=16)

    export_glb(os.path.join(OUT_DIR, "fire_truck.glb"))


# ==============================================================================
# 2. FOREGROUND & STREET CONTEXT PROPS (street_props.glb)
#    Out-of-focus foreground parked sedans, barricades, traffic cones, streetlamps, power poles!
# ==============================================================================
def build_street_props():
    clear_scene()
    m_car1 = make_mat("CarDarkBlue", (0.06, 0.10, 0.15), roughness=0.25, metallic=0.65)
    m_car2 = make_mat("CarDarkRed", (0.18, 0.06, 0.07), roughness=0.28, metallic=0.58)
    m_glass = make_mat("CarGlass", (0.02, 0.05, 0.08), roughness=0.06, metallic=0.2)
    m_tire = make_mat("PropTire", (0.03, 0.04, 0.05), roughness=0.9)
    m_tail = make_mat("CarTail", (1.0, 0.08, 0.04), roughness=0.1, emission=(1.0, 0.06, 0.04), emission_strength=5.0)
    m_pole = make_mat("PoleSteel", (0.09, 0.12, 0.16), roughness=0.6, metallic=0.65)
    m_lamp = make_mat("LampBulb", (1.0, 0.78, 0.36), roughness=0.1, emission=(1.0, 0.72, 0.28), emission_strength=9.0)
    m_cone = make_mat("ConeOrange", (0.95, 0.28, 0.04), roughness=0.45)
    m_cone_ref = make_mat("ConeRefl", (0.98, 0.96, 0.78), roughness=0.2, emission=(0.95, 0.92, 0.6), emission_strength=1.2)

    def make_sedan(prefix, cx, cy, mat_body, yaw=0.0):
        # Classic boxy 1980s/90s REPLACED-style sedan silhouette!
        add_box(f"{prefix}_Lower", (cx, cy, 0.56), (3.65, 1.58, 0.62), mat_body, rot=(0, 0, yaw), bevel_width=0.05)
        add_box(f"{prefix}_Cabin", (cx - 0.18, cy, 1.06), (1.88, 1.44, 0.52), mat_body, rot=(0, 0, yaw), bevel_width=0.05)
        add_box(f"{prefix}_Glass", (cx - 0.18, cy, 1.06), (1.92, 1.46, 0.38), m_glass, rot=(0, 0, yaw))
        add_box(f"{prefix}_Tail", (cx - 1.83, cy, 0.62), (0.05, 1.32, 0.14), m_tail, rot=(0, 0, yaw))
        for wx in (-1.15, 1.15):
            for wy in (-0.75, 0.75):
                add_cyl(f"{prefix}_W_{wx}_{wy}", (cx + wx, cy + wy, 0.32), 0.32, 0.24, m_tire, rot=(math.pi / 2, 0, 0))

    # Foreground Out-Of-Focus Parked Cars (framing far-left & far-right foreground edges without blocking Truck or Crew!)
    make_sedan("FgCarLeft", -10.8, -3.95, m_car1, yaw=0.10)
    make_sedan("FgCarRight", 6.8, -3.85, m_car2, yaw=-0.10)

    # Tall Vintage Urban Streetlamps flanking the fire block
    for i, lx in enumerate([-9.2, 8.2]):
        arm_dir = 1 if lx < 0 else -1
        add_cyl(f"LampPole_{i}", (lx, 0.5, 3.0), 0.075, 6.0, m_pole, verts=10)
        add_box(f"LampArm_{i}", (lx + arm_dir * 0.65, 0.5, 5.95), (1.35, 0.09, 0.09), m_pole)
        add_box(f"LampHood_{i}", (lx + arm_dir * 1.25, 0.5, 5.88), (0.48, 0.26, 0.12), m_pole)
        add_box(f"LampBulb_{i}", (lx + arm_dir * 1.25, 0.5, 5.80), (0.36, 0.18, 0.06), m_lamp)

    # Foreground Dark Utility Pole & Crossbar on far right framing edge
    add_cyl("FgUtilPole", (8.8, -2.5, 3.4), 0.14, 7.6, m_pole, verts=10)
    add_box("FgUtilCross1", (8.5, -2.5, 5.6), (1.8, 0.14, 0.14), m_pole)
    add_box("FgUtilCross2", (8.5, -2.5, 4.9), (1.5, 0.12, 0.12), m_pole)

    # Reflective Roadside Traffic Cones near cordon line
    for i, cx in enumerate([-7.2, -5.2, -3.2, 4.2]):
        bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.16, radius2=0.04, depth=0.46, location=(cx, -1.65, 0.23))
        c = bpy.context.active_object
        c.name = f"Cone_{i}"
        c.data.materials.append(m_cone)
        add_cyl(f"ConeBand_{i}", (cx, -1.65, 0.26), 0.11, 0.09, m_cone_ref, verts=8)

    export_glb(os.path.join(OUT_DIR, "street_props.glb"))


# ==============================================================================
# 3. 3D RESIDENTIAL FURNITURE & INTERIOR PROPS KIT (interior_props.glb)
#    Properly scaled 3D furniture pieces placed inside Level 3 & Level 4 cutaway rooms!
# ==============================================================================
def build_interior_props():
    clear_scene()
    m_fabric = make_mat("SofaFabric", (0.42, 0.20, 0.14), roughness=0.92)
    m_wood = make_mat("WoodDark", (0.24, 0.14, 0.09), roughness=0.72)
    m_wood_lt = make_mat("WoodLight", (0.36, 0.23, 0.14), roughness=0.68)
    m_quilt = make_mat("BedQuilt", (0.20, 0.30, 0.42), roughness=0.88)
    m_pillow = make_mat("Pillow", (0.76, 0.78, 0.80), roughness=0.9)
    m_metal = make_mat("ApplianceSteel", (0.52, 0.58, 0.64), roughness=0.35, metallic=0.65)
    m_stone = make_mat("CounterStone", (0.62, 0.65, 0.68), roughness=0.45)
    m_lamp_shade = make_mat("FloorLampShade", (0.88, 0.58, 0.24), roughness=0.5, emission=(0.8, 0.45, 0.15), emission_strength=0.6)

    # Export each prop cleanly positioned at world origin in its own GLB so Godot can instance per room!
    # 3a. Living Room Fabric Sofa (Fire Source!) + Coffee Table + Floor Lamp
    add_box("SofaBase", (0.0, 0.0, 0.26), (1.85, 0.78, 0.36), m_fabric, bevel_width=0.04)
    add_box("SofaBack", (0.0, 0.28, 0.64), (1.85, 0.22, 0.56), m_fabric, bevel_width=0.04)
    add_box("SofaArmL", (-0.84, 0.0, 0.46), (0.18, 0.80, 0.48), m_fabric, bevel_width=0.03)
    add_box("SofaArmR", (0.84, 0.0, 0.46), (0.18, 0.80, 0.48), m_fabric, bevel_width=0.03)
    add_box("CoffeeTable", (0.0, -0.78, 0.22), (1.05, 0.48, 0.06), m_wood, bevel_width=0.01)
    for tx in (-0.45, 0.45):
        for ty in (-0.95, -0.60):
            add_box(f"TableLeg_{tx}_{ty}", (tx, ty, 0.11), (0.05, 0.05, 0.22), m_wood)
    add_cyl("LampStem", (1.22, 0.15, 0.72), 0.025, 1.42, m_metal)
    add_cyl("LampShade", (1.22, 0.15, 1.48), 0.18, 0.26, m_lamp_shade)
    export_glb(os.path.join(OUT_DIR, "prop_living_sofa.glb"))

    # 3b. Master Bedroom Bed + Nightstand
    clear_scene()
    m_wood = make_mat("WoodDark", (0.24, 0.14, 0.09), roughness=0.72)
    m_quilt = make_mat("BedQuilt", (0.20, 0.30, 0.42), roughness=0.88)
    m_pillow = make_mat("Pillow", (0.76, 0.78, 0.80), roughness=0.9)
    add_box("BedFrame", (0.0, 0.0, 0.22), (1.72, 1.08, 0.26), m_wood, bevel_width=0.02)
    add_box("BedHeadboard", (-0.82, 0.0, 0.56), (0.10, 1.10, 0.95), m_wood, bevel_width=0.02)
    add_box("Mattress", (0.04, 0.0, 0.44), (1.60, 1.02, 0.24), m_quilt, bevel_width=0.04)
    add_box("Pillow", (-0.58, 0.0, 0.60), (0.34, 0.72, 0.14), m_pillow, bevel_width=0.04)
    add_box("Nightstand", (-0.82, -0.78, 0.26), (0.42, 0.38, 0.52), m_wood, bevel_width=0.02)
    export_glb(os.path.join(OUT_DIR, "prop_bedroom_bed.glb"))

    # 3c. Second Bedroom Tall Wardrobe (where child hides!)
    clear_scene()
    m_wood_lt = make_mat("WoodLight", (0.36, 0.23, 0.14), roughness=0.68)
    m_wood = make_mat("WoodDark", (0.22, 0.13, 0.08), roughness=0.72)
    m_metal = make_mat("HandleMetal", (0.75, 0.78, 0.82), roughness=0.3, metallic=0.85)
    add_box("WardrobeBody", (0.0, 0.0, 0.96), (1.02, 0.56, 1.92), m_wood_lt, bevel_width=0.02)
    add_box("DoorLeft", (-0.25, -0.29, 1.08), (0.46, 0.03, 1.48), m_wood, bevel_width=0.01)
    add_box("DoorRight", (0.25, -0.29, 1.08), (0.46, 0.03, 1.48), m_wood, bevel_width=0.01)
    add_box("HandleL", (-0.06, -0.32, 1.05), (0.03, 0.04, 0.16), m_metal)
    add_box("HandleR", (0.06, -0.32, 1.05), (0.03, 0.04, 0.16), m_metal)
    export_glb(os.path.join(OUT_DIR, "prop_wardrobe.glb"))

    # 3d. Kitchen Counter + Range Hood + Refrigerator
    clear_scene()
    m_cab = make_mat("KitchenCab", (0.26, 0.32, 0.38), roughness=0.65)
    m_stone = make_mat("CounterStone", (0.62, 0.65, 0.68), roughness=0.4)
    m_metal = make_mat("FridgeSteel", (0.55, 0.62, 0.68), roughness=0.32, metallic=0.68)
    m_dark = make_mat("StoveDark", (0.08, 0.10, 0.12), roughness=0.5)
    add_box("BaseCounter", (-0.25, 0.1, 0.42), (1.05, 0.56, 0.84), m_cab, bevel_width=0.01)
    add_box("CounterTop", (-0.25, 0.1, 0.86), (1.08, 0.60, 0.06), m_stone)
    add_box("Stove", (-0.25, 0.1, 0.91), (0.52, 0.42, 0.04), m_dark)
    add_box("RangeHood", (-0.25, 0.16, 1.85), (0.64, 0.44, 0.34), m_metal, bevel_width=0.02)
    add_box("Fridge", (0.56, 0.1, 0.88), (0.56, 0.58, 1.76), m_metal, bevel_width=0.03)
    export_glb(os.path.join(OUT_DIR, "prop_kitchen.glb"))


if __name__ == "__main__":
    build_fire_truck()
    build_street_props()
    build_interior_props()
    print("[Counterburn Blender] All 3D GLB assets built successfully!")
