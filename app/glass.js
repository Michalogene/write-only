// One fragment shader paints the whole room. Each light in the room was rendered
// on its own plate, so here they are simply added up, then exposed like film.

export const VERT = `#version 300 es
in vec2 p; out vec2 v;
void main(){ v = vec2(p.x*.5+.5, .5-p.y*.5); gl_Position = vec4(p,0.,1.); }`;

// Two of them, from the same words: the room, which has to be there at once, and the way out of
// the window, which is much more work to prepare and is got ready while you sit down.
export const FRAG = (go) => `#version 300 es
#define GO ${+go}
precision highp float;
in vec2 v; out vec4 outColor;

uniform sampler2D roomA, roomB, catA, catB, sheetA, sheetB, keysA, keysB, sashA, sashB, back, mid, hero, front, thirty, depth;
uniform vec4 map;                 // where the painting would sit on the canvas, seen from the chair: offset, size (0..1)
uniform vec3 eye;                 // how far you have come from the chair, in metres: right, forward, up
uniform float horizon, indoors, away;                 // 1 in the room; 1 across the street
uniform vec4 backBox, midBox, heroBox, frontBox, townZ, townLod, townFine;   // the town, a layer at a time: what it covers, how far off it is
uniform vec4 leaves, sashBox, armBox, pinBox; uniform vec3 stand;     // hinge, meeting, hinge, distance; the cat, the sheet, the wall
uniform vec4 bare;                 // where the wall under the window, and the desk, can be seen with nothing in front
uniform float ajar, turn, leafEnd, roomLod, sill;    // how far the window is open, and its latch turned
uniform vec2 px;                  // canvas pixels
uniform vec2 view;                // slope covered by the painting
uniform vec4 catBox, sheetBox, keysBox, cells;
uniform vec4 pressAt[10], pressHow[10], pressOver[10];   // middle and half size; how far down (0..1), how far that is, which plate, how square; what stands in front
uniform float lit[30]; uniform vec2 cell0;
uniform vec4 ears; uniform vec4 tails; uniform vec2 steamAt, lampAt;
uniform float t, adapt, amb, lamp, city, expo, blur, rain, snow, morning, top, foot, twitch, breath, wag, still, tall;
uniform vec2 look;

float h11(float n){ return fract(sin(n*127.1)*43758.5453); }
float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
vec2 h22(vec2 p){ float n = h21(p); return vec2(n, h21(p+n*7.1)); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ return vn(p)*.55 + vn(p*2.1+3.)*.28 + vn(p*4.3+9.)*.17; }

vec3 dec(vec3 c){ c = pow(c, vec3(2.2)); return c/(1.0012-c); }

// out of focus, five taps so the mip grid never shows
vec4 soft(sampler2D s, vec2 u, float lod){
  if (lod < .05) return texture(s, u);
  vec2 r = exp2(lod)*.72/vec2(textureSize(s,0));
  return (textureLod(s,u,lod)*2. + textureLod(s,u+vec2(r.x,r.y*.4),lod) + textureLod(s,u+vec2(-r.x*.4,r.y),lod)
        + textureLod(s,u+vec2(-r.x,-r.y*.4),lod) + textureLod(s,u+vec2(r.x*.4,-r.y),lod))/6.;
}
// the same, when the lod is known: cheap to compile, and safe in a loop
vec4 focus(sampler2D s, vec2 u, float lod){
  vec2 r = exp2(lod)*.72/vec2(textureSize(s,0));
  return (textureLod(s,u,lod)*2. + textureLod(s,u+vec2(r.x,r.y*.4),lod) + textureLod(s,u+vec2(-r.x*.4,r.y),lod)
        + textureLod(s,u+vec2(-r.x,-r.y*.4),lod) + textureLod(s,u+vec2(r.x*.4,-r.y),lod))/6.;
}

// ---- water on the pane. xy: how far a drop bends the view, z: water, w: wiped glass
vec4 beads(vec2 p, float size, float keep){
  p /= size; vec2 i = floor(p), f = fract(p)-.5; vec2 r = h22(i);
  float life = fract(t*.045*(.6+r.x) + r.y*9.); float on = step(1.-keep, h21(i+3.7));
  vec2 d = f-(r-.5)*.62; d.y *= .88; float rad = (.10+.17*r.x*r.x)*smoothstep(0.,.08,life)*(1.-smoothstep(.82,1.,life));
  float m = smoothstep(rad, rad*.55, length(d))*on;
  return vec4(d/max(rad,.01)*m, m, m);
}
vec4 runners(vec2 p, float w, float seed){
  p.x /= w; float c = floor(p.x), r = h11(c+seed); p.y = p.y/w - t*(.10+.12*r) + r*40.;
  float L = 7.+4.*h11(c*3.1+seed), k = floor(p.y/L), q = h21(vec2(c,k)+seed);
  float y = p.y-k*L, x = fract(p.x)-.5;
  float s = fract(t*(.060+.050*q)+q*5.); s = clamp(s - sin(s*18.85)*.045 - sin(s*6.283)*.06, 0., 1.);
  float cy = (.10+.78*s)*L, go = step(.42,q);
  float wob = (q-.5)*.44 + .10*sin(y*1.3+q*20.) + .05*sin(y*3.1+q*9.);
  float cx = (q-.5)*.44 + .10*sin(cy*1.3+q*20.) + .05*sin(cy*3.1+q*9.);
  vec2 d = vec2(x-cx, (y-cy)*.62); if (d.y < 0.) d.y *= .62;
  float rad = .135+.075*q, m = smoothstep(rad, rad*.6, length(d));
  float above = smoothstep(.0,.35,cy-y)*smoothstep(L*.95,L*.1,cy-y);
  float track = smoothstep(.12,.05,abs(x-wob))*above;
  float by = fract(y*1.35+q)-.5; vec2 b = vec2(x-wob-.05*sin(floor(y*1.35+q)*7.), by*.74);
  float br = .060*above*(.4+.6*h11(floor(y*1.35+q)+c)), bm = smoothstep(br, br*.4, length(b))*step(.01,br);
  return vec4(d/rad*m + b/max(br,.01)*bm*.8, max(m,bm), max(m,track))*go;
}

float flakes(vec2 p, float n, float speed, float size){
  float s = 0.;
  for (float i=0.; i<n; i++){
    float z = 1.+i*.75; vec2 q = p*z*size + vec2(t*.05*sin(i*2.3+1.)+.35*sin(t*.23+i*1.7+p.y*2.), -t*speed*(.8+.12*i));
    vec2 c = floor(q), r = h22(c+i*17.); vec2 f = fract(q)-.5-(r-.5)*.6;
    float rad = .035+.075*r.x*r.y; s += smoothstep(rad, rad*.25, length(f))*(.30+.7*r.y)/(1.+i*.28);
  }
  return s;
}

float litAt(vec2 id){ return id.x<0.||id.x>4.||id.y<0.||id.y>5. ? 0. : lit[int(id.x)+int(id.y)*5]; }

// The painting is what you see from the chair. A thing Z metres away that you see along
// the slope s from wherever you are now is found here in it.
vec2 slope(vec2 u){ return vec2((u.x-.5)*view.x, (horizon-u.y)*view.y); }
vec2 at(vec2 s, float Z){ s = (eye.xz+(Z-eye.y)*s)/Z; return vec2(.5+s.x/view.x, horizon-s.y/view.y); }

vec4 layer(sampler2D tx, vec2 s, vec4 box, float Z, float base, float fine, float lod, float sway){
  vec2 n = (at(s,Z)+look*vec2(.012,.0066)*sway*(1.-.6*away)-box.xy)/(box.zw-box.xy);
  if (n.y < 0. && box.y > -.9) return vec4(0.);
  vec4 c = focus(tx, clamp(n,0.,1.), base+max(0.,lod+fine-base)*smoothstep(0.,1.,lod)); return vec4(dec(c.rgb), c.a);
}
// the same with your eyes nearly closed
vec3 haze(vec2 s){
  vec3 c = dec(textureLod(back, clamp((at(s,townZ.x)-backBox.xy)/(backBox.zw-backBox.xy),0.,1.), 5.6).rgb);
  vec2 n = (at(s,townZ.y)-midBox.xy)/(midBox.zw-midBox.xy), h = (at(s,townZ.z)-heroBox.xy)/(heroBox.zw-heroBox.xy);
  vec4 m = textureLod(mid, clamp(n,0.,1.), 6.); c = mix(c, dec(m.rgb), m.a*step(0.,n.y));
  vec2 e = smoothstep(-.12,.12,h)*smoothstep(1.12,.88,h); m = textureLod(hero, clamp(h,0.,1.), 6.5); return mix(c, dec(m.rgb), m.a*e.x*e.y);
}
vec3 outside(vec2 s, float lod){
  vec3 c = layer(back, s, backBox, townZ.x, townLod.x, townFine.x, lod*1.15, .45).rgb;
  vec4 m = layer(mid, s, midBox, townZ.y, townLod.y, townFine.y, lod*1.1, .9); c = mix(c, m.rgb, m.a);
  vec2 u = at(s,townZ.z)+look*vec2(.012,.0066)*(1.-.6*away), n = (u-heroBox.xy)/(heroBox.zw-heroBox.xy);
  float reach = exp2(max(0.,lod-3.))*.02;
  if (n.x>-reach && n.x<1.+reach && n.y>-reach){                       // the building
    vec4 h = layer(hero, s, heroBox, townZ.z, townLod.z, townFine.z, lod, 1.); c = mix(c, h.rgb, h.a*step(0.,n.x)*step(n.x,1.)*step(0.,n.y));
    vec2 g = (u-cell0)/(cells.zw*2.)+.5, a = g-.5, i = floor(a), f = smoothstep(0.,1.,fract(a));      // light spills onto the wall around it
    float sp = mix(mix(litAt(i),litAt(i+vec2(1,0)),f.x), mix(litAt(i+vec2(0,1)),litAt(i+vec2(1,1)),f.x), f.y), on = mix(city, 1., away);
    c += layer(thirty, s, heroBox, townZ.z, townLod.z, townFine.z, lod, 1.).rgb*mix(litAt(floor(g)),sp,smoothstep(2.4,4.,lod))*on*1.6 + vec3(1.,.60,.26)*.06*sp*on*city*(1.-blur);
  }
  vec4 r = layer(front, s, frontBox, townZ.w, townLod.w, townFine.w, lod*1.2, 1.6); return mix(c, r.rgb, r.a);
}

#if GO
// Walk into the painting along the ray until something is in the way. xy: where that is in it, z: how blurred, w: 1 if it is there
vec4 walk(vec2 s){
  float z0 = max(eye.y+.04,.55), z1 = stand.z+.12, st = (z1-z0)/56., Z = z0-st*h21(gl_FragCoord.xy+fract(t)*17.); if (z1 <= z0) return vec4(0.);
  float was = -1.;                                     // the surface under the last step, if we were still in front of it
  for (int i=0;i<56;i++){
    Z += st; vec2 u = at(s,Z); float d = textureLod(depth, u, 0.).r*2., on = d > .3 && (tall < .5 || abs(u.x-.5) < .502) ? 1./d : 9.;       // past its edge, the painting knows nothing
    if (Z > on && (i == 0 || abs(on-was) < .05)){       // through it, not past the edge of it
      float a = Z-st, b = Z; for (int k=0;k<5;k++){ float m = (a+b)*.5, e = textureLod(depth, at(s,m), 0.).r*2.; if (e > .3 && m > 1./e) b = m; else a = m; }
      return vec4(at(s,b), 0., 1.);
    }
    was = Z > on ? -1. : on;
  }
  vec2 w = eye.xz+(leaves.w-eye.y)*s; if (w.x > leaves.x && w.x < leaves.z && w.y > sill) return vec4(0.);       // the opening itself
  // it was behind something, and nobody painted it: borrow the nearest bit of wall or desk that does show
  float Zb = stand.z, zd = eye.y+(eye.z-sill+.09)/max(.001,-s.y); vec2 u = clamp(at(s, min(Zb,max(zd,z0))),0.,1.); float d = textureLod(depth,u,0.).r*2.;
  if (d < .3) return vec4(u,0.,0.);
  float past = 1./d+.05;
  for (int k=1;k<13;k++) for (int j=0;j<4;j++){
    vec2 q = u+(j<2 ? vec2(j==0?1.:-1.,0.)/view.x : vec2(0.,j==2?-1.:1.)/view.y)*.0065*float(k); float e = textureLod(depth,q,0.).r*2.;
    if (q.x>0. && q.x<1. && q.y>0. && q.y<1. && e > .3 && 1./e > past){ q += (q-u)*.35; return vec4(q, 1.5, 1.); }
  }
  return vec4(u, 4.5, 1.);
}


// One leaf of the window on its hinge, a few slices thick. out: what is painted on it, and where its glass was hit
vec4 leaf(vec2 s, float side, float A, float L, inout vec4 pane){
  float hx = side<0. ? leaves.x : leaves.z, wide = abs(leaves.y-hx), co = cos(ajar), si = sin(ajar), dir = -side;     // it opens away from you
  vec4 sum = vec4(0.); int n = ajar > .001 ? 13 : 1;
  for (int k=0;k<n;k++){
    float o = n==1 ? 0. : -.020+.0033*float(k); vec2 h = vec2(hx-dir*si*o, leaves.w+co*o);
    float den = dir*co-s.x*si; if (abs(den) < 1e-4) continue;
    float r = (eye.x+s.x*(h.y-eye.y)-h.x)/den, Z = h.y-eye.y+r*si; if (r < -.002 || r > wide || Z < .02) continue;
    float y = eye.z+Z*s.y; vec2 u = vec2(.5+(hx+dir*r)/leaves.w/view.x, horizon-y/leaves.w/view.y);
    if (u.y > sashBox.w) continue;
    vec2 q = (u-sashBox.xy)/(sashBox.zw-sashBox.xy); q.y = clamp(q.y,.001,.998)*leafEnd; float l = max(0.,roomLod+log2(max(Z,.05)/leaves.w))+blur*4.6;
    if (sum.a > .99 && k > n/2) break;
    vec4 a = k > 0 ? textureLod(sashA,q,l) : focus(sashA,q,l), b = k > 0 ? textureLod(sashB,q,l) : focus(sashB,q,l); vec4 c = vec4(dec(a.rgb)*A+dec(b.rgb)*L, a.a);
    vec2 d = (u-pinBox.xy)/pinBox.zw;
    if (max(abs(d.x),abs(d.y)) < 1. && k == 0){                        // the latch
      float ct = cos(turn), sn = sin(turn); d = vec2(ct*d.x+sn*d.y, -sn*d.x+ct*d.y);
      if (max(abs(d.x),abs(d.y)) < .98){ vec2 e = armBox.xy+(d*.5+.5)*(armBox.zw-armBox.xy); vec4 aa = focus(sashA,e,l), ab = focus(sashB,e,l); c = mix(c, vec4(dec(aa.rgb)*A+dec(ab.rgb)*L,1.), aa.a); }
    }
    if (k > 0) c.rgb *= .62;
    sum += (1.-sum.a)*vec4(c.rgb*c.a, c.a);
    if (k == n/2) {
      pane = vec4(u, 1., 0.);
      if (ajar > .001){                                               // the lamp slides across the glass as it swings
        vec3 N = vec3(-dir*si, co, 0.), D = normalize(vec3(s.x,1.,s.y)), H = eye+vec3(s.x,1.,s.y)*Z, B = vec3(slope(lampAt),1.).xzy*1.25;
        pane.w = pow(max(0.,dot(reflect(D,N),normalize(B-H))),26.)*sin(ajar);
      }
    }
  }
  return sum;
}
#else
// Both leaves, shut
vec4 leaf(vec2 u, float A, float L, inout vec4 pane){
  if (u.x < sashBox.x || u.x > sashBox.z || u.y > sashBox.w) return vec4(0.);
  pane = vec4(u, 1., 0.); vec2 q = (u-sashBox.xy)/(sashBox.zw-sashBox.xy), d = (u-pinBox.xy)/pinBox.zw; q.y = clamp(q.y,.001,.998)*leafEnd; float l = roomLod+blur*4.6;
  vec4 a = focus(sashA,q,l), c = vec4(dec(a.rgb)*A+dec(focus(sashB,q,l).rgb)*L, a.a);
  if (max(abs(d.x),abs(d.y)) < .98){ q = armBox.xy+(d*.5+.5)*(armBox.zw-armBox.xy); a = focus(sashA,q,l); c = mix(c, vec4(dec(a.rgb)*A+dec(focus(sashB,q,l).rgb)*L,1.), a.a); }
  return vec4(c.rgb*c.a, c.a);
}
#endif

// rain with nothing in front of it: three depths of it
float falling(vec2 p){
  float s = 0.;
  for (float i=0.; i<3.; i++){
    float z = 1.+i*.8; vec2 q = p*vec2(150.,4.6)*z; q.x += p.y*9.*z; float c = floor(q.x), r = h11(c+i*31.);
    q.y -= t*(5.2+2.4*r); float on = step(.86, h21(vec2(c, floor(q.y+r*9.))+i*7.)), y = fract(q.y+r*9.);
    s += on*smoothstep(.5,.0,abs(fract(q.x)-.5))*smoothstep(.0,.75,y)*smoothstep(1.,.92,y)/z;
  }
  return s;
}

// Three plates of the keyboard, one above the other: rows 0 and 2 down, rows 1
// and 3 down, all down. A key can take a little of its surroundings with it, and
// whatever is next to it stays where it was.
vec3 keyPlate(vec2 u, float n, float A, float L, float lod){
  vec2 k = (u-keysBox.xy)/(keysBox.zw-keysBox.xy); k.y = (clamp(k.y,.003,.997)+n)/3.;
  return dec(focus(keysA,k,lod).rgb)*A + dec(focus(keysB,k,lod).rgb)*L;
}
float around(vec2 d, float square){ d = pow(abs(d), vec2(square)); return pow(d.x+d.y, 1./square); }
vec3 pressed(vec3 room, vec2 u, float A, float L, float lod){
  vec2 cover = vec2(0.), dist = vec2(9.), deep = vec2(0.); vec3 c0 = room, c1 = room;
  for (int i=0;i<10;i++){
    vec4 at = pressAt[i], how = pressHow[i], over = pressOver[i]; float k = how.x; if (k < .004) continue;
    vec2 d = (u-at.xy)/at.zw; if (abs(d.x) > 1.4 || abs(d.y) > 2.6) continue;
    float fall = how.y/at.w, D = around(vec2(d.x, d.y-clamp(d.y,0.,fall*1.5)), how.w), m = smoothstep(1.24,1.12,D);
    if (m <= 0.) continue;
    vec3 down = keyPlate(u,how.z,A,L,lod), c = down; float a = m*k;
    if (fall > 0.) {
      // on its way: the cap slides down, behind whatever stands in front. What it uncovers shows at once, what it hides goes last
      float cap = smoothstep(1.10,1.03,around(vec2(d.x, d.y-fall*k), how.w));
      vec2 f = vec2(over.z > 0. ? mod(d.x-over.x+over.z*.5, over.z)-over.z*.5 : 0., d.y-over.y)/over.w;
      float front = over.z > 0. ? smoothstep(1.09,1.03,length(f)) : smoothstep(-.03,.03,f.y);
      vec2 b = u-vec2(0.,how.y*k); vec3 slid = dec(focus(roomA,b,lod).rgb)*A + dec(focus(roomB,b,lod).rgb)*L;
      float set = smoothstep(.7,1.,k);
      c = mix(down, slid, cap*(1.-front)*(1.-set));
      a = m*max(max(cap*(1.-front), step(d.y, fall*k)*smoothstep(0.,.12,k)), set);
    }
    if (how.z < .5) { if (D < dist.x) { dist.x = D; cover.x = a; deep.x = k; c0 = c; } }
    else if (D < dist.y) { dist.y = D; cover.y = a; deep.y = k; c1 = c; }
  }
  if (cover.x*cover.y <= 0.) return mix(mix(room, c0, cover.x), c1, cover.y);
  // two keys down, one above the other
  float w = smoothstep(-.06,.06,dist.y-dist.x), k0 = cover.x*(1.-cover.y*(1.-w)), k1 = cover.y*(1.-cover.x*w);
  vec3 one = room*(1.-k0-k1) + c0*k0 + c1*k1;
  vec3 both = mix(mix(room, c0, cover.x), mix(c1, keyPlate(u,2.,A,L,lod), cover.x), cover.y);
  return mix(one, both, smoothstep(.6,1.,min(deep.x,deep.y)));
}

void main(){
  vec2 u = (v-map.xy)/map.zw, s = slope(u); float lodb = blur*4.6, lodr = lodb, there = 1.; 
#if GO
  const bool moving = true;                            // from the very first step, or the room would jump when it caught up
#else
  const bool moving = false;
#endif
 
  u.y = u.y > 1. ? 2.-u.y : u.y;
#if GO
  if (moving){
    vec4 hit = indoors > .001 ? walk(s) : vec4(0.); there = hit.w; lodb = max(lodb, max(.06,roomLod)); lodr = lodb+hit.z; u = clamp(hit.xy,0.,1.);
    float cloth = smoothstep(.29,.36,abs(slope(u).x))*smoothstep(.56,.30,u.y); u.x += sin(ajar)*cloth*(.0026*sin(u.y*8.-t*4.2+u.x*30.)+.0014*sin(u.y*17.-t*6.7));      // the curtains feel it
  }
#endif
  vec4 ra = soft(roomA,u,lodr), rb = soft(roomB,u,lodr); ra.a = lodr > lodb+1. ? there : ra.a*there;
  float flick = 1.-.012*vn(vec2(t*3.,2.))-.006*vn(vec2(t*11.,7.));
  float L = lamp*flick;
  float A = amb*adapt;                                 // eyes, used to the dark
  vec3 room = dec(ra.rgb)*A + dec(rb.rgb)*L;
#if GO
  if (lodr > lodb+4.){                                  // nobody painted what stood behind this: bare wall, or bare desk
    float low = eye.z+(stand.z-eye.y)*s.y; vec2 q = low < sill-.23 ? bare.zw : bare.xy;
    room = low > sill ? room*.5 : (dec(textureLod(roomA,q,4.).rgb)*A+dec(textureLod(roomB,q,4.).rgb)*L)*.8;
  }
#endif

  // the keys, down
  if (u.x>keysBox.x && u.x<keysBox.z && u.y>keysBox.y && u.y<keysBox.w) room = pressed(room, u, A, L, lodb);

  vec3 col = room; float wall = ra.a*indoors;
  if (wall < .995){
    vec4 pane = vec4(0.), bars = vec4(0.);
#if GO
    if (eye.y < leaves.w+.6) bars = leaf(s, eye.x+s.x*(leaves.w+.06-eye.y) < leaves.y ? -1. : 1., A, L, pane);
#else
    bars = leaf((v-map.xy)/map.zw, A, L, pane);
#endif
    float G = pane.z, air = max(away, (1.-G)*smoothstep(.05,.5,ajar));     // through the glass, or not
    vec2 g = pane.xy*view; float fog = smoothstep(.13,.33,g.y+.03*fbm(g*22.))*G; float lodo = blur*4.6;
    float lod = 1.15*G+lodo; vec2 bend = vec2(0.); float water = 0., wiped = 0.;
    if (rain > .01 && G > .5){
      vec4 a = runners(g, .0165, 1.), b = runners(g+.37, .0105, 9.), c = beads(g, .0085, .52), d = beads(g+.13, .0042, .62);
      bend = a.xy*1.1+b.xy*.8+c.xy*.8+d.xy*.5; water = max(max(a.z,b.z),max(c.z,d.z*.8)); wiped = clamp(max(a.w,b.w),0.,1.);
      float dry = 1.-blur; bend *= dry; water *= dry; wiped *= dry;
      lod = mix(1.7+fog*1.5, .8, max(wiped,water)) + lodo;
    }
    if (snow > .01) lod = (1.1+fog*2.2)*G+lodo;
    vec3 o = outside(s+vec2(-bend.x,bend.y)*.0126*rain, lod);
    if (rain > .01){
      if (G > .5){
        vec3 mist = haze(s);
        o = mix(o, mist*.55+o*.52, .30*(1.-max(wiped,water)));
        vec2 q = g*vec2(120.,9.)+vec2(g.y*14., -t*15.); float st = smoothstep(.93,1.,h21(floor(q)))*smoothstep(.5,.1,abs(fract(q.x)-.5));
        o += mist*st*.32*(1.-water)*(1.-blur);
        float rim = water*smoothstep(-.1,.9,dot(bend,normalize(vec2(-.6,-.8))));
        o += rim*(vec3(1.,.60,.28)*.085*L + mist*.45);
        o *= 1.-.25*water*smoothstep(.2,1.2,bend.y);
      }
      if (air > .001) o += vec3(.30,.36,.50)*falling(v*vec2(px.x/px.y,1.)+look*.01)*.055*air;
    }
    if (snow > .01){
      vec2 fp = g+look*.01; if (G > .5) o += vec3(.62,.70,.86)*flakes(fp, 6., .34, 17.)*.17*snow;
      if (air > .001) o += vec3(.62,.70,.86)*flakes(v*vec2(px.x/px.y,1.)*.5+look*.01, 6., .30, 17.)*.16*air;
      o = mix(o, vec3(.10,.115,.15)*amb+vec3(.10,.055,.025)*L, .32*fog);
    }
    if (morning > .5) o = o*1.25 + vec3(.05,.035,.02);
    o += pane.w*(vec3(1.,.58,.24)*.55*L + vec3(.8,.85,.9)*.10*A*morning);
    o = o*(1.-bars.a) + bars.rgb;
    col = mix(o, room*ra.a + o*(1.-ra.a), indoors);
  }

  // the cat, who breathes
  vec2 uc = moving ? at(s,stand.x) : u, w = uc; vec2 span = catBox.zw-catBox.xy, cu = (uc-catBox.xy)/span; float close = smoothstep(.02,.16,stand.x-eye.y);
  if (indoors>.001 && close>0. && cu.x>-.05 && cu.x<1.05 && cu.y>-.05 && cu.y<1.05){
    float asp = view.y/view.x;
    float body = smoothstep(.32,.62,cu.y)*smoothstep(1.,.80,cu.y);
    w.x -= (cu.x-.42)*span.x*body*breath*.020; w.y += body*breath*.0016;
    float hd = smoothstep(.42,.12,cu.y); w.x -= look.x*.0022*hd;
    for (int i=0;i<2;i++){ vec2 e = i==0?ears.xy:ears.zw; vec2 d = uc-e; d.y*=asp; d.y+=.016/view.x*.316;
      float m = smoothstep(.030,.006,length(d)*view.x/.316*(.62)); float tw = i==0?twitch:twitch*.25;
      w += vec2(.0052*tw, .0034*tw)*m/(view.x/.842); }
    vec2 td = uc-tails.xy; td.y*=asp; float tm = smoothstep(.075,.0,length(td)*view.x/.842);
    w.y += wag*.0038*tm; w.x -= wag*.0016*tm;
    cu = (w-catBox.xy)/span;
    if (cu.x>0. && cu.x<1. && cu.y>0. && cu.y<1.){
      vec4 ca = soft(catA,cu,lodb), cb = soft(catB,cu,lodb);
      col = mix(col, dec(ca.rgb)*A + dec(cb.rgb)*L*.92, ca.a*indoors*close);
    }
  }

  // steam
  float still_ = 1.-smoothstep(0.,.05,length(eye));    // it thins out as you get up
  vec2 su = ((moving ? at(s,stand.y) : u)-steamAt)*view/.842; su.y = -su.y;
  if (abs(su.x)<.09 && su.y>-.01 && su.y<.24 && blur<.9 && still_>0.){
    float rise = su.y*7.; float sway = (fbm(vec2(rise*1.1-t*.16, t*.05))-.5)*.10*smoothstep(0.,.16,su.y);
    float wd = .020+su.y*.20; float pl = smoothstep(wd,0.,abs(su.x-sway));
    float wisps = smoothstep(.36,.78,fbm(vec2((su.x-sway)*34.+3., rise*1.6-t*.42)));
    float a = pl*wisps*smoothstep(-.004,.03,su.y)*smoothstep(.23,.04,su.y);
    col += still_*a*(vec3(.30,.36,.46)*.055*amb*(1.+morning*3.4) + vec3(1.,.62,.32)*.12*L)*(1.-blur);
  }

  // the sheet in the machine: top and foot move, the light on it doesn't
  if (moving){ u = at(s,stand.y); close = smoothstep(.02,.10,stand.y-eye.y); } else close = 1.;
  vec2 pu = (u-sheetBox.xy)/(sheetBox.zw-sheetBox.xy);
  float ed = 1.2/px.y/map.w; float bow = .0007*sin((u.x-.5)*9.), eb = blur*.022;
  float inside = smoothstep(-ed-eb,ed+eb,u.y-top-bow)*smoothstep(-ed,ed,foot-u.y)*smoothstep(-.0001-eb,.0001+eb,sheetBox.w-u.y);
  if (blur>.02) inside *= smoothstep(-eb,eb,u.x-sheetBox.x)*smoothstep(-eb,eb,sheetBox.z-u.x);
  if (inside>0. && indoors>.001 && close>0. && (blur>.02 || (pu.x>0. && pu.x<1.))){
    pu = vec2(blur>.02?clamp(pu.x,.02,.98):pu.x, clamp(pu.y,.02,1.));
    vec4 pa = soft(sheetA,pu,lodb), pb = soft(sheetB,pu,lodb);
    vec3 pc = dec(pa.rgb)*A*mix(1.,2.7,smoothstep(1.,3.,adapt)) + dec(pb.rgb)*L; pc *= mix(1.22,1.,morning); vec2 fy = vec2(u.x*view.x, (u.y-top)*view.y)*620.;
    pc *= .975+.05*vn(fy)*(.5+.5*vn(fy*.13)); pc *= 1.+.10*smoothstep(.006,.0,u.y-top);
    float al = pa.a; if (foot < .999) al = step(sheetBox.x+.001,u.x)*step(u.x,sheetBox.z-.001);
    col = mix(col, pc, al*inside*indoors*close);
  }

  // light in the air: bloom borrowed from the blurred plates
  if (moving) u = clamp(at(s,max(1.25,eye.y+.3)),0.,1.);
  vec3 glow = (dec(textureLod(roomB,u,5.).rgb)*.55+dec(textureLod(roomB,u,7.).rgb))*L*.050 + dec(textureLod(roomA,u,6.).rgb)*A*.022;
  col += glow*indoors; vec2 ld = (u-lampAt)*view; if (indoors > .001) col += vec3(1.,.50,.18)*L*indoors*.030*exp(-dot(ld,ld)*34.);
  if (morning > .5) col += indoors*vec3(1.,.86,.66)*flakes(u*view+vec2(t*.002,0.), 3., -.018, 30.)*.035*smoothstep(.35,.9,u.x)*(1.-blur);

  vec2 c = (v-vec2(.5,.52))*vec2(1.,.92); float vig = 1.-smoothstep(.18,.95,dot(c,c)*1.9)*mix(.62,.26,morning);
  col *= vig*expo; col *= mix(1.,mix(.40,.62,morning),blur);

  // film: per channel for softness, by peak for colour, some of each
  vec3 a = clamp((col*(2.51*col+.03))/(col*(2.43*col+.59)+.14),0.,1.);
  float pk = max(col.r,max(col.g,col.b))+1e-5; float pm = clamp((pk*(2.51*pk+.03))/(pk*(2.43*pk+.59)+.14),0.,1.);
  a = mix(a, col/pk*pm, .42); a = pow(a, vec3(1./2.2));
  float n = h21(gl_FragCoord.xy+fract(t*still)*61.7)-.5; a += n*(.020-.010*morning)*(1.-a*.6);
  outColor = vec4(a,1.);
}`;
