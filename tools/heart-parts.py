"""Cut the mechanical heart's large gear out of its one mesh and give the gauge a needle of its own (docs/DESIGN-PLAN.md, H3).

Run with Blender 4.2 or newer, or the bpy module (pip install bpy):

    blender -b -P tools/heart-parts.py -- assets/medical-heart/heart.glb build/heart-parts.glb [preview.png]
    python tools/heart-parts.py -- assets/medical-heart/heart.glb build/heart-parts.glb [preview.png]

then quantize it back into the repository with tools/heart-parts.mjs. It writes one scene in the viewer's centred model
coordinates (the model's box centred on the origin, scaled to a height of two, glTF axes), so the points the viewer holds
(src/ui/medical-viewer.mjs: the dial, the vent, the parts) stay where they were:

    Body            the scan, with the gear's faces taken out, a dark cap where the gear sat, and the dial's enamel face
                    and ticks laid over the painted one
    Gear            a node at the gear's hub whose local z is the gear's axis; its child GearMesh is the gear
    Needle          a node at the dial's centre whose local z is the dial's normal and local y twelve o'clock; its child
                    NeedleMesh points at twelve, so turning Needle about z by -degrees puts it at MedicalHeart.needle()

All three meshes keep the scan's one material and texture: the cap, face, ticks and needle take their colour from flat
texels of it, so the heart is still one texture and three draws.

The gear is found by geometry, not by name: the scan is one fused surface (one connected piece of 80,920 triangles once
its seams are welded), so a face goes with the gear when all its corners lie within the gear's cylinder, in front of the
atrium under it, and off the lever that crosses its rim. The axis, hub and radii were measured on the bundled GLB: a plane
fitted to the front of the gear, and a circle to its ring.
"""
import bpy, bmesh, sys, math
import numpy as np
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if len(argv) < 2:
    sys.exit('usage: heart-parts.py -- <in.glb> <out.glb> [preview.png]')
SRC, OUT = argv[0], argv[1]
PREVIEW = argv[2] if len(argv) > 2 else None

# In centred glTF model coordinates (the viewer's).
GEAR_AXIS = Vector((.8203, .1816, .5424)).normalized()
GEAR_HUB = Vector((.3696, .1033, .527))
GEAR_SHIFT = (-.015, .038)  # right, up: where the hub stands in a render down the axis
GEAR_R = .245          # the teeth's tips
GEAR_BACK = -.066      # along the axis from the hub's tip: the atrium lies behind this
DIAL = Vector((.205, .08, -.347))
DIAL_N = Vector((.98, .017, -.198)).normalized()
DIAL_R = .0727

def b_from_g(v):  # glTF (x, y, z) to Blender (x, -z, y)
    return Vector((v.x, -v.z, v.y))

def frame(normal):
    """Right, up and out for a face looking along normal, as the viewer builds the dial's: right = Y x n, up = n x right."""
    right = Vector((0, 1, 0)).cross(normal).normalized()
    return right, normal.cross(right), normal

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
if len(meshes) != 1:
    sys.exit(f'expected the scan as one mesh, found {len(meshes)}')
body = meshes[0]
for o in list(bpy.context.scene.objects):
    if o is not body:
        bpy.data.objects.remove(o)
body.parent = None

# Into centred coordinates: the box of the world positions, centred and scaled to a span of two.
co = np.empty(len(body.data.vertices) * 3)
body.data.vertices.foreach_get('co', co)
co = co.reshape(-1, 3)
mw = np.array(body.matrix_world)
world = co @ mw[:3, :3].T + mw[:3, 3]
lo, hi = world.min(0), world.max(0)
centre, scale = (lo + hi) / 2, 2 / (hi - lo).max()
body.data.transform(Matrix(mw.tolist()))
body.matrix_world = Matrix.Identity(4)
body.data.transform(Matrix.Diagonal((scale, scale, scale, 1)) @ Matrix.Translation(Vector(-centre)))
body.name = body.data.name = 'Body'
material = body.data.materials[0]
image = next(n.image for n in material.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image)

