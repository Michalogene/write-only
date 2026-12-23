"""
The room, modelled and lit in Blender. Nothing here is needed to run the site.

  blender -b --python studio/room.py -- --layout wide --plate room_lamp --scale 100 --samples 384 --out studio/renders

Every light is rendered on its own plate, so the page can mix them live: turning
the lamp off in the browser really removes the lamp's light from the room.
"""
import bpy, bmesh, math, random, sys, os, json
from mathutils import Vector, Matrix, Euler

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def arg(name, default):
    return argv[argv.index("--" + name) + 1] if "--" + name in argv else default

LAYOUT = arg("layout", "wide")
PLATES = arg("plate", "room_lamp").split(",")
SCALE = int(arg("scale", "100"))
SAMPLES = int(arg("samples", "256"))
OUT = os.path.abspath(arg("out", "studio/renders"))
TALL = LAYOUT == "tall"
rnd = random.Random(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection

# ------------------------------------------------------------------ helpers

def link(o):
    col.objects.link(o)
    return o

def finish(me, smooth=40):
    for p in me.polygons:
        p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(smooth))

def mesh(name, verts, faces, mat, smooth=40):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.validate()
    o = link(bpy.data.objects.new(name, me))
    if mat: me.materials.append(mat)
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    finish(me, smooth)
    return o

def bevel(o, w, seg=3):
    if w > 0:
        m = o.modifiers.new("bevel", "BEVEL")
        m.width = w; m.segments = seg; m.limit_method = "ANGLE"; m.angle_limit = math.radians(35)
        m.harden_normals = True
    return o

def box(name, size, loc, mat, bev=0.002, rot=(0, 0, 0), seg=3):
    x, y, z = (s / 2 for s in size)
    v = [(-x,-y,-z),(x,-y,-z),(x,y,-z),(-x,y,-z),(-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)]
    f = [(0,1,2,3),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    o = mesh(name, v, f, mat, 30)
    o.location = loc; o.rotation_euler = rot
    return bevel(o, bev, seg)

def lathe(name, prof, mat, seg=96, loc=(0,0,0), rot=(0,0,0), smooth=35, ripple=None):
    verts, faces = [], []
    n = len(prof)
    for i in range(seg):
        a = 2 * math.pi * i / seg
        for j, (r, z) in enumerate(prof):
            rr = r * (1 + (ripple(a, j / (n - 1)) if ripple else 0))
            verts.append((rr * math.cos(a), rr * math.sin(a), z))
    for i in range(seg):
        k = (i + 1) % seg
        for j in range(n - 1):
            faces.append((i*n+j, k*n+j, k*n+j+1, i*n+j+1))
    o = mesh(name, verts, faces, mat, smooth)
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data); bm.free()
    finish(o.data, smooth)
    o.location = loc; o.rotation_euler = rot
    return o

def extrude(name, prof, x0, x1, mat, bev=0.003, seg=4):
    """Side profile (y, z) pulled along x."""
    n = len(prof)
    v = [(x0, y, z) for y, z in prof] + [(x1, y, z) for y, z in prof]
    f = [tuple(range(n)), tuple(range(n, 2 * n))] + [(i, (i+1) % n, n + (i+1) % n, n + i) for i in range(n)]
    return bevel(mesh(name, v, f, mat, 30), bev, seg)

def tube(name, pts, r, mat, radii=None, res=12, cyclic=False):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"; cu.bevel_depth = r; cu.bevel_resolution = 6; cu.resolution_u = res; cu.use_fill_caps = True
    sp = cu.splines.new("NURBS"); sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        sp.points[i].co = (*p, 1)
        sp.points[i].radius = radii[i] if radii else 1
    sp.use_endpoint_u = not cyclic; sp.use_cyclic_u = cyclic; sp.order_u = 4
    o = link(bpy.data.objects.new(name, cu))
    cu.materials.append(mat)
    return o

FONT = {}
def font(path):
    if path not in FONT:
        FONT[path] = bpy.data.fonts.load(path)
    return FONT[path]

def label(name, s, size, loc, rot, mat, face="C:/Windows/Fonts/GOTHICB.TTF", depth=0.00005):
    cu = bpy.data.curves.new(name, "FONT")
    cu.body = s; cu.size = size; cu.align_x = "CENTER"; cu.align_y = "CENTER"; cu.extrude = depth
    try: cu.font = font(face)
    except Exception: pass
    o = link(bpy.data.objects.new(name, cu)); cu.materials.append(mat)
    o.location = loc; o.rotation_euler = rot
    return o

# ---------------------------------------------------------------- materials

def principled(name, color, rough=0.5, metal=0.0, coat=0.0, sheen=0.0, bump=None, vary=None, sss=0.0, spec=0.5):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.12
    b.inputs["Sheen Weight"].default_value = sheen
    b.inputs["Subsurface Weight"].default_value = sss
    b.inputs["Specular IOR Level"].default_value = spec
    tc = nt.nodes.new("ShaderNodeTexCoord")
    if vary:                                  # (scale, amount): slow stains, handling, age
        no = nt.nodes.new("ShaderNodeTexNoise"); no.inputs["Scale"].default_value = vary[0]; no.inputs["Detail"].default_value = 8
        nt.links.new(tc.outputs["Object"], no.inputs["Vector"])
        mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs["From Min"].default_value = .3; mr.inputs["From Max"].default_value = .7
        mr.inputs["To Min"].default_value = 1 - vary[1]; mr.inputs["To Max"].default_value = 1 + vary[1]
        nt.links.new(no.outputs["Fac"], mr.inputs["Value"])
        mu = nt.nodes.new("ShaderNodeVectorMath"); mu.operation = "SCALE"; mu.inputs[0].default_value = color
        nt.links.new(mr.outputs["Result"], mu.inputs["Scale"])
        nt.links.new(mu.outputs["Vector"], b.inputs["Base Color"])
        r2 = nt.nodes.new("ShaderNodeMath"); r2.operation = "MULTIPLY"; r2.inputs[1].default_value = rough
        nt.links.new(mr.outputs["Result"], r2.inputs[0]); nt.links.new(r2.outputs[0], b.inputs["Roughness"])
    if bump:                                  # (scale, distance)
        no = nt.nodes.new("ShaderNodeTexNoise"); no.inputs["Scale"].default_value = bump[0]; no.inputs["Detail"].default_value = 6
        nt.links.new(tc.outputs["Object"], no.inputs["Vector"])
        bu = nt.nodes.new("ShaderNodeBump"); bu.inputs["Distance"].default_value = bump[1]; bu.inputs["Strength"].default_value = 1
        nt.links.new(no.outputs["Fac"], bu.inputs["Height"]); nt.links.new(bu.outputs["Normal"], b.inputs["Normal"])
    return m

