"""
What you see through the glass: a dark town, and in front of it the one building
that is lit: a pale front, a green copper roof, and exactly thirty windows.

It is painted in four layers, one behind the other, so the page can fly over it:
the far town and the sky, the neighbours, the building itself, the nearest roofs.

  blender -b --python studio/street.py -- --layout wide --out studio/renders
  blender -b --python studio/street.py -- --layout front --out studio/renders     the building on its own
"""
import bpy, math, random, sys, os, json
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
def arg(name, default): return argv[argv.index("--" + name) + 1] if "--" + name in argv else default
LAYOUT, OUT = arg("layout", "wide"), os.path.abspath(arg("out", "studio/renders"))
PLATES = arg("plate", "night,snow,thirty,morning").split(",")
LAYERS = arg("layer", "back,mid,hero,front").split(",")
SCALE, SAMPLES = int(arg("scale", "100")), int(arg("samples", "128"))
TALL = LAYOUT == "tall"
FRONT = LAYOUT == "front"                          # the building on its own, for the thirty days
geo = json.load(open(os.path.join(OUT, ("wide" if LAYOUT == "front" else LAYOUT) + ".json")))
rnd = random.Random(30)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# material values that change from plate to plate
FOGC, FOGD, SNOW, GLOW = [], [], [], {"city": [], "thirty": [], "hero": []}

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

stone = [material("stone%d" % i, c, .85, streaks=True) for i, c in enumerate([(.20,.185,.175), (.165,.16,.165), (.215,.19,.17), (.145,.14,.15), (.19,.165,.155), (.175,.175,.18)])]
pale = material("pale", (.66, .58, .45), .85, streaks=True)
ledge = material("ledge", (.72, .65, .52), .8)
copper = material("copper", (.105, .30, .235), .55, streaks=True); rib = material("rib", (.15, .38, .30), .5)
blue = material("blue", (.015, .05, .16), .3); white = material("white", (.85, .85, .80), .5); leaves = [material("leaf%d" % i, c, .6) for i, c in enumerate([(.030, .048, .022), (.045, .062, .028), (.020, .034, .018)])]
trim = material("trim", (.47, .41, .32), .8)
zinc = [material("zinc%d" % i, c, .34) for i, c in enumerate([(.115,.125,.14), (.085,.095,.11), (.14,.14,.145)])]
wood = material("wood", (.05, .075, .07), .5)
brick = material("brick", (.24, .10, .06), .9)
pane = material("pane", (.018, .022, .028), .12)
sash = material("sash", (.30, .28, .24), .6)
warm = [(1,.62,.25), (1,.70,.36), (1,.54,.19), (1,.76,.46), (1,.60,.30)]
lit = [material("lit%d" % i, (.02,.02,.02), .3, (.42,.58,1) if i % 3 else (.70,.78,1), "city") for i in range(26)]
thirty = [material("t%d" % i, (.018,.022,.028), .12, warm[i % 5], "thirty") for i in range(30)]
door = material("door", (.05,.03,.02), .3, (1,.60,.25), "hero"); globe = material("globe", (.8,.7,.5), .3, (1,.74,.42), "hero")

B, LAYER = {}, "mid"                                             # material -> (verts, faces, uvs), so it stays a handful of objects
def quadf(m, pts):
    v, f, u = B.setdefault((LAYER, m), ([], [], [])); n = len(v); v.extend(pts); f.append(tuple(range(n, n + len(pts))))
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
            cube(m, dx-.62, dx+.62, y+.02, y+1.2, z+.35, z+1.95); opening(dx, y+.02, z+.5, .84, 1.2, r.choice(lit) if r.random() < .02 else pane)
        return z + h + .4
    if kind < .85:                                 # gable
        h = r.uniform(1.6, 3.0); xm = (x0 + x1) / 2
        quadf(m, [(x0,y,z),(x1,y,z),(x1,y+depth/2,z+h),(x0,y+depth/2,z+h)]); return z + h * .55
    cube(m, x0, x1, y, y+depth, z, z+.5); cube(m, x0+1, x0+2.6, y+2, y+4, z, z+2.2)
    return z + .5