# Flat texels of the scan's own texture: a dark one for the cap and the ticks, an enamel one for the face, a red one for
# the needle. Each is the centre of a 9-texel square whose colour barely varies, so filtering keeps it.
W, H = image.size
px = np.empty(W * H * 4, dtype=np.float32)
image.pixels.foreach_get(px)
px = px.reshape(H, W, 4)[:, :, :3]
k = 9
small = px[:H - H % k, :W - W % k].reshape(H // k, k, W // k, k, 3)
mean, spread = small.mean((1, 3)), small.std((1, 3)).max(-1)
flat = spread < .02
lum = mean.mean(-1)
sat = mean.max(-1) - mean.min(-1)
def texel(score):
    s = np.where(flat, score, -np.inf)
    j, i = np.unravel_index(np.argmax(s), s.shape)
    return Vector(((i * k + k / 2) / W, (j * k + k / 2) / H)), mean[j, i]
UV_DARK, c_dark = texel(-lum)
UV_FACE, c_face = texel(lum - 2 * sat)
UV_RED, c_red = texel(mean[..., 0] - mean[..., 1] - mean[..., 2] / 2)
print('texels', [(tuple(round(x, 4) for x in uv), tuple(round(float(x), 3) for x in c)) for uv, c in
                 ((UV_DARK, c_dark), (UV_FACE, c_face), (UV_RED, c_red))])

# Select the gear's faces.
bm = bmesh.new()
bm.from_mesh(body.data)
right, up, out = frame(GEAR_AXIS)
axis_b, right_b, up_b = b_from_g(GEAR_AXIS), b_from_g(right), b_from_g(up)
hub_b = b_from_g(GEAR_HUB) + right_b * GEAR_SHIFT[0] + up_b * GEAR_SHIFT[1]
def in_gear(v):
    q = v.co - hub_b
    h = q.dot(axis_b)
    x, y = q.dot(right_b), q.dot(up_b)
    if math.hypot(x, y) > GEAR_R or h < GEAR_BACK:
        return False
    return True
taken = [f for f in bm.faces if all(in_gear(v) for v in f.verts)]
print('gear faces', len(taken))

gear_bm = bmesh.new()
uv_in = bm.loops.layers.uv.active
uv_out = gear_bm.loops.layers.uv.new('UVMap')
vmap = {}
for f in taken:
    vs = []
    for v in f.verts:
        if v not in vmap:
            vmap[v] = gear_bm.verts.new(v.co)
        vs.append(vmap[v])
    g = gear_bm.faces.new(vs)
    # Shaded as the scan was: a new face is flat, and a flat gear exported every corner as a vertex of its own.
    g.smooth = f.smooth
    for l_in, l_out in zip(f.loops, g.loops):
        l_out[uv_out].uv = l_in[uv_in].uv
bmesh.ops.delete(bm, geom=taken, context='FACES_ONLY')
loose = [v for v in bm.verts if not v.link_faces]
bmesh.ops.delete(bm, geom=loose, context='VERTS')

def disc(target, centre, right, up, out, radius, uv, segments=48):
    """A flat disc facing out, every corner on one texel."""
    uvl = target.loops.layers.uv.active
    ring = [target.verts.new(centre + (right * math.cos(a) + up * math.sin(a)) * radius)
            for a in (2 * math.pi * i / segments for i in range(segments))]
    mid = target.verts.new(centre)
    for i in range(segments):
        f = target.faces.new((mid, ring[i], ring[(i + 1) % segments]))
        if f.normal.dot(out) < 0:
            f.normal_flip()
        for l in f.loops:
            l[uvl].uv = uv

def quad(target, corners, out, uv):
    uvl = target.loops.layers.uv.active
    f = target.faces.new([target.verts.new(c) for c in corners])
    if f.normal.dot(out) < 0:
        f.normal_flip()
    for l in f.loops:
        l[uvl].uv = uv

# The cap where the gear sat: dark, a little behind its back, as wide as its teeth turn.
disc(bm, hub_b + axis_b * (GEAR_BACK - .004), right_b, up_b, axis_b, GEAR_R, UV_DARK, 64)

# The dial: an enamel face over the painted one, and a tick every 25 mmHg, as the overlay draws them (medicalheart.js).
d_right, d_up, d_out = (b_from_g(v) for v in frame(DIAL_N))
dial_b = b_from_g(DIAL)
disc(bm, dial_b + d_out * .002, d_right, d_up, d_out, .86 * DIAL_R, UV_FACE)
for p in range(0, 151, 25):
    a = math.radians(-120 + 240 * p / 150)
    along = d_right * math.sin(a) + d_up * math.cos(a)
    across = d_right * math.cos(a) - d_up * math.sin(a)
    w = .025 * DIAL_R
    base = dial_b + d_out * .0025
    quad(bm, [base + along * .62 * DIAL_R - across * w, base + along * .78 * DIAL_R - across * w,
              base + along * .78 * DIAL_R + across * w, base + along * .62 * DIAL_R + across * w], d_out, UV_DARK)
bm.to_mesh(body.data)
bm.free()

def part(name, bm_part, origin, right, up, out, local=False):
    """A pivot node at origin, local x right, y up, z out; its child mesh in that frame (built there when local)."""
    pivot = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(pivot)
    basis = Matrix((right, up, out)).transposed().to_4x4()
    basis.translation = origin
    pivot.matrix_world = basis
    me = bpy.data.meshes.new(name + 'Mesh')
    bm_part.to_mesh(me)
    bm_part.free()
    if not local:
        me.transform(basis.inverted())
    me.materials.append(material)
    child = bpy.data.objects.new(name + 'Mesh', me)
    bpy.context.scene.collection.objects.link(child)
    child.parent = pivot
    child.matrix_parent_inverse = Matrix.Identity(4)
    return pivot, child

gear, gear_mesh = part('Gear', gear_bm, hub_b, right_b, up_b, axis_b)

# The needle, pointing at twelve in its own frame: a tapered blade from a little behind the centre to .7 of the radius,
# and a round boss, red from the scan's texture, standing just off the enamel.
needle_bm = bmesh.new()
needle_bm.loops.layers.uv.new('UVMap')
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
z = .004
quad(needle_bm, [Vector((-.045 * DIAL_R, -.16 * DIAL_R, z)), Vector((.045 * DIAL_R, -.16 * DIAL_R, z)),
                 Vector((.012 * DIAL_R, .7 * DIAL_R, z)), Vector((-.012 * DIAL_R, .7 * DIAL_R, z))], Z, UV_RED)
disc(needle_bm, Vector((0, 0, z + .0005)), X, Y, Z, .07 * DIAL_R, UV_RED, 16)
needle, needle_mesh = part('Needle', needle_bm, dial_b, d_right, d_up, d_out, local=True)

body.data.update()
for o in (body, gear_mesh, needle_mesh):
    o.data.validate()

if PREVIEW:
    # The gear alone in front of the body tinted grey, looking down the gear's axis.
    scene = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    cam.data.type, cam.data.ortho_scale = 'ORTHO', .8
    cam.matrix_world = Matrix((right_b, up_b, axis_b)).transposed().to_4x4()
    cam.location = hub_b + axis_b * 2
    scene.camera = cam
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.display.shading.light = 'STUDIO'
    scene.display.shading.color_type = 'OBJECT'
    body.color, gear_mesh.color, needle_mesh.color = (.35, .35, .35, 1), (1, .55, .1, 1), (1, 0, 0, 1)
    scene.render.resolution_x = scene.render.resolution_y = 800
    scene.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_apply=False,
                          export_image_format='AUTO', export_materials='EXPORT', export_extras=False,
                          export_animations=False, export_skins=False, export_morph=False)
print('wrote', OUT)