def wood(name, dark, light, scale=(1.2, 14, 14), rough=0.42, coat=0.25):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; N = nt.nodes.new; L = nt.links.new
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tc = N("ShaderNodeTexCoord"); mp = N("ShaderNodeMapping"); mp.inputs["Scale"].default_value = scale
    L(tc.outputs["Object"], mp.inputs["Vector"])
    warp = N("ShaderNodeTexNoise"); warp.inputs["Scale"].default_value = 1.6; warp.inputs["Detail"].default_value = 3
    L(mp.outputs["Vector"], warp.inputs["Vector"])
    mix = N("ShaderNodeVectorMath"); mix.operation = "MULTIPLY_ADD"; mix.inputs[1].default_value = (.9, .9, .9)
    L(warp.outputs["Color"], mix.inputs[0]); L(mp.outputs["Vector"], mix.inputs[2])
    fine = N("ShaderNodeTexNoise"); fine.inputs["Scale"].default_value = 5; fine.inputs["Detail"].default_value = 12; fine.inputs["Roughness"].default_value = .68
    L(mix.outputs["Vector"], fine.inputs["Vector"])
    cr = N("ShaderNodeValToRGB"); e = cr.color_ramp.elements
    e[0].position = .32; e[0].color = (*dark, 1); e[1].position = .72; e[1].color = (*light, 1)
    L(fine.outputs["Fac"], cr.inputs["Fac"]); L(cr.outputs["Color"], b.inputs["Base Color"])
    rr = N("ShaderNodeMapRange"); rr.inputs["To Min"].default_value = rough - .1; rr.inputs["To Max"].default_value = rough + .16
    L(fine.outputs["Fac"], rr.inputs["Value"]); L(rr.outputs["Result"], b.inputs["Roughness"])
    bu = N("ShaderNodeBump"); bu.inputs["Distance"].default_value = .0004; bu.inputs["Strength"].default_value = .6
    L(fine.outputs["Fac"], bu.inputs["Height"]); L(bu.outputs["Normal"], b.inputs["Normal"])
    b.inputs["Coat Weight"].default_value = coat; b.inputs["Coat Roughness"].default_value = .28
    return m