def shops(x0, x1, y, r, n, cw):                     # what meets the pavement: shutters down, a door here and there
    cube(trim, x0-.08, x1+.08, y-.26, y, GZ+3.35, GZ+3.6); cube(zinc[1], x0, x1, y-.07, y, GZ, GZ+.5); way = r.randrange(n)
    for i in range(n):
        x, w = x0 + (i + .5) * cw, min(cw * .74, 1.9)
        if i == way: opening(x, y, GZ+2.35, 1.1, .5, pane, False); cube(wood, x-.55, x+.55, y-.10, y, GZ+.06, GZ+2.2); cube(trim, x-.8, x+.8, y-.5, y, GZ, GZ+.14)
        else:
            opening(x, y, GZ+.62, w, 2.2, pane)
            if r.random() < .6: cube(zinc[2], x-w/2, x+w/2, y-.12, y-.03, GZ+.62, GZ+2.82)
def building(x0, x1, y, top, r, p_lit, ground=None):
    m = r.choice(stone); fl = r.uniform(2.75, 3.15); n = max(2, round((x1 - x0) / r.uniform(2.0, 2.6))); cw = (x1 - x0) / n
    cube(m, x0, x1, y, y+10, -26, top); cube(trim, x0-.12, x1+.12, y-.32, y, top-.34, top); cube(trim, x0, x1, y-.16, y, top-fl-.12, top-fl+.06)
    z = top - .55 - 1.75; ww, wh = r.uniform(.95, 1.2), r.uniform(1.55, 1.85)
    if ground is not None: shops(x0, x1, y, r, n, cw)
    while z > (-24 if ground is None else ground + 3.75):
        for i in range(n):
            opening(x0 + (i + .5) * cw, y, z, ww, wh, r.choice(lit) if r.random() < p_lit else pane)
        z -= fl
    zt = roof(x0, x1, y, top, r, r.choice(zinc))
    for _ in range(r.choice((1, 2, 2, 3))): chimney(r.uniform(x0 + 1, x1 - 1), y + r.uniform(1.4, 4), zt - .5, r)
    if r.random() < .55:
        ax = r.uniform(x0 + 1, x1 - 1); cube(zinc[1], ax-.03, ax+.03, y+3, y+3.06, zt, zt+2.6)
        for q in range(3): cube(zinc[1], ax-.5+q*.1, ax+.5-q*.1, y+3, y+3.05, zt+1.5+q*.38, zt+1.54+q*.38)

def ring(m, x, y, z0, r0, z1, r1, n=20, k=0):       # a slice of a cone
    p = [(math.cos((i + k) * math.tau / n), math.sin((i + k) * math.tau / n)) for i in range(n + 1)]
    for (a, b), (c, d) in zip(p, p[1:]): quadf(m, [(x+a*r0, y+b*r0, z0), (x+c*r0, y+d*r0, z0), (x+c*r1, y+d*r1, z1), (x+a*r1, y+b*r1, z1)])

# the building across the street: five windows wide, six floors, thirty in all
LAYER = "hero"
D = 80 if not TALL else 122
vx, vy = geo["view"]
BX = .11116 * D if not TALL else -.0995 * D
CW, FL, WW_, WH = 2.06, 2.36, 1.12, 1.56
TOPW = 4.4 if not TALL else 18.5                    # head of the top row, relative to our eye
hw = 2.5 * CW + .55
LOW = TOPW - WH - 5 * FL                            # foot of the bottom row
FIRST = LOW - .62; GZ = FIRST - 3.5                 # the floor above the street, and the street
cube(pale, BX-hw, BX+hw, D, D+11, GZ, TOPW + .75)
cube(ledge, BX-hw-.32, BX+hw+.32, D-.62, D, TOPW + .55, TOPW + .95); cube(ledge, BX-hw-.12, BX+hw+.12, D-.34, D, TOPW + .38, TOPW + .55)
for k in range(int(hw * 2 / .42)): cube(ledge, BX-hw+.12+k*.42, BX-hw+.30+k*.42, D-.48, D, TOPW+.36, TOPW+.55)
for z in (FIRST, TOPW - FL*2 + .34): cube(ledge, BX-hw-.10, BX+hw+.10, D-.30, D, z-.12, z+.10)
for s_ in (-1, 1):                                  # corner stones, long and short
    for k in range(int((TOPW - FIRST) / .52)):
        w_ = .62 if k % 2 else .40; e = BX + s_ * hw; cube(ledge, min(e, e-s_*w_), max(e, e-s_*w_), D-.08, D, FIRST+.14+k*.52, FIRST+.60+k*.52)
