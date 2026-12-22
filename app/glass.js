// One fragment shader paints the whole room. Each light in the room was rendered
// on its own plate, so here they are simply added up, then exposed like film.

export const VERT = `#version 300 es
in vec2 p; out vec2 v;
void main(){ v = vec2(p.x*.5+.5, .5-p.y*.5); gl_Position = vec4(p,0.,1.); }`;

export const FRAG = `#version 300 es
precision highp float;
in vec2 v; out vec4 outColor;

uniform sampler2D roomA, roomB, catA, catB, sheetA, sheetB, keysA, keysB, street, windows, thirty;
uniform vec4 map;                 // where the painting sits on the canvas: offset, size (0..1)
uniform vec2 px;                  // canvas pixels
uniform vec2 view;                // slope covered by the painting
uniform vec4 catBox, sheetBox, keysBox, cells;
uniform vec4 pressAt[10]; uniform float pressBy[10];
uniform float lit[30]; uniform vec2 cell0;
uniform vec4 ears; uniform vec4 tails; uniform vec2 steamAt, lampAt;
uniform float t, adapt, amb, lamp, city, expo, blur, margin, rain, snow, morning, top, foot, twitch, breath, wag, still, tall;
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

float litAt(vec2 id){ return id.x<0.||id.x>4.||id.y<0.||id.y>5. ? 0. : lit[int(id.x)+int(5.-id.y)*5]; }

vec3 outside(vec2 u, float lod){
  vec2 s = (u-.5)/margin+.5 + look*vec2(.011,.006);
  vec3 c = dec(soft(street, s, lod).rgb);
  if (city > .001){
    c += dec(soft(windows, s, lod).rgb)*city*1.15;
    vec2 g = (u+look*vec2(.011,.006)*margin - cell0)/(cells.zw*2.)+.5;
    vec2 a = g-.5, i = floor(a), f = smoothstep(0.,1.,fract(a));      // light spills onto the wall around it
    float sp = mix(mix(litAt(i),litAt(i+vec2(1,0)),f.x), mix(litAt(i+vec2(0,1)),litAt(i+vec2(1,1)),f.x), f.y);
    c += dec(soft(thirty, s, lod).rgb)*mix(litAt(floor(g)),sp,smoothstep(2.4,4.,lod))*city*1.5 + vec3(1.,.60,.26)*.055*sp*city*(1.-blur);
  }
  return c;
}

float pressed(vec2 u){
  float a = 0.;
  for (int i=0;i<10;i++){ if (pressBy[i] < .004) continue;
    vec2 d = abs((u-pressAt[i].xy)/pressAt[i].zw); d*=d; d*=d;
    a = max(a, pressBy[i]*smoothstep(1.,.72,pow(d.x+d.y,.25)));
  }
  return a;
}

void main(){
  vec2 u = (v-map.xy)/map.zw; u.y = u.y > 1. ? 2.-u.y : u.y; float lodb = blur*4.6;
  vec4 ra = soft(roomA,u,lodb), rb = soft(roomB,u,lodb);
  float flick = 1.-.012*vn(vec2(t*3.,2.))-.006*vn(vec2(t*11.,7.));
  float L = lamp*flick;
  float A = amb*adapt;                                 // eyes, used to the dark
  vec3 room = dec(ra.rgb)*A + dec(rb.rgb)*L;

  // the keys, down
  vec2 ku = (u-keysBox.xy)/(keysBox.zw-keysBox.xy);
  if (ku.x>0. && ku.x<1. && ku.y>0. && ku.y<1.){
    float k = pressed(u);
    if (k > 0.) room = mix(room, dec(soft(keysA,ku,lodb).rgb)*A + dec(soft(keysB,ku,lodb).rgb)*L, k);
  }

  vec3 col = room; float wall = ra.a;
  if (wall < .995){
    vec2 g = u*view; float fog = smoothstep(.13,.33,g.y+.03*fbm(g*22.));
    float lod = 1.15+lodb; vec2 bend = vec2(0.); float water = 0., wiped = 0.;
    if (rain > .01){
      vec4 a = runners(g, .0165, 1.), b = runners(g+.37, .0105, 9.), c = beads(g, .0085, .52), d = beads(g+.13, .0042, .62);
      bend = a.xy*1.1+b.xy*.8+c.xy*.8+d.xy*.5; water = max(max(a.z,b.z),max(c.z,d.z*.8)); wiped = clamp(max(a.w,b.w),0.,1.);
      bend *= 1.-blur; water *= 1.-blur; wiped *= 1.-blur;
      lod = mix(1.9+fog*1.5, .9, max(wiped,water)) + lodb;
    }
    if (snow > .01) lod = 1.1+fog*2.2+lodb;
    vec3 o = outside(clamp(u - bend*vec2(.030,.030)/view*.42*rain, 0., 1.), lod);
    if (rain > .01){
      vec3 mist = outside(u, 5.8); 
      o = mix(o, mist*.55+o*.52, .34*(1.-max(wiped,water)));
      vec2 q = g*vec2(120.,9.)+vec2(g.y*14., -t*15.); float st = smoothstep(.93,1.,h21(floor(q)))*smoothstep(.5,.1,abs(fract(q.x)-.5));
      o += mist*st*.32*(1.-water)*(1.-blur);
      float rim = water*smoothstep(-.1,.9,dot(bend,normalize(vec2(-.6,-.8)))); 
      o += rim*(vec3(1.,.60,.28)*.085*L + mist*.45);
      o *= 1.-.25*water*smoothstep(.2,1.2,bend.y);
    }
    if (snow > .01){
      vec2 fp = g*vec2(1.,1.)+look*.01; o += vec3(.62,.70,.86)*flakes(fp, 6., .34, 17.)*.17*snow;
      o = mix(o, vec3(.10,.115,.15)*amb+vec3(.10,.055,.025)*L, .32*fog);
    }
    if (morning > .5) o = o*1.25 + vec3(.05,.035,.02);
    col = room*wall + o*(1.-wall);
  }

  // the cat, who breathes
  vec2 w = u; vec2 span = catBox.zw-catBox.xy, cu = (u-catBox.xy)/span;
  if (cu.x>-.05 && cu.x<1.05 && cu.y>-.05 && cu.y<1.05){
    float asp = view.y/view.x;
    float body = smoothstep(.32,.62,cu.y)*smoothstep(1.,.80,cu.y);
    w.x -= (cu.x-.42)*span.x*body*breath*.020; w.y += body*breath*.0016;
    float hd = smoothstep(.42,.12,cu.y); w.x -= look.x*.0022*hd;
    for (int i=0;i<2;i++){ vec2 e = i==0?ears.xy:ears.zw; vec2 d = u-e; d.y*=asp; d.y+=.016/view.x*.316;
      float m = smoothstep(.030,.006,length(d)*view.x/.316*(.62)); float tw = i==0?twitch:twitch*.25;
      w += vec2(.0052*tw, .0034*tw)*m/(view.x/.842); }
    vec2 td = u-tails.xy; td.y*=asp; float tm = smoothstep(.075,.0,length(td)*view.x/.842);
    w.y += wag*.0038*tm; w.x -= wag*.0016*tm;
    cu = (w-catBox.xy)/span;
    if (cu.x>0. && cu.x<1. && cu.y>0. && cu.y<1.){
      vec4 ca = soft(catA,cu,lodb), cb = soft(catB,cu,lodb);
      col = mix(col, dec(ca.rgb)*A + dec(cb.rgb)*L*.92, ca.a);
    }
  }

  // steam
  vec2 su = (u-steamAt)*view/.842; su.y = -su.y;
  if (abs(su.x)<.09 && su.y>-.01 && su.y<.24 && blur<.9){
    float rise = su.y*7.; float sway = (fbm(vec2(rise*1.1-t*.16, t*.05))-.5)*.10*smoothstep(0.,.16,su.y);
    float wd = .020+su.y*.20; float pl = smoothstep(wd,0.,abs(su.x-sway));
    float wisps = smoothstep(.36,.78,fbm(vec2((su.x-sway)*34.+3., rise*1.6-t*.42)));
    float a = pl*wisps*smoothstep(-.004,.03,su.y)*smoothstep(.23,.04,su.y);
    col += a*(vec3(.30,.36,.46)*.055*amb*(1.+morning*3.4) + vec3(1.,.62,.32)*.12*L)*(1.-blur);
  }

  // the sheet in the machine: top and foot move, the light on it doesn't
  vec2 pu = (u-sheetBox.xy)/(sheetBox.zw-sheetBox.xy);
  float ed = 1.2/px.y/map.w; float bow = .0007*sin((u.x-.5)*9.), eb = blur*.022;
  float inside = smoothstep(-ed-eb,ed+eb,u.y-top-bow)*smoothstep(-ed,ed,foot-u.y)*smoothstep(-.0001-eb,.0001+eb,sheetBox.w-u.y);
  if (blur>.02) inside *= smoothstep(-eb,eb,u.x-sheetBox.x)*smoothstep(-eb,eb,sheetBox.z-u.x);
  if (inside>0. && (blur>.02 || (pu.x>0. && pu.x<1.))){
    pu = vec2(blur>.02?clamp(pu.x,.02,.98):pu.x, clamp(pu.y,.02,1.));
    vec4 pa = soft(sheetA,pu,lodb), pb = soft(sheetB,pu,lodb);
    vec3 pc = dec(pa.rgb)*A*mix(1.,2.7,smoothstep(1.,3.,adapt)) + dec(pb.rgb)*L; pc *= mix(1.22,1.,morning); vec2 fy = vec2(u.x*view.x, (u.y-top)*view.y)*620.;
    pc *= .975+.05*vn(fy)*(.5+.5*vn(fy*.13)); pc *= 1.+.10*smoothstep(.006,.0,u.y-top);
    float al = pa.a; if (foot < .999) al = step(sheetBox.x+.001,u.x)*step(u.x,sheetBox.z-.001);
    col = mix(col, pc, al*inside);
  }

  // light in the air: bloom borrowed from the blurred plates
  vec3 glow = (dec(textureLod(roomB,u,5.).rgb)*.55+dec(textureLod(roomB,u,7.).rgb))*L*.050 + dec(textureLod(roomA,u,6.).rgb)*A*.022;
  col += glow; vec2 ld = (u-lampAt)*view; col += vec3(1.,.50,.18)*L*.030*exp(-dot(ld,ld)*34.);
  if (morning > .5) col += vec3(1.,.86,.66)*flakes(u*view+vec2(t*.002,0.), 3., -.018, 30.)*.035*smoothstep(.35,.9,u.x)*(1.-blur);

  vec2 c = (v-vec2(.5,.52))*vec2(1.,.92); float vig = 1.-smoothstep(.18,.95,dot(c,c)*1.9)*mix(.62,.26,morning);
  col *= vig*expo; col *= mix(1.,mix(.40,.62,morning),blur);

  // film: per channel for softness, by peak for colour, some of each
  vec3 a = clamp((col*(2.51*col+.03))/(col*(2.43*col+.59)+.14),0.,1.);
  float pk = max(col.r,max(col.g,col.b))+1e-5; float pm = clamp((pk*(2.51*pk+.03))/(pk*(2.43*pk+.59)+.14),0.,1.);
  a = mix(a, col/pk*pm, .42); a = pow(a, vec3(1./2.2));
  float n = h21(gl_FragCoord.xy+fract(t*still)*61.7)-.5; a += n*(.020-.010*morning)*(1.-a*.6);
  outColor = vec4(a,1.);
}`;