def cloth(name, color, through=0.5, weave=900, bump=.00025):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; N = nt.nodes.new; L = nt.links.new
    nt.nodes.clear()
    out = N("ShaderNodeOutputMaterial"); d = N("ShaderNodeBsdfDiffuse"); t = N("ShaderNodeBsdfTranslucent"); mx = N("ShaderNodeMixShader")
    d.inputs["Color"].default_value = (*color, 1); t.inputs["Color"].default_value = (*color, 1); mx.inputs["Fac"].default_value = through
    tc = N("ShaderNodeTexCoord"); no = N("ShaderNodeTexNoise"); no.inputs["Scale"].default_value = weave; no.inputs["Detail"].default_value = 2
    mp = N("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1, 1, .12)
    L(tc.outputs["Object"], mp.inputs["Vector"]); L(mp.outputs["Vector"], no.inputs["Vector"])
    bu = N("ShaderNodeBump"); bu.inputs["Distance"].default_value = bump; L(no.outputs["Fac"], bu.inputs["Height"])
    L(bu.outputs["Normal"], d.inputs["Normal"]); L(d.outputs[0], mx.inputs[1]); L(t.outputs[0], mx.inputs[2]); L(mx.outputs[0], out.inputs["Surface"])
    return m

M = {}
M["desk"] = wood("desk", (.045, .019, .009), (.19, .083, .036))
M["shelf"] = wood("shelf", (.10, .05, .025), (.27, .14, .07))
M["frame"] = principled("frame", (.115, .16, .135), .48, bump=(60, .0004), vary=(9, .12))
M["wall"] = principled("wall", (.33, .27, .19), .92, bump=(38, .0012), vary=(3, .10))
M["enamel"] = principled("enamel", (.075, .215, .205), .34, coat=.55, bump=(420, .00006), vary=(14, .07))
M["enamel2"] = principled("enamel2", (.055, .165, .158), .42, coat=.3, bump=(420, .00006))
M["bed"] = principled("bed", (.018, .019, .019), .62)
M["rubber"] = principled("rubber", (.014, .013, .013), .55, bump=(300, .00005))
M["chrome"] = principled("chrome", (.72, .70, .66), .19, metal=1, vary=(40, .12))
M["brass"] = principled("brass", (.62, .40, .16), .30, metal=1, vary=(30, .15))
M["ivory"] = principled("ivory", (.76, .68, .52), .32, coat=.4, sss=.05, vary=(60, .05))
M["ink"] = principled("ink", (.022, .017, .014), .5)
M["ink_on"] = principled("ink_on", (.80, .72, .56), .5)
M["red"] = principled("red", (.60, .062, .022), .33, coat=.45, vary=(50, .06))
M["paper"] = principled("paper", (.80, .755, .655), .9, bump=(700, .00005), spec=.2)
M["paper2"] = principled("paper2", (.70, .63, .50), .92, bump=(500, .00006), spec=.2)
M["kraft"] = principled("kraft", (.40, .26, .14), .9, bump=(600, .00006), spec=.2)
M["pages"] = principled("pages", (.62, .53, .38), .95, bump=(900, .0002), spec=.1)
M["ceramic"] = principled("ceramic", (.58, .50, .37), .28, coat=.6, vary=(25, .10))
M["glaze"] = principled("glaze", (.30, .115, .030), .20, coat=.9, vary=(18, .35))
M["mug"] = principled("mug", (.66, .60, .49), .35, coat=.5, bump=(120, .0002), vary=(40, .08))
M["tea"] = principled("tea", (.10, .030, .008), .06, coat=1)
M["leaf"] = principled("leaf", (.05, .115, .035), .42, coat=.2, vary=(20, .35))
M["clay"] = principled("clay", (.36, .145, .07), .85, bump=(90, .0004), vary=(20, .12))
M["soil"] = principled("soil", (.03, .02, .014), 1, bump=(200, .003))
M["glass_dark"] = principled("glass_dark", (.006, .007, .009), .08, coat=1)
M["twine"] = principled("twine", (.47, .34, .19), .95)
M["linen"] = cloth("linen", (.60, .45, .28), .45)
M["shade"] = cloth("shade", (.74, .43, .185), .40, weave=1400, bump=.00012)
M["grille"] = cloth("grille", (.30, .20, .11), .0, weave=1600, bump=.0006)
for i, c in enumerate([(.36,.075,.045), (.06,.12,.135), (.42,.27,.09), (.13,.155,.085), (.50,.41,.28), (.16,.055,.05), (.065,.075,.12)]):
    M["cover%d" % i] = principled("cover%d" % i, c, .78, sheen=.25, bump=(900, .00025), vary=(30, .10))

LAMP, NIGHT, MORN = [], [], []       # every light belongs to exactly one plate
CAT, PAPER, KEYS = [], [], []

def area(name, group, loc, target, size, power, color, spread=180):
    d = bpy.data.lights.new(name, "AREA"); d.shape = "RECTANGLE"; d.size, d.size_y = size; d.energy = power; d.color = color
    d.spread = math.radians(spread)
    o = link(bpy.data.objects.new(name, d)); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    o.visible_camera = False
    group.append(o); return o

# -------------------------------------------------------------------- shell

WY = .56                                          # inside face of the window wall
SILL = .058
box("desk", (3, 1.2, .04), (0, .02, -.02), M["desk"], .003)
for x0, x1, z0, z1 in [(-2, -.60, -1, 2.2), (.60, 2, -1, 2.2), (-.60, .60, -1, SILL - .012), (-.60, .60, 1.05, 2.2)]:
    box("wall", (x1 - x0, .2, z1 - z0), ((x0+x1)/2, WY + .1, (z0+z1)/2), M["wall"], .004)
for x in (-1.7, 1.7):
    box("side", (.1, 4, 3.2), (x, -1.2, .6), M["wall"], 0)
box("back", (4, .1, 3.2), (0, -3, .6), M["wall"], 0)
box("ceiling", (4, 5, .1), (0, -1, 2.2), M["wall"], 0)
box("floor", (4, 5, .1), (0, -1, -.75), M["shelf"], 0)

box("sill", (1.28, .20, .026), (0, WY - .055, SILL - .013), M["frame"], .005)
box("sill_lip", (1.24, .03, .034), (0, WY - .13, SILL - .032), M["frame"], .004)
FY = WY + .07
SASH, LATCH = [], []                              # what swings open, and what you turn first: painted on their own
def bar(x0, x1, z0, z1, d=.045, y=FY, b=.004):
    return box("bar", (x1 - x0, d, z1 - z0), ((x0+x1)/2, y, (z0+z1)/2), M["frame"], b)
bar(-.60, -.555, SILL, 1.05, .07); bar(.555, .60, SILL, 1.05, .07); bar(-.60, .60, SILL - .01, SILL + .034, .07)
MULL = .0 if not TALL else -.052
SASH.append(bar(MULL - .024, MULL + .024, SILL + .03, 1.045, .062))
for a, b_ in ((-.555, MULL - .024), (MULL + .024, .555)):       # sashes
    mid = (a + b_) / 2
    SASH += [bar(a, a + .02, SILL + .03, 1.04, .04), bar(b_ - .02, b_, SILL + .03, 1.04, .04), bar(a, b_, SILL + .03, SILL + .056, .04), bar(a, b_, 1.022, 1.045, .04),
             bar(mid - .0065, mid + .0065, SILL + .05, 1.04, .026), bar(a, b_, .405, .418, .026)]
SASH.append(lathe("catch", [(0, 0), (.007, 0), (.007, .004), (.004, .008), (.009, .016), (.009, .022), (0, .026)], M["brass"], 32, (MULL + .004, FY - .03, .24), (math.radians(90), 0, 0)))
LATCH.append(box("catch_arm", (.009, .008, .052), (MULL + .004, FY - .056, .222), M["brass"], .003))

# curtains: gathered linen, never quite symmetrical
def curtain(x0, x1, seed):
    r = random.Random(seed); nx, nz = 160, 46; v, f = [], []
    ph = [r.uniform(0, 6.28) for _ in range(4)]
    for j in range(nz):
        t = j / (nz - 1); z = -.02 + t * 1.2
        for i in range(nx):
            s = i / (nx - 1)
            amp = .017 * (.75 + .35 * t)
            y = amp * math.sin(s * 34 + ph[0] + .5 * math.sin(t * 2.2 + ph[1])) + .009 * math.sin(s * 71 + ph[2] + t * 1.4) + .005 * math.sin(t * 6 + s * 9)
            side = (x1 - x0) * .05 * math.sin(t * 2.6 + ph[3])
            v.append((x0 + (x1 - x0) * s + side * (1 - abs(2*s-1)) + .004 * math.cos(s * 34 + ph[0]), WY - .05 + y, z))
    for j in range(nz - 1):
        for i in range(nx - 1):
            f.append((j*nx+i, j*nx+i+1, (j+1)*nx+i+1, (j+1)*nx+i))
    mesh("curtain", v, f, M["linen"], 180)
curtain(-.80, -.50, 3); curtain(.525, .82, 5)

# --------------------------------------------------------------- typewriter

def slope(y):                                      # the keyboard bed
    return .062 + (y + .108) * .335
bodyX = .172
cheek = [(-.236, .008), (-.238, .026), (-.215, .040), (-.110, .080), (-.092, .092), (-.030, .1125), (-.018, .108), (-.016, .085), (.075, .078), (.105, .050), (.105, .008)]
for s in (-1, 1):
    extrude("cheek", cheek, *(sorted((s * bodyX, s * (bodyX - .017)))), M["enamel"], .0045, 5)
extrude("tray", [(-.232, .008), (-.233, .022), (-.214, .028), (-.096, .062), (-.096, .008)], -bodyX + .016, bodyX - .016, M["bed"], .002)
extrude("lip", [(-.238, .008), (-.239, .022), (-.228, .0275), (-.220, .0275), (-.219, .008)], -bodyX + .016, bodyX - .016, M["enamel"], .003)
CY0, CZ0, CY1, CZ1 = -.0925, .0715, -.0275, .1085    # cover plate, front edge to back edge
extrude("cover", [(CY0, CZ0 - .020), (CY0, CZ0), (CY1, CZ1), (CY1 + .012, CZ1 - .012), (CY1 + .012, .04)], -bodyX + .0165, bodyX - .0165, M["enamel"], .0035, 5)
extrude("back", [(.022, .04), (.022, .088), (.075, .080), (.100, .052), (.100, .010), (.022, .010)], -bodyX + .016, bodyX - .016, M["enamel2"], .005)
tilt = math.atan2(CZ1 - CZ0, CY1 - CY0)
def on_cover(t, lift=0):                            # t: 0 front edge … 1 back edge
    return (CY0 + (CY1 - CY0) * t - math.sin(tilt) * lift, CZ0 + (CZ1 - CZ0) * t + math.cos(tilt) * lift)

FUNC = {}
def slab(name, x, w, mat, t=.47, h=.027):
    y, z = on_cover(t, .0008)
    box(name + "_well", (w + .006, h + .006, .003), (x, y, z), M["bed"], .0045, (tilt, 0, 0), 5)
    y, z = on_cover(t, .0052)
    o = box(name, (w, h, .009), (x, y, z), mat, .0036, (tilt, 0, 0), 6)
    KEYS.append((o, Vector((0, math.sin(tilt), -math.cos(tilt))) * .0024, 0)); FUNC[name] = (o, w, h)
slab("keep", -.0895, .078, M["ivory"]); slab("post", .0895, .078, M["red"])
y, z = on_cover(.47, .0006)
box("window_ring", (.074, .031, .0045), (0, y, z), M["chrome"], .0042, (tilt, 0, 0), 5)
y, z = on_cover(.47, .0022)
cw = box("window", (.066, .024, .0032), (0, y, z), M["glass_dark"], .0026, (tilt, 0, 0), 5); FUNC["count"] = (cw, .066, .024)
for x in (-.146, .146):
    y, z = on_cover(.80, .0)
    lathe("screw", [(0, .0014), (.0022, .0013), (.0027, .0004), (.0027, -.001)], M["chrome"], 24, (x, y, z), (tilt, 0, 0))

KEYMAP = {}
rows = ["1234567890", "QWERTYUIOP", "ASDFGHJKL;", "ZXCVBNM,.?"]
STEP, R, LEAN = .0252, .0102, .50
def key(ch, x, y, row):
    z = slope(y)
    prof = [(0, .0166), (R * .72, .0168), (R * .90, .0176), (R * .93, .0176)]
    cap = lathe("key_" + ch, prof + [(R * .93, .014)], M["ivory"], 48, (x, y, z), (LEAN, 0, 0))
    ring = lathe("ring_" + ch, [(R*.92, .0140), (R*.92, .0181), (R*.965, .0187), (R, .0181), (R, .0140), (R*.5, .0128), (R*.2, .012), (R*.2, -.006)], M["chrome"], 48, (x, y, z), (LEAN, 0, 0))
    off = Euler((LEAN, 0, 0)).to_matrix() @ Vector((0, 0, .01705))
    tx = label("t_" + ch, ch, .0108, (x + off.x, y + off.y, z + off.z), (LEAN, 0, 0), M["ink"])
    for o in (cap, ring, tx): KEYS.append((o, Vector((0, 0, -.0028)), row % 2))
    KEYMAP[ch] = Vector((x, y, z)) + off
for r, row in enumerate(rows):
    yy = -.1155 - r * .0232
    x0 = -(len(row) - 1) * STEP / 2 + [-.0060, .0010, .0060, .0090][r] - .004
    for i, ch in enumerate(row):
        key(ch, x0 + i * STEP, yy, r)
sy = -.1155 - 4 * .0232 + .0010
for name, word, x, r_ in [("Tab", "tab", -.1405, 1), ("CapsLock", "lock", -.1405, 2), ("Shift", "shift", -.1405, 3), ("Backspace", "back", .1405, 1), ("Enter", "ret", .1405, 2), ("ShiftR", "shift", .1420, 3)]:
    n0 = len(KEYS); key(name, x, -.1155 - r_ * .0232, r_)
    KEYS[n0][0].data.materials[0] = M["ink"]
    t = KEYS[n0 + 2][0]; t.data.body = word; t.data.size = .0056; t.data.materials[0] = M["ink_on"]
space = box("space", (.150, .0125, .007), (.004, sy, slope(sy) + .0135), M["ivory"], .0033, (.10, 0, 0), 6)
KEYS.append((space, Vector((0, 0, -.0026)), 0)); KEYMAP[" "] = Vector((.004, sy, slope(sy) + .017))

PZ, PR = .1130, .0155                              # platen
rot90 = (0, math.radians(90), 0)
lathe("platen", [(0, -.150), (PR - .001, -.150), (PR, -.149), (PR, .149), (PR - .001, .150), (0, .150)], M["rubber"], 96, (0, .004, PZ), rot90)
for s in (-1, 1):
    lathe("collar", [(0, 0), (.0135, 0), (.0135, .010), (.006, .012), (.006, .022)], M["chrome"], 64, (s * .150, .004, PZ), (0, s * math.radians(90), 0))
    lathe("knob", [(0, 0), (.0150, 0), (.0166, .002), (.0166, .014), (.0145, .0165), (0, .0172)], M["bed"], 60, (s * .171, .004, PZ), (0, s * math.radians(90), 0), 35, lambda a, t: .022 * math.cos(a * 30) if .1 < t < .9 else 0)
    box("carriage_end", (.010, .044, .034), (s * .1555, .012, PZ - .004), M["enamel2"], .006, seg=5)
box("carriage_rail", (.302, .010, .012), (0, .031, PZ - .010), M["chrome"], .003)
tube("lever", [(-.158, -.004, PZ + .012), (-.170, -.016, PZ + .022), (-.186, -.040, PZ + .034), (-.196, -.066, PZ + .040), (-.201, -.082, PZ + .040)], .0030, M["chrome"], [1.1, 1, 1, 1.25, 1.7])
BAILZ = PZ + .0285
tube("bail", [(-.151, .002, PZ + .010), (-.151, -.006, BAILZ - .004), (-.147, -.0085, BAILZ), (-.135, -.0085, BAILZ), (.135, -.0085, BAILZ), (.147, -.0085, BAILZ), (.151, -.006, BAILZ - .004), (.151, .002, PZ + .010)], .0016, M["chrome"])
for x in (-.092, .092):
    lathe("roller", [(0, -.0055), (.0042, -.0055), (.0046, -.004), (.0046, .004), (.0042, .0055), (0, .0055)], M["rubber"], 40, (x, -.0085, BAILZ), rot90)
for s in (-1, 1):
    for yy in (-.21, .08):
        lathe("foot", [(0, 0), (.010, 0), (.009, .009), (0, .009)], M["rubber"], 32, (s * .15, yy, 0))
label("brand", "write-only", .0074, (-.1185, *on_cover(1.0, .0)), (tilt, 0, 0), M["ink_on"]).hide_render = True

# the sheet: a real one, taller than you will ever need
PW = .118; PTOP = .80
v, f = [], []
prof = [(-.0125, PZ - .009), (-.0122, PZ), (-.0100, PZ + .010), (-.0070, PZ + .020), (-.0050, PZ + .032), (-.0040, PZ + .06)] + [(-.0040 + .0010 * math.sin(t * .5), PZ + .06 + (PTOP - PZ - .06) * t / 20) for t in range(1, 21)]
for y, z in prof:
    for i in range(25):
        x = -PW + 2 * PW * i / 24
        v.append((x, y + .0011 * (x / PW) ** 2 * min(1, max(0, (z - PZ) * 20)), z))
for j in range(len(prof) - 1):
    for i in range(24):
        f.append((j*25+i, j*25+i+1, (j+1)*25+i+1, (j+1)*25+i))
sheet_mat = bpy.data.materials.new("sheet"); sheet_mat.use_nodes = True
nt = sheet_mat.node_tree; nt.nodes.clear(); N = nt.nodes.new; L = nt.links.new
o_, d_, t_, mx = N("ShaderNodeOutputMaterial"), N("ShaderNodeBsdfDiffuse"), N("ShaderNodeBsdfTranslucent"), N("ShaderNodeMixShader")
d_.inputs["Color"].default_value = (.83, .785, .69, 1); t_.inputs["Color"].default_value = (.83, .75, .60, 1); mx.inputs["Fac"].default_value = .22
tc, no, bu = N("ShaderNodeTexCoord"), N("ShaderNodeTexNoise"), N("ShaderNodeBump")
no.inputs["Scale"].default_value = 520; no.inputs["Detail"].default_value = 5; bu.inputs["Distance"].default_value = .00007
L(tc.outputs["Object"], no.inputs["Vector"]); L(no.outputs["Fac"], bu.inputs["Height"]); L(bu.outputs["Normal"], d_.inputs["Normal"])
L(d_.outputs[0], mx.inputs[1]); L(t_.outputs[0], mx.inputs[2]); L(mx.outputs[0], o_.inputs["Surface"])
sheet = mesh("sheet", v, f, sheet_mat, 180); PAPER.append(sheet)

# --------------------------------------------------------------------- lamp

lx, ly, ls = (-.325, .105, .80) if not TALL else (-.128, .360, .80)
lz = 0
lathe("lamp_base", [(r * ls, z * ls) for r, z in [(0, 0), (.052, 0), (.054, .004), (.050, .010), (.036, .017), (.040, .026), (.056, .046), (.061, .066), (.055, .088), (.036, .108), (.018, .120), (.013, .128), (.013, .134), (0, .134)]], M["glaze"], 128, (lx, ly, lz), smooth=60)
lathe("lamp_neck", [(r * ls, z * ls) for r, z in [(0, .132), (.0145, .132), (.0145, .137), (.006, .140), (.0055, .196), (.013, .198), (.013, .226), (0, .226)]], M["brass"], 48, (lx, ly, lz))
prof = [((.128 - .050 * t ** .92) * ls, (.196 + .150 * t) * ls) for t in [i / 24 for i in range(25)]]
lathe("lamp_shade", prof, M["shade"], 1152, (lx, ly, lz), smooth=180, ripple=lambda a, t: .020 * math.sin(a * 72))
for zz, rr in ((.196, .1285), (.346, .0785)):
    ring_pts = [(rr * ls * math.cos(a) + lx, rr * ls * math.sin(a) + ly, zz * ls + lz) for a in [i * math.pi / 16 for i in range(32)]]
    tube("shade_trim", ring_pts, .0018, M["kraft"], cyclic=True)
bulb = bpy.data.lights.new("bulb", "POINT"); bulb.energy = 2.3; bulb.color = (1, .56, .235); bulb.shadow_soft_size = .021
bo = link(bpy.data.objects.new("bulb", bulb)); bo.location = (lx, ly, lz + .262 * ls); LAMP.append(bo)
chain = [(lx + .030 * ls, ly - .02, lz + .222 * ls - i * .0045) for i in range(15)]
for p in chain:
    lathe("bead", [(0, -.0012), (.0011, -.0005), (.0011, .0005), (0, .0012)], M["brass"], 10, p)

# --------------------------------------------------------------- the things

def book(x, y, z, w, d, h, rot, cover, title=None, face="C:/Windows/Fonts/ROCK.TTF"):
    """Lying flat, spine toward us. Returns the height it adds."""
    R_ = Matrix.Rotation(rot, 4, "Z"); at = lambda p: R_ @ Vector(p) + Vector((x, y, z))
    t = .0022
    box("page", (w - .006, d - .005, h - 2 * t), at((0, .001, h / 2)), M["pages"], .001, (0, 0, rot))
    box("c1", (w, d, t), at((0, 0, t / 2)), cover, .0008, (0, 0, rot)); box("c2", (w, d, t), at((0, 0, h - t / 2)), cover, .0008, (0, 0, rot))
    n = 10; pr = [(-d / 2 - .0045 * math.cos(math.pi * (i / n - .5)), h * i / n) for i in range(n + 1)] + [(-d / 2 + .003, h), (-d / 2 + .003, 0)]
    s = extrude("spine", pr, -w / 2, w / 2, cover, .0006); s.location = at((0, 0, 0)); s.rotation_euler = (0, 0, rot)
    if title:
        label("title", title, min(h * .44, .0125), at((0, -d / 2 - .0049, h * .47)), (math.radians(90), 0, rot), M["brass"], face, .0002)
        for q in (-.43, .43):
            box("band", (.0016, .0006, h * .9), at((w * q, -d / 2 - .0036, h / 2)), M["brass"], 0, (0, 0, rot))
    return h

def pile(x, y, books, z=0):
    for w, d, h, r_, c, t in books:
        z += book(x + rnd.uniform(-.006, .006), y + rnd.uniform(-.004, .004), z, w, d, h, r_, M["cover%d" % c], t) + .0003
    return z

def envelope(x, y, z, r_, mat, w=.150, d=.100):
    o = box("envelope", (w, d, .0016), (x, y, z), mat, .0006, (0, 0, r_))
    R_ = Matrix.Rotation(r_, 4, "Z")
    pts = [R_ @ Vector(p) + Vector((x, y, z + .0011)) for p in [(-w*.49, d*.49, 0), (0, -d*.04, .0006), (w*.49, d*.49, 0)]]
    mesh("flap", pts, [(0, 1, 2)], mat, 30)
    return o

def loose(x, y, z, r_, w=.148, d=.205, curl=.006):
    v, f = [], []; n = 14
    for j in range(n):
        for i in range(n):
            a, b = i / (n - 1) - .5, j / (n - 1) - .5
            v.append((a * w, b * d, curl * (max(0, a * b * 4) ** 2) + .0006 * math.sin(a * 5 + b * 3)))
    for j in range(n - 1):
        for i in range(n - 1): f.append((j*n+i, j*n+i+1, (j+1)*n+i+1, (j+1)*n+i))
    o = mesh("loose", v, f, M["paper"], 180); o.location = (x, y, z); o.rotation_euler = (0, 0, r_); return o

def mug(x, y, z=0, r_=.0):
    lathe("mug", [(0, .003), (.030, .003), (.033, .006), (.0385, .020), (.0395, .060), (.0390, .080), (.0378, .0822), (.0362, .080), (.0360, .060), (.0350, .022), (.026, .010), (0, .009)], M["mug"], 96, (x, y, z), smooth=60)
    lathe("tea", [(0, .0675), (.0352, .0675), (.0358, .0682)], M["tea"], 64, (x, y, z))
    c, s = math.cos(r_), math.sin(r_)
    tube("handle", [(x + c * a, y + s * a, z + b) for a, b in [(.036, .068), (.050, .071), (.063, .062), (.064, .042), (.052, .026), (.036, .024)]], .0048, M["mug"], [1.2, 1, .9, .9, 1, 1.2])

def radio(x, y, z, r_, s=1):
    R_ = Matrix.Rotation(r_, 4, "Z"); at = lambda *p: R_ @ (Vector(p) * s) + Vector((x, y, z)); q = (0, 0, r_)
    box("radio", (.200*s, .070*s, .118*s), at(0, 0, .061), M["shelf"], .014*s, q, 8)
    box("radio_face", (.178*s, .004*s, .096*s), at(0, -.0345, .061), M["ivory"], .0018, q)
    box("radio_cloth", (.098*s, .004*s, .078*s), at(-.032, -.0362, .061), M["grille"], .0015, q)
    for i in range(7):
        box("slat", (.0022*s, .004*s, .078*s), at(-.032 - .042 + i * .014, -.0385, .061), M["brass"], .0006, q)
    box("dial", (.050*s, .003*s, .026*s), at(.052, -.0365, .086), DIAL, .001, q)
    box("needle", (.0012*s, .002*s, .022*s), at(.046, -.0385, .086), M["red"], 0, q)
    for dx, rr in ((.040, .0095), (.066, .0095)):
        lathe("rknob", [(0, .014*s), (rr*.9*s, .014*s), (rr*s, .012*s), (rr*s, 0)], M["ink"], 40, at(dx, -.036, .036), (math.radians(90), 0, r_))
    for i in range(3):
        box("foot", (.02*s, .02*s, .004*s), at(-.07 + i*.07, 0, .002), M["ink"], .001, q)

DIAL = principled("dial", (.75, .55, .28), .4)

def phone(x, y, z, r_):                                # face down, and staying that way
    box("phone", (.072, .148, .0078), (x, y, z + .0039), M["glass_dark"], .0036, (0, 0, r_), 6)
    R_ = Matrix.Rotation(r_, 4, "Z")
    box("cam", (.030, .032, .0018), R_ @ Vector((-.016, .052, 0)) + Vector((x, y, z + .0086)), M["ink"], .0008, (0, 0, r_), 5)

def leaf(p, d, s, roll):
    v, f = [], []; n = 9
    for i in range(n):
        t = i / (n - 1); w = .5 * math.sin(math.pi * t ** .62) * (1 - .25 * t)
        for k in (-1, -.5, 0, .5, 1):
            v.append((k * w * s * .95, t * s * 1.25, s * (.10 * abs(k) * w * 2 - .42 * t * t)))
    for i in range(n - 1):
        for k in range(4): f.append((i*5+k, i*5+k+1, (i+1)*5+k+1, (i+1)*5+k))
    o = mesh("leaf", v, f, M["leaf"], 180); o.location = p; o.rotation_euler = (d.x, roll, d.z); return o

def plant(x, y, z, s=1, vines=9, seed=2):
    r = random.Random(seed)
    lathe("pot", [(a*s, b*s) for a, b in [(0, 0), (.031, 0), (.040, .058), (.044, .058), (.045, .074), (.040, .075), (.038, .066), (0, .064)]], M["clay"], 72, (x, y, z))
    lathe("soil", [(0, .068*s), (.039*s, .066*s)], M["soil"], 40, (x, y, z))
    for i in range(vines):
        a = r.uniform(0, 6.28); reach = r.uniform(.05, .10) * s; drop = r.uniform(-.05, .09) * s
        pts = [Vector((x, y, z + .066*s)), Vector((x + math.cos(a)*reach*.45, y + math.sin(a)*reach*.35, z + (.105 + max(0, drop)*.8)*s + .0)), Vector((x + math.cos(a)*reach, y + math.sin(a)*reach*.6, z + .066*s + drop))]
        tube("stem", pts, .0010*s, M["leaf"])
        for k in range(5):
            t = .35 + .65 * k / 4; q = pts[0].lerp(pts[1], t).lerp(pts[1].lerp(pts[2], t), t)
            leaf(q, Vector((r.uniform(-.5, .5), 0, a - math.pi/2 + r.uniform(-.9, .9))), s * r.uniform(.024, .040), r.uniform(-.5, .5))

def pencil(p0, p1, mat):
    a, b = Vector(p0), Vector(p1); q = (b - a).to_track_quat("Z", "Y"); L_ = (b - a).length
    lathe("pencil", [(0, 0), (.0035, 0), (.0035, L_ * .90), (.0008, L_ * .995), (0, L_)], mat, 6, a, q.to_euler(), 10)

def ball(x, y, r_, seed):                              # one line that didn't work out
    r = random.Random(seed); bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=4, radius=r_)
    dirs = [Vector((r.gauss(0,1), r.gauss(0,1), r.gauss(0,1))).normalized() for _ in range(46)]
    for v in bm.verts:
        n = v.co.normalized(); d = max(n.dot(q) - .92 + .02 * (i % 4) for i, q in enumerate(dirs))
        v.co = n * r_ * (.80 + 2.2 * max(-.10, min(d, .07)))
    me = bpy.data.meshes.new("ball"); bm.to_mesh(me); bm.free(); me.materials.append(M["paper"])
    for p in me.polygons: p.use_smooth = False
    o = link(bpy.data.objects.new("ball", me)); o.location = (x, y, r_ * .78); return o

