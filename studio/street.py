"""
What you see through the glass: a wet street, other people's rooms, and one
building with exactly thirty windows.

  blender -b --python studio/street.py -- --layout wide --plate night,snow,windows,thirty,morning --out studio/renders
"""
import bpy, math, random, sys, os, json
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
def arg(name, default): return argv[argv.index("--" + name) + 1] if "--" + name in argv else default
LAYOUT, OUT = arg("layout", "wide"), os.path.abspath(arg("out", "studio/renders"))
PLATES = arg("plate", "night,snow,windows,thirty,morning").split(",")
SCALE, SAMPLES = int(arg("scale", "100")), int(arg("samples", "128"))
TALL = LAYOUT == "tall"
FRONT = LAYOUT == "front"                          # the building on its own, for the thirty days
geo = json.load(open(os.path.join(OUT, ("wide" if LAYOUT == "front" else LAYOUT) + ".json")))
MARGIN = 1.10                                     # painted a little wider than the frame, for refraction and parallax
rnd = random.Random(30)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# material values that change from plate to plate
FOGC, FOGD, SNOW, GLOW = [], [], [], {"city": [], "thirty": []}

def material(name, color, rough=.8, emit=None, kind=None, streaks=False):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; N, L = nt.nodes.new, nt.links.new
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"); out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = rough
    if streaks:                                   # soot under every ledge
        tc, mp, no, mr, mu = N("ShaderNodeTexCoord"), N("ShaderNodeMapping"), N("ShaderNodeTexNoise"), N("ShaderNodeMapRange"), N("ShaderNodeVectorMath")
        mp.inputs["Scale"].default_value = (1.1, 1.1, .16); no.inputs["Detail"].default_value = 7; mr.inputs["To Min"].default_value = .45; mr.inputs["To Max"].default_value = 1.35
        mu.operation = "SCALE"; mu.inputs[0].default_value = color
        L(tc.outputs["Object"], mp.inputs[0]); L(mp.outputs[0], no.inputs["Vector"]); L(no.outputs["Fac"], mr.inputs["Value"]); L(mr.outputs["Result"], mu.inputs["Scale"]); L(mu.outputs["Vector"], b.inputs["Base Color"])
    # snow settles on whatever faces up
    ge, sx, ab, sm, sv, mc = N("ShaderNodeNewGeometry"), N("ShaderNodeSeparateXYZ"), N("ShaderNodeMath"), N("ShaderNodeMapRange"), N("ShaderNodeMath"), N("ShaderNodeMix")
    ab.operation = "ABSOLUTE"; sm.inputs["From Min"].default_value = .22; sm.inputs["From Max"].default_value = .42; sv.operation = "MULTIPLY"; sv.inputs[1].default_value = 0; mc.data_type = "RGBA"
    L(ge.outputs["Normal"], sx.inputs[0]); L(sx.outputs["Z"], ab.inputs[0]); L(ab.outputs[0], sm.inputs["Value"]); L(sm.outputs["Result"], sv.inputs[0]); L(sv.outputs[0], mc.inputs[0])
    ca, cb = [i for i in mc.inputs if i.type == "RGBA"]; co = next(o for o in mc.outputs if o.type == "RGBA"); cb.default_value = (.80, .85, .92, 1)
    if b.inputs["Base Color"].links: L(b.inputs["Base Color"].links[0].from_socket, ca)
    else: ca.default_value = (*color, 1)
    L(co, b.inputs["Base Color"]); SNOW.append(sv.inputs[1])
    surf = b.outputs[0]
    if emit:
        # a lamp somewhere in the room: brighter low on one side, curtains at the edges
        em, tc, sep, gr = N("ShaderNodeEmission"), N("ShaderNodeUVMap"), N("ShaderNodeSeparateXYZ"), N("ShaderNodeTexGradient")
        mp = N("ShaderNodeMapping"); mp.inputs["Location"].default_value = (-rnd.uniform(.25, .75), -rnd.uniform(.25, .6), 0)
        gr.gradient_type = "SPHERICAL"; mr = N("ShaderNodeMapRange"); mr.inputs["To Min"].default_value = .28; mr.inputs["To Max"].default_value = 1.5
        L(tc.outputs[0], mp.inputs[0]); L(mp.outputs[0], gr.inputs[0]); L(gr.outputs["Fac"], mr.inputs["Value"])
        mu = N("ShaderNodeMath"); mu.operation = "MULTIPLY"; mu.inputs[1].default_value = 0
        L(mr.outputs["Result"], mu.inputs[0]); L(mu.outputs[0], em.inputs["Strength"]); em.inputs["Color"].default_value = (*emit, 1)
        GLOW[kind].append((mu.inputs[1], rnd.uniform(.55, 1.25)))
        ad = N("ShaderNodeAddShader"); L(b.outputs[0], ad.inputs[0]); L(em.outputs[0], ad.inputs[1]); surf = ad.outputs[0]
    cam, ma, ex, mx, fg = N("ShaderNodeCameraData"), N("ShaderNodeMath"), N("ShaderNodeMath"), N("ShaderNodeMixShader"), N("ShaderNodeEmission")
    ma.operation = "MULTIPLY"; ma.inputs[1].default_value = -1 / 200; ex.operation = "EXPONENT"
    L(cam.outputs["View Distance"], ma.inputs[0]); L(ma.outputs[0], ex.inputs[0]); L(ex.outputs[0], mx.inputs["Fac"])
    L(fg.outputs[0], mx.inputs[1]); L(surf, mx.inputs[2]); L(mx.outputs[0], out.inputs["Surface"])
    FOGC.append(fg.inputs["Color"]); FOGD.append(ma.inputs[1])
    return m