cells, det = [], random.Random(12)
curtain = material("curtain", (.34, .31, .26), .9)
for i in range(30):
    c, f = i % 5, 5 - i // 5; x, z = BX + (c - 2) * CW, LOW + f * FL        # day one is top left, where the sheet never hides it
    opening(x, D, z, WW_, WH, thirty[i])
    cells.append([.5 + x / D / vx, geo["horizon"] - (z + WH / 2) / D / vy])
    cube(ledge, x-.80, x+.80, D-.34, D, z-.24, z-.14); cube(ledge, x-.14, x+.14, D-.20, D, z+WH, z+WH+.28)
    if f in (0, 4):                                 # a balcony
        cube(ledge, x-.86, x+.86, D-.62, D, z-.20, z-.08); cube(zinc[1], x-.84, x+.84, D-.60, D-.56, z+.50, z+.55)
        for k in range(12): cube(zinc[1], x-.83+k*.149, x-.805+k*.149, D-.59, D-.57, z-.08, z+.50)
    else:
        for h in (.18, .50): cube(zinc[1], x-.56, x+.56, D-.17, D-.14, z+h, z+h+.03)
        for k in range(9): cube(zinc[1], x-.55+k*.137-.01, x-.55+k*.137+.01, D-.165, D-.145, z, z+.50)
    for s_ in (-1, 1):
        w_ = det.uniform(.16, .30); e = x + s_ * WW_ / 2
        cube(curtain, min(e, e - s_*w_), max(e, e - s_*w_), D-.030, D-.025, z, z+WH); cube(sash, x+s_*.53-.035, x+s_*.53+.035, D-.07, D-.03, z, z+WH)
# the ground floor: cut stone, a lit door, its number, a lantern on either side
for k in range(7): cube(ledge, BX-hw-.06, BX+hw+.06, D-.10, D, GZ+.05+k*.49, GZ+.47+k*.49)
def arch(m, x, y, z, w, h, n=16):
    pts = [(x-w/2, y, z), (x+w/2, y, z)] + [(x + w/2*math.cos(t), y, z+h+w/2*math.sin(t)) for t in (k*math.pi/n for k in range(n+1))]; quadf(m, pts)
arch(ledge, BX, D-.14, GZ, 2.5, 2.0); arch(door, BX, D-.17, GZ, 1.8, 1.9)
cube(sash, BX-.04, BX+.04, D-.24, D-.18, GZ, GZ+2.75); cube(sash, BX-.9, BX+.9, D-.24, D-.18, GZ+1.86, GZ+1.96)
for s_ in (-1, 1):
    for q in (0, 1): cube(sash, BX+s_*(.24+q*.46)-.02, BX+s_*(.24+q*.46)+.02, D-.22, D-.18, GZ, GZ+1.9)
    cube(sash, min(BX, BX+s_*.9), max(BX, BX+s_*.9), D-.24, D-.18, GZ, GZ+.62)
    arch(zinc[1], BX+s_*3.35, D-.13, GZ+.5, 1.9, 1.2)
    cube(zinc[1], BX+s_*1.62-.03, BX+s_*1.62+.03, D-.5, D-.1, GZ+2.45, GZ+2.5); ring(globe, BX+s_*1.62, D-.5, GZ+2.0, .13, GZ+2.42, .19, 8); ring(zinc[1], BX+s_*1.62, D-.5, GZ+2.42, .24, GZ+2.62, .02, 8)
    px_ = BX + s_ * 1.85; cube(zinc[1], px_-.42, px_+.42, D-1.25, D-.45, GZ, GZ+.55); cube(zinc[0], px_-.46, px_+.46, D-1.29, D-.41, GZ+.52, GZ+.58)
    for k in range(2600):                            # box in a zinc trough, clipped a while ago: leaves, not a cone
        a, b, q = det.uniform(0, math.tau), math.acos(det.uniform(-.35, 1)), det.uniform(.55, 1) ** .5
        lump = q * (1 + .16 * math.sin(3*a + s_) * math.sin(2.3*b + 1) + .10 * math.sin(7*a + 4*b))
        c_ = Vector((px_ + .46*lump*math.sin(b)*math.cos(a), D - .85 + .42*lump*math.sin(b)*math.sin(a), GZ + .82 + .52*lump*math.cos(b)))
        e1 = Vector((det.gauss(0, 1), det.gauss(0, 1), det.gauss(0, 1))).normalized(); e2 = e1.cross(Vector((det.gauss(0, 1), det.gauss(0, 1), det.gauss(0, 1)))).normalized(); l_ = det.uniform(.035, .06)
        quadf(leaves[k % 3], [tuple(c_ - e1*l_), tuple(c_ - e2*l_*.55), tuple(c_ + e1*l_), tuple(c_ + e2*l_*.55)])
    lx_ = BX + s_ * 4.9                              # and a street lamp
    ring(zinc[1], lx_, D-3.4, GZ, .16, GZ+.5, .07, 10); ring(zinc[1], lx_, D-3.4, GZ+.5, .05, GZ+3.3, .04, 10); ring(globe, lx_, D-3.4, GZ+3.3, .17, GZ+3.75, .27, 6); ring(zinc[1], lx_, D-3.4, GZ+3.75, .33, GZ+4.05, .03, 6)