if not TALL:
    # left, near the lamp: drafts
    for i in range(11):
        loose(-.318 + rnd.uniform(-.008, .008), -.115 + rnd.uniform(-.006, .006), .0008 + i * .0011, rnd.uniform(-.10, .10) + .10, curl=.004 + (i > 8) * .010)
    pencil((-.372, -.060, .0165), (-.262, -.128, .0165), M["cover2"])
    radio(-.315, .395, 0, .10, 1.02)
    pile(-.545, .355, [(.21, .15, .034, .10, 3, "ALMANAC OF QUIET"), (.19, .14, .026, -.06, 0, "LETTERS, UNSENT"), (.18, .13, .020, .14, 4, "On Leaving Early")])
    plant(-.52, .36, .0815, 1.0)
    # right: tea, posted letters, the phone
    mug(.300, .075, 0, -.55)
    for i in range(8):
        envelope(.318 + rnd.uniform(-.004, .004), -.095 + rnd.uniform(-.003, .003), .0012 + i * .0020, -.16 + rnd.uniform(-.03, .03), M["kraft"] if i in (2, 5) else M["paper2"])
    for a, b in (((-.076, .008), (.076, .008)), ((.004, -.051), (.004, .051))):
        R_ = Matrix.Rotation(-.16, 3, "Z"); p = [R_ @ Vector((*q, 0)) for q in (a, b)]
        tube("twine", [(.318 + p[0].x, -.095 + p[0].y, .001), (.318 + p[0].x, -.095 + p[0].y, .0185), (.318 + p[1].x, -.095 + p[1].y, .0185), (.318 + p[1].x, -.095 + p[1].y, .001)], .0009, M["twine"])
    h = pile(.548, .325, [(.23, .16, .036, -.12, 6, "THE LONG WAY HOME"), (.21, .15, .024, .05, 5, "Small Hours"), (.20, .145, .030, -.05, 1, "WEATHER, VOL. II")])
    phone(.525, .310, h, -.5)
    ball(.205, .235, .020, 4); ball(-.215, .27, .017, 9)