stone = [material("stone%d" % i, c, .85, streaks=True) for i, c in enumerate([(.34,.29,.22), (.27,.235,.20), (.38,.30,.22), (.23,.20,.19), (.32,.25,.20), (.29,.28,.25)])]
pale = material("pale", (.44, .37, .275), .85, streaks=True)
trim = material("trim", (.47, .41, .32), .8)
zinc = [material("zinc%d" % i, c, .34) for i, c in enumerate([(.115,.125,.14), (.085,.095,.11), (.14,.14,.145)])]
brick = material("brick", (.24, .10, .06), .9)
pane = material("pane", (.018, .022, .028), .12)
sash = material("sash", (.30, .28, .24), .6)
warm = [(1,.62,.25), (1,.70,.36), (1,.54,.19), (1,.76,.46), (1,.60,.30)]
lit = [material("lit%d" % i, (.02,.02,.02), .3, warm[i % 5] if i % 9 else (.55,.72,1), "city") for i in range(26)]
thirty = [material("t%d" % i, (.018,.022,.028), .12, warm[i % 5], "thirty") for i in range(30)]

B = {}                                             # material -> (verts, faces, uvs), so it stays a handful of objects
def quadf(m, pts):
    v, f, u = B.setdefault(m, ([], [], [])); n = len(v); v.extend(pts); f.append(tuple(range(n, n + len(pts))))
    u.extend([(0,0),(1,0),(1,1),(0,1)][:len(pts)])
def cube(m, x0, x1, y0, y1, z0, z1):
    p = lambda x, y, z: (x, y, z)
    quadf(m, [p(x0,y0,z0),p(x1,y0,z0),p(x1,y0,z1),p(x0,y0,z1)]); quadf(m, [p(x1,y0,z0),p(x1,y1,z0),p(x1,y1,z1),p(x1,y0,z1)])
    quadf(m, [p(x0,y1,z0),p(x0,y0,z0),p(x0,y0,z1),p(x0,y1,z1)]); quadf(m, [p(x0,y0,z1),p(x1,y0,z1),p(x1,y1,z1),p(x0,y1,z1)])
    quadf(m, [p(x1,y1,z0),p(x0,y1,z0),p(x0,y1,z1),p(x1,y1,z1)])

def opening(x, y, z, w, h, glass, bars=True):
    quadf(glass, [(x-w/2,y-.02,z),(x+w/2,y-.02,z),(x+w/2,y-.02,z+h),(x-w/2,y-.02,z+h)])
    if bars:
        cube(sash, x-.045, x+.045, y-.07, y-.03, z, z+h); cube(sash, x-w/2, x+w/2, y-.07, y-.03, z+h*.62, z+h*.62+.07)
    cube(trim, x-w/2-.14, x+w/2+.14, y-.24, y, z-.16, z); cube(trim, x-w/2-.16, x+w/2+.16, y-.16, y, z+h, z+h+.17)
    for s in (-1, 1): cube(trim, x+s*(w/2+.08)-.08, x+s*(w/2+.08)+.08, y-.10, y, z, z+h)