cube(blue, BX-.52, BX+.52, D-.36, D-.30, GZ+2.95, GZ+3.62)
cube(ledge, BX-1.45, BX+1.45, D-.75, D, GZ, GZ+.13)      # one step up to the door
# copper: a mansard, ribs, a dome with a light in it
R0 = TOPW + .95; R1 = R0 + 2.0; xa, xb = BX-hw, BX+hw
quadf(copper, [(xa,D,R0),(xb,D,R0),(xb-.5,D+.9,R1),(xa+.5,D+.9,R1)]); quadf(copper, [(xb,D,R0),(xb,D+11,R0),(xb-.5,D+10,R1),(xb-.5,D+.9,R1)]); quadf(copper, [(xa,D+11,R0),(xa,D,R0),(xa+.5,D+.9,R1),(xa+.5,D+10,R1)])
quadf(copper, [(xa+.5,D+.9,R1),(xb-.5,D+.9,R1),(xb-.5,D+10,R1),(xa+.5,D+10,R1)]); cube(rib, xa+.42, xb-.42, D+.8, D+1.0, R1-.02, R1+.14)
for k in range(1, 24):
    t_ = k / 24; x0_, x1_ = xa+(xb-xa)*t_, xa+.5+(xb-xa-1)*t_; quadf(rib, [(x0_-.03,D-.03,R0),(x0_+.03,D-.03,R0),(x1_+.03,D+.87,R1),(x1_-.03,D+.87,R1)])
for x in (BX-3.9, BX+3.9): cube(rib, x-.62, x+.62, D+.02, D+1.0, R0+.25, R0+1.62); opening(x, D+.02, R0+.4, .8, 1.0, pane); ring(rib, x, D+.5, R0+1.62, .66, R0+1.9, .05, 12)
cy_, z0 = D + 3.0, R1 - .1
ring(ledge, BX, cy_, z0, 1.62, z0+.62, 1.62, 16); ring(rib, BX, cy_, z0+.62, 1.80, z0+.74, 1.80, 16)
prof = [(1.70 * math.cos(q * math.pi / 2 / 9), z0 + .74 + 1.42 * math.sin(q * math.pi / 2 / 9)) for q in range(9)]
for (ra_, za), (rb_, zb) in zip(prof, prof[1:]): ring(copper, BX, cy_, za, ra_, zb, rb_, 32)
for k in range(16):
    a_ = k * math.tau / 16 + .1
    for (ra_, za), (rb_, zb) in zip(prof, prof[1:]):
        ca, sa = math.cos(a_), math.sin(a_); quadf(rib, [(BX+ca*ra_*1.02-sa*.035, cy_+sa*ra_*1.02+ca*.035, za), (BX+ca*ra_*1.02+sa*.035, cy_+sa*ra_*1.02-ca*.035, za), (BX+ca*rb_*1.02+sa*.03, cy_+sa*rb_*1.02-ca*.03, zb), (BX+ca*rb_*1.02-sa*.03, cy_+sa*rb_*1.02+ca*.03, zb)])