else:
    mug(.128, .165, 0, -.6)
    pile(-.150, .455, [(.17, .11, .024, .06, 0, "LETTERS, UNSENT")], 0)
    ball(.012, .240, .015, 4)
    loose(-.215, -.10, .001, .14)

# ----------------------------------------------------------------- the cat
# Back to the room, watching the street, so you don't have to.

cx, cy, cz, cs = (.355, .462, SILL, 1.06) if not TALL else (.098, .468, SILL, .92)
def blob(c, r, rot=(0, 0, 0)):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=24, radius=1)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(c)) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Diagonal((*r, 1)), verts=bm.verts)
    return bm
parts = [
    blob((0, -.004, .058), (.084, .076, .062)), blob((-.050, .010, .042), (.040, .062, .046), (0, 0, .25)), blob((.050, .010, .042), (.040, .062, .046), (0, 0, -.25)),
    blob((.001, .010, .108), (.067, .058, .076)), blob((.002, .020, .150), (.054, .047, .058)), blob((.000, .028, .188), (.041, .038, .040)),
    blob((-.004, .034, .232), (.0520, .047, .0415)), blob((-.012, .066, .228), (.020, .022, .017)),
    blob((-.022, .066, .030), (.017, .020, .070)), blob((.022, .066, .030), (.017, .020, .070)),
    blob((-.034, .046, .226), (.018, .022, .020)), blob((.024, .046, .226), (.018, .022, .020)),
]
for s in (-1, 1):                                   # ears
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=.0225, radius2=.0022, depth=.046)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector((-.004 + s * .0325, .030, .273))) @ Euler((-.10, s * .30, 0)).to_matrix().to_4x4() @ Matrix.Diagonal((1, .55, 1, 1)), verts=bm.verts)
    parts.append(bm)
