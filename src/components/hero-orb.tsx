"use client";

import clsx from "clsx";
import { useEffect, useRef, useState } from "react";

/**
 * The product in one picture, and the logo made solid. The sphere is the AI's answer: smooth and
 * complete from the outside. The lens is the second look: wherever it rests you see the records
 * underneath, and one of them does not agree. What happens next is the learner's decision.
 * The figures are the ones in the finance flagship, "The $180,000 Vendor Payment".
 *
 * It is drawn in a single WebGL pass. Without WebGL a still gradient sphere stays in place, and
 * with reduced motion one frame is drawn and nothing moves.
 */

/** Sphere space: the centre is 0,0 and the radius is 1. Y points up. */
const FLAW: [number, number] = [0.36, -0.27];
/** Half of the canvas in sphere radii, so the lens can hang over the edge. */
const SPAN = 1.32;

const VERTEX = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
const FRAGMENT = `
precision highp float;
uniform vec2 size; uniform float time; uniform vec2 lens; uniform sampler2D records; uniform float dark; uniform float grow;
const float R = .56;

float hash(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){
  vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float fbm(vec3 p){ float s=0., a=.62; for(int i=0;i<3;i++){ s+=a*noise(p); p=p*1.9+7.1; a*=.36; } return s; }
float flow(vec3 n){
  vec3 q = n*.95 + vec3(time*.05, -time*.035, time*.04);
  float w = fbm(q);
  return fbm(q + vec3(w*1.9, w*1.3, -w*1.6));
}
vec3 skin(vec2 p){
  float r = length(p), z = sqrt(max(0., 1.-r*r));
  vec3 n = vec3(p, z), l = normalize(vec3(-.55, .75, .62));
  float f = flow(n);
  float lit = clamp(dot(n, l)*.5+.5, 0., 1.);
  vec3 c = mix(vec3(.0,.20,.72), vec3(.02,.47,.98), smoothstep(.12,.72,lit));
  c = mix(c, vec3(.36,.74,1.), smoothstep(.42,.70,f)*(.35+.65*lit));
  c = mix(c, vec3(.90,.97,1.), smoothstep(.58,.80,f)*lit*.85);
  c = mix(c, vec3(.0,.12,.52), smoothstep(.50,.26,f)*.45);
  float rim = pow(1.-z, 3.2);
  c = mix(c, vec3(.62,.84,1.), rim*(.2+.6*lit));
  vec3 h = normalize(l + vec3(0,0,1));
  float gloss = max(dot(n,h),0.);
  c = mix(c, vec3(.80,.91,1.), pow(gloss, 9.)*.34);
  c = mix(c, vec3(1.), pow(gloss, 110.)*.55);
  return c;
}
vec3 inside(vec2 p){ return texture2D(records, p*${(0.5 / 1.1).toFixed(4)}+.5).rgb; }
void main(){
  vec2 p = (gl_FragCoord.xy*2.-size)/min(size.x,size.y)*${SPAN.toFixed(2)};
  float px = 2.*${SPAN.toFixed(2)}/min(size.x,size.y);
  float r = length(p);
  float body = 1.-smoothstep(1.-px*1.5, 1., r);
  vec3 c = skin(p*min(1., .9995/max(r,1e-4)));
  float a = body;
  // Soft light around the sphere, stronger below, as if it stood on a surface.
  float halo = exp(-max(r-1.,0.)*7.5)*(1.-body)*mix(.13,.30,dark)*smoothstep(1.32,1.02,r);
  c = mix(vec3(.16,.52,1.), c, body); a = max(a, halo);

  vec2 q = p-lens; float d = length(q), L = R*grow;
  float shade = smoothstep(L*1.42, L*.92, length(p-lens-vec2(.03,-.07)))*(1.-step(d,L));
  c = mix(c, vec3(.0,.06,.24), shade*.34*body);
  if (d < L+px*2. && grow > .01) {
    float k = d/L;
    vec2 s = lens + q*mix(.74, 1.02, k*k*k);
    vec3 g = inside(s);
    // A trace of the surface stays visible towards the edge of the glass.
    g = mix(g, skin(s*min(1., .999/max(length(s),1e-4))), smoothstep(.80,1.,k)*.55*step(length(s),1.));
    float ring = smoothstep(L-.052, L-.052+px*1.5, d);
    float ang = dot(normalize(q+1e-5), normalize(vec2(-.6,.8)));
    vec3 metal = mix(mix(vec3(.80,.86,.94), vec3(1.), ang*.5+.5), mix(vec3(.30,.38,.50), vec3(.86,.93,1.), ang*.5+.5), dark);
    metal = mix(metal, vec3(.55,.68,.86), (1.-smoothstep(0.,.012,abs(d-(L-.026))))*.35);
    g = mix(g, metal, ring);
    g += vec3(1.)*smoothstep(.75,1.,ang)*smoothstep(.62,.86,k)*(1.-ring)*mix(.35,.16,dark);
    float m = 1.-smoothstep(L-px*1.5, L, d);
    c = mix(c, g, m); a = max(a, m);
  }
  gl_FragColor = vec4(c*a, a);
}`;