zt = z0 + 2.10; ring(rib, BX, cy_, zt, .42, zt+.08, .42, 12); ring(globe, BX, cy_, zt+.08, .25, zt+.56, .25, 8); ring(rib, BX, cy_, zt+.56, .44, zt+.92, .03, 12); ring(rib, BX, cy_, zt+.9, .03, zt+1.5, .012, 6)
for k in range(8): a_ = k * math.tau / 8; cube(rib, BX+.31*math.cos(a_)-.02, BX+.31*math.cos(a_)+.02, cy_+.31*math.sin(a_)-.02, cy_+.31*math.sin(a_)+.02, zt+.08, zt+.56)
for q in (-.62, .62): chimney(BX + q * hw, D + 5, R1 - .3, random.Random(5))
geo["thirty"] = {"cells": cells, "half": [CW / 2 / D / vx, FL / 2 / D / vy]}

# everybody else is lower, and has gone to bed
LAYER = "back"
for y, lo, hi, p in ((118, -7, 1.5, .03), (165, -5, 4.5, .04), (225, -3, 9, .05), (320, 0, 14, .06), (430, 2, 19, .06)):
    x = -y * .62 - rnd.uniform(0, 8)
    while x < y * .62:
        w = rnd.uniform(9, 19); building(x, x + w - rnd.choice((0, 0, .8, 3)), y, rnd.uniform(lo, hi), rnd, p); x += w
LAYER = "mid"
for x, w, y, t in ((-59, 14, 81, -2.5), (-45, 14, 80, .4), (-31, 13.2, 79.4, -3.0), (-17.8, 13.5, 80.4, -.6), (-4.3, 6.9, 81.5, -4.2), (15.2, 14.6, 81.2, -3.4), (30, 15, 80, -.2), (45, 15, 81, -3)) if not TALL else ((-40, 21.6, 122.6, 10.5), (-5.9, 9.8, 123.4, 9.2), (4, 15.4, 122.4, 12.5), (19.5, 15, 123, 10)):
    building(x, x + w, y, t, rnd, .035, GZ)

# the street they all stand on: pavement, kerb, wet setts, and the pavement on this side
def ground(name, a, b, brick_, rough):              # stones of two greys, with water lying in the low places
    m = material(name, a, .5); nt = m.node_tree; N, L = nt.nodes.new, nt.links.new; tc, br, no, mr, mu = N("ShaderNodeTexCoord"), N("ShaderNodeTexBrick"), N("ShaderNodeTexNoise"), N("ShaderNodeMapRange"), N("ShaderNodeMix")
    br.inputs["Color1"].default_value = (*a, 1); br.inputs["Color2"].default_value = (*b, 1); br.inputs["Mortar"].default_value = (*(c * .35 for c in a), 1); br.inputs["Scale"].default_value = 1
    br.inputs["Brick Width"].default_value, br.inputs["Row Height"].default_value = brick_; br.inputs["Mortar Size"].default_value = brick_[1] * .06
    no.inputs["Scale"].default_value = .33; no.inputs["Detail"].default_value = 5; mr.inputs["From Min"].default_value = .40; mr.inputs["From Max"].default_value = .62; mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = rough
    for n in (br, no): L(tc.outputs["Object"], n.inputs["Vector"])
    p = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"); sn = p.inputs["Base Color"].links[0].from_node
    L(br.outputs["Color"], next(i for i in sn.inputs if i.type == "RGBA")); L(no.outputs["Fac"], mr.inputs["Value"]); L(mr.outputs["Result"], p.inputs["Roughness"]); return m