tail_c = [(.030, -.050, .022), (.055, -.082, .014), (.070, -.112, .006), (.076, -.128, -.018), (.072, -.133, -.036), (.058, -.140, -.0415), (.030, -.150, -.0400), (.004, -.150, -.0385)] if not TALL else \
         [(-.030, -.050, .022), (-.050, -.082, .014), (-.058, -.112, .006), (-.058, -.128, -.018), (-.050, -.133, -.036), (-.034, -.140, -.0415), (-.008, -.150, -.0400), (.012, -.150, -.0385)]
def spline(P, n):
    P = [Vector(p) for p in P]; P = [2*P[0]-P[1]] + P + [2*P[-1]-P[-2]]; out = []
    for i in range(1, len(P) - 2):
        for k in range(n):
            t = k / n; a, b, c, d = P[i-1:i+3]
            out.append(.5 * ((2*b) + (c-a)*t + (2*a-5*b+4*c-d)*t*t + (3*b-a-3*c+d)*t**3))
    return out + [P[-2]]
tp = spline(tail_c, 10)
for i, p in enumerate(tp):
    t = i / (len(tp) - 1); parts.append(blob(p, (.0118 - .003 * t,) * 3))
bm = bmesh.new()
for p in parts:
    me = bpy.data.meshes.new("t"); p.to_mesh(me); p.free(); bm.from_mesh(me); bpy.data.meshes.remove(me)
me = bpy.data.meshes.new("cat"); bm.to_mesh(me); bm.free()
cat = link(bpy.data.objects.new("cat", me)); CAT.append(cat)
bpy.context.view_layer.objects.active = cat; cat.select_set(True)
m = cat.modifiers.new("r", "REMESH"); m.mode = "VOXEL"; m.voxel_size = .0026; bpy.ops.object.modifier_apply(modifier="r")
m = cat.modifiers.new("s", "SMOOTH"); m.factor = .6; m.iterations = 9; bpy.ops.object.modifier_apply(modifier="s")
finish(cat.data, 180)
cat.location = (cx, cy, cz); cat.scale = (cs,) * 3; cat.rotation_euler = (0, 0, .16 if not TALL else -.10)