type Line = [label: string, value: string];
/** The column under the lens at rest. The fourth line is the one that matters. */
const CASE: Line[] = [
  ["Invoice", "$180,000"],
  ["Order", "$180,000"],
  ["Receipt", "Complete"],
  ["Pay to", "Ends 9038"],
  ["On file", "Ends 4471"],
  ["Changed", "3 days ago"],
];
const OTHER: Line[] = [
  ["Supplier", "Active"],
  ["Since", "2022"],
  ["Last paid", "$180,000"],
  ["Tax ID", "Matched"],
  ["Due", "Friday"],
  ["Run", "15:00"],
  ["Terms", "30 days"],
  ["Approver", "Assigned"],
];

/** The records under the surface, drawn once per appearance and used as a texture. */
function drawRecords(dark: boolean, font: string): HTMLCanvasElement {
  const el = document.createElement("canvas");
  el.width = el.height = 2048;
  const c = el.getContext("2d")!;
  const unit = 2048 / 2.2;
  const [paper, line, label, value, hot] = dark ? ["#0d1826", "#22364d", "#8fa6c0", "#e8f1fb", "#c2410c"] : ["#f7fbff", "#d5e4f5", "#5c738d", "#14283f", "#d9480f"];
  c.fillStyle = paper;
  c.fillRect(0, 0, 2048, 2048);
  c.translate(1024, 1024);
  c.scale(unit, -unit);
  const step = 0.092;
  const half = 0.235;
  for (let col = -3; col <= 1; col++) {
    const x = FLAW[0] + col * 0.62;
    for (let row = -13; row <= 13; row++) {
      const y = FLAW[1] + row * step;
      const own = col === 0 ? CASE[3 - row] : undefined;
      const [l, v] = own ?? OTHER[(((row * 3 + col * 5) % OTHER.length) + OTHER.length) % OTHER.length];
      const bad = col === 0 && row === 0;
      c.save();
      c.translate(x, y);
      c.scale(1, -1);
      if (bad) {
        c.fillStyle = hot;
        c.beginPath();
        c.roundRect(-half - 0.03, -step / 2 + 0.002, half * 2 + 0.06, step - 0.004, 0.022);
        c.fill();
      } else {
        c.fillStyle = line;
        c.fillRect(-half, step / 2 - 0.0015, half * 2, 0.003);
      }
      c.textBaseline = "middle";
      // Canvas rounds tiny font sizes, so the text is set at full size and scaled down.
      c.scale(0.001, 0.001);
      c.font = `500 42px ${font}`;
      c.fillStyle = bad ? "#ffffff" : label;
      c.textAlign = "left";
      c.fillText(l, -half * 1000, 2);
      c.font = `650 42px ${font}`;
      c.fillStyle = bad ? "#ffffff" : value;
      c.textAlign = "right";
      c.fillText(v, half * 1000, 2);
      c.restore();
    }
  }
  return el;
}

function program(gl: WebGLRenderingContext): WebGLProgram | null {
  const p = gl.createProgram();
  if (!p) return null;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null;
    gl.attachShader(p, shader);
  }
  gl.linkProgram(p);
  return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
}