flags = ground("flags", (.20, .19, .18), (.155, .15, .145), (1.3, .8), (.16, .55)); setts = ground("setts", (.085, .085, .09), (.055, .056, .062), (.36, .24), (.10, .48))
flat = lambda m, y0, y1, z: quadf(m, [(-90, y0, z), (90, y0, z), (90, y1, z), (-90, y1, z)])
KERB, FAR = D - 5, D - 14
flat(flags, KERB, D + 36, GZ); cube(trim, -90, 90, KERB-.28, KERB, GZ-.16, GZ+.005); flat(setts, FAR, KERB-.28, GZ-.15); cube(trim, -90, 90, FAR, FAR+.28, GZ-.16, GZ+.005); flat(flags, 24, FAR, GZ)
LAMPS = [BX + q for q in ((-33.9, -19.4, 19.4, 33.9) if not TALL else (-15.4, 15.4))]
for x in LAMPS:
    ring(zinc[1], x, D-3.4, GZ, .16, GZ+.5, .07, 10); ring(zinc[1], x, D-3.4, GZ+.5, .05, GZ+3.3, .04, 10); ring(globe, x, D-3.4, GZ+3.3, .17, GZ+3.75, .27, 6); ring(zinc[1], x, D-3.4, GZ+3.75, .33, GZ+4.05, .03, 6)
LAYER = "front"
for x, w, y, t in ((-37, 13, 47, -11), (-24, 12, 46, -11), (-11.5, 11.6, 49, -11.8), (10.2, 6, 46, -11.6), (17, 14, 48, -10.8), (31, 13, 46, -11.3)) if not TALL else ((-20, 17.6, 62, -5.4), (.5, 11, 63, -6.6), (12, 12, 58, -7)):
    building(x, x + w, y, t, rnd, .02)

THINGS = {"back": [], "mid": [], "hero": [], "front": []}
for (layer, m), (v, f, u) in B.items():
    me = bpy.data.meshes.new(m.name); me.from_pydata(v, [], f); me.materials.append(m)
    uv = me.uv_layers.new(name="UVMap"); [setattr(uv.data[i], "uv", c) for i, c in enumerate(u)]
    o = bpy.data.objects.new(m.name, me); scene.collection.objects.link(o); THINGS[layer].append(o)
tx = bpy.data.curves.new("n", "FONT"); tx.body = "30"; tx.size = .74; tx.align_x = "CENTER"; tx.materials.append(white)
o = bpy.data.objects.new("n", tx); o.location = (BX, D-.375, GZ+3.03); o.rotation_euler = (math.radians(90), 0, 0); scene.collection.objects.link(o); THINGS["hero"].append(o)

# sky card
sk = bpy.data.materials.new("sky"); sk.use_nodes = True; nt = sk.node_tree; nt.nodes.clear(); N, L = nt.nodes.new, nt.links.new
so, se, sr, st, ss, sm = N("ShaderNodeOutputMaterial"), N("ShaderNodeEmission"), N("ShaderNodeValToRGB"), N("ShaderNodeTexCoord"), N("ShaderNodeSeparateXYZ"), N("ShaderNodeMapRange")
sno, sad = N("ShaderNodeTexNoise"), N("ShaderNodeMath"); sno.inputs["Scale"].default_value = 3.2; sno.inputs["Detail"].default_value = 7; sad.operation = "MULTIPLY_ADD"; sad.inputs[1].default_value = .35
smp = N("ShaderNodeMapping"); smp.inputs["Scale"].default_value = (1, 1, 3)
L(st.outputs["Generated"], ss.inputs[0]); L(st.outputs["Generated"], smp.inputs[0]); L(smp.outputs[0], sno.inputs["Vector"]); L(sno.outputs["Fac"], sad.inputs[0]); L(ss.outputs["Z"], sad.inputs[2])
sm.inputs["From Min"].default_value = .17; sm.inputs["From Max"].default_value = 1.05; L(sad.outputs[0], sm.inputs["Value"]); L(sm.outputs["Result"], sr.inputs[0]); L(sr.outputs[0], se.inputs[0]); L(se.outputs[0], so.inputs[0])
S = 700; me = bpy.data.meshes.new("sky"); me.from_pydata([(-S, S, -40), (S, S, -40), (S, S, 330), (-S, S, 330)], [], [(0, 1, 2, 3)]); me.materials.append(sk)
sky = bpy.data.objects.new("sky", me); scene.collection.objects.link(sky); sky.visible_diffuse = sky.visible_glossy = False; THINGS["back"].append(sky)
ramp = sr.color_ramp; ramp.elements[1].position = 1; mid = ramp.elements.new(.32)