def hair(name, c):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out, hb = nt.nodes.new("ShaderNodeOutputMaterial"), nt.nodes.new("ShaderNodeBsdfHairPrincipled")
    hb.parametrization = "COLOR"; hb.inputs["Color"].default_value = (*c, 1)
    hb.inputs["Roughness"].default_value = .42; hb.inputs["Radial Roughness"].default_value = .7
    nt.links.new(hb.outputs[0], out.inputs["Surface"]); return m
for m_ in (principled("skin", (.30, .125, .045), .95), hair("fur_light", (.66, .315, .115)), hair("fur_dark", (.42, .125, .030)), hair("fur_cream", (.82, .62, .42))):
    cat.data.materials.append(m_)
# ginger tabby: soft bands across the back, a darker line down the spine, rings on the tail
from mathutils import noise
G = {k: cat.vertex_groups.new(name=k) for k in ("light", "dark", "cream", "len")}
for v in cat.data.vertices:
    p = v.co; n = noise.noise(p * 34) * .6 + noise.noise(p * 80) * .25
    near = min(range(len(tp)), key=lambda k: (tp[k] - p).length_squared)
    if (tp[near] - p).length < .0165 and near > 6:
        d = .5 + .5 * math.sin(near * .80 + n); length = .8
    else:
        d = .5 + .5 * math.sin((p.z + abs(p.x) * .75) * 178 + n * 3.0)
        d *= min(1, .35 + abs(p.x) / .030)
        d = max(d, 1.1 - abs(p.x + .002 + n * .003) / .0105)
        if p.z > .222: d = .5 + .5 * math.sin(p.x * 330 + n * 2.0)
        length = .46 if p.z > .258 else (.62 if p.z > .205 else 1.0)
    d = max(0, min(1, (d - .38) * 2.2)); cr = 1 if p.z < .020 and near <= 6 else 0
    G["dark"].add([v.index], d * (1 - cr), "REPLACE"); G["light"].add([v.index], (1 - d) * (1 - cr), "REPLACE")
    G["cream"].add([v.index], cr, "REPLACE"); G["len"].add([v.index], length, "REPLACE")
for k, (grp, count) in enumerate((("light", 15000), ("dark", 15000), ("cream", 3000))):
    ps_mod = cat.modifiers.new(grp, "PARTICLE_SYSTEM"); psys = ps_mod.particle_system; pset = psys.settings
    pset.type = "HAIR"; pset.count = count; pset.hair_length = .0092; pset.hair_step = 4; pset.render_step = 4; psys.seed = k
    pset.emit_from = "FACE"; pset.use_emit_random = True; pset.use_even_distribution = True; pset.distribution = "RAND"
    pset.use_advanced_hair = True; pset.normal_factor = .0031; pset.object_align_factor = (0, -.0008, -.0062); pset.factor_random = .0010
    pset.child_type = "INTERPOLATED"; pset.rendered_child_count = 12; pset.child_length = 1; pset.child_length_threshold = .3
    pset.clump_factor = .10; pset.roughness_1 = .0006; pset.roughness_1_size = .02; pset.roughness_2 = .0008; pset.roughness_endpoint = .0004
    pset.root_radius = .12; pset.tip_radius = .02; pset.radius_scale = .0011; pset.material = k + 2
    psys.vertex_group_density = grp; psys.vertex_group_length = "len"
wh = bpy.data.materials.new("whisker"); wh = M["ivory"]
for s in (-1, 1):
    for k in range(4):
        b0 = Vector((-.012 + s * .016, .076, .226 - k * .003)); w_ = tube("whisker", [b0, b0 + Vector((s * .024, .002, .006 - k * .004)), b0 + Vector((s * .046, -.006, .004 - k * .008))], .00022, wh, [1, .8, .2])
        w_.parent = cat; CAT.append(w_)

# ------------------------------------------------------------------- lights

# lamp: the bulb, plus what the unseen half of the room gives back
key_at = (-.40, -.34, .50) if not TALL else (-.34, -.46, .52)
area("lamp_key", LAMP, key_at, (.03, 0, .22), (.16, .16), .95 if not TALL else 1.35, (1, .60, .29), 95)
area("lamp_cat", LAMP, (-.16, .10, .52) if not TALL else (-.10, .02, .56), (cx, cy, cz + .14), (.12, .12), .72, (1, .60, .29), 50)
area("lamp_fill", LAMP, (.6, -1.7, 1.2), (0, .2, .1), (1.4, 1.0), 1.5, (1, .55, .28))
# night: wet blue sky, a little sodium light from the street below
area("night_sky", NIGHT, (.25, 1.30, 1.05), (0, 0, .1), (1.9, 1.1), 10.5, (.30, .47, .82))
area("night_street", NIGHT, (-.3, 1.25, -.10), (.1, .3, .4), (1.6, .25), 1.3, (1, .52, .22))
area("night_fill", NIGHT, (.3, -1.8, 1.4), (0, 0, .1), (2.0, 1.4), .85, (.40, .52, .80))
# morning: low sun through the glass, soft sky, a pale room
sun = bpy.data.lights.new("sun", "SUN"); sun.energy = 5.2; sun.angle = math.radians(1.1); sun.color = (1, .78, .52)
so = link(bpy.data.objects.new("sun", sun)); so.rotation_euler = (Vector((.62, -1.0, -.56))).to_track_quat("-Z", "Y").to_euler(); MORN.append(so)
area("morning_sky", MORN, (0, 1.35, .95), (0, 0, .12), (2.0, 1.2), 26, (.80, .88, 1.0))
area("morning_fill", MORN, (.2, -1.8, 1.3), (0, .1, .1), (2.4, 1.8), 13, (1, .92, .82))

# ------------------------------------------------------------------- camera

W, H = (3200, 1350) if not TALL else (1170, 2340)       # wide enough that a browser window never has to cut the height
view_w = .800 * 4 / 3 if not TALL else .300                    # metres across the frame, at the sheet
platen_at = .625 if not TALL else .600                 # where the sheet meets the machine, from the top
CAM = Vector((0, -.95, .288))
cd = bpy.data.cameras.new("cam"); cam = link(bpy.data.objects.new("cam", cd)); scene.camera = cam
cam.location = CAM; cam.rotation_euler = (math.radians(90), 0, 0)
cd.sensor_fit = "HORIZONTAL"; cd.sensor_width = 36; cd.lens = 36 * .95 / view_w; cd.clip_start = .05; cd.clip_end = 500
view_h = view_w * H / W
drop = (CAM.z - (PZ + .012)) / .95                     # slope down to the platen
horizon = platen_at - drop / (view_h / .95)            # fraction from top
cd.shift_y = -(0.5 - horizon) * H / W
cd.dof.use_dof = True; cd.dof.focus_distance = .945; cd.dof.aperture_fstop = (cd.lens / 1000) / .0042

def project(p):
    d = p[1] - CAM.y
    return [.5 + (p[0] - CAM.x) / d / (view_w / .95), horizon + (CAM.z - p[2]) / d / (view_h / .95)]