export function HeroOrb() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState(false);
  const [found, setFound] = useState(true);

  useEffect(() => {
    const el = canvas.current;
    const gl = el?.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!el || !gl) return;
    const prog = program(gl);
    if (!prog) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.bindAttribLocation(prog, 0, "a");
    gl.vertexAttribPointer(gl.getAttribLocation(prog, "a"), 2, gl.FLOAT, false, 0, 0);
    const u = (name: string) => gl.getUniformLocation(prog, name);
    const at = { size: u("size"), time: u("time"), lens: u("lens"), dark: u("dark"), grow: u("grow") };
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    let inked: boolean | null = null;
    const ink = (dark: boolean) => {
      if (inked === dark) return;
      inked = dark;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, drawRecords(dark, getComputedStyle(document.body).fontFamily));
      gl.generateMipmap(gl.TEXTURE_2D);
    };

    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const scheme = matchMedia("(prefers-color-scheme: dark)");
    const isDark = () => {
      const set = document.documentElement.dataset.appearance;
      return set === "dark" || (set !== "light" && scheme.matches);
    };
    let frame = 0;
    let visible = true;
    let aim: [number, number] | null = null;
    const lens = { x: -0.55, y: 0.62 };
    const born = performance.now();
    let wasFound = true;

    const draw = (now: number) => {
      const t = (now - born) / 1000;
      const quiet = still.matches;
      // At rest the lens drifts around the flaw. A pointer takes over and gives it back on leaving.
      const [tx, ty] = aim ?? [FLAW[0] + Math.sin(t * 0.55) * 0.035, FLAW[1] + Math.cos(t * 0.43) * 0.035];
      if (quiet) [lens.x, lens.y] = FLAW;
      else if (t > 0.5) {
        const ease = aim ? 0.14 : 0.035;
        lens.x += (tx - lens.x) * ease;
        lens.y += (ty - lens.y) * ease;
      }
      gl.uniform2f(at.size, el.width, el.height);
      gl.uniform1f(at.time, quiet ? 12 : t + 12);
      gl.uniform2f(at.lens, lens.x, lens.y);
      const dark = isDark();
      ink(dark);
      gl.uniform1f(at.dark, dark ? 1 : 0);
      gl.uniform1f(at.grow, quiet ? 1 : 1 - Math.pow(1 - Math.min(1, t / 0.9), 3));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const near = Math.hypot(lens.x - FLAW[0], lens.y - FLAW[1]) < 0.3;
      if (near !== wasFound) setFound((wasFound = near));
      frame = visible && !quiet ? requestAnimationFrame(draw) : 0;
    };
    const wake = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    };
    const resize = new ResizeObserver(([entry]) => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      el.width = Math.round(entry.contentRect.width * dpr);
      el.height = Math.round(entry.contentRect.height * dpr);
      gl.viewport(0, 0, el.width, el.height);
      wake();
      setDrawn(true);
    });
    resize.observe(el);
    const onScreen = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) wake();
    });
    onScreen.observe(el);
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || still.matches) return;
      const b = el.getBoundingClientRect();
      const x = (((e.clientX - b.left) / b.width) * 2 - 1) * SPAN;
      const y = (1 - ((e.clientY - b.top) / b.height) * 2) * SPAN;
      const r = Math.hypot(x, y);
      // Outside the picture the lens goes home. Inside, it stays where the glass still fits.
      const reach = 0.84 / Math.max(r, 0.84);
      aim = r > SPAN * 1.02 ? null : [x * reach, y * reach];
    };
    const leave = () => (aim = null);
    addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", leave);
    still.addEventListener("change", wake);
    scheme.addEventListener("change", wake);
    const theme = new MutationObserver(wake);
    theme.observe(document.documentElement, { attributeFilter: ["data-appearance"] });
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      onScreen.disconnect();
      theme.disconnect();
      removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", leave);
      still.removeEventListener("change", wake);
      scheme.removeEventListener("change", wake);
    };
  }, []);

  return (
    <div
      className="relative mx-auto aspect-square w-full max-w-[560px] lg:-mr-[7%] lg:w-[112%] lg:max-w-[760px]"
      role="img"
      aria-label="A smooth blue sphere with a magnifying lens over it. The AI says everything agrees and to approve the payment. Under the lens, the invoice, order and receipt match, but the bank account to pay is not the one on file and was changed three days ago. You decide to hold the payment and call the supplier first."
    >
      <div
        className={clsx(
          "absolute inset-[12.1%] rounded-full bg-[radial-gradient(circle_at_30%_24%,#d9efff_0%,#5db4ff_22%,#0a78f5_52%,#0038ad_100%)] transition-opacity duration-500",
          drawn && "opacity-0",
        )}
      />
      <canvas ref={canvas} className="absolute inset-0 size-full" />

      <div className="hero-note left-0 top-0 max-w-[215px] sm:top-[8%] sm:max-w-[250px] lg:left-[-3%]" style={{ animationDelay: "250ms" }}>
        <p className="text-[12.5px] font-medium text-ink-3">The AI says</p>
        <p className="mt-0.5 text-[15px] font-semibold leading-snug">Everything agrees. Approve the payment.</p>
      </div>
      <div
        className={clsx("hero-note bottom-[-3%] right-0 max-w-[205px] transition-opacity duration-500 sm:bottom-[5%] sm:max-w-[250px] lg:right-[2%]", !found && "!opacity-0")}
        style={{ animationDelay: "1300ms" }}
      >
        <p className="text-[12.5px] font-medium text-ink-3">You decide</p>
        <p className="mt-0.5 text-[15px] font-semibold leading-snug">Hold it. Call the supplier first.</p>
      </div>
    </div>
  );
}
