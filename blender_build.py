"""
Headless Blender 4.2 High-Detail Procedural Sculpting & glTF Export Script
Scene: "Reclaimed Urban Street Corner" (被自然收回的城市街角)
- Builds a museum-grade miniature 3D diorama using real bmesh sculpting,
  Bevel, Subsurf, 3D procedural Displacement, Curve-with-Taper tubing,
  and BVH-accelerated geometric Ambient Occlusion baked to vertex colors.
- Exports binary Draco-compressed GLB (assets/diorama.glb) + exact anchor
  metadata (assets/scene_anchors.json) for Three.js cel-shaded anime rendering.

Run headless:
  blender --background --python blender_build.py
"""

import json
import math
import os
import random
import sys
import time

import bpy
import bmesh
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree

t_start = time.time()
RNG = random.Random(20261223)


def rand(a, b):
    return a + RNG.random() * (b - a)


# ============================================================================
# Coordinate Conversion: Three.js (x, y_up, z) -> Blender (x, -z, y_up)
# With glTF export_yup=True, Blender (x, -z, y) exports back to exact (x, y, z)!
# ============================================================================
def pt(tx, ty, tz):
    return Vector((tx, -tz, ty))


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


# ============================================================================
# Semantic Material Registry (Matched 1:1 by shaders.js -> 三渲二 Anime Shaders)
# ============================================================================
MATERIALS = {}


def get_mat(name, rgba=(0.8, 0.8, 0.8, 1.0), roughness=0.75, metallic=0.0):
    if name in MATERIALS:
        return MATERIALS[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        # Wire Color Attribute "Col" (baked crevice AO) so Blender 4.2 glTF ALWAYS exports COLOR_0!
        vcol = nt.nodes.new("ShaderNodeVertexColor")
        vcol.layer_name = "Col"
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        mix.inputs["A"].default_value = rgba
        nt.links.new(vcol.outputs["Color"], mix.inputs["B"])
        nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    MATERIALS[name] = mat
    return mat


def init_materials():
    get_mat("MAT_Concrete", (0.86, 0.85, 0.80, 1.0))
    get_mat("MAT_ConcreteGraffiti", (0.87, 0.86, 0.81, 1.0))
    get_mat("MAT_ConcreteSlab", (0.76, 0.74, 0.68, 1.0))
    get_mat("MAT_InteriorWall", (0.94, 0.91, 0.84, 1.0))
    get_mat("MAT_InteriorTile", (0.90, 0.88, 0.82, 1.0))
    get_mat("MAT_Asphalt", (0.48, 0.52, 0.55, 1.0))
    get_mat("MAT_Sidewalk", (0.82, 0.80, 0.75, 1.0))
    get_mat("MAT_Cutaway", (0.62, 0.55, 0.46, 1.0))
    get_mat("MAT_Plinth", (0.18, 0.21, 0.23, 1.0))
    get_mat("MAT_Soil", (0.42, 0.30, 0.21, 1.0))
    get_mat("MAT_Rust", (0.60, 0.26, 0.18, 1.0))
    get_mat("MAT_RustDark", (0.38, 0.19, 0.14, 1.0))
    get_mat("MAT_Steel", (0.45, 0.50, 0.53, 1.0))
    get_mat("MAT_DarkMetal", (0.20, 0.24, 0.26, 1.0))
    get_mat("MAT_Wood", (0.62, 0.44, 0.28, 1.0))
    get_mat("MAT_WoodDark", (0.34, 0.22, 0.15, 1.0))
    get_mat("MAT_PianoWood", (0.24, 0.14, 0.11, 1.0))
    get_mat("MAT_SofaCloth", (0.74, 0.54, 0.32, 1.0))
    get_mat("MAT_CreamPaint", (0.91, 0.87, 0.78, 1.0))
    get_mat("MAT_CarBody", (0.38, 0.64, 0.62, 1.0))
    get_mat("MAT_CarRoof", (0.90, 0.87, 0.78, 1.0))
    get_mat("MAT_Rubber", (0.18, 0.20, 0.22, 1.0))
    get_mat("MAT_Moss", (0.38, 0.68, 0.28, 1.0))
    get_mat("MAT_MossBright", (0.50, 0.80, 0.32, 1.0))
    get_mat("MAT_Bark", (0.46, 0.38, 0.31, 1.0))
    get_mat("MAT_AerialRoot", (0.48, 0.39, 0.30, 1.0))
    get_mat("MAT_GlassBroken", (0.72, 0.92, 0.94, 0.45))
    get_mat("MAT_RoadStripe", (0.88, 0.86, 0.78, 1.0))
    get_mat("MAT_HazardYellow", (0.90, 0.70, 0.22, 1.0))
    get_mat("MAT_Pebble", (0.68, 0.69, 0.62, 1.0))
    get_mat("MAT_PebbleDark", (0.46, 0.52, 0.47, 1.0))
    get_mat("MAT_PebbleWarm", (0.78, 0.73, 0.62, 1.0))
    get_mat("MAT_Brick", (0.68, 0.42, 0.32, 1.0))
    get_mat("MAT_Brass", (0.78, 0.60, 0.28, 1.0))
    get_mat("MAT_BulbGlow", (0.98, 0.95, 0.82, 1.0))
    get_mat("MAT_AwningGreen", (0.20, 0.48, 0.40, 1.0))
    get_mat("MAT_KioskGreen", (0.22, 0.45, 0.40, 1.0))
    get_mat("MAT_VendingFront", (0.94, 0.91, 0.86, 1.0))
    get_mat("MAT_BillboardAd", (0.94, 0.91, 0.86, 1.0))
    get_mat("MAT_BusStopSign", (0.95, 0.93, 0.88, 1.0))
    get_mat("MAT_KioskSign", (0.94, 0.91, 0.86, 1.0))
    get_mat("MAT_ClockFace", (0.96, 0.94, 0.88, 1.0))
    get_mat("MAT_Painting", (0.85, 0.90, 0.94, 1.0))
    get_mat("MAT_CanopyCore", (0.28, 0.68, 0.32, 1.0))
    get_mat("MAT_FernLeaf", (0.36, 0.74, 0.30, 1.0))
    get_mat("MAT_PetalCream", (0.98, 0.95, 0.76, 1.0))
    get_mat("MAT_PetalYellow", (0.98, 0.82, 0.28, 1.0))
    get_mat("MAT_PetalPink", (0.98, 0.64, 0.74, 1.0))
    get_mat("MAT_PetalWhite", (0.98, 0.98, 0.98, 1.0))
    get_mat("MAT_PropRed", (0.84, 0.34, 0.28, 1.0))
    get_mat("MAT_PropBlue", (0.28, 0.62, 0.78, 1.0))
    get_mat("MAT_PropGreen", (0.36, 0.70, 0.38, 1.0))
    get_mat("MAT_PropYellow", (0.90, 0.72, 0.26, 1.0))
    get_mat("MAT_Paper", (0.97, 0.94, 0.86, 1.0))
    get_mat("MAT_NeonDead", (0.64, 0.72, 0.70, 1.0))
    get_mat("MAT_TrafficGreenOff", (0.14, 0.24, 0.22, 1.0))
    get_mat("MAT_TrafficAmber", (0.38, 0.26, 0.12, 1.0))
    get_mat("MAT_TrafficRed", (0.36, 0.14, 0.14, 1.0))
    get_mat("MAT_PondBed", (0.50, 0.60, 0.48, 1.0))
    get_mat("MAT_Wire", (0.16, 0.20, 0.22, 1.0))


PROP_MATS = ["MAT_PropRed", "MAT_PropBlue", "MAT_PropYellow", "MAT_PropGreen", "MAT_CreamPaint"]
PETAL_MATS = ["MAT_PetalCream", "MAT_PetalYellow", "MAT_PetalPink", "MAT_PetalWhite"]
PEBBLE_MATS = ["MAT_Pebble", "MAT_PebbleDark", "MAT_PebbleWarm"]


# ============================================================================
# Anchor Metadata Exported to Three.js (for Foliage Cards, Vines, Bird Perch,
# Traffic Signal Flicker, God-Rays & Water Alignment)
# ============================================================================
ANCHORS = {
    "canopy_puffs": [],      # { center: [x,y,z], radius: r }
    "wall_vines": [],        # { p0, p1, normal, count, boug }
    "wire_vines": [],        # { points: [[x,y,z]...], count }
    "cutaway_vines": [],     # { pos, rotY, scale }
    "shrub_spots": [],       # { pos: [x,y,z], scale }
    "perch_wire": [],        # catenary wire points for bird landing
    "traffic_signal_pos": None,
}


# ============================================================================
# High-Level Blender bmesh & Modifier Construction Helpers
# ============================================================================
ALL_CREATED_OBJECTS = []


def link_obj(obj, mat_name=None, smooth=False, no_outline=False):
    bpy.context.scene.collection.objects.link(obj)
    if mat_name:
        mat = MATERIALS[mat_name]
        if len(obj.data.materials) == 0:
            obj.data.materials.append(mat)
        else:
            obj.data.materials[0] = mat
    if smooth and obj.type == "MESH":
        obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
    if no_outline:
        obj["noOutline"] = True
    ALL_CREATED_OBJECTS.append(obj)
    return obj


def apply_cubic_uv(mesh, scale=0.25):
    """Fast headless world/local tri-planar box UV projection (zero UI context required)."""
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * scale, co.y * scale
            elif ax >= ay and ax >= az:
                u, v = co.y * scale, co.z * scale
            else:
                u, v = co.x * scale, co.z * scale
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(mesh)
    bm.free()


def make_beveled_box(
    name,
    size_xyz,
    pos_t,
    mat_name,
    rot_t=(0, 0, 0),
    bevel=0.025,
    bevel_segs=2,
    uv_scale=0.22,
    smooth=False,
    no_outline=False,
):
    """Creates a crisp beveled architectural/prop block in Three.js coordinates."""
    sx, sy, sz = size_xyz  # Three.js (width X, height Y, depth Z)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sz, sy), verts=bm.verts)
    if bevel > 0.0005:
        max_b = min(sx, sy, sz) * 0.35
        b = min(bevel, max_b)
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=b,
            segments=bevel_segs,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    apply_cubic_uv(mesh, uv_scale)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = pt(*pos_t)
    # Convert Three.js Euler (rx, ry, rz) to Blender Euler (rx, -rz, ry) approximately for small/axial angles
    # Better: build exact rotation matrix in Three.js space and conjugate by C (Three -> Blender)!
    obj.rotation_euler = three_euler_to_blender(rot_t)
    return link_obj(obj, mat_name, smooth=smooth, no_outline=no_outline)


C_T2B = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
C_B2T = C_T2B.transposed()


def three_euler_to_blender(rot_t):
    """Exact similarity transform of Three.js XYZ Euler into Blender rotation."""
    R_three = Euler((rot_t[0], rot_t[1], rot_t[2]), "XYZ").to_matrix()
    R_bl = C_T2B @ R_three @ C_B2T
    return R_bl.to_euler("XYZ")


def make_cylinder(
    name,
    r_top,
    r_bot,
    height,
    segs,
    pos_t,
    mat_name,
    rot_t=(0, 0, 0),
    bevel=0.0,
    uv_scale=0.35,
    smooth=True,
    no_outline=False,
):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=r_bot,
        radius2=r_top,
        depth=height,
    )
    if bevel > 0.001:
        cap_edges = [e for e in bm.edges if abs(e.verts[0].co.z) > height * 0.45 and abs(e.verts[1].co.z) > height * 0.45]
        if cap_edges:
            bmesh.ops.bevel(bm, geom=cap_edges, offset=bevel, segments=2, profile=0.5, affect="EDGES", clamp_overlap=True)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    apply_cubic_uv(mesh, uv_scale)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = pt(*pos_t)
    obj.rotation_euler = three_euler_to_blender(rot_t)
    return link_obj(obj, mat_name, smooth=smooth, no_outline=no_outline)


def make_plane_uv(name, w, h, pos_t, mat_name, rot_t=(0, 0, 0), no_outline=False):
    """Quad with exact [0..1] UVs facing +Z in Three.js space (for hero graphic signs!)."""
    bm = bmesh.new()
    # Three.js quad in XY plane facing +Z -> Blender XZ plane facing -Y
    v0 = bm.verts.new(pt(-w * 0.5, -h * 0.5, 0))
    v1 = bm.verts.new(pt(w * 0.5, -h * 0.5, 0))
    v2 = bm.verts.new(pt(w * 0.5, h * 0.5, 0))
    v3 = bm.verts.new(pt(-w * 0.5, h * 0.5, 0))
    f = bm.faces.new((v0, v1, v2, v3))
    uv_layer = bm.loops.layers.uv.verify()
    uvs = [(0, 0), (1, 0), (1, 1), (0, 1)]
    for loop, uv in zip(f.loops, uvs):
        loop[uv_layer].uv = uv
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = pt(*pos_t)
    obj.rotation_euler = three_euler_to_blender(rot_t)
    return link_obj(obj, mat_name, smooth=False, no_outline=no_outline)


def make_disc_uv(name, radius, segs, pos_t, mat_name, rot_t=(0, 0, 0)):
    """Circular disc facing +Z in Three.js space with exact [0..1] planar UVs (clock/bus sign)."""
    bm = bmesh.new()
    verts = []
    for i in range(segs):
        a = (i / segs) * math.tau
        verts.append(bm.verts.new(pt(math.cos(a) * radius, math.sin(a) * radius, 0)))
    f = bm.faces.new(verts)
    uv_layer = bm.loops.layers.uv.verify()
    for i, loop in enumerate(f.loops):
        a = (i / segs) * math.tau
        loop[uv_layer].uv = (0.5 + math.cos(a) * 0.5, 0.5 + math.sin(a) * 0.5)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = pt(*pos_t)
    obj.rotation_euler = three_euler_to_blender(rot_t)
    return link_obj(obj, mat_name, smooth=False)