w = bpy.data.worlds.new("w"); scene.world = w; w.use_nodes = True; bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
def light(kind, energy, color, rot=None, loc=None, size=None):
    d = bpy.data.lights.new("l", kind); d.energy = energy; d.color = color; o = bpy.data.objects.new("l", d); scene.collection.objects.link(o)
    if rot: o.rotation_euler = Vector(rot).to_track_quat("-Z", "Y").to_euler()
    if loc: o.location = loc
    if size: d.shape = "RECTANGLE"; d.size, d.size_y = size
    if kind == "SUN": d.angle = math.radians(3)
    return o
street = [light("AREA", 9000, (.62, .60, .72), (0, 1, .25), (0, y, -24), (160, 6)) for y in (64, 104, 150)]     # the town keeps its voice down
grand = [light("AREA", 560, (1, .62, .30), (0, .42, 1), (BX, D - 6.2, GZ + .5), (12, .8)), light("AREA", 110, (1, .66, .34), (0, .75, 1), (BX, D - 2.2, TOPW + .7), (12, .4))]
for s_ in (-1, 1):                                  # what the lamps on the square give
    d = bpy.data.lights.new("l", "POINT"); d.energy = 170; d.color = (1, .62, .28); d.shadow_soft_size = .3; o = bpy.data.objects.new("l", d); o.location = (BX + s_ * 4.9, D - 3.9, GZ + 3.5); scene.collection.objects.link(o); grand.append(o)
moon = light("SUN", .10, (.45, .62, 1), (.5, 1, -.55))
town = []                                           # and the others along the pavement
for x in LAMPS:
    d = bpy.data.lights.new("l", "POINT"); d.energy = 110; d.color = (1, .62, .28); d.shadow_soft_size = .3; o = bpy.data.objects.new("l", d); o.location = (x, D - 3.9, GZ + 3.5); scene.collection.objects.link(o); town.append(o)
for o in street + grand + town: o.visible_camera = o.visible_glossy = False
morn = light("SUN", 3.3, (1, .72, .45), (.80, -.30, -.42)); morn2 = light("SUN", .9, (.80, .86, 1), (-.2, 1, -.5))

cd = bpy.data.cameras.new("cam"); cam = bpy.data.objects.new("cam", cd); scene.collection.objects.link(cam); scene.camera = cam
# The street is painted from a little higher up, about where you end; the lens slides back so whatever stands at D stays put.
RISE = 4 if not TALL else 14
cam.rotation_euler = (math.radians(90), 0, 0); cd.sensor_fit = "HORIZONTAL"; cd.sensor_width = 36; cd.clip_end = 2000
# what each layer covers, in slopes from the eye (left, right, bottom, top), how wide it is painted, and how far away it stands
VIEWS = {"back": (-.56, .56, -.1726, .235, 1600, 260), "mid": (-.41, .41, -.225, .165, 2400, D), "hero": (.0262, .1962, -.23, .165, 1200, D), "front": (-.46, .46, -.24, -.045, 2000, 46)} if not TALL else \
        {"back": (-.32, .26, -.15, .325, 1200, 280), "mid": (-.22, .18, -.19, .25, 1400, D), "hero": (-.1595, -.0395, -.19, .25, 840, D), "front": (-.26, .22, -.22, .01, 1300, 60)}
def aim(x0, x1, lo, hi, width, rise=0):
    global W2, H2
    lo, hi = lo - rise / D, hi - rise / D; cam.location.z = rise
    W2, H2 = width, round(width * (hi - lo) / (x1 - x0)); wide_ = x1 - x0
    cd.lens = 36 / wide_; cd.shift_x = (x0 + x1) / 2 / wide_; cd.shift_y = (hi + lo) / 2 / wide_