def chimney(x, y, z, r):
    w = r.uniform(.8, 1.9); h = r.uniform(1.0, 2.1); cube(brick, x-w/2, x+w/2, y, y+.7, z, z+h); cube(trim, x-w/2-.07, x+w/2+.07, y-.07, y+.77, z+h, z+h+.13)
    k = max(2, int(w / .42))
    for i in range(k):
        px = x - w/2 + (i + .5) * w / k; cube(brick, px-.11, px+.11, y+.24, y+.46, z+h+.13, z+h+.13+r.uniform(.35, .62))

def roof(x0, x1, y, z, r, m, depth=9):
    kind = r.random()
    if kind < .62:                                 # mansard with dormers
        h = r.uniform(2.2, 3.0); i = .75
        quadf(m, [(x0,y,z),(x1,y,z),(x1-.15,y+i,z+h),(x0+.15,y+i,z+h)]); quadf(m, [(x0+.15,y+i,z+h),(x1-.15,y+i,z+h),(x1-.6,y+depth,z+h+1.0),(x0+.6,y+depth,z+h+1.0)])
        quadf(m, [(x1,y,z),(x1,y+depth,z),(x1-.15,y+depth,z+h),(x1-.15,y+i,z+h)]); quadf(m, [(x0,y+depth,z),(x0,y,z),(x0+.15,y+i,z+h),(x0+.15,y+depth,z+h)])
        n = max(1, int((x1-x0)/3.1))
        for k in range(n):
            dx = x0 + (k + .5) * (x1 - x0) / n
            cube(m, dx-.62, dx+.62, y+.02, y+1.2, z+.35, z+1.95); opening(dx, y+.02, z+.5, .84, 1.2, r.choice(lit) if r.random() < .26 else pane)
        return z + h + .4
    if kind < .85:                                 # gable
        h = r.uniform(1.6, 3.0); xm = (x0 + x1) / 2
        quadf(m, [(x0,y,z),(x1,y,z),(x1,y+depth/2,z+h),(x0,y+depth/2,z+h)]); return z + h * .55
    cube(m, x0, x1, y, y+depth, z, z+.5); cube(m, x0+1, x0+2.6, y+2, y+4, z, z+2.2)
    return z + .5

def building(x0, x1, y, top, r, p_lit):
    m = r.choice(stone); fl = r.uniform(2.75, 3.15); n = max(2, round((x1 - x0) / r.uniform(2.0, 2.6))); cw = (x1 - x0) / n
    cube(m, x0, x1, y, y+10, -26, top); cube(trim, x0-.12, x1+.12, y-.32, y, top-.34, top); cube(trim, x0, x1, y-.16, y, top-fl-.12, top-fl+.06)
    z = top - .55 - 1.75; ww, wh = r.uniform(.95, 1.2), r.uniform(1.55, 1.85)
    while z > -24:
        for i in range(n):
            opening(x0 + (i + .5) * cw, y, z, ww, wh, r.choice(lit) if r.random() < p_lit else pane)
        z -= fl
    zt = roof(x0, x1, y, top, r, r.choice(zinc))
    for _ in range(r.choice((1, 2, 2, 3))): chimney(r.uniform(x0 + 1, x1 - 1), y + r.uniform(1.4, 4), zt - .5, r)
    if r.random() < .55:
        ax = r.uniform(x0 + 1, x1 - 1); cube(zinc[1], ax-.03, ax+.03, y+3, y+3.06, zt, zt+2.6)
        for q in range(3): cube(zinc[1], ax-.5+q*.1, ax+.5-q*.1, y+3, y+3.05, zt+1.5+q*.38, zt+1.54+q*.38)

# the building across the street: five windows wide, six floors, thirty in all
D = 80 if not TALL else 122
vx, vy = geo["view"]
BX = (.632 - .5) * vx * D if not TALL else (.185 - .5) * vx * D
CW, FL = 2.12, 2.62
TOPW = 6.0 if not TALL else 20.5                    # head of the top row, relative to our eye
hw = 2.5 * CW + .55
cube(pale, BX-hw, BX+hw, D, D+11, -40, TOPW + .75)
cube(trim, BX-hw-.25, BX+hw+.25, D-.5, D, TOPW + .55, TOPW + .95); cube(trim, BX-hw, BX+hw, D-.2, D, TOPW - FL*2 + .30, TOPW - FL*2 + .46)
cells = []
for i in range(30):
    c, f = i % 5, i // 5
    x, z = BX + (c - 2) * CW, TOPW - 1.72 - (5 - f) * FL    # day one is bottom left
    opening(x, D, z, 1.16, 1.72, thirty[i])
    if f in (1, 4): cube(zinc[1], x-.72, x+.72, D-.42, D-.38, z-.02, z+.42)
    cells.append([.5 + x / D / vx, geo["horizon"] - (z + .86) / D / vy])