def make_extruded_slab(
    name,
    poly_xz,
    y_bot,
    thickness,
    mat_name,
    holes_xz=None,
    jagged_displace=0.0,
    bevel=0.02,
    uv_scale=0.16,
    no_outline=False,
):
    """
    Creates an extruded horizontal slab from 2D (x, z) points in Three.js space,
    with optional organic holes (like pond cutout!) and sculpted jagged fracture edges.
    """
    # Use a Blender 2D Curve -> Convert to Mesh for rock-solid triangulation with holes!
    curve_data = bpy.data.curves.new(name + "_crv", type="CURVE")
    curve_data.dimensions = "2D"
    curve_data.fill_mode = "BOTH"

    def add_poly_spline(pts_xz):
        sp = curve_data.splines.new("POLY")
        sp.points.add(len(pts_xz) - 1)
        for i, (x, z) in enumerate(pts_xz):
            sp.points[i].co = (x, -z, 0.0, 1.0)
        sp.use_cyclic_u = True

    add_poly_spline(poly_xz)
    if holes_xz:
        for h in holes_xz:
            add_poly_spline(h)

    tmp_obj = bpy.data.objects.new(name + "_tmp", curve_data)
    bpy.context.scene.collection.objects.link(tmp_obj)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_obj = tmp_obj.evaluated_get(depsgraph)
    mesh = bpy.data.meshes.new_from_object(eval_obj)
    bpy.data.objects.remove(tmp_obj, do_unlink=True)
    bpy.data.curves.remove(curve_data, do_unlink=True)

    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.002)
    # Extrude upward in Blender +Z (Three.js +Y)
    ret = bmesh.ops.extrude_face_region(bm, geom=list(bm.faces))
    ext_verts = [g for g in ret["geom"] if isinstance(g, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=ext_verts, vec=(0, 0, thickness))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    if jagged_displace > 0.001:
        for v in bm.verts:
            # Subtle realistic chipped concrete fracture along vertical sides
            n1 = math.sin(v.co.x * 3.1 + v.co.y * 2.7) * math.cos(v.co.z * 8.0)
            v.co.x += n1 * jagged_displace
            v.co.y += math.cos(v.co.x * 2.4 - v.co.y * 3.3) * jagged_displace
            v.co.z += math.sin(v.co.x * 4.5 + v.co.y * 4.2) * jagged_displace * 0.35

    if bevel > 0.001:
        sharp_edges = [e for e in bm.edges if e.is_manifold and e.calc_face_angle(0) > 0.7]
        if sharp_edges:
            bmesh.ops.bevel(bm, geom=sharp_edges, offset=bevel, segments=2, profile=0.5, affect="EDGES", clamp_overlap=True)

    bm.to_mesh(mesh)
    bm.free()
    apply_cubic_uv(mesh, uv_scale)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = (0, 0, y_bot)
    return link_obj(obj, mat_name, smooth=False, no_outline=no_outline)


def make_tapered_tube(
    name,
    pts_t,
    r_start,
    r_end,
    mat_name,
    res_u=14,
    bevel_res=4,
    flute_amp=0.0,
    smooth=True,
    no_outline=False,
):
    """Creates a smooth organic NURBS/Catmull-like tapered Blender Curve tube -> Mesh."""
    curve_data = bpy.data.curves.new(name + "_crv", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.resolution_u = res_u
    curve_data.bevel_depth = 1.0
    curve_data.bevel_resolution = bevel_res
    curve_data.use_fill_caps = True

    if len(pts_t) == 2:
        p0, p1 = pts_t[0], pts_t[1]
        pts_t = [p0, ((p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5, (p0[2] + p1[2]) * 0.5), p1]

    sp = curve_data.splines.new("NURBS")
    sp.points.add(len(pts_t) - 1)
    n = len(pts_t)
    for i, p in enumerate(pts_t):
        t = i / max(1, n - 1)
        bp = pt(*p)
        sp.points[i].co = (bp.x, bp.y, bp.z, 1.0)
        sp.points[i].radius = r_start * (1.0 - t) + r_end * t
    sp.use_endpoint_u = True
    sp.order_u = min(4, n)

    tmp_obj = bpy.data.objects.new(name + "_tmp", curve_data)
    bpy.context.scene.collection.objects.link(tmp_obj)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(tmp_obj.evaluated_get(depsgraph))
    bpy.data.objects.remove(tmp_obj, do_unlink=True)
    bpy.data.curves.remove(curve_data, do_unlink=True)

    if flute_amp > 0.001:
        bm = bmesh.new()
        bm.from_mesh(mesh)
        for v in bm.verts:
            ang = math.atan2(v.co.y, v.co.x)
            ripple = math.sin(ang * 5.0 + v.co.z * 1.4) * flute_amp + math.cos(v.co.z * 2.8 + v.co.x * 2.2) * (flute_amp * 0.5)
            v.co += v.normal * ripple
        bm.to_mesh(mesh)
        bm.free()

    apply_cubic_uv(mesh, 0.45)
    obj = bpy.data.objects.new(name, mesh)
    return link_obj(obj, mat_name, smooth=smooth, no_outline=no_outline)


def make_sculpted_rock(name, pos_t, scale_t, mat_name, subdiv=2, disp=0.18, seed=0):
    """Creates a naturally sculpted, displaced pebble/boulder/rubble chunk."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    for v in bm.verts:
        p = v.co
        n = (
            math.sin(p.x * 3.1 + seed) * math.cos(p.y * 2.9 - seed * 0.7) * 0.6
            + math.sin(p.z * 4.7 + p.x * 2.3 + seed * 1.3) * 0.4
        )
        v.co *= 1.0 + n * disp
    bmesh.ops.scale(bm, vec=(scale_t[0], scale_t[2], scale_t[1]), verts=bm.verts)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    apply_cubic_uv(mesh, 0.5)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = pt(*pos_t)
    obj.rotation_euler = (rand(-0.2, 0.2), rand(-0.2, 0.2), rand(0, math.tau))
    return link_obj(obj, mat_name, smooth=(subdiv >= 2))


def make_moss_bed(name, pos_t, rx, ry, rz, bright=False):
    """Sculpted organic multi-lobe mossy turf (low profile, bumpy, zero plastic pancakes!)."""
    bm = bmesh.new()
    lobes = 4 if rx > 0.6 else 3
    for i in range(lobes):
        ox = 0.0 if i == 0 else rand(-rx * 0.45, rx * 0.45)
        oz = 0.0 if i == 0 else rand(-rz * 0.45, rz * 0.45)
        sc = 0.85 if i == 0 else rand(0.45, 0.68)
        ret = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        verts = ret["verts"]
        for v in verts:
            bump = 1.0 + math.sin(v.co.x * 5.0 + v.co.y * 4.5 + i) * 0.22 + math.cos(v.co.z * 6.0) * 0.14
            vz = v.co.z * 0.2 if v.co.z < 0 else v.co.z * 0.72 * bump
            v.co = Vector((v.co.x * rx * sc * bump + ox, v.co.y * rz * sc * bump - oz, vz * min(ry, 0.11)))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    apply_cubic_uv(mesh, 0.9)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = pt(*pos_t)
    return link_obj(obj, "MAT_MossBright" if bright else "MAT_Moss", smooth=True, no_outline=True)


def make_fern(name, pos_t, scale=0.85, fronds=7):
    """Sculpted arching botanical fern cluster with tapered midrib fronds."""
    bm = bmesh.new()
    for i in range(fronds):
        ang = (i / fronds) * math.tau + rand(-0.22, 0.22)
        pitch = rand(0.32, 0.72)
        length = scale * rand(0.72, 1.05)
        wmax = scale * 0.14
        segs = 5
        ring_prev = None
        for s in range(segs + 1):
            t = s / segs
            w = math.sin(t * math.pi * 0.94 + 0.08) * wmax * (1.0 - 0.35 * t)
            # Arching frond curve along local radius r & height h
            r = t * length * math.cos(pitch * 0.65)
            h = math.sin(t * math.pi * 0.65) * length * 0.55 - (t ** 2) * length * 0.18
            # Tapered 3-vertex arched cross-section for delicate V-fold leaf!
            c = Vector((math.cos(ang) * r, math.sin(ang) * r, h))
            perp = Vector((-math.sin(ang), math.cos(ang), 0))
            vL = bm.verts.new(c - perp * w + Vector((0, 0, 0.015 * scale)))
            vM = bm.verts.new(c)
            vR = bm.verts.new(c + perp * w + Vector((0, 0, 0.015 * scale)))
            if ring_prev is not None:
                bm.faces.new((ring_prev[0], ring_prev[1], vM, vL))
                bm.faces.new((ring_prev[1], ring_prev[2], vR, vM))
            ring_prev = (vL, vM, vR)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    apply_cubic_uv(mesh, 1.0)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = pt(*pos_t)
    return link_obj(obj, "MAT_FernLeaf", smooth=True, no_outline=True)


def make_wildflowers(name, pos_t, count=7, spread=0.55):
    """Gracefully curved grass/flower stems topped with 5-petal cupped blossoms."""
    bm_stem = bmesh.new()
    petal_bms = {m: bmesh.new() for m in PETAL_MATS}

    for i in range(count):
        fx = rand(-spread, spread)
        fz = rand(-spread, spread)
        h = rand(0.24, 0.52)
        bend_x = rand(-0.08, 0.08)
        bend_y = rand(-0.08, 0.08)
        base = Vector((fx, -fz, 0))
        top = Vector((fx + bend_x, -fz + bend_y, h))

        # Slender triangular stem
        segs = 3
        prev = None
        for s in range(segs + 1):
            t = s / segs
            p = base.lerp(top, t) + Vector((math.sin(t * math.pi) * bend_x * 0.3, math.sin(t * math.pi) * bend_y * 0.3, 0))
            r = 0.015 * (1.0 - t * 0.4)
            ring = [bm_stem.verts.new(p + Vector((math.cos(a) * r, math.sin(a) * r, 0))) for a in (0, 2.09, 4.18)]
            if prev:
                for k in range(3):
                    bm_stem.faces.new((prev[k], prev[(k + 1) % 3], ring[(k + 1) % 3], ring[k]))
            prev = ring

        # 5-petal cupped blossom at tip
        pmat = PETAL_MATS[i % len(PETAL_MATS)]
        pbm = petal_bms[pmat]
        pr = rand(0.065, 0.11)
        center_v = pbm.verts.new(top + Vector((0, 0, -0.01)))
        for p in range(5):
            a = (p / 5) * math.tau + rand(-0.15, 0.15)
            v1 = pbm.verts.new(top + Vector((math.cos(a - 0.36) * pr * 0.72, math.sin(a - 0.36) * pr * 0.72, 0.025)))
            v2 = pbm.verts.new(top + Vector((math.cos(a) * pr, math.sin(a) * pr, 0.035)))
            v3 = pbm.verts.new(top + Vector((math.cos(a + 0.36) * pr * 0.72, math.sin(a + 0.36) * pr * 0.72, 0.025)))
            pbm.faces.new((center_v, v1, v2, v3))

    mesh_s = bpy.data.meshes.new(name + "_stems")
    bm_stem.to_mesh(mesh_s)
    bm_stem.free()
    obj_s = bpy.data.objects.new(name + "_stems", mesh_s)
    obj_s.location = pt(*pos_t)
    link_obj(obj_s, "MAT_FernLeaf", smooth=False, no_outline=True)

    for mname, pbm in petal_bms.items():
        if len(pbm.faces) == 0:
            pbm.free()
            continue
        pm = bpy.data.meshes.new(f"{name}_{mname}")
        pbm.to_mesh(pm)
        pbm.free()
        po = bpy.data.objects.new(f"{name}_{mname}", pm)
        po.location = pt(*pos_t)
        link_obj(po, mname, smooth=True, no_outline=True)


def make_grass_tuft(name, pos_t, blades=9, h_min=0.22, h_max=0.52, spread=0.22):
    bm = bmesh.new()
    for _ in range(blades):
        bx = rand(-spread, spread)
        bz = rand(-spread, spread)
        h = rand(h_min, h_max)
        ang = rand(0, math.tau)
        lean = rand(0.08, 0.24)
        w = 0.028
        perp = Vector((-math.sin(ang), math.cos(ang), 0))
        d = Vector((math.cos(ang), math.sin(ang), 0))
        v0 = bm.verts.new(Vector((bx, -bz, 0)) - perp * w)
        v1 = bm.verts.new(Vector((bx, -bz, 0)) + perp * w)
        v2 = bm.verts.new(Vector((bx, -bz, h * 0.55)) + d * (lean * 0.4) + perp * (w * 0.55))
        v3 = bm.verts.new(Vector((bx, -bz, h * 0.55)) + d * (lean * 0.4) - perp * (w * 0.55))
        v4 = bm.verts.new(Vector((bx, -bz, h)) + d * lean)
        bm.faces.new((v0, v1, v2, v3))
        bm.faces.new((v3, v2, v4))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = pt(*pos_t)
    return link_obj(obj, "MAT_FernLeaf", smooth=False, no_outline=True)


# ============================================================================
# 1. SCULPTED SQUARE DIORAMA BASE & CUTAWAY CROSS-SECTION
# ============================================================================
def build_diorama_base():
    # Refined dark-slate collectible display plinth frame at bottom
    make_beveled_box("BasePlinthLower", (24.48, 0.20, 24.48), (0, -3.14, 0), "MAT_Plinth", bevel=0.05)
    make_beveled_box("BasePlinthTrim", (24.22, 0.14, 24.22), (0, -2.98, 0), "MAT_Plinth", bevel=0.03)

    # Sculpted stratified cutaway earth & sub-base block (displaced side strata!)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(24.0, 24.0, 2.72), verts=bm.verts)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=14, use_grid_fill=True)
    for v in bm.verts:
        # Organic geological strata ripples on vertical cutaway walls (keep top/bottom flat!)
        if abs(v.co.z) < 1.28:
            strata = math.sin(v.co.z * 5.2 + v.co.x * 0.35 + v.co.y * 0.35) * 0.08
            rocky = math.cos(v.co.x * 1.4 - v.co.y * 1.2 + v.co.z * 3.1) * 0.05
            if abs(v.co.x) > 11.8:
                v.co.x += math.copysign(strata + rocky, v.co.x)
            if abs(v.co.y) > 11.8:
                v.co.y += math.copysign(strata + rocky, v.co.y)
    mesh = bpy.data.meshes.new("BaseEarthBlock")
    bm.to_mesh(mesh)
    bm.free()
    # Custom cylindrical/side UVs matching cutaway strata texture vertically [0..1]
    bm2 = bmesh.new()
    bm2.from_mesh(mesh)
    uv_layer = bm2.loops.layers.uv.verify()
    for f in bm2.faces:
        for loop in f.loops:
            c = loop.vert.co
            v_uv = 1.0 - (c.z + 1.36) / 2.72  # 0 at top -> 1 at bottom!
            u_uv = (c.x + c.y) / 12.0
            loop[uv_layer].uv = (u_uv, 1.0 - v_uv)
    bm2.to_mesh(mesh)
    bm2.free()
    earth_obj = bpy.data.objects.new("BaseEarthBlock", mesh)
    earth_obj.location = pt(0, -1.58, 0)
    link_obj(earth_obj, "MAT_Cutaway", smooth=True)

    # Fractured Top Road Asphalt Slab WITH true carved organic pond hole at (1.6, 8.8)!
    road_outer = [(-12.0, -12.0), (12.0, -12.0), (12.0, 12.0), (-12.0, 12.0)]
    pond_hole = []
    for i in range(32):
        a = (i / 32) * math.tau
        rx = 2.40 + math.sin(a * 3.0 + 0.5) * 0.24 + math.cos(a * 2.0) * 0.16
        rz = 1.90 + math.cos(a * 3.0 - 0.3) * 0.20
        pond_hole.append((1.6 + math.cos(a) * rx, 8.8 + math.sin(a) * rz))

    make_extruded_slab(
        "RoadAsphalt",
        road_outer,
        y_bot=-0.22,
        thickness=0.22,
        mat_name="MAT_Asphalt",
        holes_xz=[pond_hole],
        jagged_displace=0.0,
        bevel=0.015,
        uv_scale=0.125,
    )

    # Recessed sandy-jade sculpted pond basin bowl underneath the asphalt hole
    bm_pond = bmesh.new()
    bmesh.ops.create_grid(bm_pond, x_segments=18, y_segments=18, size=2.9)
    for v in bm_pond.verts:
        nx = v.co.x / 2.65
        ny = v.co.y / 2.15
        d2 = nx * nx + ny * ny
        depth = -0.46 * max(0.0, 1.0 - d2 * 0.85)
        ripple = math.sin(v.co.x * 2.4) * math.cos(v.co.y * 2.6) * 0.03
        v.co.z = depth + ripple
    pmesh = bpy.data.meshes.new("PondBasinBed")
    bm_pond.to_mesh(pmesh)
    bm_pond.free()
    apply_cubic_uv(pmesh, 0.3)
    pobj = bpy.data.objects.new("PondBasinBed", pmesh)
    pobj.location = pt(1.6, -0.02, 8.8)
    link_obj(pobj, "MAT_PondBed", smooth=True)

    # Raised L-shaped Corner Sidewalk with smooth quarter-circle curved street-corner curb!
    sw_pts = [(-12.0, -12.0), (4.4, -12.0), (4.4, 2.0)]
    for i in range(13):
        a = (i / 12) * (math.pi * 0.5)
        sw_pts.append((2.0 + math.cos(a) * 2.4, 2.0 + math.sin(a) * 2.4))
    sw_pts.append((-12.0, 4.4))
    make_extruded_slab("CornerSidewalk", sw_pts, y_bot=0.0, thickness=0.24, mat_name="MAT_Sidewalk", bevel=0.025, uv_scale=0.18)

    # Individual sculpted concrete curbstone blocks curving along the sidewalk rim!
    for i in range(10):
        a = ((i + 0.5) / 10) * (math.pi * 0.5)
        cx = 2.0 + math.cos(a) * 2.38
        cz = 2.0 + math.sin(a) * 2.38
        make_beveled_box(f"CurbCorner_{i}", (0.36, 0.27, 0.24), (cx, 0.135, cz), "MAT_ConcreteSlab", rot_t=(0, -a, 0), bevel=0.025)

    # Faded White Crosswalk Zebra Stripes & Yellow Center Lines
    for i in range(6):
        make_beveled_box(f"ZebraS_{i}", (2.15, 0.016, 0.50), (-2.35, 0.008, 5.45 + i * 1.02), "MAT_RoadStripe", bevel=0.003)
        make_beveled_box(f"ZebraE_{i}", (0.50, 0.016, 2.15), (5.45 + i * 1.02, 0.008, -2.15), "MAT_RoadStripe", bevel=0.003)
    make_beveled_box("YellowLineW", (6.2, 0.014, 0.16), (-8.4, 0.007, 8.2), "MAT_HazardYellow", bevel=0.002)
    make_beveled_box("YellowLineN", (0.16, 0.014, 6.0), (8.2, 0.007, -8.2), "MAT_HazardYellow", bevel=0.002)

    # Cutaway Cross-Section 3D Details on all 4 Sides:
    # Sculpted broken concrete slabs, protruding bent rebar, flanged drainage pipes, & gnarled hanging roots!
    sides = [
        ("S", "z", 12.02, (0, 0, 1), 0.0),
        ("E", "x", 12.02, (1, 0, 0), math.pi * 0.5),
        ("N", "z", -12.02, (0, 0, -1), math.pi),
        ("W", "x", -12.02, (-1, 0, 0), -math.pi * 0.5),
    ]
    for tag, axis, val, dvec, rotY in sides:
        # Fractured protruding concrete & asphalt edge chunks
        for i in range(12):
            along = -10.8 + i * 1.96 + rand(-0.35, 0.35)
            py = rand(-0.74, -0.18)
            px = along if axis == "z" else val
            pz = val if axis == "z" else along
            make_sculpted_rock(
                f"CutChunk_{tag}_{i}",
                (px, py, pz),
                (rand(0.32, 0.68), rand(0.11, 0.24), rand(0.16, 0.30)),
                "MAT_Asphalt" if i % 3 == 0 else "MAT_ConcreteSlab",
                subdiv=1,
                disp=0.22,
                seed=i * 7,
            )

        # Bent rusted steel rebar rods jutting out of the broken concrete layer
        for i in range(14):
            along = -10.9 + i * 1.66 + rand(-0.3, 0.3)
            py = rand(-0.78, -0.26)
            length = rand(0.45, 1.08)
            px = along if axis == "z" else val - dvec[0] * 0.1
            pz = val - dvec[2] * 0.1 if axis == "z" else along
            pts = [
                (px, py, pz),
                (px + dvec[0] * length * 0.55, py + rand(-0.06, 0.06), pz + dvec[2] * length * 0.55),
                (
                    px + dvec[0] * length + (rand(-0.22, 0.22) if axis == "z" else 0),
                    py - rand(0.14, 0.40),
                    pz + dvec[2] * length + (rand(-0.22, 0.22) if axis == "x" else 0),
                ),
            ]
            make_tapered_tube(f"CutRebar_{tag}_{i}", pts, 0.025, 0.022, "MAT_Rust", res_u=6, bevel_res=3)

        # Cutaway flanged cast-iron utility/drainage pipes (with real hollow bores!)
        for k, po in enumerate((-6.4, 3.8)):
            px = po if axis == "z" else val + dvec[0] * 0.22
            pz = val + dvec[2] * 0.22 if axis == "z" else po
            py = rand(-1.92, -1.24)
            r = rand(0.20, 0.32)
            rot = (math.pi * 0.5, 0, 0) if axis == "z" else (0, 0, math.pi * 0.5)
            make_cylinder(f"CutPipe_{tag}_{k}", r, r, 0.72, 14, (px, py, pz), "MAT_RustDark", rot_t=rot, bevel=0.015)
            make_cylinder(f"CutPipeFlange_{tag}_{k}", r * 1.18, r * 1.18, 0.08, 14, (px + dvec[0] * 0.15, py, pz + dvec[2] * 0.15), "MAT_Rust", rot_t=rot, bevel=0.01)
            make_cylinder(f"CutPipeBore_{tag}_{k}", r * 0.76, r * 0.76, 0.76, 12, (px, py, pz), "MAT_DarkMetal", rot_t=rot)

    # Sculpted multi-forking gnarled roots emerging cleanly from the fractured concrete cutaway layer!
        for i in range(6):
            along = -10.1 + i * 3.85 + rand(-0.6, 0.6)
            px = along if axis == "z" else val
            pz = val if axis == "z" else along
            start_y = -0.18 if ((axis == "z" and val < 0) or (axis == "x" and val < 0) or along < 4.0) else -0.26
            drop = rand(2.0, 3.1)
            pts = [
                (px - dvec[0] * 0.25, start_y, pz - dvec[2] * 0.25),
                (px + dvec[0] * 0.08, start_y - 0.14, pz + dvec[2] * 0.08),
                (px + dvec[0] * 0.15 + (rand(-0.26, 0.26) if axis == "z" else 0), start_y - drop * 0.48, pz + dvec[2] * 0.15 + (rand(-0.26, 0.26) if axis == "x" else 0)),
                (px + dvec[0] * 0.12 + (rand(-0.42, 0.42) if axis == "z" else 0), start_y - drop, pz + dvec[2] * 0.12 + (rand(-0.42, 0.42) if axis == "x" else 0)),
            ]
            make_tapered_tube(f"EdgeRoot_{tag}_{i}", pts, rand(0.08, 0.13), 0.018, "MAT_Bark", res_u=10, bevel_res=4, flute_amp=0.012)
            # Side rootlet branch
            mp = pts[2]
            fork = [
                mp,
                (mp[0] + (rand(-0.6, 0.6) if axis == "z" else dvec[0] * 0.08), mp[1] - rand(0.55, 1.1), mp[2] + (rand(-0.6, 0.6) if axis == "x" else dvec[2] * 0.08)),
            ]
            make_tapered_tube(f"EdgeRootFork_{tag}_{i}", fork, 0.045, 0.012, "MAT_AerialRoot", res_u=6, bevel_res=3)
            for k in range(5):
                kt = 0.18 + k * 0.19
                ANCHORS["cutaway_vines"].append({
                    "pos": [
                        px + dvec[0] * 0.20 + rand(-0.22, 0.22),
                        start_y - drop * kt,
                        pz + dvec[2] * 0.20 + rand(-0.22, 0.22),
                    ],
                    "rotY": rotY,
                    "scale": rand(0.54, 0.94),
                })


# ============================================================================
# 2. ARCHITECTURAL 3.5-STORY HALF-COLLAPSED JAPANESE CORNER BUILDING
# ============================================================================
def build_corner_building():
    # 1F Checkered Mossy Ceramic Tile Floor Slab
    make_beveled_box("Floor1F_Tile", (11.4, 0.10, 11.4), (-3.9, 0.26, -3.9), "MAT_InteriorTile", bevel=0.01, uv_scale=0.35)

    # Structural Reinforced Concrete Columns with Chamfered Edges & Snapped Top Rebar!
    cols = [
        (-9.45, -9.45, 9.25),
        (-4.20, -9.45, 9.25),
        (1.65, -9.45, 9.25),
        (-9.45, -4.20, 9.25),
        (-9.45, 1.65, 8.45),
        (-4.20, 1.65, 6.45),
        (1.65, -4.20, 6.55),
        (1.65, 1.65, 3.85),  # Snapped SE corner column!
    ]
    for i, (cx, cz, ch) in enumerate(cols):
        make_beveled_box(f"Col_{i}", (0.48, ch, 0.48), (cx, 0.24 + ch * 0.5, cz), "MAT_Concrete", bevel=0.03)
        # Base plinth collar on each column
        make_beveled_box(f"ColBase_{i}", (0.56, 0.22, 0.56), (cx, 0.36, cz), "MAT_ConcreteSlab", bevel=0.02)
        if ch < 9.0:
            for r in range(4):
                rx = cx + (-0.12 if r % 2 == 0 else 0.12)
                rz = cz + (-0.12 if r < 2 else 0.12)
                make_tapered_tube(
                    f"ColRebar_{i}_{r}",
                    [(rx, 0.20 + ch, rz), (rx + rand(-0.18, 0.18), 0.24 + ch + rand(0.38, 0.78), rz + rand(-0.18, 0.18))],
                    0.024,
                    0.022,
                    "MAT_Rust",
                    res_u=5,
                    bevel_res=3,
                )

    # Standing Back North Wall (z=-9.56) & West Wall (x=-9.56) with Molded Horizontal Spandrel Cornices!
    def apply_wall_height_uv(obj, height_m, u_scale=0.22):
        """Maps vertical V cleanly [0..1] from bottom to top so wainscoting sits right on the floor!"""
        bm_w = bmesh.new()
        bm_w.from_mesh(obj.data)
        uv_l = bm_w.loops.layers.uv.verify()
        half_h = height_m * 0.5
        for f in bm_w.faces:
            for loop in f.loops:
                c = loop.vert.co
                v_val = max(0.0, min(1.0, (c.z + half_h) / height_m))
                u_val = (c.x + c.y) * u_scale
                loop[uv_l].uv = (u_val, v_val)
        bm_w.to_mesh(obj.data)
        bm_w.free()

    make_beveled_box("WallNorthExt", (11.45, 9.20, 0.24), (-3.9, 4.84, -9.58), "MAT_Concrete", bevel=0.025)
    w_n1 = make_beveled_box("WallNorth1FInt", (11.1, 3.20, 0.08), (-3.9, 1.92, -9.42), "MAT_InteriorWall", bevel=0.01)
    w_n2 = make_beveled_box("WallNorth2FInt", (11.1, 2.90, 0.08), (-3.9, 5.04, -9.42), "MAT_InteriorWall", bevel=0.01)
    apply_wall_height_uv(w_n1, 3.20)
    apply_wall_height_uv(w_n2, 2.90)
    # Horizontal molded cornice bands on exterior walls for true Japanese concrete architecture feel
    for fy in (3.52, 6.55):
        make_beveled_box(f"CorniceN_{fy}", (11.7, 0.18, 0.36), (-3.9, fy, -9.62), "MAT_ConcreteSlab", bevel=0.02)
        make_beveled_box(f"CorniceW_{fy}", (0.36, 0.18, 11.7), (-9.62, fy, -3.9), "MAT_ConcreteSlab", bevel=0.02)

    # West Wall with Graffiti Exterior & Recessed Window Bays
    make_beveled_box("WallWestExtA", (0.26, 9.20, 7.25), (-9.56, 4.84, -5.9), "MAT_ConcreteGraffiti", bevel=0.025)
    make_beveled_box("WallWestExtB", (0.26, 3.30, 4.25), (-9.56, 1.90, -0.3), "MAT_ConcreteGraffiti", bevel=0.025)
    make_beveled_box("WallWestExtC", (0.26, 2.60, 4.25), (-9.56, 5.30, -0.3), "MAT_Concrete", bevel=0.025)
    w_w1 = make_beveled_box("WallWest1FInt", (0.08, 3.20, 10.9), (-9.40, 1.92, -3.9), "MAT_InteriorWall", bevel=0.01)
    w_w2 = make_beveled_box("WallWest2FInt", (0.08, 2.88, 10.9), (-9.40, 5.04, -3.9), "MAT_InteriorWall", bevel=0.01)
    apply_wall_height_uv(w_w1, 3.20)
    apply_wall_height_uv(w_w2, 2.88)

    # Front-South 1F Facade (z=+1.68) — Left graffiti wall + doorway + Right wide-open shattered storefront!
    make_beveled_box("WallSouth1FL", (2.72, 3.28, 0.28), (-8.25, 1.88, 1.68), "MAT_ConcreteGraffiti", bevel=0.025)
    make_beveled_box("WallSouthDoorHeader", (1.84, 0.86, 0.28), (-6.0, 3.10, 1.68), "MAT_Concrete", bevel=0.025)
    make_beveled_box("WallSouthMidPier", (2.82, 3.28, 0.28), (-3.7, 1.88, 1.68), "MAT_ConcreteGraffiti", bevel=0.025)
    # Molded doorframe & concrete sill
    make_beveled_box("DoorFrameL", (0.10, 2.45, 0.34), (-6.86, 1.48, 1.68), "MAT_RustDark", bevel=0.015)
    make_beveled_box("DoorFrameR", (0.10, 2.45, 0.34), (-5.14, 1.48, 1.68), "MAT_RustDark", bevel=0.015)

    # Right South Storefront: Low chipped concrete sill + overhead lintel + aluminum mullions + shattered glass!
    make_beveled_box("StoreSillS", (3.92, 0.56, 0.28), (-0.3, 0.54, 1.68), "MAT_Concrete", bevel=0.03)
    make_beveled_box("StoreLedgeS", (3.98, 0.09, 0.38), (-0.3, 0.84, 1.68), "MAT_ConcreteSlab", bevel=0.02)
    make_beveled_box("StoreLintelS", (3.96, 0.36, 0.34), (-0.3, 3.36, 1.68), "MAT_Concrete", bevel=0.025)
    for mx in (-2.18, -0.25, 1.54):
        make_beveled_box(f"MullionS_{mx}", (0.075, 2.46, 0.09), (mx, 2.02, 1.68), "MAT_RustDark", bevel=0.01)

    # Front-East 1F Facade (x=+1.68) — Wide-open shattered floor-to-ceiling cafe windows!
    make_beveled_box("WallEast1FN", (0.28, 3.28, 3.04), (1.68, 1.88, -8.1), "MAT_ConcreteGraffiti", bevel=0.025)
    make_beveled_box("StoreSillE", (0.28, 0.50, 8.22), (1.68, 0.51, -2.5), "MAT_Concrete", bevel=0.03)
    make_beveled_box("StoreLedgeE", (0.38, 0.09, 8.28), (1.68, 0.78, -2.5), "MAT_ConcreteSlab", bevel=0.02)
    make_beveled_box("StoreLintelE", (0.34, 0.36, 5.25), (1.68, 3.36, -4.0), "MAT_Concrete", bevel=0.025)
    for mz in (-6.55, -4.25):
        make_beveled_box(f"MullionE_{mz}", (0.09, 2.48, 0.075), (1.68, 2.02, mz), "MAT_RustDark", bevel=0.01)

    # Jagged Shattered Glass Shards clinging to storefront mullions!
    def make_glass_shard(name, verts_local, pos_t, rot_t=(0, 0, 0)):
        bm = bmesh.new()
        vs = [bm.verts.new(pt(*v)) for v in verts_local]
        bm.faces.new(vs)
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(name, mesh)
        obj.location = pt(*pos_t)
        obj.rotation_euler = three_euler_to_blender(rot_t)
        return link_obj(obj, "MAT_GlassBroken", no_outline=True)

    make_glass_shard("GlassShardS1", [(0, 0, 0), (0.76, 0, 0), (0.38, 0.42, 0), (0.18, 0.85, 0), (0, 1.05, 0)], (-2.14, 0.88, 1.68))
    make_glass_shard("GlassShardS2", [(0, 0, 0), (-0.82, 0, 0), (-0.42, -0.58, 0), (-0.12, -1.08, 0), (0, -1.18, 0)], (1.50, 3.18, 1.68))
    make_glass_shard("GlassShardE1", [(0, 0, 0), (0.85, 0, 0), (0.40, 0.55, 0), (0.12, 1.05, 0), (0, 1.25, 0)], (1.68, 0.82, -6.50), rot_t=(0, math.pi * 0.5, 0))

    # Torn Real-Corrugated Retro Cafe Awning over South 1F Storefront!
    for st in range(7):
        sx = -2.0 + st * 0.56
        length = 0.62 if st == 4 else (0.94 if st == 5 else 1.22)
        bm_aw = bmesh.new()
        cols_aw = 7
        for c in range(cols_aw):
            x_loc = -0.28 + (c / (cols_aw - 1)) * 0.56
            wave = math.sin(c * math.pi) * 0.025
            bm_aw.verts.new(pt(x_loc, wave, 0.0))
            bm_aw.verts.new(pt(x_loc, wave - length * 0.34, length))
        bm_aw.verts.ensure_lookup_table()
        for c in range(cols_aw - 1):
            v0, v1 = bm_aw.verts[c * 2], bm_aw.verts[c * 2 + 1]
            v2, v3 = bm_aw.verts[(c + 1) * 2 + 1], bm_aw.verts[(c + 1) * 2]
            bm_aw.faces.new((v0, v1, v2, v3))
        # Solidify awning sheet slightly
        ret = bmesh.ops.extrude_face_region(bm_aw, geom=list(bm_aw.faces))
        bmesh.ops.translate(bm_aw, verts=[g for g in ret["geom"] if isinstance(g, bmesh.types.BMVert)], vec=(0, 0, 0.025))
        bmesh.ops.recalc_face_normals(bm_aw, faces=bm_aw.faces)
        am = bpy.data.meshes.new(f"AwningPanel_{st}")
        bm_aw.to_mesh(am)
        bm_aw.free()
        ao = bpy.data.objects.new(f"AwningPanel_{st}", am)
        ao.location = pt(sx, 3.40, 1.74)
        link_obj(ao, "MAT_AwningGreen" if st % 2 == 0 else "MAT_CreamPaint", smooth=True)
    # Angled rusty steel awning support brackets
    for bx in (-2.15, -0.30, 1.48):
        make_tapered_tube(f"AwningBrk_{bx}", [(bx, 2.75, 1.80), (bx, 3.05, 2.72)], 0.024, 0.022, "MAT_RustDark", res_u=4, bevel_res=3)

    # --- 2F SCULPTED HALF-COLLAPSED FLOOR SLAB (y = 3.40..3.64) ---
    slab2_pts = [
        (-9.6, -9.6), (1.8, -9.6), (1.8, -3.4), (0.4, -3.9), (-1.1, -3.1),
        (-2.5, -4.1), (-3.9, -3.2), (-4.3, -1.6), (-4.8, -0.2), (-4.2, 1.8), (-9.6, 1.8),
    ]
    make_extruded_slab("Slab2F", slab2_pts, y_bot=3.40, thickness=0.24, mat_name="MAT_ConcreteSlab", jagged_displace=0.045, bevel=0.02)

    # Structural concrete ceiling beams under 2F slab + dangling broken fluorescent fixture!
    make_beveled_box("Beam1F_X", (11.1, 0.26, 0.30), (-3.9, 3.26, -6.5), "MAT_ConcreteSlab", bevel=0.02)
    make_beveled_box("Beam1F_Z", (0.30, 0.26, 5.8), (-4.2, 3.26, -6.6), "MAT_ConcreteSlab", bevel=0.02)
    make_beveled_box("FluorBody", (1.48, 0.09, 0.18), (-5.8, 2.95, -6.2), "MAT_CreamPaint", rot_t=(0.18, 0.1, -0.32), bevel=0.015)
    make_cylinder("FluorTube", 0.024, 0.024, 1.40, 8, (-5.8, 2.88, -6.2), "MAT_GlassBroken", rot_t=(0.18, 0.1, math.pi * 0.5 - 0.32), no_outline=True)

    # Exposed bent rebar rods protruding from torn 2F slab edge
    slab2_rebar = [
        (1.1, 3.52, -3.6, 0.4, -0.38, 0.88), (-0.3, 3.52, -3.5, 0.2, -0.45, 0.96),
        (-1.7, 3.52, -3.7, -0.1, -0.32, 1.05), (-3.1, 3.52, -3.6, 0.3, -0.42, 0.90),
        (-4.3, 3.52, -2.0, 0.92, -0.36, 0.15), (-4.5, 3.52, -0.6, 0.88, -0.48, 0.22),
        (-4.2, 3.52, 0.8, 0.78, -0.30, -0.10),
    ]
    for i, (x, y, z, dx, dy, dz) in enumerate(slab2_rebar):
        make_tapered_tube(f"Slab2Rebar_{i}", [(x, y, z), (x + dx * 0.55, y + dy * 0.25, z + dz * 0.55), (x + dx, y + dy, z + dz)], 0.024, 0.022, "MAT_Rust", res_u=6, bevel_res=3)

    # 2F Partial Facades & Cantilevered Balconies with Molded Railings
    make_beveled_box("Wall2FS_L", (2.22, 3.02, 0.26), (-8.5, 5.12, 1.68), "MAT_Concrete", bevel=0.025)
    make_beveled_box("Wall2FS_Top", (1.54, 0.78, 0.26), (-6.65, 6.22, 1.68), "MAT_Concrete", bevel=0.025)
    make_beveled_box("Wall2FS_R", (1.52, 3.02, 0.26), (-5.15, 5.12, 1.68), "MAT_Concrete", bevel=0.025)
    make_beveled_box("Balcony2FS", (5.45, 0.20, 1.18), (-6.9, 3.52, 2.36), "MAT_ConcreteSlab", bevel=0.025)
    make_beveled_box("BalcRail2FS_Top", (5.35, 0.055, 0.055), (-6.9, 4.44, 2.86), "MAT_Rust", bevel=0.01)
    make_beveled_box("BalcRail2FS_Bot", (5.35, 0.04, 0.04), (-6.9, 3.72, 2.86), "MAT_RustDark", bevel=0.008)
    make_beveled_box("BalcRail2FS_W", (0.055, 0.055, 1.14), (-9.52, 4.44, 2.32), "MAT_Rust", bevel=0.01)
    make_beveled_box("BalcRail2FS_E", (0.055, 0.055, 1.14), (-4.28, 4.44, 2.32), "MAT_Rust", bevel=0.01)
    for idx, bx in enumerate([x * 0.42 - 9.4 for x in range(13)]):
        make_cylinder(f"BalcPostS_{idx}", 0.018, 0.018, 0.86, 6, (bx, 3.98, 2.86), "MAT_RustDark", rot_t=(rand(-0.04, 0.04), 0, rand(-0.04, 0.04)))

    make_beveled_box("Wall2FE_N", (0.26, 3.02, 1.92), (1.68, 5.12, -8.65), "MAT_Concrete", bevel=0.025)
    make_beveled_box("Wall2FE_Top", (0.26, 0.68, 2.34), (1.68, 6.26, -6.55), "MAT_Concrete", bevel=0.025)
    make_beveled_box("Wall2FE_Bot", (0.26, 0.68, 2.34), (1.68, 3.94, -6.55), "MAT_Concrete", bevel=0.025)
    make_beveled_box("Wall2FE_S", (0.26, 2.82, 1.32), (1.68, 5.02, -4.75), "MAT_Concrete", bevel=0.025)
    make_beveled_box("Balcony2FE", (1.16, 0.20, 5.45), (2.34, 3.52, -6.8), "MAT_ConcreteSlab", bevel=0.025)
    make_beveled_box("BalcRail2FE_Top", (0.055, 0.055, 5.35), (2.84, 4.44, -6.8), "MAT_Rust", bevel=0.01)
    make_beveled_box("BalcRail2FE_Bot", (0.04, 0.04, 5.35), (2.84, 3.72, -6.8), "MAT_RustDark", bevel=0.008)
    make_beveled_box("BalcRail2FE_N", (1.12, 0.055, 0.055), (2.28, 4.44, -9.42), "MAT_Rust", bevel=0.01)
    make_beveled_box("BalcRail2FE_S", (1.12, 0.055, 0.055), (2.28, 4.44, -4.18), "MAT_Rust", bevel=0.01)
    for idx, bz in enumerate([-9.3 + z * 0.42 for z in range(13)]):
        make_cylinder(f"BalcPostE_{idx}", 0.018, 0.018, 0.86, 6, (2.84, 3.98, bz), "MAT_RustDark")

    # Terracotta flowerpots resting on 2F balconies
    for i, fp in enumerate([(-8.8, 3.74, 2.45), (-5.2, 3.74, 2.52), (2.42, 3.74, -8.4), (2.46, 3.74, -5.0)]):
        make_cylinder(f"BalcPot_{i}", 0.16, 0.11, 0.26, 10, fp, "MAT_Brick", bevel=0.012)
        make_grass_tuft(f"BalcPotGrass_{i}", (fp[0], fp[1] + 0.12, fp[2]), blades=6, h_min=0.18, h_max=0.38, spread=0.09)

    # --- 3F BROKEN FLOOR SLAB & RUPTURED ROOFTOP ---
    slab3_pts = [(-9.6, -9.6), (1.8, -9.6), (1.8, -5.8), (-0.5, -6.2), (-2.4, -5.4), (-4.8, -6.4), (-6.2, -4.2), (-5.8, -0.8), (-9.6, -0.8)]
    make_extruded_slab("Slab3F", slab3_pts, y_bot=6.45, thickness=0.24, mat_name="MAT_ConcreteSlab", jagged_displace=0.05, bevel=0.02)

    roof_pts = [(-9.75, -9.75), (1.95, -9.75), (1.95, -6.8), (-1.2, -7.2), (-3.6, -6.6), (-6.2, -6.0), (-6.6, -2.2), (-9.75, -2.2)]
    make_extruded_slab("RoofSlab", roof_pts, y_bot=9.22, thickness=0.26, mat_name="MAT_ConcreteSlab", jagged_displace=0.055, bevel=0.025)

    # Tilted ruptured concrete slab slabs pushed up by the erupting banyan trunk!
    make_beveled_box("RoofRupture1", (1.85, 0.24, 1.15), (-6.0, 9.54, -3.1), "MAT_ConcreteSlab", rot_t=(0.18, 0.30, -0.34), bevel=0.03)
    make_beveled_box("RoofRupture2", (1.65, 0.24, 1.05), (-2.5, 9.50, -6.1), "MAT_ConcreteSlab", rot_t=(-0.28, -0.20, 0.22), bevel=0.03)
    make_beveled_box("RoofRupture3", (1.35, 0.22, 0.92), (-5.6, 6.70, -2.5), "MAT_ConcreteSlab", rot_t=(0.14, 0.40, -0.25), bevel=0.025)

    # Molded rooftop parapet & weathered galvanized rooftop water tank with domed cap & steel ladder!
    make_beveled_box("RoofParapetN", (11.75, 0.72, 0.28), (-3.9, 9.80, -9.62), "MAT_Concrete", bevel=0.025)
    make_beveled_box("RoofParapetW", (0.28, 0.72, 7.65), (-9.62, 9.80, -5.9), "MAT_Concrete", bevel=0.025)
    make_beveled_box("RoofCapN", (11.86, 0.08, 0.36), (-3.9, 10.18, -9.62), "MAT_ConcreteSlab", bevel=0.015)
    make_beveled_box("RoofCapW", (0.36, 0.08, 7.75), (-9.62, 10.18, -5.9), "MAT_ConcreteSlab", bevel=0.015)

    tx, ty, tz = -7.9, 9.48, -7.8
    make_cylinder("WaterTankBody", 0.78, 0.78, 1.42, 20, (tx, ty + 1.25, tz), "MAT_Steel", bevel=0.03)
    make_cylinder("WaterTankRing1", 0.81, 0.81, 0.06, 20, (tx, ty + 0.85, tz), "MAT_Rust")
    make_cylinder("WaterTankRing2", 0.81, 0.81, 0.06, 20, (tx, ty + 1.62, tz), "MAT_Rust")
    make_cylinder("WaterTankDome", 0.42, 0.80, 0.24, 20, (tx, ty + 2.06, tz), "MAT_Rust", bevel=0.02)
    for lx, lz in ((-0.52, -0.52), (0.52, -0.52), (-0.52, 0.52), (0.52, 0.52)):
        make_cylinder(f"TankLeg_{lx}_{lz}", 0.042, 0.048, 0.62, 8, (tx + lx, ty + 0.30, tz + lz), "MAT_RustDark")
    # Overflow pipe & ladder on water tank
    make_tapered_tube("TankPipe", [(tx + 0.78, ty + 0.85, tz), (tx + 1.05, ty + 0.82, tz), (tx + 1.05, ty + 0.05, tz)], 0.04, 0.04, "MAT_Rust", res_u=8, bevel_res=4)

    # Detailed Louvered Outdoor AC Condenser Units (fan shroud, grilles, brackets, copper pipes!)
    def add_ac_unit(tag, pos, rotY):
        ax, ay, az = pos
        make_beveled_box(f"AC_{tag}_Body", (0.80, 0.56, 0.36), pos, "MAT_CreamPaint", rot_t=(0, rotY, 0), bevel=0.025)
        d_fwd = Vector((math.sin(rotY), 0, math.cos(rotY)))
        d_right = Vector((math.cos(rotY), 0, -math.sin(rotY)))
        f_pos = Vector(pos) + d_fwd * 0.17 - d_right * 0.14
        make_cylinder(f"AC_{tag}_FanRing", 0.21, 0.21, 0.06, 16, tuple(f_pos), "MAT_DarkMetal", rot_t=(math.pi * 0.5, rotY, 0), bevel=0.01)
        for s in range(4):
            l_pos = Vector(pos) + d_fwd * 0.18 + d_right * 0.22 + Vector((0, -0.14 + s * 0.09, 0))
            make_beveled_box(f"AC_{tag}_Louv_{s}", (0.24, 0.025, 0.04), tuple(l_pos), "MAT_Steel", rot_t=(0, rotY, 0), bevel=0.004)
        for sx in (-0.32, 0.32):
            bp = Vector(pos) + d_right * sx + Vector((0, -0.30, 0))
            make_beveled_box(f"AC_{tag}_Brk_{sx}", (0.05, 0.05, 0.42), tuple(bp), "MAT_Rust", rot_t=(0, rotY, 0), bevel=0.008)

    add_ac_unit("E2", (2.04, 5.2, -8.5), math.pi * 0.5)
    add_ac_unit("E1", (2.04, 2.25, -8.5), math.pi * 0.5)
    add_ac_unit("S1", (-8.4, 2.45, 2.04), 0.0)
    add_ac_unit("Roof", (-7.8, 9.76, -5.2), 0.35)

    # Rainwater Downspouts with Wall Strap Collars
    for tag, dx, dz in (("SW", -9.70, 1.72), ("NE", 1.72, -9.70)):
        make_cylinder(f"Downspout_{tag}", 0.062, 0.062, 8.9, 10, (dx, 4.70, dz), "MAT_RustDark")
        for sy in (1.5, 4.2, 6.8, 8.8):
            make_cylinder(f"SpoutStrap_{tag}_{sy}", 0.082, 0.082, 0.07, 10, (dx, sy, dz), "MAT_Rust")

    # Exposed Interior Concrete Staircase (1F -> 2F) with Molded Steps & Iron Handrail
    for step in range(12):
        t = step / 11.0
        make_beveled_box(f"StairStep_{step}", (1.36, 0.24, 0.36), (-8.55, 0.40 + t * 3.05, -2.6 - t * 3.8), "MAT_ConcreteSlab", bevel=0.02)
    make_tapered_tube("StairRail", [(-7.92, 1.18, -2.5), (-7.92, 4.28, -6.45)], 0.032, 0.032, "MAT_Rust", res_u=8, bevel_res=4)
    for p in range(5):
        t = p / 4.0
        make_cylinder(f"StairBal_{p}", 0.018, 0.018, 0.85, 6, (-7.92, 0.78 + t * 3.08, -2.55 - t * 3.85), "MAT_RustDark")

    # --- Extinguished Vertical Japanese Neon Sign Frames (3D Curved Neon Tubes!) ---
    # 1) Tilted hanging neon sign off East 2F corner
    nx, ny, nz = 2.40, 5.05, -4.15
    nrot = (0.08, 0.0, -0.22)
    make_beveled_box("Neon1Box", (0.28, 2.48, 0.76), (nx, ny, nz), "MAT_RustDark", rot_t=nrot, bevel=0.02)
    make_beveled_box("Neon1Face", (0.31, 2.28, 0.58), (nx, ny, nz), "MAT_DarkMetal", rot_t=nrot, bevel=0.01)
    for k in range(4):
        # 3D tubular glass neon ring glyphs!
        ring_pts = []
        for s in range(13):
            a = (s / 12) * math.tau
            # Offset in rotated neon frame
            R = Euler((nrot[0], nrot[1], nrot[2]), "XYZ").to_matrix()
            loc = Vector((0.17, 0.76 - k * 0.52 + math.sin(a) * 0.15, math.cos(a) * 0.15))
            wp = Vector((nx, ny, nz)) + R @ loc
            ring_pts.append((wp.x, wp.y, wp.z))
        make_tapered_tube(f"Neon1Tube_{k}", ring_pts, 0.022, 0.022, "MAT_NeonDead", res_u=12, bevel_res=3)
    make_beveled_box("Neon1Brk", (0.60, 0.07, 0.07), (2.06, 5.90, -4.15), "MAT_Rust", bevel=0.01)
    make_tapered_tube("Neon1Wire", [(2.38, 3.85, -4.15), (2.56, 3.25, -4.02), (2.42, 2.72, -4.22)], 0.018, 0.016, "MAT_Wire", res_u=8, bevel_res=3)

    # 2) Fallen shattered neon sign resting amid sidewalk rubble
    make_beveled_box("Neon2Box", (0.24, 1.56, 0.58), (-1.25, 0.40, 2.62), "MAT_Rust", rot_t=(0.16, 0.52, 1.28), bevel=0.02)

    # Sculpted Angular Concrete Rubble Chunks around breached SE corner & 1F floor
    for i in range(22):
        rx = rand(-4.8, 2.4)
        rz = rand(-2.4, 2.8)
        if -2.4 < rx < 0.9 and -2.1 < rz < 0.9:
            continue
        make_sculpted_rock(
            f"Rubble_{i}",
            (rx, 0.34, rz),
            (rand(0.14, 0.34), rand(0.08, 0.22), rand(0.14, 0.32)),
            "MAT_ConcreteSlab" if i % 2 == 0 else "MAT_Concrete",
            subdiv=1,
            disp=0.28,
            seed=i * 11,
        )

    # Rooftop mossy beds & wildflowers
    for i in range(10):
        make_moss_bed(f"RoofMoss_{i}", (rand(-9.2, -6.5), 9.50, rand(-9.2, -2.8)), rand(0.45, 0.85), 0.09, rand(0.45, 0.85), i % 2 == 0)
    make_grass_tuft("RoofGrass1", (-6.5, 9.48, -3.5), blades=10, h_min=0.30, h_max=0.62)
    make_wildflowers("RoofFlw1", (-7.2, 9.48, -4.2), count=7, spread=0.65)
    make_wildflowers("RoofFlw2", (-2.5, 9.48, -8.2), count=6, spread=0.65)

    # Export wall vine anchor regions for Three.js climbing Boston ivy & blooming Bougainvillea
    ANCHORS["wall_vines"].extend([
        {"p0": [-9.4, 0.5, 1.86], "p1": [-2.2, 6.2, 1.86], "normal": "+Z", "count": 62, "boug": True},
        {"p0": [1.86, 0.6, -9.3], "p1": [1.86, 6.4, -4.0], "normal": "+X", "count": 58, "boug": True},
        {"p0": [-9.76, 1.0, -9.2], "p1": [-9.76, 8.8, 1.2], "normal": "-X", "count": 50, "boug": True},
        {"p0": [-9.2, 1.2, -9.76], "p1": [1.5, 8.8, -9.76], "normal": "-Z", "count": 42, "boug": False},
        {"p0": [-9.3, 3.2, 2.96], "p1": [-4.4, 4.6, 2.96], "normal": "+Z", "count": 36, "boug": True},
        {"p0": [2.96, 3.2, -9.2], "p1": [2.96, 4.6, -4.2], "normal": "+X", "count": 36, "boug": True},
    ])


# ============================================================================
# 3. HIGH-DETAIL SCULPTED BUILDING INTERIOR (钢琴、布艺沙发、桌椅、货架、冰柜、吊灯、时钟、书页)
# ============================================================================
def build_building_interior():
    # --- 3.1 Sculpted Upright Acoustic Piano (旧钢琴) at (-2.15, 0.31, -8.35) ---
    px, py, pz = -2.15, 0.31, -8.35
    prot = 0.14
    R_p = Euler((0, prot, 0), "XYZ").to_matrix()

    def p_pos(lx, ly, lz):
        v = Vector((px, py, pz)) + R_p @ Vector((lx, ly, lz))
        return (v.x, v.y, v.z)

    # Main mahogany cabinet with beveled crown cornice & base plinth
    make_beveled_box("PianoBody", (1.74, 1.44, 0.66), p_pos(0, 0.72, 0), "MAT_PianoWood", rot_t=(0, prot, 0), bevel=0.03)
    make_beveled_box("PianoCrown", (1.82, 0.09, 0.72), p_pos(0, 1.44, 0.02), "MAT_PianoWood", rot_t=(0, prot, 0), bevel=0.02)
    make_beveled_box("PianoKeybed", (1.78, 0.14, 0.40), p_pos(0, 0.80, 0.44), "MAT_PianoWood", rot_t=(0, prot, 0), bevel=0.025)
    # Sculpted curved console front legs
    for sx in (-0.78, 0.78):
        make_cylinder(f"PianoLeg_{sx}", 0.055, 0.036, 0.74, 10, p_pos(sx, 0.37, 0.48), "MAT_PianoWood", bevel=0.01)
        make_beveled_box(f"PianoCheek_{sx}", (0.10, 0.24, 0.36), p_pos(sx, 0.96, 0.40), "MAT_PianoWood", rot_t=(0, prot, 0), bevel=0.02)
    # Individual 3D white ivory keys & black sharp keys!
    make_beveled_box("PianoWhiteKeys", (1.50, 0.055, 0.24), p_pos(0, 0.89, 0.46), "MAT_CreamPaint", rot_t=(0, prot, 0), bevel=0.008)
    for k in range(15):
        if k % 7 in (2, 6):
            continue
        make_beveled_box(f"PianoSharp_{k}", (0.048, 0.042, 0.14), p_pos(-0.68 + k * 0.098, 0.925, 0.40), "MAT_DarkMetal", rot_t=(0, prot, 0), bevel=0.006)
    # Propped-open beveled piano top lid revealing dusty golden brass harp inside!
    make_beveled_box("PianoLid", (1.78, 0.06, 0.70), p_pos(0, 1.54, -0.02), "MAT_PianoWood", rot_t=(-0.24, prot, 0), bevel=0.015)
    make_beveled_box("PianoHarp", (1.52, 0.04, 0.48), p_pos(0, 1.40, 0.0), "MAT_Brass", rot_t=(0, prot, 0), bevel=0.008)
    # Curved sheet music resting on music desk + 3 brass foot pedals
    make_beveled_box("PianoMusicDesk", (0.86, 0.26, 0.03), p_pos(0, 1.10, 0.34), "MAT_PianoWood", rot_t=(-0.22, prot, 0), bevel=0.005)
    make_beveled_box("PianoSheetMusic", (0.48, 0.28, 0.015), p_pos(0.02, 1.12, 0.36), "MAT_Paper", rot_t=(-0.22, prot, 0.06), bevel=0.002)
    for idx, pdx in enumerate((-0.14, 0.0, 0.14)):
        make_beveled_box(f"PianoPedal_{idx}", (0.042, 0.028, 0.16), p_pos(pdx, 0.065, 0.38), "MAT_Brass", rot_t=(0.12, prot, 0), bevel=0.006)
    # Cushioned Piano Bench pushed slightly askew + moss & fern growing right off the piano top!
    make_beveled_box("PianoBenchSeat", (0.86, 0.11, 0.42), p_pos(0.08, 0.50, 1.18), "MAT_SofaCloth", rot_t=(0, prot - 0.24, 0), bevel=0.035, smooth=True)
    for bx, bz in ((-0.34, -0.15), (0.34, -0.15), (-0.34, 0.15), (0.34, 0.15)):
        make_cylinder(f"BenchLeg_{bx}_{bz}", 0.034, 0.024, 0.46, 8, p_pos(0.08 + bx, 0.23, 1.18 + bz), "MAT_WoodDark")
    make_moss_bed("PianoMoss", p_pos(-0.56, 1.56, 0.0), 0.32, 0.09, 0.24, bright=True)
    make_fern("PianoFern", p_pos(-0.54, 1.58, -0.04), scale=0.56, fronds=6)

    # --- 3.2 Subsurf-Sculpted Plush Dusty Vintage Sofa (积灰的沙发) at (0.35, 0.31, -5.2) ---
    sx, sy, sz = 0.35, 0.31, -5.2
    srot = -math.pi * 0.44
    R_s = Euler((0, srot, 0), "XYZ").to_matrix()

    def s_pos(lx, ly, lz):
        v = Vector((sx, sy, sz)) + R_s @ Vector((lx, ly, lz))
        return (v.x, v.y, v.z)

    # Sculpted rounded cushions & rolled armrests using smooth high-bevel Subdivision blocks!
    make_beveled_box("SofaBase", (2.06, 0.32, 0.94), s_pos(0, 0.28, 0), "MAT_SofaCloth", rot_t=(0, srot, 0), bevel=0.08, bevel_segs=3, smooth=True)
    make_beveled_box("SofaBack", (2.06, 0.76, 0.28), s_pos(0, 0.78, -0.34), "MAT_SofaCloth", rot_t=(-0.14, srot, 0), bevel=0.10, bevel_segs=3, smooth=True)
    for ax in (-0.94, 0.94):
        make_beveled_box(f"SofaArm_{ax}", (0.28, 0.56, 0.94), s_pos(ax, 0.56, 0.02), "MAT_SofaCloth", rot_t=(0, srot, 0), bevel=0.11, bevel_segs=3, smooth=True)
    for cx in (-0.42, 0.42):
        # Plush sagging seat cushions & back pillows
        make_beveled_box(f"SofaCush_{cx}", (0.80, 0.20, 0.74), s_pos(cx, 0.52, 0.06), "MAT_SofaCloth", rot_t=(0.04, srot + (0.04 if cx < 0 else -0.03), 0), bevel=0.08, bevel_segs=3, smooth=True)
        make_beveled_box(f"SofaPillow_{cx}", (0.76, 0.48, 0.20), s_pos(cx, 0.82, -0.22), "MAT_SofaCloth", rot_t=(-0.18, srot, 0.04 if cx < 0 else -0.05), bevel=0.08, bevel_segs=3, smooth=True)
    for fx, fz in ((-0.86, -0.34), (0.86, -0.34), (-0.86, 0.34), (0.86, 0.34)):
        make_cylinder(f"SofaFoot_{fx}_{fz}", 0.045, 0.028, 0.14, 8, s_pos(fx, 0.07, fz), "MAT_WoodDark")
    make_moss_bed("SofaMoss", s_pos(-0.55, 0.64, 0.10), 0.28, 0.08, 0.22, bright=True)

    # --- 3.3 Bentwood Cafe Chairs & Bistro Tables (翻倒的桌椅) ---
    def build_bentwood_chair(tag, pos, rot):
        R_c = Euler(rot, "XYZ").to_matrix()
        def cp(lx, ly, lz):
            v = Vector(pos) + R_c @ Vector((lx, ly, lz))
            return (v.x, v.y, v.z)
        # Contoured round wood seat
        make_cylinder(f"ChairSeat_{tag}", 0.26, 0.26, 0.05, 16, cp(0, 0.48, 0), "MAT_Wood", rot_t=rot, bevel=0.015)
        # Curved bentwood arched backrest hoop!
        arch = [cp(math.cos(a) * 0.23, 0.48 + math.sin(a) * 0.46, -0.20) for a in [i / 10 * math.pi for i in range(11)]]
        make_tapered_tube(f"ChairBack_{tag}", arch, 0.022, 0.022, "MAT_WoodDark", res_u=12, bevel_res=3)
        # Inner backrest spindle loop
        arch2 = [cp(math.cos(a) * 0.13, 0.48 + math.sin(a) * 0.34, -0.20) for a in [i / 8 * math.pi for i in range(9)]]
        make_tapered_tube(f"ChairBackIn_{tag}", arch2, 0.016, 0.016, "MAT_Wood", res_u=10, bevel_res=3)
        for lx, lz in ((-0.19, -0.19), (0.19, -0.19), (-0.19, 0.19), (0.19, 0.19)):
            make_cylinder(f"ChairLeg_{tag}_{lx}_{lz}", 0.022, 0.016, 0.48, 7, cp(lx, 0.24, lz), "MAT_WoodDark", rot_t=rot)

    # Overturned round pedestal bistro table beside shallow indoor pond!
    t1_pos = (-1.75, 0.64, -2.55)
    t1_rot = (1.22, 0.45, 0.28)
    R_t1 = Euler(t1_rot, "XYZ").to_matrix()
    make_cylinder("Table1Top", 0.58, 0.58, 0.06, 20, tuple(Vector(t1_pos) + R_t1 @ Vector((0, 0.74, 0))), "MAT_Wood", rot_t=t1_rot, bevel=0.018)
    make_cylinder("Table1Stem", 0.045, 0.072, 0.72, 10, tuple(Vector(t1_pos) + R_t1 @ Vector((0, 0.36, 0))), "MAT_DarkMetal", rot_t=t1_rot)
    make_cylinder("Table1Foot", 0.30, 0.38, 0.07, 14, tuple(Vector(t1_pos) + R_t1 @ Vector((0, 0.035, 0))), "MAT_DarkMetal", rot_t=t1_rot, bevel=0.015)

    # Standing wooden cafe table & chairs (standing + overturned!)
    make_beveled_box("Table2Top", (1.18, 0.07, 0.78), (-2.3, 1.05, -5.6), "MAT_Wood", bevel=0.02)
    for lx, lz in ((-0.48, -0.30), (0.48, -0.30), (-0.48, 0.30), (0.48, 0.30)):
        make_cylinder(f"Table2Leg_{lx}_{lz}", 0.032, 0.024, 0.74, 8, (-2.3 + lx, 0.68, -5.6 + lz), "MAT_WoodDark")
    build_bentwood_chair("Stand", (-1.15, 0.31, -5.45), (0, -0.62, 0))
    build_bentwood_chair("Flat1", (-0.62, 0.56, -2.10), (1.48, 0.30, 0.55))
    build_bentwood_chair("Flat2", (-3.35, 0.54, -0.82), (-1.42, 0.85, 0.22))

    # --- 3.4 Fallen Steel Retail Shelves (倒塌的货架) & Spilled Bottles/Cans/Open Books ---
    def build_shelf(tag, pos, rot):
        R_sh = Euler(rot, "XYZ").to_matrix()
        def shp(lx, ly, lz):
            v = Vector(pos) + R_sh @ Vector((lx, ly, lz))
            return (v.x, v.y, v.z)
        make_beveled_box(f"ShelfBack_{tag}", (1.88, 2.08, 0.05), shp(0, 1.04, -0.26), "MAT_Steel", rot_t=rot, bevel=0.008)
        for s in range(5):
            make_beveled_box(f"ShelfDeck_{tag}_{s}", (1.88, 0.055, 0.54), shp(0, 0.14 + s * 0.46, 0), "MAT_Steel", rot_t=rot, bevel=0.01)
        for sx in (-0.91, 0.91):
            make_beveled_box(f"ShelfSide_{tag}_{sx}", (0.06, 2.10, 0.54), shp(sx, 1.05, 0), "MAT_Rust", rot_t=rot, bevel=0.01)

    build_shelf("Lean", (-7.65, 0.31, -3.0), (0, 0.35, -0.38))
    build_shelf("Fallen", (-6.10, 0.62, -0.65), (1.46, 0.28, 0.14))

    for i in range(20):
        ix = rand(-7.6, -4.5)
        iz = rand(-2.8, 0.8)
        m = PROP_MATS[i % len(PROP_MATS)]
        if i % 3 == 0:
            make_cylinder(f"SpillCan_{i}", 0.058, 0.058, 0.18, 10, (ix, 0.37, iz), m, rot_t=(math.pi * 0.5, rand(0, 6), 0), bevel=0.008)
        elif i % 3 == 1:
            make_beveled_box(f"SpillBox_{i}", (rand(0.18, 0.32), rand(0.12, 0.22), rand(0.14, 0.26)), (ix, 0.40, iz), m, rot_t=(rand(-0.2, 0.2), rand(0, 6), rand(-0.2, 0.2)), bevel=0.015)
        else:
            # Open hardcover book with angled open wings!
            by = 0.36
            ry = rand(0, math.tau)
            make_beveled_box(f"BookL_{i}", (0.16, 0.025, 0.24), (ix - 0.07, by, iz), m, rot_t=(0, ry, 0.26), bevel=0.005)
            make_beveled_box(f"BookR_{i}", (0.16, 0.025, 0.24), (ix + 0.07, by, iz), "MAT_Paper", rot_t=(0, ry, -0.26), bevel=0.005)

    # --- 3.5 Retro Rounded Display Freezer (锈蚀的冰柜) ---
    fx, fy, fz = -7.9, 0.31, 0.45
    frot = math.pi * 0.48
    make_beveled_box("FreezerBody", (1.58, 0.84, 0.80), (fx, fy + 0.42, fz), "MAT_CreamPaint", rot_t=(0, frot, 0), bevel=0.06, bevel_segs=3, smooth=True)
    make_beveled_box("FreezerRustBase", (1.62, 0.18, 0.83), (fx, fy + 0.09, fz), "MAT_Rust", rot_t=(0, frot, 0), bevel=0.02)
    make_beveled_box("FreezerWell", (1.40, 0.06, 0.64), (fx, fy + 0.80, fz), "MAT_DarkMetal", rot_t=(0, frot, 0), bevel=0.01)
    make_beveled_box("FreezerLidGlass", (0.76, 0.035, 0.68), (fx - 0.04, fy + 0.96, fz + 0.36), "MAT_GlassBroken", rot_t=(-0.42, frot + 0.08, 0.18), bevel=0.005, no_outline=True)
    make_beveled_box("FreezerLidSolid", (0.74, 0.045, 0.66), (fx + 0.02, fy + 0.86, fz - 0.38), "MAT_Steel", rot_t=(0, frot + 0.04, 0), bevel=0.01)
    make_grass_tuft("FreezerWeeds", (fx + 0.05, fy + 0.82, fz + 0.22), blades=8, h_min=0.22, h_max=0.46)

    # --- 3.6 Ornate Scroll-Arm Brass Chandelier (坠落的吊灯) ---
    chx, chy, chz = -1.35, 2.22, -2.05
    chrot = (0.38, 0.20, -0.44)
    R_ch = Euler(chrot, "XYZ").to_matrix()

    def chp(lx, ly, lz):
        v = Vector((chx, chy, chz)) + R_ch @ Vector((lx, ly, lz))
        return (v.x, v.y, v.z)

    # Sculpted central finial column
    make_cylinder("ChandStem", 0.032, 0.065, 0.56, 12, chp(0, 0.18, 0), "MAT_Brass", rot_t=chrot, bevel=0.01)
    make_sculpted_rock("ChandFinial", chp(0, -0.14, 0), (0.07, 0.09, 0.07), "MAT_Brass", subdiv=2, disp=0.02)
    # Main ring & 6 S-curved cast-brass scroll arms with milk-glass globe shades!
    ring_pts = [chp(math.cos(i / 20 * math.tau) * 0.56, 0.0, math.sin(i / 20 * math.tau) * 0.56) for i in range(21)]
    make_tapered_tube("ChandRing", ring_pts, 0.026, 0.026, "MAT_Brass", res_u=16, bevel_res=4)
    for i in range(6):
        a = (i / 6) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        arm = [chp(0, 0.02, 0), chp(ca * 0.24, -0.14, sa * 0.24), chp(ca * 0.46, -0.06, sa * 0.46), chp(ca * 0.58, 0.05, sa * 0.58)]
        make_tapered_tube(f"ChandArm_{i}", arm, 0.020, 0.015, "MAT_Brass", res_u=10, bevel_res=3)
        make_cylinder(f"ChandCup_{i}", 0.068, 0.032, 0.05, 10, chp(ca * 0.58, 0.06, sa * 0.58), "MAT_Brass", rot_t=chrot)
        make_sculpted_rock(f"ChandBulb_{i}", chp(ca * 0.58, 0.14, sa * 0.58), (0.088, 0.092, 0.088), "MAT_BulbGlow", subdiv=2, disp=0.01)
    make_tapered_tube("ChandChain", [(-1.65, 3.44, -3.25), (-1.52, 2.88, -2.65), (-1.35, 2.48, -2.10)], 0.020, 0.020, "MAT_Rust", res_u=8, bevel_res=3)

    # --- 3.7 Crooked Wall Clock (歪斜的时钟) & Molded Picture Frames (相框) ---
    make_cylinder("ClockFrame", 0.38, 0.38, 0.10, 22, (-3.4, 2.38, -9.32), "MAT_WoodDark", rot_t=(math.pi * 0.5, 0, 0.24), bevel=0.02)
    make_disc_uv("ClockFace", 0.32, 22, (-3.4, 2.38, -9.26), "MAT_ClockFace", rot_t=(0, 0, 0.24))

    for tag, pos, rz, w, h in (("F1", (-0.3, 2.32, -9.33), -0.18, 0.86, 0.64), ("F2", (-6.2, 2.25, -9.33), 0.22, 0.72, 0.56)):
        make_beveled_box(f"PicFrame_{tag}", (w + 0.12, h + 0.12, 0.06), pos, "MAT_WoodDark", rot_t=(0, 0, rz), bevel=0.015)
        make_plane_uv(f"PicArt_{tag}", w, h, (pos[0], pos[1], pos[2] + 0.035), "MAT_Painting", rot_t=(0, 0, rz))

    # --- 3.8 Slatted Wooden Crates & Curled Scattered Book Pages (木箱与散落书页) ---
    def build_slatted_crate(tag, pos, ry, s=0.72):
        R_cr = Euler((0, ry, 0), "XYZ").to_matrix()
        def cp(lx, ly, lz):
            v = Vector(pos) + R_cr @ Vector((lx, ly, lz))
            return (v.x, v.y, v.z)
        make_beveled_box(f"CrateCore_{tag}", (s * 0.90, s * 0.76, s * 0.90), cp(0, s * 0.39, 0), "MAT_WoodDark", rot_t=(0, ry, 0), bevel=0.01)
        # Individual horizontal plank slats on sides!
        for k in range(3):
            sy_l = 0.14 * s + k * 0.28 * s
            make_beveled_box(f"CrateSlatF_{tag}_{k}", (s, s * 0.18, 0.04), cp(0, sy_l, s * 0.48), "MAT_Wood", rot_t=(0, ry, 0), bevel=0.008)
            make_beveled_box(f"CrateSlatB_{tag}_{k}", (s, s * 0.18, 0.04), cp(0, sy_l, -s * 0.48), "MAT_Wood", rot_t=(0, ry, 0), bevel=0.008)
            make_beveled_box(f"CrateSlatL_{tag}_{k}", (0.04, s * 0.18, s), cp(-s * 0.48, sy_l, 0), "MAT_Wood", rot_t=(0, ry, 0), bevel=0.008)
            make_beveled_box(f"CrateSlatR_{tag}_{k}", (0.04, s * 0.18, s), cp(s * 0.48, sy_l, 0), "MAT_Wood", rot_t=(0, ry, 0), bevel=0.008)

    build_slatted_crate("NE1", (0.85, 0.31, -8.5), 0.18, 0.74)
    build_slatted_crate("NE2", (0.82, 0.89, -8.45), -0.25, 0.56)
    build_slatted_crate("NW1", (-8.35, 0.31, -8.1), 0.32, 0.78)
    build_slatted_crate("NW2", (-7.55, 0.31, -8.4), -0.12, 0.64)

    # Curled scattered book pages across 1F tile floor
    bm_pg = bmesh.new()
    for i in range(26):
        px_p = rand(-7.2, 1.1)
        pz_p = rand(-8.2, 1.2)
        ang = rand(0, math.tau)
        ca, sa = math.cos(ang), math.sin(ang)
        pw, ph = rand(0.11, 0.14), rand(0.14, 0.18)
        verts_row = []
        for ix in (-1, 0, 1):
            row = []
            for iz in (-1, 1):
                lx = ix * pw
                lz = iz * ph
                curl = 0.028 * (ix * ix)
                wx = px_p + lx * ca - lz * sa
                wz = pz_p + lx * sa + lz * ca
                row.append(bm_pg.verts.new(pt(wx, 0.345 + curl, wz)))
            verts_row.append(row)
        bm_pg.faces.new((verts_row[0][0], verts_row[1][0], verts_row[1][1], verts_row[0][1]))
        bm_pg.faces.new((verts_row[1][0], verts_row[2][0], verts_row[2][1], verts_row[1][1]))
    pg_m = bpy.data.meshes.new("ScatteredPages")
    bm_pg.to_mesh(pg_m)
    bm_pg.free()
    link_obj(bpy.data.objects.new("ScatteredPages", pg_m), "MAT_Paper", smooth=True, no_outline=True)

    # --- 3.9 Creeping Indoor Vegetation (蕨类、苔藓与野花沿窗口墙根蔓延) ---
    indoor_plants = [
        (-1.4, 0.31, 1.35), (0.5, 0.31, 1.32), (1.32, 0.31, -0.4), (1.32, 0.31, -2.8),
        (1.32, 0.31, -5.8), (-4.8, 0.31, 1.2), (-8.8, 0.31, -6.5), (-3.2, 0.31, -8.8),
        (0.8, 0.31, -7.2), (-6.8, 0.31, -8.9),
    ]
    for i, pos in enumerate(indoor_plants):
        make_moss_bed(f"InMoss_{i}", (pos[0], pos[1] + 0.03, pos[2]), rand(0.42, 0.78), 0.10, rand(0.42, 0.78), i % 2 == 0)
        make_fern(f"InFern_{i}", (pos[0] + rand(-0.2, 0.2), pos[1], pos[2] + rand(-0.2, 0.2)), scale=rand(0.75, 1.12), fronds=7)
        if i < 6:
            make_wildflowers(f"InFlw_{i}", pos, count=5, spread=0.48)
    # Plants spilling over shattered 1F window ledges!
    make_moss_bed("WinMossS", (-1.1, 0.88, 1.68), 0.65, 0.09, 0.26, bright=True)
    make_fern("WinFernS", (-0.9, 0.88, 1.65), scale=0.76, fronds=6)
    make_wildflowers("WinFlwS", (0.65, 0.88, 1.68), count=5, spread=0.40)
    make_moss_bed("WinMossE", (1.68, 0.82, -1.8), 0.26, 0.09, 0.88, bright=True)
    make_fern("WinFernE", (1.65, 0.82, -1.5), scale=0.84, fronds=6)

    # --- 3.10 2F Visible Interior Props (Tilted Bookcase with Books + Overturned Writing Desk) ---
    # 2F Bookshelf at (-1.6, 3.64, -8.95)
    make_beveled_box("Shelf2F_Back", (1.92, 2.12, 0.46), (-1.6, 4.70, -8.95), "MAT_WoodDark", rot_t=(0, 0, -0.06), bevel=0.02)
    for b in range(4):
        by = 3.98 + b * 0.48
        make_beveled_box(f"Shelf2F_Row_{b}", (1.74, 0.055, 0.44), (-1.6, by, -8.90), "MAT_Wood", rot_t=(0, 0, -0.06), bevel=0.008)
        for k in range(7):
            if RNG.random() < 0.22:
                continue
            make_beveled_box(
                f"Book2F_{b}_{k}",
                (0.14, rand(0.24, 0.36), 0.28),
                (-2.28 + k * 0.22, by + 0.18, -8.86),
                PROP_MATS[(b * 7 + k) % len(PROP_MATS)],
                rot_t=(0, 0, rand(-0.18, 0.18)),
                bevel=0.008,
            )

    # 2F Overturned Desk & Chair near SW Balcony Doorway
    make_beveled_box("Desk2F_Top", (1.42, 0.08, 0.76), (-6.9, 4.42, -0.8), "MAT_Wood", rot_t=(0, 0.35, 0.24), bevel=0.02)
    make_beveled_box("Desk2F_Drawers", (0.44, 0.72, 0.68), (-6.52, 4.08, -0.92), "MAT_WoodDark", rot_t=(0, 0.35, 0.24), bevel=0.02)
    make_beveled_box("Desk2F_Leg", (0.08, 0.72, 0.68), (-7.42, 3.92, -0.62), "MAT_WoodDark", rot_t=(0, 0.35, 0.24), bevel=0.015)
    make_moss_bed("Moss2F_1", (-4.6, 3.66, -1.2), 0.62, 0.09, 0.54, bright=True)
    make_fern("Fern2F_1", (-4.5, 3.66, -1.0), scale=0.82, fronds=6)
    make_moss_bed("Moss2F_2", (0.2, 3.66, -4.4), 0.58, 0.09, 0.48, bright=True)
    make_fern("Fern2F_2", (0.3, 3.66, -4.3), scale=0.75, fronds=6)


# ============================================================================
# 4. SCULPTURAL ANCIENT BANYAN TREE (盘结老榕树主干、树枝、缠绕气根)
# ============================================================================
def build_banyan_tree():
    cx, cz = -4.3, -4.3

    # 12 Intertwining Fluted Trunk Strands erupting through the core of the building!
    for i in range(12):
        ang = (i / 12) * math.tau
        spread = rand(0.92, 1.98)
        twist = rand(0.32, 0.72)
        pts = [
            (cx + math.cos(ang) * spread * 1.45, 0.25, cz + math.sin(ang) * spread * 1.45),
            (cx + math.cos(ang + 0.14) * spread * 0.78, 2.0, cz + math.sin(ang + 0.14) * spread * 0.78),
            (cx + math.cos(ang + twist * 0.38) * 0.66, 4.6, cz + math.sin(ang + twist * 0.38) * 0.66),
            (cx + math.cos(ang + twist * 0.76) * 0.58, 7.6, cz + math.sin(ang + twist * 0.76) * 0.58),
            (cx + math.cos(ang + twist) * 0.78, 10.2, cz + math.sin(ang + twist) * 0.78),
        ]
        make_tapered_tube(f"BanyanTrunk_{i}", pts, rand(0.34, 0.52), rand(0.22, 0.36), "MAT_Bark", res_u=16, bevel_res=5, flute_amp=0.045)

    # Strangling root buttresses gripping the 1F tile floor & squeezing around 2F/3F torn concrete edges!
    floor_roots = [
        (-1.2, 0.30, -2.5), (-6.7, 0.30, -1.5), (-7.5, 0.30, -6.5),
        (-1.1, 0.30, -6.8), (-4.9, 0.30, 0.9), (-0.4, 0.30, -4.2), (-2.8, 0.30, 0.4),
    ]
    for i, tgt in enumerate(floor_roots):
        mx = cx * 0.5 + tgt[0] * 0.5 + rand(-0.45, 0.45)
        mz = cz * 0.5 + tgt[2] * 0.5 + rand(-0.45, 0.45)
        make_tapered_tube(
            f"ButtressRoot_{i}",
            [(cx + (tgt[0] - cx) * 0.16, 1.65, cz + (tgt[2] - cz) * 0.16), (mx, 0.68, mz), tgt],
            0.30,
            0.075,
            "MAT_Bark",
            res_u=12,
            bevel_res=4,
            flute_amp=0.025,
        )
    make_tapered_tube("SlabStrangle2F", [(cx + 0.6, 4.8, cz + 0.8), (-3.2, 3.66, -3.4), (-3.9, 3.42, -2.5), (-4.1, 2.2, -2.1), (-3.9, 0.30, -1.8)], 0.24, 0.08, "MAT_Bark", res_u=14, bevel_res=4, flute_amp=0.02)
    make_tapered_tube("SlabStrangle3F", [(cx - 0.5, 7.8, cz + 0.7), (-5.4, 6.66, -2.8), (-5.9, 6.36, -1.8), (-5.6, 3.8, -1.5), (-5.2, 0.30, -1.2)], 0.22, 0.07, "MAT_Bark", res_u=14, bevel_res=4, flute_amp=0.02)

    # Grand Sweeping Primary & Secondary Canopy Limbs Crowning the Entire Miniature!
    limbs = [
        {"pts": [(cx + 0.5, 9.6, cz + 0.5), (-1.2, 11.2, -1.2), (2.2, 11.8, 1.6), (5.4, 11.2, 4.0)], "r0": 0.52, "r1": 0.14, "crown": (4.2, 12.1, 3.2), "rad": 3.5},
        {"pts": [(cx + 0.6, 9.8, cz), (-0.4, 11.5, -3.5), (3.6, 12.0, -2.6), (6.8, 11.1, -1.2)], "r0": 0.48, "r1": 0.13, "crown": (5.6, 12.1, -1.5), "rad": 3.3},
        {"pts": [(cx + 0.4, 9.9, cz - 0.5), (-1.0, 11.8, -6.2), (2.2, 12.2, -7.0), (5.0, 11.5, -6.8)], "r0": 0.46, "r1": 0.12, "crown": (3.4, 12.4, -6.6), "rad": 3.2},
        {"pts": [(cx, 9.8, cz), (-3.8, 12.2, -4.2), (-2.5, 13.6, -3.5), (-1.4, 14.0, -2.8)], "r0": 0.54, "r1": 0.16, "crown": (-2.0, 14.0, -3.2), "rad": 3.7},
        {"pts": [(cx - 0.5, 9.8, cz - 0.5), (-6.4, 11.7, -6.4), (-8.5, 12.0, -7.8)], "r0": 0.46, "r1": 0.13, "crown": (-7.4, 12.7, -7.0), "rad": 3.4},
        {"pts": [(cx - 0.6, 9.6, cz + 0.2), (-7.0, 11.3, -2.0), (-9.0, 11.5, 1.4), (-8.8, 10.9, 4.4)], "r0": 0.46, "r1": 0.13, "crown": (-8.0, 11.9, 2.0), "rad": 3.3},
        {"pts": [(cx, 9.5, cz + 0.6), (-3.4, 11.2, -0.4), (-2.4, 11.6, 3.0), (-1.6, 11.0, 5.8)], "r0": 0.46, "r1": 0.13, "crown": (-2.2, 12.0, 3.8), "rad": 3.3},
        {"pts": [(cx - 0.2, 10.0, cz - 0.6), (-4.5, 12.3, -7.0), (-4.0, 13.0, -9.2)], "r0": 0.42, "r1": 0.12, "crown": (-4.0, 13.3, -8.2), "rad": 3.1},
    ]

    for li, limb in enumerate(limbs):
        make_tapered_tube(f"LimbMain_{li}", limb["pts"], limb["r0"], limb["r1"], "MAT_Bark", res_u=14, bevel_res=5, flute_amp=0.025)
        p_mid = limb["pts"][len(limb["pts"]) // 2]
        p_end = limb["pts"][-1]
        for s in range(3):
            tip = (
                (p_mid[0] * 0.4 + p_end[0] * 0.6) + rand(-2.2, 2.2),
                p_end[1] + rand(0.3, 1.6),
                (p_mid[2] * 0.4 + p_end[2] * 0.6) + rand(-2.2, 2.2),
            )
            make_tapered_tube(f"LimbFork_{li}_{s}", [p_mid, tip], limb["r0"] * 0.42, 0.065, "MAT_Bark", res_u=8, bevel_res=3)
            ANCHORS["canopy_puffs"].append({"center": list(tip), "radius": limb["rad"] * rand(0.46, 0.62)})

        ccx, ccy, ccz = limb["crown"]
        ANCHORS["canopy_puffs"].append({"center": [ccx, ccy, ccz], "radius": limb["rad"] * 0.68})
        for k in range(4):
            a = (k / 4) * math.tau + rand(-0.4, 0.4)
            d = limb["rad"] * rand(0.40, 0.64)
            ANCHORS["canopy_puffs"].append({
                "center": [ccx + math.cos(a) * d, ccy + rand(-0.42, 0.62), ccz + math.sin(a) * d],
                "radius": limb["rad"] * rand(0.38, 0.56),
            })

    # Sculpted Hanging Aerial Roots (fusing tree & architecture into one organic entity!)
    hug_roots = [
        [(1.5, 11.2, 1.2), (1.82, 8.0, 1.65), (1.86, 4.4, 1.72), (1.74, 1.8, 1.80), (1.48, 0.26, 2.15)],
        [(-1.8, 11.4, 1.4), (-2.1, 7.6, 1.78), (-2.4, 4.1, 1.85), (-2.2, 1.6, 1.88), (-1.95, 0.26, 2.25)],
        [(2.1, 11.6, -2.5), (1.88, 8.2, -3.2), (1.86, 4.8, -3.6), (1.88, 1.9, -3.9), (2.20, 0.26, -4.1)],
        [(-4.2, 11.2, 1.8), (-4.45, 7.4, 1.88), (-4.35, 3.8, 1.85), (-4.25, 1.3, 1.92), (-4.10, 0.26, 2.35)],
        [(-2.2, 11.6, -2.4), (-2.0, 8.2, -2.1), (-1.9, 4.6, -1.8), (-1.85, 1.5, -1.6), (-1.80, 0.32, -1.5)],
        [(-0.8, 11.8, -1.2), (-0.5, 8.0, -1.0), (-0.4, 4.4, -0.9), (-0.35, 1.6, -0.85), (-0.30, 0.34, -0.8)],
        [(-3.2, 11.0, -0.8), (-3.4, 7.2, -0.6), (-3.3, 3.8, -0.4), (-3.1, 1.2, -0.2), (-2.90, 0.32, 0.1)],
        [(-8.6, 11.2, 1.4), (-9.65, 7.5, 1.2), (-9.72, 4.2, 0.8), (-9.68, 1.4, 0.5), (-9.80, 0.26, 0.4)],
        [(1.8, 11.0, -6.5), (2.65, 7.4, -6.2), (2.85, 4.4, -6.0), (2.95, 1.8, -6.1), (3.05, 0.26, -6.0)],
    ]
    for i, pts in enumerate(hug_roots):
        make_tapered_tube(f"HugRoot_{i}", pts, rand(0.085, 0.13), rand(0.032, 0.055), "MAT_Bark", res_u=14, bevel_res=4, flute_amp=0.01)

    for i in range(38):
        limb = limbs[i % len(limbs)]
        bp = limb["pts"][min(len(limb["pts"]) - 1, 1 + (i % 3))]
        ax = bp[0] + rand(-2.3, 2.3)
        az = bp[2] + rand(-2.3, 2.3)
        ay = bp[1] - rand(0.1, 0.5)
        length = rand(3.2, 7.2)
        pts = [
            (ax, ay, az),
            (ax + rand(-0.22, 0.22), ay - length * 0.35, az + rand(-0.22, 0.22)),
            (ax + rand(-0.32, 0.32), ay - length * 0.72, az + rand(-0.32, 0.32)),
            (ax + rand(-0.26, 0.26), max(0.85, ay - length), az + rand(-0.26, 0.26)),
        ]
        make_tapered_tube(f"AirRoot_{i}", pts, rand(0.034, 0.052), 0.012, "MAT_AerialRoot", res_u=10, bevel_res=3)


# ============================================================================
# 5. SCULPTED STREET-CORNER HERO PROPS (All Modeled with Blender Bevel/Subsurf/Curves!)
# ============================================================================
def build_retro_car():
    """
    True Blender Subsurf + Crease Sculpted 1980s Japanese Compact Car (半埋入土中的旧汽车)
    with sculpted hood ridge, flared wheel arches, open greenhouse showing bucket seats &
    steering wheel, crooked headlight, treaded tires & roof garden!
    """
    cx, cy, cz = 8.35, -0.18, 1.05
    crot = (-0.08, -0.44, 0.13)
    R_car = Euler(crot, "XYZ").to_matrix()

    def cp(lx, ly, lz):
        v = Vector((cx, cy, cz)) + R_car @ Vector((lx, ly, lz))
        return (v.x, v.y, v.z)

    # Sculpted contoured lower car chassis with sloped hood & flared fenders!
    bm = bmesh.new()
    # Profile slices along car length Z (rear -1.94 -> front +1.96)
    z_slices = [
        (-1.92, 0.90, 0.34, 1.02),  # Rear tail
        (-1.45, 0.96, 0.32, 1.06),  # Rear fender flare
        (-0.85, 0.95, 0.32, 1.05),  # Mid door rear
        (0.62, 0.95, 0.32, 1.04),   # Base of windshield cowl
        (1.30, 0.96, 0.32, 0.97),   # Front fender flare
        (1.90, 0.91, 0.35, 0.87),   # Sloped nose
    ]
    rings = []
    for zl, hw, yb, yt in z_slices:
        # 8-point rounded-box automotive cross section (tucked sills, beltline shoulder, subtle hood crown!)
        pts_sec = [
            (-hw * 0.92, yb), (hw * 0.92, yb),
            (hw, yb + (yt - yb) * 0.35), (hw * 0.96, yt - 0.04),
            (hw * 0.55, yt + 0.025), (-hw * 0.55, yt + 0.025),
            (-hw * 0.96, yt - 0.04), (-hw, yb + (yt - yb) * 0.35),
        ]
        ring = [bm.verts.new(pt(*cp(px_s, py_s, zl))) for (px_s, py_s) in pts_sec]
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(len(r0)):
            bm.faces.new((r0[k], r0[(k + 1) % len(r0)], r1[(k + 1) % len(r1)], r1[k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    car_mesh = bpy.data.meshes.new("RetroCarBody")
    bm.to_mesh(car_mesh)
    bm.free()
    apply_cubic_uv(car_mesh, 0.35)
    car_obj = bpy.data.objects.new("RetroCarBody", car_mesh)
    link_obj(car_obj, "MAT_CarBody", smooth=True)
    # Apply gentle Subdivision Surface for silky automotive reflections!
    sub = car_obj.modifiers.new("Subsurf", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1

    # Rusted lower rocker sills & chrome/rust bumpers with rubber bumperettes
    make_beveled_box("CarRockerL", (0.12, 0.16, 3.62), cp(-0.92, 0.36, 0.0), "MAT_Rust", rot_t=crot, bevel=0.03)
    make_beveled_box("CarRockerR", (0.12, 0.16, 3.62), cp(0.92, 0.36, 0.0), "MAT_Rust", rot_t=crot, bevel=0.03)
    make_beveled_box("CarBumperF", (2.02, 0.17, 0.24), cp(0, 0.42, 2.02), "MAT_RustDark", rot_t=(crot[0], crot[1], crot[2] - 0.05), bevel=0.045, smooth=True)
    make_beveled_box("CarBumperR", (2.00, 0.17, 0.24), cp(0, 0.42, -2.00), "MAT_RustDark", rot_t=crot, bevel=0.045, smooth=True)

    # Contoured Cabin Roof + Sloped A/B/C Window Pillars (hollow cabin reveals interior!)
    make_beveled_box("CarRoofPanel", (1.64, 0.12, 2.06), cp(0, 1.58, -0.26), "MAT_CarRoof", rot_t=crot, bevel=0.045, bevel_segs=3, smooth=True)
    pillar_defs = [
        ("A_L", (-0.78, 1.00, 0.80), (-0.73, 1.56, 0.62), 0.052),
        ("A_R", (0.78, 1.00, 0.80), (0.73, 1.56, 0.62), 0.052),
        ("B_L", (-0.82, 1.00, -0.22), (-0.75, 1.56, -0.22), 0.048),
        ("B_R", (0.82, 1.00, -0.22), (0.75, 1.56, -0.22), 0.048),
        ("C_L", (-0.80, 1.00, -1.42), (-0.73, 1.56, -1.16), 0.078),
        ("C_R", (0.80, 1.00, -1.42), (0.73, 1.56, -1.16), 0.078),
    ]
    for ptag, p0, p1, pr in pillar_defs:
        make_tapered_tube(f"CarPillar_{ptag}", [cp(*p0), cp(*p1)], pr, pr * 0.9, "MAT_CarRoof", res_u=4, bevel_res=4)

    # Visible Car Interior: Curved Dashboard, Steering Wheel, & 2 Sculpted Bucket Seats!
    make_beveled_box("CarDash", (1.52, 0.34, 0.44), cp(0, 0.92, 0.56), "MAT_DarkMetal", rot_t=crot, bevel=0.05, smooth=True)
    # Steering wheel rim
    sw_pts = [cp(0.36 + math.cos(i / 14 * math.tau) * 0.17, 1.14 + math.sin(i / 14 * math.tau) * 0.14, 0.38 - math.sin(i / 14 * math.tau) * 0.09) for i in range(15)]
    make_tapered_tube("CarSteerWheel", sw_pts, 0.022, 0.022, "MAT_Rubber", res_u=12, bevel_res=3)
    for sx_s in (-0.38, 0.38):
        make_beveled_box(f"CarSeatBase_{sx_s}", (0.48, 0.16, 0.46), cp(sx_s, 0.72, -0.10), "MAT_SofaCloth", rot_t=crot, bevel=0.05, smooth=True)
        make_beveled_box(f"CarSeatBack_{sx_s}", (0.46, 0.56, 0.14), cp(sx_s, 1.04, -0.32), "MAT_SofaCloth", rot_t=(crot[0] - 0.18, crot[1], crot[2]), bevel=0.05, smooth=True)
        make_beveled_box(f"CarHeadrest_{sx_s}", (0.24, 0.18, 0.10), cp(sx_s, 1.38, -0.36), "MAT_SofaCloth", rot_t=crot, bevel=0.04, smooth=True)

    # Slatted Front Radiator Grille, Classic Round Headlights (one drooping!) & Side Mirror
    make_beveled_box("CarGrille", (1.16, 0.24, 0.08), cp(0, 0.68, 1.92), "MAT_DarkMetal", rot_t=crot, bevel=0.015)
    for gs in range(3):
        make_beveled_box(f"CarGrilleBar_{gs}", (1.10, 0.025, 0.10), cp(0, 0.62 + gs * 0.06, 1.93), "MAT_Steel", rot_t=crot, bevel=0.005)
    make_cylinder("CarHeadlightL", 0.16, 0.16, 0.10, 16, cp(-0.68, 0.68, 1.92), "MAT_CreamPaint", rot_t=(math.pi * 0.5 + crot[0], crot[1], crot[2]), bevel=0.02)
    make_cylinder("CarHeadlightR", 0.16, 0.16, 0.10, 16, cp(0.68, 0.64, 1.94), "MAT_RustDark", rot_t=(math.pi * 0.5 + 0.30, crot[1], crot[2] + 0.22), bevel=0.02)
    make_beveled_box("CarMirrorL", (0.16, 0.10, 0.08), cp(-0.96, 1.08, 0.52), "MAT_Rust", rot_t=crot, bevel=0.02)

    # 4 Sculpted Treaded Tires with Recessed Hubcaps (half-buried in dirt mound!)
    for wi, (wx, wz) in enumerate(((-0.96, 1.18), (0.96, 1.18), (-0.96, -1.16), (0.96, -1.16))):
        make_cylinder(f"CarTire_{wi}", 0.37, 0.37, 0.25, 18, cp(wx, 0.36, wz), "MAT_Rubber", rot_t=(crot[0], crot[1], crot[2] + math.pi * 0.5), bevel=0.05)
        make_cylinder(f"CarRim_{wi}", 0.20, 0.20, 0.27, 14, cp(wx, 0.36, wz), "MAT_Rust", rot_t=(crot[0], crot[1], crot[2] + math.pi * 0.5), bevel=0.02)
        make_cylinder(f"CarHub_{wi}", 0.09, 0.09, 0.29, 10, cp(wx, 0.36, wz), "MAT_Steel", rot_t=(crot[0], crot[1], crot[2] + math.pi * 0.5), bevel=0.015)

    # Sculpted Earth Mound sitting strictly ON TOP of Car Roof (flat underside — zero cabin poke!)
    bm_rs = bmesh.new()
    bmesh.ops.create_icosphere(bm_rs, subdivisions=2, radius=1.0)
    for v in bm_rs.verts:
        n = math.sin(v.co.x * 3.4 + 41) * math.cos(v.co.y * 3.1) * 0.14
        vz = 0.0 if v.co.z < 0 else v.co.z * (1.0 + n)
        v.co = Vector((v.co.x * 0.78 * (1.0 + n), v.co.y * 0.90 * (1.0 + n), vz * 0.24))
    rsm = bpy.data.meshes.new("CarRoofSoil")
    bm_rs.to_mesh(rsm)
    bm_rs.free()
    apply_cubic_uv(rsm, 0.5)
    rso = bpy.data.objects.new("CarRoofSoil", rsm)
    rso.location = pt(*cp(0, 1.63, -0.24))
    rso.rotation_euler = three_euler_to_blender(crot)
    link_obj(rso, "MAT_Soil", smooth=True)
    make_moss_bed("CarRoofMoss", cp(0.04, 1.78, -0.22), 0.72, 0.08, 0.82, bright=True)
    make_fern("CarRoofFern", cp(0.12, 1.78, 0.32), scale=0.76, fronds=7)
    make_grass_tuft("CarRoofGrass", cp(-0.32, 1.78, 0.18), blades=10, h_min=0.26, h_max=0.56)
    make_wildflowers("CarRoofFlw", cp(0.06, 1.80, -0.05), count=11, spread=0.62)
    ANCHORS["shrub_spots"].append({"pos": list(cp(-0.14, 1.82, -0.44)), "scale": 0.65})
    ANCHORS["shrub_spots"].append({"pos": list(cp(0.28, 1.80, -0.06)), "scale": 0.50})

    make_moss_bed("CarHoodMoss", cp(-0.10, 1.02, 1.30), 0.62, 0.08, 0.44, bright=True)
    make_wildflowers("CarHoodFlw", cp(0.10, 1.04, 1.36), count=6, spread=0.36)
    make_sculpted_rock("CarGroundSoil", (8.55, -0.14, 0.95), (2.25, 0.32, 2.75), "MAT_Soil", subdiv=2, disp=0.18, seed=42)
    make_moss_bed("CarGroundMoss", (8.45, 0.08, 0.85), 1.95, 0.10, 2.25, bright=False)
    make_grass_tuft("CarSideGrass1", (7.1, 0.08, 2.4), blades=10, h_min=0.30, h_max=0.62)
    make_grass_tuft("CarSideGrass2", (9.7, 0.08, -0.6), blades=9, h_min=0.28, h_max=0.56)


def build_street_props():
    # --- 5.1 Broken Overpass Remnant (断裂的天桥残段 with T-Girders, Rebar & Handrail!) ---
    make_cylinder("OverpassPier", 0.68, 0.80, 4.45, 16, (-10.1, 2.22, 7.2), "MAT_Concrete", bevel=0.04)
    make_beveled_box("OverpassPierCap", (1.72, 0.54, 3.32), (-10.1, 4.30, 7.2), "MAT_ConcreteSlab", bevel=0.045)
    # 3 Longitudinal Concrete T-Girder Beams underneath the broken deck!
    for gz in (6.15, 7.20, 8.25):
        make_beveled_box(f"OverpassGirder_{gz}", (6.8, 0.46, 0.34), (-8.55, 4.35, gz), "MAT_ConcreteSlab", bevel=0.025)
    # Jagged snapped overpass deck
    deck_pts = [(-12.0, 8.75), (-4.9, 8.75), (-5.5, 7.85), (-4.6, 7.05), (-5.3, 6.25), (-4.8, 5.65), (-12.0, 5.65)]
    make_extruded_slab("OverpassDeck", deck_pts, y_bot=4.52, thickness=0.48, mat_name="MAT_ConcreteSlab", jagged_displace=0.05, bevel=0.025)
    make_beveled_box("OverpassAsphalt", (6.8, 0.08, 2.55), (-8.55, 5.02, 7.2), "MAT_Asphalt", bevel=0.01)
    # Molded jersey barriers & tubular rusted steel guardrails
    make_beveled_box("OverpassCurbN", (6.9, 0.46, 0.26), (-8.5, 5.23, 5.75), "MAT_Concrete", bevel=0.03)
    make_beveled_box("OverpassCurbS", (6.6, 0.46, 0.26), (-8.65, 5.23, 8.65), "MAT_Concrete", bevel=0.03)
    make_cylinder("OverpassRailN", 0.032, 0.032, 6.65, 8, (-8.6, 5.88, 5.75), "MAT_Rust", rot_t=(0, 0, math.pi * 0.5))
    make_cylinder("OverpassRailS", 0.032, 0.032, 6.35, 8, (-8.75, 5.88, 8.65), "MAT_Rust", rot_t=(0, 0, math.pi * 0.5))
    for i, px_o in enumerate([-11.6 + k * 0.95 for k in range(7)]):
        make_cylinder(f"OverPostN_{i}", 0.025, 0.025, 0.48, 6, (px_o, 5.65, 5.75), "MAT_RustDark")
        make_cylinder(f"OverPostS_{i}", 0.025, 0.025, 0.48, 6, (px_o, 5.65, 8.65), "MAT_RustDark")
    # 15 Twisted Exposed Steel Rebar Rods jutting out of the fractured deck snap!
    for i in range(15):
        rz = 5.78 + i * 0.205
        rx = -4.95 + rand(-0.32, 0.20)
        ln = rand(0.68, 1.42)
        make_tapered_tube(f"OverRebar_{i}", [(rx, 4.76, rz), (rx + ln * 0.5, 4.66, rz + rand(-0.1, 0.1)), (rx + ln, 4.22 - rand(0.1, 0.48), rz + rand(-0.18, 0.18))], 0.026, 0.022, "MAT_Rust", res_u=6, bevel_res=3)
    make_moss_bed("OverMoss1", (-6.2, 5.08, 7.0), 1.18, 0.09, 1.02, bright=True)
    make_moss_bed("OverMoss2", (-9.2, 5.08, 6.4), 1.08, 0.09, 0.85, bright=False)
    make_fern("OverFern", (-5.8, 5.08, 7.1), scale=0.95, fronds=8)
    make_grass_tuft("OverGrass", (-7.8, 5.08, 7.8), blades=12, h_min=0.30, h_max=0.65)
    make_wildflowers("OverFlw", (-6.8, 5.08, 7.6), count=10, spread=1.0)
    ANCHORS["shrub_spots"].append({"pos": [-6.6, 5.12, 6.3], "scale": 0.66})
    for v in range(7):
        vz = 5.75 + v * 0.48
        vlen = rand(1.6, 3.2)
        vpts = [(-5.0, 4.95, vz), (-4.75, 4.95 - vlen * 0.45, vz + rand(-0.2, 0.2)), (-4.85, 4.95 - vlen, vz + rand(-0.3, 0.3))]
        make_tapered_tube(f"OverVine_{v}", vpts, 0.024, 0.012, "MAT_AerialRoot", res_u=8, bevel_res=3)
        ANCHORS["wire_vines"].append({"points": [list(p) for p in vpts], "count": 4})

    # --- 5.2 Tilted Streetlamp & Japanese Traffic Light (歪斜路灯与红绿灯，灯罩碎裂) ---
    tx, ty, tz = 3.95, 0.24, 3.95
    trot = (0.14, -math.pi * 0.25, -0.11)
    R_tf = Euler(trot, "XYZ").to_matrix()

    def tfp(lx, ly, lz):
        v = Vector((tx, ty, tz)) + R_tf @ Vector((lx, ly, lz))
        return (v.x, v.y, v.z)

    # Flanged tapered steel pole & gooseneck cobra streetlamp
    make_cylinder("TrafficBaseFlange", 0.24, 0.26, 0.10, 12, tfp(0, 0.05, 0), "MAT_RustDark", rot_t=trot, bevel=0.015)
    make_cylinder("TrafficCollar", 0.17, 0.21, 0.45, 12, tfp(0, 0.28, 0), "MAT_RustDark", rot_t=trot, bevel=0.015)
    make_cylinder("TrafficPole", 0.095, 0.14, 6.85, 14, tfp(0, 3.45, 0), "MAT_Steel", rot_t=trot)
    make_tapered_tube("LampGooseneck", [tfp(0, 6.75, 0), tfp(0.55, 7.30, 0.35), tfp(1.45, 7.46, 0.72), tfp(2.08, 7.30, 0.96)], 0.055, 0.042, "MAT_Steel", res_u=12, bevel_res=4)
    # Sculpted cobra-head streetlamp housing hanging askew + broken diffuser
    lpos = tfp(2.14, 7.20, 1.00)
    make_beveled_box("LampHead", (0.64, 0.18, 0.34), lpos, "MAT_CreamPaint", rot_t=(0.18, -0.35, -0.30), bevel=0.06, bevel_segs=3, smooth=True)
    make_sculpted_rock("LampGlass", (lpos[0], lpos[1] - 0.10, lpos[2]), (0.20, 0.09, 0.13), "MAT_GlassBroken", subdiv=1, disp=0.14, seed=7)

    # Cantilever Traffic Signal Mast Arm (exact pole-to-signal tube!) & Detailed 3-Light Housing!
    make_tapered_tube("SignalArm", [tfp(0, 4.95, 0), tfp(2.75, 4.95, 0.04)], 0.064, 0.048, "MAT_Steel", res_u=6, bevel_res=4)
    make_tapered_tube("SignalBrace", [tfp(0, 4.35, 0), tfp(0.95, 4.95, 0.01)], 0.028, 0.024, "MAT_RustDark", res_u=4, bevel_res=3)
    spos = tfp(2.25, 4.82, 0.14)
    srot = (trot[0] + 0.12, trot[1] + 0.15, trot[2] - 0.18)
    R_sg = Euler(srot, "XYZ").to_matrix()

    def sgp(lx, ly, lz):
        v = Vector(spos) + R_sg @ Vector((lx, ly, lz))
        return (v.x, v.y, v.z)

    make_beveled_box("SignalBox", (1.42, 0.46, 0.34), spos, "MAT_Steel", rot_t=srot, bevel=0.04)
    # 3 recessed colored glass lenses + thin curved half-cylinder visors (center visor cracked & drooping!)
    lens_specs = [(-0.42, "MAT_TrafficGreenOff", 0.0), (0.0, "MAT_TrafficAmber", 0.36), (0.42, "MAT_TrafficRed", -0.10)]
    for lx, lmat, droop in lens_specs:
        make_cylinder(f"SigLens_{lmat}", 0.145, 0.145, 0.05, 16, sgp(lx, 0, 0.16), lmat, rot_t=(srot[0] + math.pi * 0.5, srot[1], srot[2]))
        # Thin half-arch visor hood!
        bm_v = bmesh.new()
        segs_v = 10
        v_len = 0.20 if droop > 0.2 else 0.28
        for s in range(segs_v + 1):
            a = -0.15 + (s / segs_v) * (math.pi + 0.30)
            r_in, r_out = 0.155, 0.172
            p0 = sgp(lx + math.cos(a) * r_in, math.sin(a) * r_in, 0.16)
            p1 = sgp(lx + math.cos(a) * r_in, math.sin(a) * r_in - droop * 0.18, 0.16 + v_len)
            p2 = sgp(lx + math.cos(a) * r_out, math.sin(a) * r_out - droop * 0.18, 0.16 + v_len)
            p3 = sgp(lx + math.cos(a) * r_out, math.sin(a) * r_out, 0.16)
            bm_v.verts.new(pt(*p0))
            bm_v.verts.new(pt(*p1))
            bm_v.verts.new(pt(*p2))
            bm_v.verts.new(pt(*p3))
        bm_v.verts.ensure_lookup_table()
        for s in range(segs_v):
            b0 = s * 4
            b1 = (s + 1) * 4
            bm_v.faces.new((bm_v.verts[b0], bm_v.verts[b0 + 1], bm_v.verts[b1 + 1], bm_v.verts[b1]))
            bm_v.faces.new((bm_v.verts[b0 + 2], bm_v.verts[b0 + 3], bm_v.verts[b1 + 3], bm_v.verts[b1 + 2]))
            bm_v.faces.new((bm_v.verts[b0 + 1], bm_v.verts[b0 + 2], bm_v.verts[b1 + 2], bm_v.verts[b1 + 1]))
        bmesh.ops.recalc_face_normals(bm_v, faces=bm_v.faces)
        vm = bpy.data.meshes.new(f"SigVisor_{lmat}")
        bm_v.to_mesh(vm)
        bm_v.free()
        link_obj(bpy.data.objects.new(f"SigVisor_{lmat}", vm), "MAT_RustDark" if droop > 0.2 else "MAT_DarkMetal", smooth=True)

    ANCHORS["traffic_signal_pos"] = list(sgp(0.0, 0.0, 0.35))
    # Climbing vine around traffic pole
    tp_vine = [(3.82, 0.26, 4.05), (4.12, 1.4, 3.85), (4.08, 2.7, 4.25), (4.32, 3.9, 4.18)]
    make_tapered_tube("TrafficVine", tp_vine, 0.030, 0.014, "MAT_AerialRoot", res_u=12, bevel_res=3)
    ANCHORS["wire_vines"].append({"points": [list(p) for p in tp_vine], "count": 7})

    # --- 5.3 Rusted Bus Stop Sign & Slatted Park Bench (锈蚀公交站牌与长椅) ---
    bx, by, bz = 1.55, 0.24, 3.95
    brot = (0.06, 0.08, -0.09)
    R_bs = Euler(brot, "XYZ").to_matrix()
    def bsp(lx, ly, lz):
        v = Vector((bx, by, bz)) + R_bs @ Vector((lx, ly, lz))
        return (v.x, v.y, v.z)
    make_cylinder("BusBase", 0.26, 0.32, 0.16, 14, bsp(0, 0.08, 0), "MAT_ConcreteSlab", rot_t=brot, bevel=0.025)
    make_cylinder("BusPost", 0.036, 0.042, 2.40, 10, bsp(0, 1.24, 0), "MAT_Rust", rot_t=brot)
    make_cylinder("BusDiscRim", 0.35, 0.35, 0.06, 22, bsp(0, 2.40, 0), "MAT_RustDark", rot_t=(brot[0] + math.pi * 0.5, brot[1], brot[2]), bevel=0.012)
    make_disc_uv("BusSignF", 0.32, 22, bsp(0, 2.40, 0.034), "MAT_BusStopSign", rot_t=brot)
    make_disc_uv("BusSignB", 0.32, 22, bsp(0, 2.40, -0.034), "MAT_BusStopSign", rot_t=(brot[0], brot[1] + math.pi, brot[2]))
    make_beveled_box("BusTimeFrame", (0.46, 0.56, 0.06), bsp(0, 1.48, 0.03), "MAT_Rust", rot_t=brot, bevel=0.012)
    make_beveled_box("BusTimePaper", (0.38, 0.46, 0.03), bsp(0, 1.48, 0.055), "MAT_CreamPaint", rot_t=brot, bevel=0.005)
    make_moss_bed("BusMoss", (1.55, 0.28, 3.95), 0.34, 0.08, 0.34, bright=True)

    # Slatted Cast-Iron Waiting Bench
    for i, sz_b in enumerate((-0.14, 0.02, 0.18)):
        make_beveled_box(f"BenchSeat_{i}", (1.58, 0.055, 0.13), (-0.25, 0.72, 3.55 + sz_b), "MAT_Wood", bevel=0.012)
    for i, sy_b in enumerate((0.94, 1.12)):
        make_beveled_box(f"BenchBack_{i}", (1.58, 0.13, 0.05), (-0.25, sy_b, 3.30 - i * 0.04), "MAT_Wood", rot_t=(0.20, 0, 0), bevel=0.012)
    for lx in (-0.87, 0.37):
        make_tapered_tube(f"BenchArm_{lx}", [(lx, 0.24, 3.74), (lx, 0.72, 3.76), (lx, 0.88, 3.70), (lx, 0.88, 3.34), (lx, 1.22, 3.22)], 0.032, 0.028, "MAT_RustDark", res_u=10, bevel_res=3)
        make_cylinder(f"BenchLegB_{lx}", 0.028, 0.028, 0.50, 8, (lx, 0.49, 3.36), "MAT_RustDark")

    # --- 5.4 Shattered Japanese Drink Vending Machine (30+ 3D Cans/Bottles & Weeds Inside!) ---
    vx, vy, vz = -3.35, 0.24, 2.32
    vrot = (0.03, 0.06, -0.04)
    R_v = Euler(vrot, "XYZ").to_matrix()
    def vp(lx, ly, lz):
        v = Vector((vx, vy, vz)) + R_v @ Vector((lx, ly, lz))
        return (v.x, v.y, v.z)

    make_beveled_box("VendCabinet", (1.26, 2.14, 0.78), vp(0, 1.07, 0), "MAT_CreamPaint", rot_t=vrot, bevel=0.04)
    make_beveled_box("VendRustSkirt", (1.28, 0.24, 0.80), vp(0, 0.12, 0), "MAT_Rust", rot_t=vrot, bevel=0.02)
    make_plane_uv("VendFrontFace", 1.20, 2.06, vp(0, 1.07, 0.394), "MAT_VendingFront", rot_t=vrot)
    # Recessed showcase interior + 3 shelves of sculpted 3D drink cans (some knocked sideways!)
    make_beveled_box("VendBay", (1.02, 0.90, 0.24), vp(0, 1.32, 0.28), "MAT_DarkMetal", rot_t=vrot, bevel=0.015)
    for row in range(3):
        sy_r = 0.98 + row * 0.29
        make_beveled_box(f"VendShelf_{row}", (0.96, 0.025, 0.20), vp(0, sy_r, 0.33), "MAT_Steel", rot_t=vrot, bevel=0.005)
        for col in range(6):
            if RNG.random() < 0.16:
                continue
            tilt_z = rand(-0.4, 0.4) if (row == 0 and col in (1, 2)) else rand(-0.08, 0.08)
            make_cylinder(
                f"VendCan_{row}_{col}",
                0.038,
                0.038,
                0.135,
                8,
                vp(-0.38 + col * 0.15, sy_r + 0.08, 0.35),
                PROP_MATS[(row * 6 + col) % len(PROP_MATS)],
                rot_t=(vrot[0], vrot[1], vrot[2] + tilt_z),
                bevel=0.006,
            )
    # Shattered jagged glass shards + weeds/ferns/flowers sprouting out of display & pickup chute!
    make_glass_shard_v = lambda tag, pts_l, p_l: link_obj(
        bpy.data.objects.new(tag, (lambda m: (m.from_pydata([pt(*vp(*q)) for q in pts_l], [], [tuple(range(len(pts_l)))]), m)[1])(bpy.data.meshes.new(tag))),
        "MAT_GlassBroken",
        no_outline=True,
    )
    make_glass_shard_v("VendShard1", [(-0.50, 0.88, 0.41), (-0.08, 0.88, 0.41), (-0.34, 1.24, 0.41), (-0.50, 1.42, 0.41)], (0, 0, 0))
    make_glass_shard_v("VendShard2", [(0.50, 1.74, 0.41), (0.12, 1.74, 0.41), (0.36, 1.42, 0.41), (0.50, 1.26, 0.41)], (0, 0, 0))
    make_moss_bed("VendMossIn", vp(-0.18, 0.94, 0.39), 0.32, 0.08, 0.20, bright=True)
    make_fern("VendFernIn", vp(-0.12, 0.95, 0.41), scale=0.66, fronds=6)
    make_grass_tuft("VendWeedsIn", vp(0.18, 0.92, 0.41), blades=10, h_min=0.26, h_max=0.52)
    make_wildflowers("VendFlwIn", vp(0.04, 1.00, 0.44), count=6, spread=0.30)
    make_grass_tuft("VendChuteWeeds", vp(-0.15, 0.32, 0.42), blades=8, h_min=0.24, h_max=0.45)
    make_moss_bed("VendRoofMoss", vp(0.22, 2.15, 0.0), 0.42, 0.08, 0.30, bright=True)

    # Classic Japanese Recycling Bin beside Vending Machine + Corner Pedestrian Bollards
    make_beveled_box("RecycBin", (0.48, 0.86, 0.42), (-2.35, 0.67, 2.38), "MAT_Steel", rot_t=(0, -0.08, 0), bevel=0.03)
    make_beveled_box("RecycBase", (0.50, 0.12, 0.44), (-2.35, 0.30, 2.38), "MAT_Rust", rot_t=(0, -0.08, 0), bevel=0.015)
    for hx in (-0.11, 0.11):
        make_cylinder(f"RecycHole_{hx}", 0.075, 0.075, 0.05, 12, (-2.35 + hx, 0.96, 2.58), "MAT_DarkMetal", rot_t=(math.pi * 0.5, -0.08, 0))
    for i, (blx, blz) in enumerate(((3.95, 1.9), (3.55, 2.95), (2.75, 3.72))):
        make_cylinder(f"Bollard_{i}", 0.052, 0.058, 0.72, 10, (blx, 0.60, blz), "MAT_CreamPaint", rot_t=(rand(-0.07, 0.07), 0, rand(-0.07, 0.07)), bevel=0.02)
        make_cylinder(f"BollardBand_{i}", 0.058, 0.058, 0.08, 10, (blx, 0.86, blz), "MAT_Rust")

    # --- 5.5 Vine-Engulfed Corrugated Newsstand Kiosk (被藤蔓吞没的报刊亭) ---
    kx, ky, kz = 3.15, 0.24, -6.2
    make_beveled_box("KioskBody", (1.48, 2.38, 2.54), (kx, ky + 1.19, kz), "MAT_KioskGreen", bevel=0.035)
    make_beveled_box("KioskWinRecess", (0.26, 1.12, 2.02), (kx + 0.68, ky + 1.44, kz), "MAT_DarkMetal", bevel=0.015)
    make_beveled_box("KioskCounter", (0.48, 0.08, 2.28), (kx + 0.82, ky + 0.88, kz), "MAT_Wood", bevel=0.02)
    for m in range(7):
        mz = -0.88 + m * 0.29
        make_beveled_box(f"KioskMag_{m}", (0.24, rand(0.06, 0.16), 0.22), (kx + 0.82, ky + 0.96, kz + mz), PROP_MATS[m % len(PROP_MATS)], rot_t=(0, rand(-0.2, 0.2), 0), bevel=0.008)
    make_beveled_box("KioskRoof", (2.02, 0.12, 2.76), (kx + 0.22, ky + 2.48, kz), "MAT_Rust", rot_t=(0, 0, -0.18), bevel=0.02)
    make_plane_uv("KioskSignFace", 2.26, 0.44, (kx + 1.24, ky + 2.30, kz), "MAT_KioskSign", rot_t=(0, math.pi * 0.5, 0))
    make_moss_bed("KioskMoss1", (kx + 0.15, ky + 2.55, kz - 0.4), 0.82, 0.09, 1.00, bright=True)
    make_moss_bed("KioskMoss2", (kx + 0.25, ky + 2.53, kz + 0.65), 0.72, 0.09, 0.75, bright=False)
    make_fern("KioskFern", (kx + 0.18, ky + 2.57, kz + 0.35), scale=0.82, fronds=7)
    ANCHORS["shrub_spots"].append({"pos": [kx + 0.10, ky + 2.58, kz - 0.35], "scale": 0.58})
    ANCHORS["wall_vines"].append({"p0": [3.96, 0.5, -7.5], "p1": [3.96, 2.6, -4.9], "normal": "+X", "count": 40, "boug": True})
    ANCHORS["wall_vines"].append({"p0": [2.45, 0.6, -4.88], "p1": [3.9, 2.5, -4.88], "normal": "+Z", "count": 20, "boug": False})

    # --- 5.6 Fallen Pillar Billboard (倒地的立柱广告牌, retro summer cider poster facing skyward!) ---
    make_cylinder("BBPedestal", 0.36, 0.44, 0.54, 14, (9.8, 0.27, -8.8), "MAT_ConcreteSlab", bevel=0.03)
    make_cylinder("BBStub", 0.13, 0.14, 0.44, 10, (9.8, 0.62, -8.8), "MAT_RustDark", rot_t=(0.35, 0, 0.22))
    bbx, bby, bbz = 8.25, 0.28, -6.95
    bbrot = (-1.38, -0.46, 0.06)
    R_bb = Euler(bbrot, "XYZ").to_matrix()
    def bbp(lx, ly, lz):
        v = Vector((bbx, bby, bbz)) + R_bb @ Vector((lx, ly, lz))
        return (v.x, v.y, v.z)
    make_tapered_tube("BBPole", [bbp(0, -1.95, 0), bbp(0, 0.05, 0)], 0.12, 0.10, "MAT_Rust", res_u=6, bevel_res=4)
    make_beveled_box("BBFrame", (3.48, 1.80, 0.18), bbp(0, 0.85, 0), "MAT_RustDark", rot_t=bbrot, bevel=0.025)
    make_plane_uv("BBAdFront", 3.28, 1.62, bbp(0, 0.85, 0.098), "MAT_BillboardAd", rot_t=bbrot)
    make_grass_tuft("BBGrass", (7.6, 0.01, -5.8), blades=10, h_min=0.28, h_max=0.56)
    make_moss_bed("BBMoss", (8.7, 0.08, -7.3), 0.62, 0.08, 0.52, bright=True)
    ANCHORS["wall_vines"].append({"p0": [7.2, 0.25, -7.2], "p1": [9.2, 0.85, -6.4], "normal": "top", "count": 16, "boug": False})

    # --- 5.7 Detailed Vintage Japanese Mamachari Bicycle (生锈的自行车) & Stacked Tires ---
    bkx, bky, bkz = -5.35, 0.24, 3.85
    bkrot = (-0.26, 0.42, 0.08)
    R_bk = Euler(bkrot, "XYZ").to_matrix()
    def bkp(lx, ly, lz):
        v = Vector((bkx, bky, bkz)) + R_bk @ Vector((lx, ly, lz))
        return (v.x, v.y, v.z)

    for tag, wx in (("R", -0.62), ("F", 0.62)):
        # Sculpted tire & alloy rim & curved mudguard fender!
        t_pts = [bkp(wx + math.cos(i / 20 * math.tau) * 0.38, 0.40 + math.sin(i / 20 * math.tau) * 0.38, 0) for i in range(21)]
        make_tapered_tube(f"BikeTire_{tag}", t_pts, 0.036, 0.036, "MAT_Rubber", res_u=16, bevel_res=4)
        fend_pts = [bkp(wx + math.cos(a) * 0.42, 0.40 + math.sin(a) * 0.42, 0) for a in [0.4 + k / 10 * 2.3 for k in range(11)]]
        make_tapered_tube(f"BikeFender_{tag}", fend_pts, 0.026, 0.026, "MAT_RustDark", res_u=10, bevel_res=3)
        make_cylinder(f"BikeHub_{tag}", 0.045, 0.045, 0.12, 8, bkp(wx, 0.40, 0), "MAT_Steel", rot_t=(bkrot[0] + math.pi * 0.5, bkrot[1], bkrot[2]))
        for s in range(6):
            a = (s / 6) * math.pi
            make_tapered_tube(f"BikeSpoke_{tag}_{s}", [bkp(wx - math.cos(a) * 0.36, 0.40 - math.sin(a) * 0.36, 0), bkp(wx + math.cos(a) * 0.36, 0.40 + math.sin(a) * 0.36, 0)], 0.007, 0.007, "MAT_Steel", res_u=2, bevel_res=2)

    # Curved step-through mamachari frame, fork, handlebars with grips, spring saddle & wire basket!
    make_tapered_tube("BikeFrameLow", [bkp(-0.62, 0.40, 0), bkp(-0.04, 0.42, 0), bkp(0.24, 0.62, 0), bkp(0.46, 0.88, 0)], 0.026, 0.024, "MAT_Rust", res_u=10, bevel_res=4)
    make_tapered_tube("BikeSeatTube", [bkp(-0.62, 0.40, 0), bkp(-0.14, 0.88, 0), bkp(-0.04, 0.42, 0)], 0.024, 0.024, "MAT_Rust", res_u=8, bevel_res=3)
    make_tapered_tube("BikeFork", [bkp(0.62, 0.40, 0), bkp(0.45, 1.06, 0)], 0.024, 0.022, "MAT_Rust", res_u=6, bevel_res=3)
    make_tapered_tube("BikeHandlebar", [bkp(0.32, 1.04, -0.34), bkp(0.46, 1.10, -0.18), bkp(0.46, 1.08, 0), bkp(0.46, 1.10, 0.18), bkp(0.32, 1.04, 0.34)], 0.018, 0.018, "MAT_Steel", res_u=12, bevel_res=3)
    make_beveled_box("BikeSaddle", (0.28, 0.08, 0.18), bkp(-0.16, 0.96, 0), "MAT_WoodDark", rot_t=bkrot, bevel=0.03, smooth=True)
    make_beveled_box("BikeBasket", (0.28, 0.24, 0.34), bkp(0.66, 0.90, 0), "MAT_RustDark", rot_t=bkrot, bevel=0.015)
    make_moss_bed("BikeBasketMoss", bkp(0.66, 1.04, 0), 0.18, 0.07, 0.20, bright=True)
    make_wildflowers("BikeBasketFlw", bkp(0.66, 1.05, 0), count=5, spread=0.14)

    # Molded Treaded Stacked Car Tires near Overpass Pier
    def build_tread_tire(tag, pos, rot):
        R_tr = Euler(rot, "XYZ").to_matrix()
        pts = [tuple(Vector(pos) + R_tr @ Vector((math.cos(i / 22 * math.tau) * 0.42, math.sin(i / 22 * math.tau) * 0.42, 0))) for i in range(23)]
        make_tapered_tube(tag, pts, 0.168, 0.168, "MAT_Rubber", res_u=18, bevel_res=6, flute_amp=0.012)

    build_tread_tire("Tire1", (-8.20, 0.17, 5.15), (math.pi * 0.5, 0, 0))
    build_tread_tire("Tire2", (-8.12, 0.47, 5.08), (math.pi * 0.5 + 0.05, 0.1, 0))
    build_tread_tire("Tire3", (-8.24, 0.77, 5.18), (math.pi * 0.5 - 0.06, -0.1, 0))
    build_tread_tire("Tire4", (-7.35, 0.42, 5.35), (0.22, 0.48, 0.34))
    make_moss_bed("TireMoss", (-8.20, 0.90, 5.15), 0.34, 0.08, 0.34, bright=True)
    make_grass_tuft("TireGrass", (-8.20, 0.90, 5.15), blades=10, h_min=0.28, h_max=0.58)
    make_wildflowers("TireFlw", (-8.20, 0.92, 5.15), count=6, spread=0.26)

    # --- 5.8 Overturned Japanese Striped Road Barriers (翻倒的路障) ---
    for tag, pos, rot in (("A", (-5.2, 0.14, 8.9), (1.44, 0.55, 0.12)), ("B", (6.7, 0.14, 5.0), (-1.42, -0.78, 0.08))):
        R_br = Euler(rot, "XYZ").to_matrix()
        def brp(lx, ly, lz):
            v = Vector(pos) + R_br @ Vector((lx, ly, lz))
            return (v.x, v.y, v.z)
        make_beveled_box(f"BarBoard_{tag}", (1.66, 0.25, 0.08), brp(0, 0.72, 0), "MAT_HazardYellow", rot_t=rot, bevel=0.015)
        for idx, sx_b in enumerate((-0.62, -0.30, 0.02, 0.34, 0.64)):
            make_beveled_box(f"BarStripe_{tag}_{idx}", (0.13, 0.26, 0.092), brp(sx_b, 0.72, 0), "MAT_DarkMetal", rot_t=(rot[0], rot[1], rot[2] + 0.32), bevel=0.005)
        make_beveled_box(f"BarLow_{tag}", (1.56, 0.14, 0.07), brp(0, 0.40, 0), "MAT_CreamPaint", rot_t=rot, bevel=0.012)
        for lx in (-0.66, 0.66):
            make_tapered_tube(f"BarLeg_{tag}_{lx}", [brp(lx, 0, 0.28), brp(lx, 0.94, 0), brp(lx, 0, -0.28)], 0.028, 0.028, "MAT_Rust", res_u=6, bevel_res=3)

    # --- 5.9 Moss-Covered Stone Steps & Raised Brick Flowerbed (苔藓石阶与花坛) ---
    make_beveled_box("Step1", (2.06, 0.14, 0.96), (-6.0, 0.26, 2.36), "MAT_ConcreteSlab", bevel=0.028)
    make_beveled_box("Step2", (1.94, 0.14, 0.64), (-6.0, 0.38, 2.16), "MAT_ConcreteSlab", bevel=0.028)
    make_beveled_box("Step3", (1.86, 0.14, 0.36), (-6.0, 0.50, 1.96), "MAT_ConcreteSlab", bevel=0.028)
    make_moss_bed("StepMoss1", (-6.7, 0.36, 2.65), 0.40, 0.08, 0.30, bright=True)
    make_moss_bed("StepMoss2", (-5.2, 0.44, 2.32), 0.36, 0.08, 0.26, bright=False)
    make_grass_tuft("StepGrass", (-6.8, 0.32, 2.72), blades=8, h_min=0.22, h_max=0.44)

    make_beveled_box("FlowerbedWall", (2.66, 0.56, 1.50), (-8.6, 0.52, 2.85), "MAT_Brick", bevel=0.03)
    make_beveled_box("FlowerbedCap", (2.80, 0.11, 1.62), (-8.6, 0.80, 2.85), "MAT_ConcreteSlab", bevel=0.025)
    make_beveled_box("FlowerbedSoil", (2.40, 0.14, 1.22), (-8.6, 0.80, 2.85), "MAT_Soil", bevel=0.02)
    make_moss_bed("FbMoss1", (-9.2, 0.88, 2.95), 0.62, 0.09, 0.48, bright=True)
    make_moss_bed("FbMoss2", (-7.9, 0.88, 2.75), 0.55, 0.09, 0.45, bright=False)
    make_fern("FbFern1", (-9.1, 0.88, 2.65), scale=0.95, fronds=8)
    make_fern("FbFern2", (-8.1, 0.88, 3.05), scale=0.88, fronds=7)
    make_wildflowers("FbFlw", (-8.6, 0.88, 2.85), count=13, spread=0.92)
    ANCHORS["shrub_spots"].append({"pos": [-9.25, 0.92, 2.65], "scale": 0.72})

    # --- 5.10 Pushed-Open Cast-Iron Manhole Cover (被顶开的井盖) ---
    mhx, mhz = 6.0, 8.3
    make_cylinder("ManholePit", 0.64, 0.64, 0.10, 22, (mhx, -0.02, mhz), "MAT_DarkMetal")
    ring_mh = [(mhx + math.cos(i / 22 * math.tau) * 0.66, 0.03, mhz + math.sin(i / 22 * math.tau) * 0.66) for i in range(23)]
    make_tapered_tube("ManholeCollar", ring_mh, 0.055, 0.055, "MAT_RustDark", res_u=16, bevel_res=4)
    make_cylinder("ManholeLid", 0.62, 0.62, 0.09, 22, (mhx + 0.48, 0.22, mhz + 0.24), "MAT_RustDark", rot_t=(0.22, 0.40, -0.48), bevel=0.018)
    make_beveled_box("ManholeRib1", (0.96, 0.03, 0.08), (mhx + 0.48, 0.26, mhz + 0.24), "MAT_Rust", rot_t=(0.22, 0.40, -0.48), bevel=0.008)
    make_beveled_box("ManholeRib2", (0.08, 0.03, 0.96), (mhx + 0.48, 0.26, mhz + 0.24), "MAT_Rust", rot_t=(0.22, 0.40, -0.48), bevel=0.008)
    make_tapered_tube("ManholeRoot", [(mhx - 0.1, -0.25, mhz - 0.08), (mhx + 0.06, 0.36, mhz + 0.04), (mhx + 0.28, 0.58, mhz + 0.14), (mhx + 0.45, 0.28, mhz + 0.52)], 0.16, 0.048, "MAT_Bark", res_u=12, bevel_res=4, flute_amp=0.015)
    make_fern("ManholeFern", (mhx - 0.08, 0.04, mhz - 0.05), scale=0.84, fronds=7)
    make_moss_bed("ManholeMoss", (mhx - 0.15, 0.05, mhz + 0.15), 0.40, 0.08, 0.36, bright=True)

    # --- 5.11 Sculpted River Pebbles, Reeds, Cattails & Multi-Petal Water Lilies (潭边鹅卵石与水生植物) ---
    for i in range(34):
        a = (i / 34) * math.tau + rand(-0.1, 0.1)
        px_p = 1.6 + math.cos(a) * (2.34 + rand(-0.24, 0.26))
        pz_p = 8.8 + math.sin(a) * (1.86 + rand(-0.20, 0.24))
        sc = rand(0.15, 0.35)
        make_sculpted_rock(f"PondPeb_{i}", (px_p, 0.04, pz_p), (sc * 1.35, sc * 0.62, sc), PEBBLE_MATS[i % len(PEBBLE_MATS)], subdiv=2, disp=0.14, seed=i * 5)
        if i % 4 == 0:
            make_moss_bed(f"PondRimMoss_{i}", (px_p * 0.99, 0.08, pz_p * 0.99), sc * 0.95, 0.07, sc * 0.85, i % 8 == 0)
    # Underwater visible smooth river cobbles!
    for i in range(18):
        a = rand(0, math.tau)
        d = rand(0.15, 1.55)
        sc = rand(0.13, 0.28)
        make_sculpted_rock(f"BedPeb_{i}", (1.6 + math.cos(a) * d * 1.15, -0.40, 8.8 + math.sin(a) * d * 0.85), (sc * 1.3, sc * 0.55, sc), PEBBLE_MATS[i % len(PEBBLE_MATS)], subdiv=2, disp=0.14, seed=i * 13)
    # Stream bank pebbles
    stream_pts = [(2.95, 4.65), (2.75, 5.55), (2.30, 6.45), (1.95, 7.35)]
    for i in range(10):
        t = i / 9.0
        idx = min(2, int(t * 3))
        lt = t * 3 - idx
        sx_s = stream_pts[idx][0] * (1 - lt) + stream_pts[idx + 1][0] * lt
        sz_s = stream_pts[idx][1] * (1 - lt) + stream_pts[idx + 1][1] * lt
        side = 1 if i % 2 == 0 else -1
        make_sculpted_rock(f"StreamPeb_{i}", (sx_s + side * rand(0.32, 0.52), 0.04, sz_s), (0.22, 0.11, 0.18), PEBBLE_MATS[i % 3], subdiv=2, disp=0.14, seed=i * 9)
        if i % 2 == 0:
            make_moss_bed(f"StreamMoss_{i}", (sx_s - side * 0.42, 0.05, sz_s), 0.30, 0.07, 0.26, bright=True)
    make_fern("SpringFern", (3.15, 0.04, 4.75), scale=0.84, fronds=7)

    # Reeds, Cattails & Sculpted Notched Lily Pads + Lotus Blossoms
    for i, (rx, rz) in enumerate(((-0.55, 8.2), (-0.4, 9.4), (0.35, 10.35), (3.55, 8.1), (3.4, 9.6), (2.8, 7.25))):
        make_grass_tuft(f"PondReed_{i}", (rx, -0.06, rz), blades=11, h_min=0.55, h_max=1.24, spread=0.28)
        for c in range(2):
            cx_c, cz_c = rx + rand(-0.22, 0.22), rz + rand(-0.22, 0.22)
            h_c = rand(0.86, 1.30)
            make_cylinder(f"CattailStem_{i}_{c}", 0.015, 0.020, h_c, 6, (cx_c, h_c * 0.5 - 0.06, cz_c), "MAT_FernLeaf", rot_t=(rand(-0.08, 0.08), 0, rand(-0.08, 0.08)), no_outline=True)
            make_cylinder(f"CattailHead_{i}_{c}", 0.044, 0.044, 0.25, 10, (cx_c, h_c - 0.18, cz_c), "MAT_WoodDark", rot_t=(rand(-0.08, 0.08), 0, rand(-0.08, 0.08)), bevel=0.02)

    for i, (lx, lz) in enumerate(((0.55, 8.55), (0.95, 8.15), (2.75, 9.35), (2.45, 9.72), (1.95, 7.75))):
        # Sculpted notched water-lily pad
        bm_lp = bmesh.new()
        r_lp = rand(0.22, 0.34)
        rot_lp = rand(0, math.tau)
        c_v = bm_lp.verts.new((0, 0, 0))
        ring = []
        for s in range(15):
            a = rot_lp + 0.25 + (s / 14) * (math.tau - 0.50)
            ring.append(bm_lp.verts.new((math.cos(a) * r_lp, math.sin(a) * r_lp, 0.012)))
        for s in range(len(ring) - 1):
            bm_lp.faces.new((c_v, ring[s], ring[s + 1]))
        lpm = bpy.data.meshes.new(f"LilyPad_{i}")
        bm_lp.to_mesh(lpm)
        bm_lp.free()
        lpo = bpy.data.objects.new(f"LilyPad_{i}", lpm)
        lpo.location = pt(lx, -0.02, lz)
        link_obj(lpo, "MAT_MossBright", smooth=True, no_outline=True)
        if i in (0, 2):
            # Multi-petal sculpted lotus flower!
            pmat = "MAT_PetalPink" if i == 0 else "MAT_PetalCream"
            for p in range(7):
                pa = (p / 7) * math.tau
                make_beveled_box(f"LotusP_{i}_{p}", (0.055, 0.13, 0.02), (lx + math.cos(pa) * 0.06, 0.035, lz + math.sin(pa) * 0.06), pmat, rot_t=(math.sin(pa) * 0.65, -pa, -math.cos(pa) * 0.65), bevel=0.01, smooth=True, no_outline=True)

    # --- 5.12 Half-Buried Retro Car ---
    build_retro_car()

    # --- 5.13 Utility Poles & Catenary Vine-Wrapped Sagging Cables (电线与藤蔓) ---
    def add_utility_pole(tag, x, z, h, tx_p=0, tz_p=0):
        R_up = Euler((tx_p, 0, tz_p), "XYZ").to_matrix()
        def upp(lx, ly, lz):
            v = Vector((x, 0, z)) + R_up @ Vector((lx, ly, lz))
            return (v.x, v.y, v.z)
        make_cylinder(f"UtilPole_{tag}", 0.12, 0.21, h, 14, upp(0, h * 0.5, 0), "MAT_Concrete", rot_t=(tx_p, 0, tz_p))
        make_beveled_box(f"UtilArm1_{tag}", (1.82, 0.09, 0.09), upp(0, h - 0.65, 0), "MAT_RustDark", rot_t=(tx_p, 0, tz_p), bevel=0.012)
        make_beveled_box(f"UtilArm2_{tag}", (1.40, 0.08, 0.08), upp(0, h - 1.35, 0), "MAT_RustDark", rot_t=(tx_p, 0, tz_p), bevel=0.012)
        # Ribbed ceramic insulators
        for ix in (-0.74, -0.36, 0.36, 0.74):
            make_cylinder(f"Insul_{tag}_{ix}", 0.045, 0.058, 0.15, 10, upp(ix, h - 0.53, 0), "MAT_CreamPaint", rot_t=(tx_p, 0, tz_p), bevel=0.015)
        # Cylindrical pole-mounted transformer with top bushings
        make_cylinder(f"Transf_{tag}", 0.27, 0.27, 0.72, 14, upp(0.36, h - 2.15, 0), "MAT_Steel", rot_t=(tx_p, 0, tz_p), bevel=0.025)
        make_cylinder(f"TransfCap_{tag}", 0.29, 0.29, 0.07, 14, upp(0.36, h - 1.78, 0), "MAT_RustDark", rot_t=(tx_p, 0, tz_p))

    add_utility_pole("NE", 10.1, -9.6, 9.2, 0.04, -0.05)
    add_utility_pole("W", -10.4, -2.4, 8.6, 0.07, 0.08)

    wire_spans = [
        {"p0": (9.7, 8.4, -9.5), "p1": (4.7, 6.75, 4.3), "sag": 1.85, "vc": 18, "perch": True},
        {"p0": (10.4, 7.8, -9.5), "p1": (4.6, 6.2, 4.2), "sag": 2.25, "vc": 15, "perch": False},
        {"p0": (9.5, 8.5, -9.6), "p1": (1.85, 7.6, -8.8), "sag": 1.15, "vc": 11, "perch": False},
        {"p0": (4.5, 6.4, 4.4), "p1": (-10.0, 7.8, -2.3), "sag": 2.45, "vc": 20, "perch": False},
        {"p0": (-10.1, 7.3, -2.2), "p1": (-8.6, 5.85, 5.75), "sag": 1.35, "vc": 12, "perch": False},
    ]
    for wi, w in enumerate(wire_spans):
        a = Vector(w["p0"])
        b = Vector(w["p1"])
        # Sample exact catenary sag points
        cpts = []
        for s in range(13):
            t = s / 12.0
            p = a.lerp(b, t)
            p.y -= math.sin(t * math.pi) * w["sag"]
            cpts.append((p.x, p.y, p.z))
        make_tapered_tube(f"Wire_{wi}", cpts, 0.022, 0.022, "MAT_Wire", res_u=14, bevel_res=3)
        if w["perch"]:
            ANCHORS["perch_wire"] = [list(p) for p in cpts]
        # Spiraling vine stem around wire!
        vpts = []
        for s, p in enumerate(cpts):
            sp = s * 1.25
            vpts.append((p[0] + math.cos(sp) * 0.075, p[1] + math.sin(sp) * 0.075 - 0.03, p[2] + math.sin(sp) * 0.075))
        make_tapered_tube(f"WireVine_{wi}", vpts, 0.018, 0.014, "MAT_AerialRoot", res_u=14, bevel_res=3)
        ANCHORS["wire_vines"].append({"points": [list(p) for p in cpts], "count": w["vc"]})
        # Hanging vine streamers dripping from sagging wires
        for s in (3, 6, 9):
            hp = cpts[s]
            drop = rand(0.60, 1.35)
            dpts = [hp, (hp[0] + rand(-0.1, 0.1), hp[1] - drop * 0.5, hp[2]), (hp[0] + rand(-0.15, 0.15), hp[1] - drop, hp[2])]
            make_tapered_tube(f"WireDrop_{wi}_{s}", dpts, 0.014, 0.009, "MAT_AerialRoot", res_u=6, bevel_res=3)
            ANCHORS["wire_vines"].append({"points": [list(p) for p in dpts], "count": 2})

    # Extra street-crack grass, moss & wildflower tufts
    extra = [
        (3.8, 0.24, 1.6), (3.5, 0.24, -1.8), (0.8, 0.24, 3.8), (-3.8, 0.24, 4.1),
        (-1.2, 0.01, 6.2), (-3.8, 0.01, 7.2), (5.4, 0.01, 6.4), (8.6, 0.01, 6.8),
        (10.2, 0.01, 4.2), (6.2, 0.01, -4.4), (9.8, 0.01, -3.2), (-10.2, 0.01, 9.6),
    ]
    for i, pos in enumerate(extra):
        make_grass_tuft(f"CrackGrass_{i}", pos, blades=8, h_min=0.20, h_max=0.46)
        if i % 2 == 0:
            make_moss_bed(f"CrackMoss_{i}", (pos[0], pos[1] + 0.02, pos[2]), rand(0.30, 0.54), 0.07, rand(0.30, 0.54), i % 4 == 0)
        if i % 3 == 0:
            make_wildflowers(f"CrackFlw_{i}", pos, count=4, spread=0.34)


# ============================================================================
# 6. FAST BVH-ACCELERATED GEOMETRIC AMBIENT OCCLUSION BAKING INTO VERTEX COLORS
# Gives every crevice, overhang, wheel well, & interior corner rich anime depth!
# ============================================================================
def bake_vertex_ao():
    t0 = time.time()
    # Apply modifiers cleanly so BVH sees real Subsurf car/furniture geometry
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for obj in list(ALL_CREATED_OBJECTS):
        if obj.type == "MESH" and len(obj.modifiers) > 0:
            eval_obj = obj.evaluated_get(depsgraph)
            new_mesh = bpy.data.meshes.new_from_object(eval_obj)
            old_mesh = obj.data
            obj.modifiers.clear()
            obj.data = new_mesh
            bpy.data.meshes.remove(old_mesh, do_unlink=True)

    # Build one unified world-space BVHTree of all solid occluder meshes (skip glass & tiny flowers)
    bm_all = bmesh.new()
    for obj in ALL_CREATED_OBJECTS:
        if obj.type != "MESH" or obj.get("noOutline"):
            continue
        mat0 = obj.data.materials[0].name if obj.data.materials else ""
        if mat0 in ("MAT_GlassBroken", "MAT_BulbGlow"):
            continue
        tmp_bm = bmesh.new()
        tmp_bm.from_mesh(obj.data)
        tmp_bm.transform(obj.matrix_world)
        verts_map = [bm_all.verts.new(v.co) for v in tmp_bm.verts]
        for f in tmp_bm.faces:
            try:
                bm_all.faces.new([verts_map[v.index] for v in f.verts])
            except ValueError:
                pass
        tmp_bm.free()

    bmesh.ops.triangulate(bm_all, faces=bm_all.faces)
    bvh = BVHTree.FromBMesh(bm_all)
    bm_all.free()

    # 12 Fibonacci hemisphere sample directions in local tangent space
    samples = []
    n_samp = 12
    golden = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n_samp):
        z = 0.14 + (i + 0.5) / n_samp * 0.84
        r = math.sqrt(max(0.0, 1.0 - z * z))
        theta = golden * i
        samples.append(Vector((math.cos(theta) * r, math.sin(theta) * r, z)))

    max_dist = 2.35
    total_verts = 0

    for obj in ALL_CREATED_OBJECTS:
        if obj.type != "MESH":
            continue
        mesh = obj.data
        mw = obj.matrix_world
        mwn = mw.to_3x3().inverted().transposed()
        skip_ao = bool(obj.get("noOutline"))

        v_ao = [1.0] * len(mesh.vertices)
        if not skip_ao:
            for vi, vert in enumerate(mesh.vertices):
                wpos = mw @ vert.co
                wnorm = (mwn @ vert.normal).normalized()
                # Build tangent frame around wnorm
                up = Vector((0, 0, 1)) if abs(wnorm.z) < 0.9 else Vector((1, 0, 0))
                t1 = wnorm.cross(up).normalized()
                t2 = wnorm.cross(t1).normalized()
                origin = wpos + wnorm * 0.035
                occ = 0.0
                for s in samples:
                    ray_dir = t1 * s.x + t2 * s.y + wnorm * s.z
                    hit_loc, _, _, hit_dist = bvh.ray_cast(origin, ray_dir, max_dist)
                    if hit_loc is not None:
                        occ += (1.0 - hit_dist / max_dist) ** 1.15
                ao = 1.0 - (occ / n_samp) * 0.62
                v_ao[vi] = max(0.46, min(1.0, ao))
            total_verts += len(mesh.vertices)

        # Write Blender 4.2 BYTE_COLOR CORNER attribute (exports cleanly as COLOR_0 in glTF!)
        col_attr = mesh.color_attributes.new(name="Col", type="BYTE_COLOR", domain="CORNER")
        mesh.color_attributes.active_color_index = 0
        mesh.color_attributes.render_color_index = 0
        loops = mesh.loops
        rgba_flat = [1.0] * (len(loops) * 4)
        for li, loop in enumerate(loops):
            a = v_ao[loop.vertex_index]
            base = li * 4
            rgba_flat[base] = a
            rgba_flat[base + 1] = a
            rgba_flat[base + 2] = a
            rgba_flat[base + 3] = 1.0
        col_attr.data.foreach_set("color", rgba_flat)

    print(f"[AO Bake] Baked geometric crevice AO for {total_verts:,} vertices in {time.time() - t0:.2f}s")


# ============================================================================
# 7. BATCH MERGE BY MATERIAL + EXPORT DRACO-COMPRESSED GLB & ANCHORS JSON
# Reduces 1,370+ individual objects down to ~45 ultra-fast GPU draw calls!
# ============================================================================
def merge_meshes_by_material():
    t0 = time.time()
    buckets = {}
    for obj in list(ALL_CREATED_OBJECTS):
        if obj.type != "MESH" or len(obj.data.polygons) == 0:
            continue
        mat_name = obj.data.materials[0].name if obj.data.materials else "MAT_Concrete"
        no_out = bool(obj.get("noOutline"))
        key = (mat_name, no_out)
        buckets.setdefault(key, []).append(obj)

    merged_objs = []
    for (mat_name, no_out), objs in buckets.items():
        if len(objs) == 1:
            merged_objs.append(objs[0])
            continue
        bm_out = bmesh.new()
        uv_out = bm_out.loops.layers.uv.verify()
        col_out = bm_out.loops.layers.color.new("Col")

        for obj in objs:
            src_mesh = obj.data
            bm_src = bmesh.new()
            bm_src.from_mesh(src_mesh)
            bm_src.transform(obj.matrix_world)
            uv_src = bm_src.loops.layers.uv.active
            col_src = bm_src.loops.layers.color.active

            vmap = [bm_out.verts.new(v.co) for v in bm_src.verts]
            for f in bm_src.faces:
                try:
                    nf = bm_out.faces.new([vmap[v.index] for v in f.verts])
                    nf.smooth = f.smooth
                    for src_l, dst_l in zip(f.loops, nf.loops):
                        if uv_src is not None:
                            dst_l[uv_out].uv = src_l[uv_src].uv
                        if col_src is not None:
                            dst_l[col_out] = src_l[col_src]
                        else:
                            dst_l[col_out] = (1.0, 1.0, 1.0, 1.0)
                except ValueError:
                    pass
            bm_src.free()
            bpy.data.objects.remove(obj, do_unlink=True)
            bpy.data.meshes.remove(src_mesh, do_unlink=True)

        mname = f"Merged_{mat_name}{'_noOut' if no_out else ''}"
        new_mesh = bpy.data.meshes.new(mname)
        bm_out.to_mesh(new_mesh)
        bm_out.free()
        if len(new_mesh.color_attributes) > 0:
            new_mesh.color_attributes.active_color_index = 0
            new_mesh.color_attributes.render_color_index = 0
        new_obj = bpy.data.objects.new(mname, new_mesh)
        bpy.context.scene.collection.objects.link(new_obj)
        new_obj.data.materials.append(MATERIALS[mat_name])
        if no_out:
            new_obj["noOutline"] = True
        merged_objs.append(new_obj)

    ALL_CREATED_OBJECTS[:] = merged_objs
    print(f"[Merge] Batched into {len(merged_objs)} optimized material meshes in {time.time() - t0:.2f}s")


def export_scene(out_dir):
    os.makedirs(out_dir, exist_ok=True)
    glb_path = os.path.join(out_dir, "diorama.glb")
    anchors_path = os.path.join(out_dir, "scene_anchors.json")

    bpy.ops.object.select_all(action="SELECT")
    tri_count = sum(len(o.data.polygons) for o in ALL_CREATED_OBJECTS if o.type == "MESH")
    print(f"[Export] Total batched meshes: {len(ALL_CREATED_OBJECTS)}, faces: {tri_count:,}")

    try:
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            export_format="GLB",
            export_yup=True,
            export_apply=True,
            export_texcoords=True,
            export_normals=True,
            export_attributes=True,
            export_materials="EXPORT",
            export_extras=True,
            export_draco_mesh_compression_enable=True,
            export_draco_mesh_compression_level=6,
            export_draco_position_quantization=14,
            export_draco_normal_quantization=10,
            export_draco_texcoord_quantization=12,
        )
    except Exception as exc:
        print(f"[Export] Draco fallback ({exc}), exporting uncompressed GLB...")
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            export_format="GLB",
            export_yup=True,
            export_apply=True,
            export_texcoords=True,
            export_normals=True,
            export_attributes=True,
            export_materials="EXPORT",
            export_extras=True,
        )

    with open(anchors_path, "w", encoding="utf-8") as f:
        json.dump(ANCHORS, f, indent=2)

    size_mb = os.path.getsize(glb_path) / (1024 * 1024)
    print(f"[Done] Exported {glb_path} ({size_mb:.2f} MB) + {anchors_path} in {time.time() - t_start:.2f}s")


def main():
    clear_scene()
    init_materials()
    build_diorama_base()
    build_corner_building()
    build_building_interior()
    build_banyan_tree()
    build_street_props()
    bake_vertex_ao()
    merge_meshes_by_material()
    out_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets")
    export_scene(out_dir)


if __name__ == "__main__":
    main()
