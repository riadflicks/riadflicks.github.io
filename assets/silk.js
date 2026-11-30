// Slowly flowing satin behind the page, in Bulldog Red (#BA0C2F) and black
(() => {
  const canvas = document.getElementById('silk');
  const gl = canvas?.getContext('webgl', { antialias: false, powerPreference: 'low-power' });
  if (!gl) return; // the CSS gradient underneath stays
  const frag = `precision highp float;
  uniform vec2 res; uniform float t;
  void main(){
    vec2 uv = gl_FragCoord.xy / res;
    vec2 p = (gl_FragCoord.xy - .5 * res) / max(res.x, res.y) * 2.6;
    // fold the plane over itself a few times to get cloth-like swirls
    p += .55 * vec2(sin(p.y * 1.25 + t * .9), cos(p.x * 1.05 - t * .7));
    p += .32 * vec2(sin(p.y * 2.1 - t * .6 + 1.7), cos(p.x * 1.8 + t * .8));
    float a = sin(p.x * 1.35 + p.y * .8 + t * .35);
    float b = sin(p.y * 1.7 - p.x * .6 - t * .45 + 2.0);
    float h = clamp(.5 + .33 * a + .27 * b, 0., 1.);
    vec3 black = vec3(.024, .012, .016), wine = vec3(.27, .018, .07), red = vec3(.729, .047, .184), shine = vec3(.93, .6, .64);
    vec3 c = mix(black, wine, smoothstep(.08, .48, h));
    c = mix(c, red, smoothstep(.42, .82, h));
    c = mix(c, shine, .8 * smoothstep(.8, 1.05, h));
    float crease = pow(1. - abs(sin(p.x * 1.1 - p.y * 1.4 + a + t * .25)), 14.);
    c += vec3(.6, .22, .24) * crease * smoothstep(.2, .6, h) * .45;
    c *= 1. - .35 * length(uv - .5);
    c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 90.;
    gl_FragColor = vec4(c, 1.);
  }`;
  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, 'attribute vec2 v;void main(){gl_Position=vec4(v,0.,1.);}'));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, frag));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const v = gl.getAttribLocation(program, 'v');
  gl.enableVertexAttribArray(v); gl.vertexAttribPointer(v, 2, gl.FLOAT, false, 0, 0);
  const res = gl.getUniformLocation(program, 'res'), time = gl.getUniformLocation(program, 't');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let last = 0;
  function draw(ms) {
    // The shapes are soft, so a small canvas looks the same and saves battery
    const w = Math.round(canvas.clientWidth * .5), h = Math.round(canvas.clientHeight * .5);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    gl.uniform2f(res, w, h); gl.uniform1f(time, 4 + ms * .00016);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function loop(ms) { if (ms - last > 15) { last = ms; draw(ms); } requestAnimationFrame(loop); }
  draw(0);
  if (still) addEventListener('resize', () => draw(0)); else requestAnimationFrame(loop);
})();
