import { useEffect, useLayoutEffect, useRef, useState } from "react";

export interface HoverCardAmbientCanvasProps {
  mode: "gallery" | "sky" | "peach";
  themeMode: "dark" | "light";
  imageUrl?: string | null;
}

const VERTEX_SHADER = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `
precision mediump float;
varying vec2 vUv;

uniform float uTime;
uniform float uAspect;
uniform float uPreset;   // 0.0 = sky, 1.0 = peach, 2.0 = gallery
uniform float uDark;     // 1.0 = dark theme, 0.0 = light theme
uniform float uHasTex;   // 1.0 = gallery texture ready
uniform vec4 uSeed;
uniform sampler2D uTex;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

const mat2 FBM_ROT = mat2(0.80, -0.60, 0.60, 0.80);

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = FBM_ROT * p * 2.02 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}

vec3 sampleBlurred(vec2 uv, float spread) {
  vec2 o = vec2(spread / max(uAspect, 0.5), spread);
  vec3 acc = texture2D(uTex, clamp(uv, 0.04, 0.96)).rgb * 0.24;
  acc += texture2D(uTex, clamp(uv + vec2(o.x, 0.0), 0.04, 0.96)).rgb * 0.12;
  acc += texture2D(uTex, clamp(uv - vec2(o.x, 0.0), 0.04, 0.96)).rgb * 0.12;
  acc += texture2D(uTex, clamp(uv + vec2(0.0, o.y), 0.04, 0.96)).rgb * 0.12;
  acc += texture2D(uTex, clamp(uv - vec2(0.0, o.y), 0.04, 0.96)).rgb * 0.12;
  acc += texture2D(uTex, clamp(uv + vec2(o.x, o.y) * 0.85, 0.04, 0.96)).rgb * 0.07;
  acc += texture2D(uTex, clamp(uv + vec2(-o.x, o.y) * 0.85, 0.04, 0.96)).rgb * 0.07;
  acc += texture2D(uTex, clamp(uv + vec2(o.x, -o.y) * 0.85, 0.04, 0.96)).rgb * 0.07;
  acc += texture2D(uTex, clamp(uv - vec2(o.x, o.y) * 0.85, 0.04, 0.96)).rgb * 0.07;
  return acc;
}

vec3 boostSaturation(vec3 c, float sat) {
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  return clamp(mix(vec3(l), c, sat), 0.0, 1.0);
}

void main() {
  vec2 uv = vUv;
  float t = uTime * 0.34;
  vec2 driftA = vec2(sin(uSeed.x * 6.2831), cos(uSeed.y * 6.2831)) * (t * 0.36);
  vec2 driftB = vec2(cos(uSeed.z * 6.2831), sin(uSeed.w * 6.2831)) * (t * 0.28);
  vec2 p = (uv - 0.5) * vec2(uAspect, 1.0) * 1.95;

  vec2 q = vec2(
    fbm(p + uSeed.xy * 4.0 + driftA),
    fbm(p + vec2(5.2, 1.3) + uSeed.zw * 4.0 - driftB)
  );
  vec2 r = vec2(
    fbm(p + 2.3 * q + vec2(1.7, 9.2) + 0.42 * t + driftB),
    fbm(p + 2.3 * q + vec2(8.3, 2.8) - 0.38 * t + driftA)
  );
  float f = fbm(p + 2.1 * r + driftA * 0.5);

  float wisp = smoothstep(0.24, 0.78, f * 0.78 + length(q - 0.5) * 0.44);
  float curl = smoothstep(0.30, 0.84, f + dot(r - 0.5, vec2(0.45, 0.35)));
  float cloud = clamp(mix(wisp, curl, 0.55), 0.0, 1.0);

  if (uPreset > 1.5 && uHasTex > 0.5) {
    float angle = uTime * 0.08 + uSeed.x * 3.14159;
    float cs = cos(angle);
    float sn = sin(angle);
    vec2 centered = uv - 0.5;
    vec2 rotUv = vec2(centered.x * cs - centered.y * sn, centered.x * sn + centered.y * cs) * 0.82 + 0.5;
    vec2 warpUv = rotUv + (r - 0.5) * 0.26 + (q - 0.5) * 0.12;
    vec3 art = sampleBlurred(warpUv, 0.085);
    art = boostSaturation(art, uDark > 0.5 ? 1.55 : 1.25);

    if (uDark > 0.5) {
      vec3 glow = art * 1.25 + vec3(0.08, 0.09, 0.14);
      vec3 deep = art * 0.46 + vec3(0.04, 0.05, 0.09);
      vec3 col = mix(deep, glow, cloud * 0.72 + 0.18);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    } else {
      vec3 pastel = mix(art, vec3(0.98, 0.985, 1.0), 0.46);
      vec3 mist = mix(pastel, vec3(1.0), 0.48);
      vec3 col = mix(pastel, mist, cloud * 0.65);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
    return;
  }

  // Two freely wandering Lissajous cloud pockets that drift through center & diagonals
  vec2 c1 = vec2(
    sin(uTime * 0.23 + uSeed.x * 6.2831) * 0.55 + cos(uTime * 0.13 + uSeed.y * 6.2831) * 0.28,
    cos(uTime * 0.19 + uSeed.y * 6.2831) * 0.45 + sin(uTime * 0.11 + uSeed.z * 6.2831) * 0.22
  );
  vec2 c2 = vec2(
    cos(uTime * 0.17 + uSeed.z * 6.2831) * 0.58 + sin(uTime * 0.29 + uSeed.w * 6.2831) * 0.24,
    sin(uTime * 0.21 + uSeed.w * 6.2831) * 0.46 - cos(uTime * 0.14 + uSeed.x * 6.2831) * 0.20
  );
  vec2 flow = (r - 0.5) * 0.90 + (q - 0.5) * 0.45;
  float puff1 = exp(-dot(p - c1 + flow, p - c1 + flow) * 1.15);
  float puff2 = exp(-dot(p - c2 - flow * 0.82, p - c2 - flow * 0.82) * 1.35);
  float plumes = clamp(max(puff1, puff2) + 0.35 * puff1 * puff2, 0.0, 1.0);
  float fog = clamp(cloud * 0.58 + plumes * (0.50 * f + 0.28), 0.0, 1.0);

  if (uPreset > 0.5 && uPreset < 1.5) {
    // Warm Peach Mist
    if (uDark > 0.5) {
      vec3 baseDark = vec3(0.13, 0.07, 0.10);
      vec3 coralMid = vec3(0.68, 0.29, 0.25);
      vec3 vaporHi = vec3(0.98, 0.72, 0.63);
      vec3 col = mix(baseDark, coralMid, smoothstep(0.14, 0.64, fog));
      col = mix(col, vaporHi, smoothstep(0.50, 0.92, fog) * 0.78);
      gl_FragColor = vec4(col, 1.0);
    } else {
      vec3 coralBase = vec3(0.91, 0.53, 0.43);
      vec3 peachMid = vec3(0.97, 0.76, 0.70);
      vec3 whiteCloud = vec3(1.0, 0.99, 0.985);
      vec3 col = mix(coralBase, peachMid, smoothstep(0.16, 0.60, fog));
      col = mix(col, whiteCloud, smoothstep(0.46, 0.88, fog));
      gl_FragColor = vec4(col, 1.0);
    }
  } else {
    // Sky Vapor
    if (uDark > 0.5) {
      vec3 nightDeep = vec3(0.08, 0.10, 0.24);
      vec3 indigoMid = vec3(0.24, 0.36, 0.80);
      vec3 mistGlow = vec3(0.76, 0.86, 1.0);
      vec3 col = mix(nightDeep, indigoMid, smoothstep(0.14, 0.62, fog));
      col = mix(col, mistGlow, smoothstep(0.48, 0.90, fog) * 0.82);
      gl_FragColor = vec4(col, 1.0);
    } else {
      vec3 azureBase = vec3(0.39, 0.51, 0.99);
      vec3 skyMid = vec3(0.66, 0.75, 1.0);
      vec3 whiteCloud = vec3(0.985, 0.992, 1.0);
      vec3 col = mix(azureBase, skyMid, smoothstep(0.16, 0.60, fog));
      col = mix(col, whiteCloud, smoothstep(0.46, 0.88, fog));
      gl_FragColor = vec4(col, 1.0);
    }
  }
}
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

interface SharedAmbientEngine {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  texture: WebGLTexture | null;
  mode: "gallery" | "sky" | "peach";
  themeMode: "dark" | "light";
  hasTex: boolean;
  loadedUrl: string | null;
  ownerToken: symbol | null;
  rafId: number;
  startPerfMs: number;
  baseOffsetSec: number;
  seed: [number, number, number, number];
  drawNow: () => void;
  startLoop: () => void;
  stopLoop: () => void;
  loadTexture: (url: string | null | undefined, onCorsError: () => void) => void;
}

let sharedEngine: SharedAmbientEngine | null = null;
let sharedEngineUnavailable = false;
let pendingImgAbort: (() => void) | null = null;

function getSharedAmbientEngine(): SharedAmbientEngine | null {
  if (sharedEngine) return sharedEngine;
  if (sharedEngineUnavailable || typeof document === "undefined") return null;

  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 192;
  canvas.className = "cal-card-ambient-canvas";
  canvas.setAttribute("aria-hidden", "true");

  let gl: WebGLRenderingContext | null = null;
  try {
    gl = (canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      powerPreference: "low-power",
    }) ||
      canvas.getContext("experimental-webgl", {
        alpha: false,
        antialias: false,
        preserveDrawingBuffer: true,
      })) as WebGLRenderingContext | null;
  } catch {
    gl = null;
  }

  if (!gl) {
    sharedEngineUnavailable = true;
    return null;
  }

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    sharedEngineUnavailable = true;
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    sharedEngineUnavailable = true;
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    sharedEngineUnavailable = true;
    return null;
  }

  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  );
  const aPos = gl.getAttribLocation(program, "aPos");
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([90, 120, 220, 255]),
  );

  const uTime = gl.getUniformLocation(program, "uTime");
  const uAspect = gl.getUniformLocation(program, "uAspect");
  const uPreset = gl.getUniformLocation(program, "uPreset");
  const uDark = gl.getUniformLocation(program, "uDark");
  const uHasTex = gl.getUniformLocation(program, "uHasTex");
  const uSeed = gl.getUniformLocation(program, "uSeed");
  const uTex = gl.getUniformLocation(program, "uTex");
  gl.uniform1i(uTex, 0);

  const seed: [number, number, number, number] = [
    Math.random() * 10,
    Math.random() * 10,
    Math.random() * 10,
    Math.random() * 10,
  ];
  gl.uniform4f(uSeed, seed[0], seed[1], seed[2], seed[3]);

  const engine: SharedAmbientEngine = {
    canvas,
    gl,
    texture,
    mode: "sky",
    themeMode: "dark",
    hasTex: false,
    loadedUrl: null,
    ownerToken: null,
    rafId: 0,
    startPerfMs: performance.now(),
    baseOffsetSec: 2 + Math.random() * 12,
    seed,
    drawNow: () => {
      const cw = Math.max(1, engine.canvas.width);
      const ch = Math.max(1, engine.canvas.height);
      const rect = engine.canvas.getBoundingClientRect();
      const aspect =
        rect.width > 0 && rect.height > 0 ? rect.width / rect.height : cw / ch;
      const preset =
        engine.mode === "gallery" ? 2.0 : engine.mode === "peach" ? 1.0 : 0.0;
      const elapsedSec =
        (performance.now() - engine.startPerfMs) * 0.001 + engine.baseOffsetSec;

      engine.gl.viewport(0, 0, cw, ch);
      engine.gl.uniform1f(uTime, elapsedSec);
      engine.gl.uniform1f(uAspect, aspect);
      engine.gl.uniform1f(uPreset, preset);
      engine.gl.uniform1f(uDark, engine.themeMode === "dark" ? 1.0 : 0.0);
      engine.gl.uniform1f(uHasTex, engine.hasTex ? 1.0 : 0.0);
      engine.gl.drawArrays(engine.gl.TRIANGLES, 0, 6);
    },
    startLoop: () => {
      const reduced =
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      if (reduced || engine.rafId !== 0) return;
      const step = () => {
        if (!engine.ownerToken) {
          engine.rafId = 0;
          return;
        }
        engine.drawNow();
        engine.rafId = window.requestAnimationFrame(step);
      };
      engine.rafId = window.requestAnimationFrame(step);
    },
    stopLoop: () => {
      if (engine.rafId !== 0) {
        window.cancelAnimationFrame(engine.rafId);
        engine.rafId = 0;
      }
    },
    loadTexture: (url, onCorsError) => {
      if (!url) {
        if (pendingImgAbort) {
          pendingImgAbort();
          pendingImgAbort = null;
        }
        engine.hasTex = false;
        engine.loadedUrl = null;
        engine.drawNow();
        return;
      }
      if (url === engine.loadedUrl && engine.hasTex) {
        return;
      }
      if (pendingImgAbort) {
        pendingImgAbort();
        pendingImgAbort = null;
      }
      let cancelled = false;
      const img = new Image();
      img.crossOrigin = "anonymous";
      pendingImgAbort = () => {
        cancelled = true;
      };
      img.onload = () => {
        if (cancelled || !engine.texture) return;
        try {
          engine.gl.activeTexture(engine.gl.TEXTURE0);
          engine.gl.bindTexture(engine.gl.TEXTURE_2D, engine.texture);
          engine.gl.pixelStorei(engine.gl.UNPACK_FLIP_Y_WEBGL, 1);
          engine.gl.texImage2D(
            engine.gl.TEXTURE_2D,
            0,
            engine.gl.RGBA,
            engine.gl.RGBA,
            engine.gl.UNSIGNED_BYTE,
            img,
          );
          engine.hasTex = true;
          engine.loadedUrl = url;
          engine.drawNow();
        } catch {
          engine.hasTex = false;
          engine.loadedUrl = null;
          onCorsError();
        }
      };
      img.onerror = () => {
        if (cancelled) return;
        engine.hasTex = false;
        engine.loadedUrl = null;
        onCorsError();
      };
      img.src = url;
    },
  };

  sharedEngine = engine;
  return engine;
}

export function HoverCardAmbientCanvas({
  mode,
  themeMode,
  imageUrl,
}: HoverCardAmbientCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [webglReady, setWebglReady] = useState(true);
  const [corsBlockedArt, setCorsBlockedArt] = useState(false);

  useLayoutEffect(() => {
    const engine = getSharedAmbientEngine();
    const host = hostRef.current;
    if (!engine || !host) {
      setWebglReady(false);
      return;
    }
    setWebglReady(true);

    const token = Symbol("ambient-card");
    engine.ownerToken = token;
    engine.mode = mode;
    engine.themeMode = themeMode;

    if (engine.canvas.parentElement !== host) {
      host.appendChild(engine.canvas);
    }
    // Synchronously draw before first browser paint so switching cells never flashes blank.
    engine.drawNow();
    engine.startLoop();

    return () => {
      if (engine.ownerToken === token) {
        engine.ownerToken = null;
        engine.stopLoop();
      }
      if (engine.canvas.parentElement === host) {
        host.removeChild(engine.canvas);
      }
    };
  }, [mode, themeMode]);

  useEffect(() => {
    setCorsBlockedArt(false);
    const engine = sharedEngine;
    if (!engine) return;
    if (mode !== "gallery") return;
    engine.loadTexture(imageUrl, () => setCorsBlockedArt(true));
  }, [mode, imageUrl]);

  if (!webglReady || (mode === "gallery" && corsBlockedArt && imageUrl)) {
    if (mode === "gallery" && imageUrl) {
      return (
        <>
          <div
            className="cal-card-ambient-art is-layer-a"
            style={{ backgroundImage: `url("${imageUrl}")` }}
          />
          <div
            className="cal-card-ambient-art is-layer-b"
            style={{ backgroundImage: `url("${imageUrl}")` }}
          />
        </>
      );
    }
    return null;
  }

  return <div ref={hostRef} className="cal-card-ambient-host" aria-hidden="true" />;
}