zt = roof(BX-hw, BX+hw, D, TOPW + .95, random.Random(3), zinc[0])
for q in (-.72, .15, .8): chimney(BX + q * hw * .85, D + 2, zt - .5, rnd)
geo["thirty"] = {"cells": cells, "half": [CW / 2 / D / vx, FL / 2 / D / vy]}

for y, lo, hi, p in ((118, -4, 9, .34), (165, 0, 14, .30), (225, 2, 19, .30), (320, 4, 26, .28), (430, 8, 34, .25)):
    x = -y * .62 - rnd.uniform(0, 8)
    while x < y * .62:
        w = rnd.uniform(9, 19)
        if not (TALL and y < 130 and abs(x + w/2 - BX) < hw + w/2 + 1): building(x, x + w - rnd.choice((0, 0, .8, 3)), y, rnd.uniform(lo, hi), rnd, p)
        x += w
# neighbours on our side of the canal, lower than us
if FRONT: x = 0
for x, w, y, t in ((-31, 13, 74, -1.5), (-17.5, 15, 79, 3.4), (-2.2, 5.2, 81, -.8), (16.0, 14, 83, 1.2), (31, 15, 78, 4.6)) if not TALL else ((-34, 14, 118, 9), (-6.5, 12, 124, 7.0), (6.5, 14, 121, 13.0), (21, 15, 126, 8)):
    building(x, x + w, y, t, rnd, .30)
for x, w, y, t in ((-24, 12, 46, -7.0), (-11, 13, 49, -8.2), (3, 12, 45, -7.6), (16, 14, 48, -6.2)) if not TALL else ((-16, 13, 60, -5.5), (-2, 12, 63, -3.6), (11, 12, 58, -5)):
    if not FRONT: building(x, x + w, y, t, rnd, .22)

if TALL: building(BX - 9, BX + 7.4, 94, -1.6, random.Random(12), .22)
for m, (v, f, u) in B.items():
    me = bpy.data.meshes.new(m.name); me.from_pydata(v, [], f); me.materials.append(m)
    uv = me.uv_layers.new(name="UVMap"); [setattr(uv.data[i], "uv", c) for i, c in enumerate(u)]
    scene.collection.objects.link(bpy.data.objects.new(m.name, me))

# sky card
sk = bpy.data.materials.new("sky"); sk.use_nodes = True; nt = sk.node_tree; nt.nodes.clear(); N, L = nt.nodes.new, nt.links.new
so, se, sr, st, ss, sm = N("ShaderNodeOutputMaterial"), N("ShaderNodeEmission"), N("ShaderNodeValToRGB"), N("ShaderNodeTexCoord"), N("ShaderNodeSeparateXYZ"), N("ShaderNodeMapRange")
sno, sad = N("ShaderNodeTexNoise"), N("ShaderNodeMath"); sno.inputs["Scale"].default_value = 3.2; sno.inputs["Detail"].default_value = 7; sad.operation = "MULTIPLY_ADD"; sad.inputs[1].default_value = .35
smp = N("ShaderNodeMapping"); smp.inputs["Scale"].default_value = (1, 1, 3)
L(st.outputs["Generated"], ss.inputs[0]); L(st.outputs["Generated"], smp.inputs[0]); L(smp.outputs[0], sno.inputs["Vector"]); L(sno.outputs["Fac"], sad.inputs[0]); L(ss.outputs["Z"], sad.inputs[2])
sm.inputs["From Min"].default_value = .17; sm.inputs["From Max"].default_value = 1.05; L(sad.outputs[0], sm.inputs["Value"]); L(sm.outputs["Result"], sr.inputs[0]); L(sr.outputs[0], se.inputs[0]); L(se.outputs[0], so.inputs[0])
S = 700; me = bpy.data.meshes.new("sky"); me.from_pydata([(-S, S, -40), (S, S, -40), (S, S, 330), (-S, S, 330)], [], [(0, 1, 2, 3)]); me.materials.append(sk)
sky = bpy.data.objects.new("sky", me); scene.collection.objects.link(sky); sky.visible_diffuse = sky.visible_glossy = False
ramp = sr.color_ramp; ramp.elements[1].position = 1; mid = ramp.elements.new(.32)