r = scene.render
r.engine = "CYCLES"; r.resolution_x, r.resolution_y, r.resolution_percentage = W, H, SCALE
r.film_transparent = True
r.image_settings.file_format = "OPEN_EXR"; r.image_settings.color_depth = "16"; r.image_settings.color_mode = "RGBA"
cy_ = scene.cycles
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "OPTIX"; prefs.get_devices()
for d in prefs.devices: d.use = d.type == "OPTIX"
cy_.device = "GPU"; cy_.samples = SAMPLES; cy_.use_adaptive_sampling = True; cy_.adaptive_threshold = .012
cy_.use_denoising = True; cy_.denoiser = "OPENIMAGEDENOISE"; cy_.denoising_use_gpu = True
cy_.max_bounces = 10; cy_.diffuse_bounces = 5; cy_.transmission_bounces = 8; cy_.sample_clamp_indirect = 6; cy_.caustics_reflective = False
r.use_persistent_data = True
w = bpy.data.worlds.new("w"); scene.world = w; w.use_nodes = True
next(n for n in w.node_tree.nodes if n.type == "BACKGROUND").inputs["Strength"].default_value = 0

os.makedirs(OUT, exist_ok=True)

def quad(name):                                        # screen corners of a slab on the cover
    o, w_, h_ = FUNC[name]
    mw = Matrix.Translation(o.location) @ o.rotation_euler.to_matrix().to_4x4()
    return [project(mw @ Vector((sx * w_ / 2, sy_ * h_ / 2, .0016 if name == "count" else .0045))) for sx, sy_ in ((-1, 1), (1, 1), (1, -1), (-1, -1))]

bpy.context.view_layer.update()
KEYBOX = (.3125, .64, .6875, 1) if not TALL else (0, .60, 1, 1)     # the part of the painting with the keys in it
geo = {
    "size": [W, H], "horizon": horizon, "view": [view_w / .95, view_h / .95],
    "paper": {"left": project((-PW, -.004, .2))[0], "right": project((PW, -.004, .2))[0], "base": project((0, -.0085, BAILZ + .006))[1]},
    "keys": {k: project(v) for k, v in KEYMAP.items()}, "keyR": R / (.95 - .15) / (view_w / .95),
    "post": quad("post"), "keep": quad("keep"), "count": quad("count"),
    "cat": [project((cx - .11 * cs, cy, cz + .31 * cs)), project((cx + .13 * cs, cy - .14, cz - .06))],
    "lamp": [project((lx - .13 * ls, ly, .36 * ls)), project((lx + .13 * ls, ly, 0))],
    "steam": project((.300, .075, .078) if not TALL else (.128, .165, .078)),
    "ears": [project(cat.matrix_world @ Vector((-.004 + s * .0325, .030, .255))) for s in (-1, 1)],
    "tail": [project(cat.matrix_world @ Vector(tail_c[i])) for i in (3, 5, 7)],
    "mug": [project((.262, .075, .083)), project((.365, .075, 0))] if not TALL else [project((.088, .165, .083)), project((.195, .165, 0))],
    "radio": None if TALL else [project((-.42, .37, .13)), project((-.21, .37, 0))],
    "sky": SILL, "boxes": {"keys": KEYBOX},
    # the window, from the eye: how far away it is, its two hinges and where the leaves meet, foot and head, and the pin the latch turns on
    "window": {"eye": [CAM.x, CAM.y, CAM.z], "z": FY - CAM.y, "hinges": [-.555, .555], "meet": MULL + .024, "foot": SILL + .03 - CAM.z, "head": 1.045 - CAM.z, "latch": project((MULL + .004, FY - .056, .24)), "arm": .040 / (FY - .056 - CAM.y)},
    "stand": {"cat": cy - CAM.y, "paper": -.004 - CAM.y, "wall": WY - CAM.y},
}
json.dump(geo, open(os.path.join(OUT, f"{LAYOUT}.json"), "w"), indent=1)

GROUPS = {"lamp": LAMP, "night": NIGHT, "morning": MORN}
everything = [o for o in scene.objects if o.type in {"MESH", "CURVE", "FONT"}]
skip = set(CAT) | set(PAPER); leaves = set(SASH) | set(LATCH)

def depth():                                          # how far everything is, as 1 / metres: lets the page walk into the room
    m = bpy.data.materials.new("depth"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    cam_, dv, em, out = (nt.nodes.new(k) for k in ("ShaderNodeCameraData", "ShaderNodeMath", "ShaderNodeEmission", "ShaderNodeOutputMaterial"))
    dv.operation = "DIVIDE"; dv.inputs[0].default_value = 1; nt.links.new(cam_.outputs["View Z Depth"], dv.inputs[1]); nt.links.new(dv.outputs[0], em.inputs["Strength"]); nt.links.new(em.outputs[0], out.inputs[0])
    lay = bpy.context.view_layer; lay.material_override = m; cd.dof.use_dof = False; cy_.use_denoising = False; old = cy_.samples; cy_.samples = 1; cy_.use_adaptive_sampling = False
    for o in everything: o.is_holdout = False; o.visible_camera = o not in skip | leaves
    pf, r.filter_size = r.filter_size, .01
    r.use_border = False; r.filepath = os.path.join(OUT, f"{LAYOUT}_depth.exr"); bpy.ops.render.render(write_still=True); print("PLATE depth done", flush=True)
    lay.material_override = None; cd.dof.use_dof = True; cy_.use_denoising = True; cy_.samples = old; cy_.use_adaptive_sampling = True; r.filter_size = pf

for plate in (p for p in PLATES if p != "none"):         # "none" only writes the geometry
    if plate == "depth": depth(); continue
    what, light = plate.split("_")
    odd = int(what[4]) if what.startswith("keys") else None      # keys0: rows 0, 2, the bar and the two big buttons. keys1: rows 1, 3. keys2: everything
    if odd is not None: what = "keys"
    for g, objs in GROUPS.items():
        for o in objs: o.hide_render = not (g == light or light == "all")
    for o in everything:
        o.is_holdout = False; o.visible_camera = True
    r.use_border = r.use_crop_to_border = False
    show = {"room": set(everything) - skip - leaves, "keys": set(everything) - skip, "sash": set(SASH), "latch": set(LATCH), "cat": set(CAT), "paper": set(PAPER), "all": set(everything)}[what]
    for o in everything:
        if o in show: continue
        if o in skip | leaves or what in ("sash", "latch"): o.visible_camera = False       # still casts its shadow
        else: o.is_holdout = True
    if what in ("room", "keys", "cat", "sash", "latch", "all"):          # the sheet stands low while the room is painted
        sheet.scale = (1, 1, 1)
        for vtx, src in zip(sheet.data.vertices, v_src if "v_src" in globals() else []): vtx.co.z = min(src, .215)
    if "v_src" not in globals():
        v_src = [q.co.z for q in sheet.data.vertices]
        if what != "paper":
            for q in sheet.data.vertices: q.co.z = min(q.co.z, .215)
    elif what == "paper":
        for q, src in zip(sheet.data.vertices, v_src): q.co.z = src
    sheet.data.update()
    moved = []
    if odd is not None:                             # every other row goes down, so a key never drags its neighbours along
        for o, d in ((o, d) for o, d, n in KEYS if odd in (n, 2)): o.location = o.location + d; moved.append((o, d))
        r.use_border = r.use_crop_to_border = True
        r.border_min_x, r.border_max_x = KEYBOX[0], KEYBOX[2]
        r.border_min_y, r.border_max_y = 1 - KEYBOX[3], 1 - KEYBOX[1]
    r.filepath = os.path.join(OUT, f"{LAYOUT}_{plate}.exr")
    bpy.ops.render.render(write_still=True)
    for o, d in moved: o.location = o.location - d
    print("PLATE", plate, "done", flush=True)