if FRONT:
    W2, H2, HH = 840, 1080, 26.6; WW = HH * W2 / H2; Z0 = TOPW + 7.4
    cam.location = (BX, -30, Z0 - HH / 2 + RISE); cd.shift_y = -RISE / WW; cd.lens = 36 * (D + 30) / WW
    geo = {"cells": [[.5 + (i % 5 - 2) * CW / WW, (Z0 - (LOW + (5 - i // 5) * FL + WH / 2)) / HH] for i in range(30)], "half": [CW / 2 / WW, FL / 2 / HH]}
else:
    slopes = lambda x0, x1, lo, hi: [.5 + x0 / vx, geo["horizon"] - hi / vy, .5 + x1 / vx, geo["horizon"] - lo / vy]
    geo["city"] = {k: [*slopes(*v[:4]), v[5]] for k, v in VIEWS.items()}
    geo["near"] = slopes(-.40, .40, -.205, .150) if not TALL else slopes(-.1995, .0005, -.050, .240)       # never show more than this from across the street
    for k in ("margin",): geo.pop(k, None)
r = scene.render; r.engine = "CYCLES"; r.resolution_percentage = SCALE
r.image_settings.file_format = "OPEN_EXR"; r.image_settings.color_mode = "RGBA"; r.image_settings.color_depth = "16"
c = scene.cycles; prefs = bpy.context.preferences.addons["cycles"].preferences; prefs.compute_device_type = "OPTIX"; prefs.get_devices()
for d in prefs.devices: d.use = d.type == "OPTIX"
c.device = "GPU"; c.samples = SAMPLES; c.use_denoising = True; c.denoiser = "OPENIMAGEDENOISE"; c.max_bounces = 4; r.use_persistent_data = False

def paint(name, plate, layers):
    night, morning = plate in ("night", "snow"), plate == "morning"
    for layer, objs in THINGS.items():
        for o in objs: o.hide_render = layer not in layers and not (layer == "hero" and "mid" in layers); o.visible_camera = layer in layers     # unseen, the building still lights the pavement and stands in its puddles
    hero = "hero" in layers; r.film_transparent = "back" not in layers
    r.resolution_x, r.resolution_y = W2, H2
    for s_ in SNOW: s_.default_value = 1 if plate == "snow" else 0
    fog = {"night": (.020, .029, .050), "snow": (.034, .043, .066), "morning": (.92, .74, .56)}.get(plate, (0, 0, 0))
    for s_ in FOGC: s_.default_value = (*fog, 1)
    for s_ in FOGD: s_.default_value = -1 / ({"morning": 250, "snow": 170}.get(plate, 260) * (3 if hero and TALL else 2 if hero else 1))       # the air is clearer around it
    for kind, L_ in GLOW.items():
        k_ = {"city": .2 * night, "hero": 2.6 * night, "thirty": 1.5 * (plate == "thirty")}[kind]
        for sock, k in L_: sock.default_value = k * k_
    for o in street: o.hide_render = not night
    for o in grand: o.hide_render = not (night and (hero or "mid" in layers))
    for o in town: o.hide_render = not (night and "mid" in layers)
    street[TALL].location.z = GZ + 5 if "mid" in layers else -24      # not from under the paving
    moon.hide_render = not night; moon.data.energy = .34 if plate == "snow" else .10; morn.hide_render = morn2.hide_render = not morning
    bg.inputs["Strength"].default_value = {"night": .085, "snow": .16, "morning": .8}.get(plate, 0); bg.inputs["Color"].default_value = (.38, .52, .85, 1) if night else (.78, .84, 1, 1)
    e = sorted(ramp.elements, key=lambda q: q.position)
    cols = {"night": ((.050, .044, .050), (.026, .034, .056), (.010, .016, .032)), "snow": ((.070, .066, .078), (.046, .055, .080), (.024, .032, .054)), "morning": ((1.25, .92, .62), (1.05, .86, .72), (.60, .70, .82))}.get(plate, ((0,0,0),)*3)
    for q, cc in zip(e, cols): q.color = (*cc, 1)
    r.filepath = os.path.join(OUT, f"{LAYOUT}_{name}_{plate}.exr"); bpy.ops.render.render(write_still=True)
    print("PLATE", name, plate, flush=True)

for plate in PLATES:
    if FRONT: plate == "morning" or plate == "snow" or paint("hero", plate, ("back", "mid", "hero")); continue
    for layer in LAYERS:
        if plate == "thirty" and layer != "hero": continue
        aim(*VIEWS[layer][:5], RISE if layer in ("mid", "hero") else 0); paint(layer, plate, (layer,))
json.dump(geo, open(os.path.join(OUT, LAYOUT + ".json"), "w"), indent=1)