w = bpy.data.worlds.new("w"); scene.world = w; w.use_nodes = True; bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
def light(kind, energy, color, rot=None, loc=None, size=None):
    d = bpy.data.lights.new("l", kind); d.energy = energy; d.color = color; o = bpy.data.objects.new("l", d); scene.collection.objects.link(o)
    if rot: o.rotation_euler = Vector(rot).to_track_quat("-Z", "Y").to_euler()
    if loc: o.location = loc
    if size: d.shape = "RECTANGLE"; d.size, d.size_y = size
    if kind == "SUN": d.angle = math.radians(3)
    return o
street = [light("AREA", 27000, (1, .55, .24), (0, 1, .25), (0, y, -24), (160, 6)) for y in (64, 104, 150)]
moon = light("SUN", .10, (.45, .62, 1), (.5, 1, -.55))
morn = light("SUN", 3.3, (1, .72, .45), (.80, -.30, -.42)); morn2 = light("SUN", .9, (.80, .86, 1), (-.2, 1, -.5))

cd = bpy.data.cameras.new("cam"); cam = bpy.data.objects.new("cam", cd); scene.collection.objects.link(cam); scene.camera = cam
W, H = geo["size"]; W2, H2 = (1760, 990) if not TALL else (960, 1920)
cam.rotation_euler = (math.radians(90), 0, 0); cd.sensor_fit = "HORIZONTAL"; cd.sensor_width = 36; cd.lens = 36 / (vx * MARGIN); cd.clip_end = 2000
cd.shift_y = -(.5 - geo["horizon"]) * (H / W) / MARGIN
if FRONT:
    W2, H2, HH = 840, 1080, 21.4; WW = HH * W2 / H2; Z0 = TOPW + 4.3
    cam.location = (BX, -30, Z0 - HH / 2); cd.shift_y = 0; cd.lens = 36 * (D + 30) / WW
    geo = {"cells": [[.5 + (i % 5 - 2) * CW / WW, (Z0 - (TOPW - 1.72 - (5 - i // 5) * FL + .86)) / HH] for i in range(30)], "half": [CW / 2 / WW, FL / 2 / HH]}
r = scene.render; r.engine = "CYCLES"; r.resolution_x, r.resolution_y, r.resolution_percentage = W2, H2, SCALE
r.image_settings.file_format = "OPEN_EXR"; r.image_settings.color_mode = "RGBA"; r.image_settings.color_depth = "16"
c = scene.cycles; prefs = bpy.context.preferences.addons["cycles"].preferences; prefs.compute_device_type = "OPTIX"; prefs.get_devices()
for d in prefs.devices: d.use = d.type == "OPTIX"
c.device = "GPU"; c.samples = SAMPLES; c.use_denoising = True; c.denoiser = "OPENIMAGEDENOISE"; c.max_bounces = 4; r.use_persistent_data = True

for plate in PLATES:
    night, morning = plate in ("night", "snow"), plate == "morning"
    for s_ in SNOW: s_.default_value = 1 if plate == "snow" else 0
    fog = {"night": (.020, .029, .050), "snow": (.034, .043, .066), "morning": (.92, .74, .56)}.get(plate, (0, 0, 0))
    for s_ in FOGC: s_.default_value = (*fog, 1)
    for s_ in FOGD: s_.default_value = -1 / {"morning": 250, "snow": 170}.get(plate, 260)
    for kind, L_ in GLOW.items():
        for sock, k in L_: sock.default_value = k * 1.5 if (plate, kind) in (("windows", "city"), ("thirty", "thirty")) else 0
    for o in street: o.hide_render = not night
    moon.hide_render = not night; moon.data.energy = .34 if plate == "snow" else .10; morn.hide_render = morn2.hide_render = not morning
    bg.inputs["Strength"].default_value = {"night": .085, "snow": .16, "morning": .8}.get(plate, 0); bg.inputs["Color"].default_value = (.38, .52, .85, 1) if night else (.78, .84, 1, 1)
    e = sorted(ramp.elements, key=lambda q: q.position)
    cols = {"night": ((.050, .044, .050), (.026, .034, .056), (.010, .016, .032)), "snow": ((.070, .066, .078), (.046, .055, .080), (.024, .032, .054)), "morning": ((1.25, .92, .62), (1.05, .86, .72), (.60, .70, .82))}.get(plate, ((0,)*3,)*3)
    for q, cc in zip(e, cols): q.color = (*cc, 1)
    r.filepath = os.path.join(OUT, f"{LAYOUT}_street_{plate}.exr"); bpy.ops.render.render(write_still=True)
    print("PLATE street", plate, flush=True)
if not FRONT: geo["margin"] = MARGIN
json.dump(geo, open(os.path.join(OUT, LAYOUT + ".json"), "w"), indent=1)
