/**
 * Interactive Three.js "Aegis Singularity & Cybernetic Vault" scene for /self/.
 * Uses ACES tone mapping, UnrealBloomPass post-processing, custom GLSL shaders,
 * instanced shattering geodesic armor plates, orbital energy ribbons, live electric
 * discharge arcs, and a GPU vortex + warp particle field.
 * Falls back cleanly to direct WebGL render or Canvas 2D if addons/WebGL are unavailable.
 */

const canvas = document.getElementById('scene');
const pulseBtn = document.getElementById('pulseBtn');
const warpBtn = document.getElementById('warpBtn');
const toggleBtn = document.getElementById('toggleBtn');
const statusEl = document.getElementById('sceneStatus');

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let paused = reduceMotion;
let warpActive = false;
let warpBlend = 0;
let shockEnergy = 0;
let waveRadius = -1;
let pendingBlast = null;

function announce(msg) {
    if (statusEl) statusEl.textContent = msg;
}

function updateToggleUi() {
    if (!toggleBtn) return;
    toggleBtn.textContent = paused ? '[ Resume ]' : '[ Pause ]';
    toggleBtn.setAttribute('aria-pressed', paused ? 'true' : 'false');
}

function updateWarpUi() {
    if (!warpBtn) return;
    warpBtn.textContent = warpActive ? '[ Warp: On ]' : '[ Warp ]';
    warpBtn.setAttribute('aria-pressed', warpActive ? 'true' : 'false');
}

function triggerShockwave() {
    shockEnergy = 1.0;
    waveRadius = 1.25;
    if (pendingBlast) pendingBlast();
    announce('Shockwave triggered');
}

function setWarp(next) {
    warpActive = next;
    updateWarpUi();
    announce(warpActive ? 'Warp mode enabled' : 'Warp mode disabled');
}

function setPaused(next) {
    paused = next;
    updateToggleUi();
    announce(paused ? 'Animation paused' : 'Animation running');
}

updateToggleUi();
updateWarpUi();

if (pulseBtn) pulseBtn.addEventListener('click', triggerShockwave);
if (warpBtn) warpBtn.addEventListener('click', () => setWarp(!warpActive));
if (toggleBtn) toggleBtn.addEventListener('click', () => setPaused(!paused));

window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest('a, button')) return;
    if (e.code === 'Space') {
        e.preventDefault();
        setPaused(!paused);
    } else if (e.key === 'p' || e.key === 'P') {
        triggerShockwave();
    } else if (e.key === 'w' || e.key === 'W') {
        setWarp(!warpActive);
    }
});

// Pointer parallax + 360-degree drag-to-orbit with inertia
const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
const orbit = {
    dragging: false,
    startedOnCanvas: false,
    moved: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    yaw: 0.22,
    pitch: 0.14,
    velYaw: 0,
    velPitch: 0,
};

window.addEventListener('pointerdown', (e) => {
    if (e.target.closest('a, button')) return;
    orbit.dragging = true;
    orbit.startedOnCanvas = true;
    orbit.moved = false;
    orbit.startX = e.clientX;
    orbit.startY = e.clientY;
    orbit.lastX = e.clientX;
    orbit.lastY = e.clientY;
    orbit.velYaw = 0;
    orbit.velPitch = 0;
});

window.addEventListener('pointermove', (e) => {
    pointer.tx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
    pointer.ty = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;

    if (!orbit.dragging) return;
    const totalDx = e.clientX - orbit.startX;
    const totalDy = e.clientY - orbit.startY;
    if (!orbit.moved && Math.hypot(totalDx, totalDy) >= 8) {
        orbit.moved = true;
        document.body.classList.add('is-dragging');
    }
    if (orbit.moved) {
        const dx = e.clientX - orbit.lastX;
        const dy = e.clientY - orbit.lastY;
        orbit.yaw -= dx * 0.0055;
        orbit.pitch = Math.max(-1.12, Math.min(1.12, orbit.pitch - dy * 0.0045));
        orbit.velYaw = -dx * 0.0045;
        orbit.velPitch = -dy * 0.0038;
    }
    orbit.lastX = e.clientX;
    orbit.lastY = e.clientY;
}, { passive: true });

function endPointerDrag() {
    if (!orbit.dragging) return;
    const wasClick = orbit.startedOnCanvas && !orbit.moved;
    orbit.dragging = false;
    orbit.startedOnCanvas = false;
    orbit.moved = false;
    document.body.classList.remove('is-dragging');
    if (wasClick) triggerShockwave();
}

window.addEventListener('pointerup', endPointerDrag);
window.addEventListener('pointercancel', endPointerDrag);

// Full 3D Simplex Noise (Ashima / Stefan Gustavson, MIT) with strict float literals
const SIMPLEX_NOISE_GLSL = `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
    vec3 i  = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);
    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);
    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;
    i = mod289(i);
    vec4 p = permute(permute(permute(
        i.z + vec4(0.0, i1.z, i2.z, 1.0))
        + i.y + vec4(0.0, i1.y, i2.y, 1.0))
        + i.x + vec4(0.0, i1.x, i2.x, 1.0));
    float n_ = 0.142857142857;
    vec3 ns = n_ * D.wyz - D.xzx;
    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);
    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);
    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);
    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));
    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);
    vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x;
    p1 *= norm.y;
    p2 *= norm.z;
    p3 *= norm.w;
    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
`;

async function startThree() {
    const THREE = await import('three');
    const isMobile = window.innerWidth < 640 || (navigator.hardwareConcurrency || 4) <= 2;

    const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x0a0a0a, 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0a0a0a, 0.068);

    const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 90);
    let baseCamDist = window.innerWidth < 640 ? 8.2 : 6.5;

    // Optional UnrealBloom post-processing (gracefully degrades to direct render)
    let composer = null;
    let bloomPass = null;
    try {
        const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
            import('three/addons/postprocessing/EffectComposer.js'),
            import('three/addons/postprocessing/RenderPass.js'),
            import('three/addons/postprocessing/UnrealBloomPass.js'),
            import('three/addons/postprocessing/OutputPass.js'),
        ]);
        const initPr = Math.min(window.devicePixelRatio || 1, 2);
        const renderTarget = new THREE.WebGLRenderTarget(
            Math.max(1, Math.floor(window.innerWidth * initPr)),
            Math.max(1, Math.floor(window.innerHeight * initPr)),
            {
                type: THREE.HalfFloatType,
                samples: isMobile ? 0 : 4,
            },
        );
        composer = new EffectComposer(renderer, renderTarget);
        composer.setPixelRatio(initPr);
        composer.setSize(window.innerWidth, window.innerHeight);
        composer.addPass(new RenderPass(scene, camera));
        bloomPass = new UnrealBloomPass(
            new THREE.Vector2(window.innerWidth, window.innerHeight),
            0.82,
            0.55,
            0.22,
        );
        composer.addPass(bloomPass);
        composer.addPass(new OutputPass());
    } catch {
        composer = null;
        bloomPass = null;
    }

    // Scene lighting for metallic armor plates and core spill
    const ambientLight = new THREE.AmbientLight(0x1f221d, 1.8);
    scene.add(ambientLight);

    const coreLight = new THREE.PointLight(0xccff00, 14, 14, 1.6);
    coreLight.position.set(0, 0, 0);
    scene.add(coreLight);

    const rimWhite = new THREE.DirectionalLight(0xf0f0f0, 2.2);
    rimWhite.position.set(6, 5, 4);
    scene.add(rimWhite);

    const rimLime = new THREE.DirectionalLight(0xccff00, 1.4);
    rimLime.position.set(-5, -4, -3);
    scene.add(rimLime);

    const vaultGroup = new THREE.Group();
    scene.add(vaultGroup);

    // -------------------------------------------------------------------------
    // LAYER 1: Liquid-Obsidian Singularity Core (custom 3D simplex noise GLSL)
    // -------------------------------------------------------------------------
    const coreGeo = new THREE.IcosahedronGeometry(1.22, isMobile ? 20 : 28);
    const coreMat = new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 },
            uShock: { value: 0 },
            uWarp: { value: 0 },
        },
        vertexShader: `
            uniform float uTime;
            uniform float uShock;
            uniform float uWarp;
            varying vec3 vNormalView;
            varying vec3 vViewPos;
            varying vec3 vLocalPos;
            varying float vDisp;
            ${SIMPLEX_NOISE_GLSL}

            float evalField(vec3 p) {
                float speed = 0.42 + uWarp * 0.72 + uShock * 0.9;
                float n1 = snoise(p * 1.45 + vec3(uTime * speed, uTime * speed * 0.65, -uTime * speed * 0.5));
                float n2 = snoise(p * 3.1 - vec3(uTime * speed * 1.3, 0.0, uTime * speed * 0.9)) * 0.35;
                return n1 + n2;
            }

            void main() {
                vec3 n = normalize(position);
                float amp = 0.14 + uShock * 0.22 + uWarp * 0.09;
                float f0 = evalField(n);
                vec3 displaced = position + n * (f0 * amp);

                // Finite-difference perturbed normal for liquid metallic sheen
                vec3 ref = abs(n.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
                vec3 t1 = normalize(cross(n, ref));
                vec3 t2 = normalize(cross(n, t1));
                float eps = 0.05;
                vec3 p1 = normalize(n + t1 * eps);
                vec3 p2 = normalize(n + t2 * eps);
                vec3 d1 = (p1 * 1.22 + p1 * (evalField(p1) * amp)) - displaced;
                vec3 d2 = (p2 * 1.22 + p2 * (evalField(p2) * amp)) - displaced;
                vec3 perturbedN = normalize(cross(d1, d2));
                if (dot(perturbedN, n) < 0.0) perturbedN = -perturbedN;

                vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
                vNormalView = normalize(normalMatrix * perturbedN);
                vViewPos = -mvPos.xyz;
                vLocalPos = displaced;
                vDisp = f0;
                gl_Position = projectionMatrix * mvPos;
            }
        `,
        fragmentShader: `
            uniform float uTime;
            uniform float uShock;
            uniform float uWarp;
            varying vec3 vNormalView;
            varying vec3 vViewPos;
            varying vec3 vLocalPos;
            varying float vDisp;

            void main() {
                vec3 n = normalize(vNormalView);
                vec3 v = normalize(vViewPos);
                float ndv = max(dot(n, v), 0.0);
                float fresnel = pow(1.0 - ndv, 2.7);

                // Subtle metallic obsidian specular lobe
                vec3 lightDir = normalize(vec3(0.55, 0.72, 0.42));
                vec3 halfVec = normalize(lightDir + v);
                float spec = pow(max(dot(n, halfVec), 0.0), 36.0);

                // Animated topographic contour rings
                float contourCoord = vDisp * 6.5 + vLocalPos.y * 2.4 - uTime * 0.85;
                float contour = smoothstep(0.90, 0.99, sin(contourCoord * 3.14159));

                // Glowing plasma fissures deep inside valleys
                float fissure = smoothstep(0.18, -0.58, vDisp);
                float fissureBoost = 0.25 + uShock * 1.9 + uWarp * 0.65;

                vec3 obsidian = vec3(0.032, 0.036, 0.03);
                vec3 lime = vec3(0.8, 1.0, 0.0);
                vec3 hotWhite = vec3(1.15, 1.25, 0.92);

                vec3 col = obsidian;
                col += vec3(0.75, 0.8, 0.72) * spec * 0.42;
                col += lime * fresnel * (1.55 + uShock * 1.4 + uWarp * 0.65);
                col += lime * contour * (0.28 + uShock * 0.85);
                col += mix(lime, hotWhite, clamp(uShock * 0.85 + fissure * 0.5, 0.0, 1.0)) * fissure * fissureBoost;

                gl_FragColor = vec4(col, 1.0);
            }
        `,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    vaultGroup.add(coreMesh);

    // -------------------------------------------------------------------------
    // LAYER 2: 162 Fractured Geodesic Armor Shards (InstancedMesh x 2)
    // -------------------------------------------------------------------------
    const anchorSource = new THREE.IcosahedronGeometry(2.28, 2);
    const anchorPos = anchorSource.attributes.position;
    const uniqueAnchors = new Map();
    for (let i = 0; i < anchorPos.count; i += 1) {
        const x = anchorPos.getX(i);
        const y = anchorPos.getY(i);
        const z = anchorPos.getZ(i);
        const key = `${x.toFixed(3)}_${y.toFixed(3)}_${z.toFixed(3)}`;
        if (!uniqueAnchors.has(key)) {
            uniqueAnchors.set(key, new THREE.Vector3(x, y, z));
        }
    }
    anchorSource.dispose();

    const shardAnchors = Array.from(uniqueAnchors.values());
    const shardCount = shardAnchors.length;

    const plateGeo = new THREE.CylinderGeometry(0.22, 0.26, 0.07, 6);
    plateGeo.rotateX(Math.PI / 2);
    const plateMat = new THREE.MeshStandardMaterial({
        color: 0x101311,
        metalness: 0.88,
        roughness: 0.28,
        emissive: 0x0a1400,
        emissiveIntensity: 0.45,
    });
    const plateInst = new THREE.InstancedMesh(plateGeo, plateMat, shardCount);

    const rimGeo = new THREE.RingGeometry(0.228, 0.264, 6);
    rimGeo.rotateZ(Math.PI / 6);
    rimGeo.translate(0, 0, 0.039);
    const rimMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xccff00).multiplyScalar(1.32),
        toneMapped: false,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88,
    });
    const rimInst = new THREE.InstancedMesh(rimGeo, rimMat, shardCount);

    vaultGroup.add(plateInst);
    vaultGroup.add(rimInst);

    const upVec = new THREE.Vector3(0, 1, 0);
    const altUp = new THREE.Vector3(1, 0, 0);
    const dummy = new THREE.Object3D();
    const qBase = new THREE.Quaternion();
    const qTumble = new THREE.Quaternion();
    const mLook = new THREE.Matrix4();
    const tmpPos = new THREE.Vector3();

    const shards = shardAnchors.map((basePos, idx) => {
        const dir = basePos.clone().normalize();
        const refUp = Math.abs(dir.y) > 0.94 ? altUp : upVec;
        mLook.lookAt(basePos, new THREE.Vector3(0, 0, 0), refUp);
        qBase.setFromRotationMatrix(mLook);

        const spinAxis = new THREE.Vector3(
            Math.sin(idx * 12.9898),
            Math.cos(idx * 78.233),
            Math.sin(idx * 37.719),
        ).normalize();

        return {
            basePos,
            dir,
            baseQuat: qBase.clone(),
            spinAxis,
            phase: idx * 0.41,
            offset: 0,
            vel: 0,
            tumble: 0,
            tumbleVel: 0,
        };
    });

    pendingBlast = () => {
        for (let i = 0; i < shards.length; i += 1) {
            const s = shards[i];
            const jitter = 0.72 + ((Math.sin(i * 91.7) + 1) * 0.5) * 0.56;
            s.vel += (5.4 + Math.random() * 4.1) * jitter;
            s.tumbleVel += (Math.random() > 0.5 ? 1 : -1) * (2.6 + Math.random() * 3.8);
        }
    };

    // -------------------------------------------------------------------------
    // LAYER 3: 5 Grand Orbital Energy Ribbons (custom flow-shader TubeGeometry)
    // -------------------------------------------------------------------------
    const ribbonUniforms = {
        uTime: { value: 0 },
        uShock: { value: 0 },
        uWarp: { value: 0 },
    };

    const ribbonConfigs = [
        { rx: 3.35, rz: 3.05, tiltX: 1.18, tiltY: 0.22, tiltZ: 0.14, tube: 0.018, speed: 0.22, phase: 0.0, wave: 0.24 },
        { rx: 3.92, rz: 3.55, tiltX: 0.62, tiltY: -0.84, tiltZ: -0.25, tube: 0.015, speed: -0.17, phase: 0.31, wave: 0.32 },
        { rx: 4.48, rz: 4.05, tiltX: 1.42, tiltY: 0.96, tiltZ: 0.38, tube: 0.013, speed: 0.14, phase: 0.58, wave: 0.28 },
        { rx: 4.95, rz: 4.65, tiltX: 0.34, tiltY: 1.28, tiltZ: -0.44, tube: 0.011, speed: -0.12, phase: 0.76, wave: 0.38 },
        { rx: 5.45, rz: 5.10, tiltX: 1.02, tiltY: -1.16, tiltZ: 0.52, tube: 0.010, speed: 0.09, phase: 0.19, wave: 0.42 },
    ];

    const ribbons = [];
    for (let idx = 0; idx < ribbonConfigs.length; idx += 1) {
        const cfg = ribbonConfigs[idx];
        const pts = [];
        const segs = 36;
        for (let i = 0; i < segs; i += 1) {
            const a = (i / segs) * Math.PI * 2;
            const yWave = Math.sin(a * 3 + idx * 1.3) * cfg.wave;
            pts.push(new THREE.Vector3(Math.cos(a) * cfg.rx, yWave, Math.sin(a) * cfg.rz));
        }
        const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
        const tubeGeo = new THREE.TubeGeometry(curve, isMobile ? 96 : 140, cfg.tube, 6, true);
        const tubeMat = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            uniforms: {
                uTime: ribbonUniforms.uTime,
                uShock: ribbonUniforms.uShock,
                uWarp: ribbonUniforms.uWarp,
                uSpeed: { value: cfg.speed },
                uPhase: { value: cfg.phase },
            },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform float uTime;
                uniform float uShock;
                uniform float uWarp;
                uniform float uSpeed;
                uniform float uPhase;
                varying vec2 vUv;
                void main() {
                    float travel = uTime * uSpeed * (1.0 + uWarp * 2.4 + uShock * 1.4) + uPhase;
                    float h1 = fract(vUv.x - travel);
                    float h2 = fract(vUv.x - travel + 0.5);
                    float tail1 = pow(max(1.0 - h1 * 4.2, 0.0), 2.8);
                    float tail2 = pow(max(1.0 - h2 * 5.2, 0.0), 3.2);
                    float comet = max(tail1, tail2 * 0.72);
                    float headCore = smoothstep(0.025, 0.0, h1) + smoothstep(0.02, 0.0, h2) * 0.7;

                    vec3 silverTrack = vec3(0.42, 0.44, 0.40) * (0.20 + uShock * 0.14);
                    vec3 limeComet = vec3(0.8, 1.0, 0.0) * (1.85 + uShock * 1.2 + uWarp * 0.7) * comet;
                    vec3 whiteSpark = vec3(1.4, 1.5, 1.15) * headCore;
                    vec3 col = silverTrack + limeComet + whiteSpark;
                    float alpha = clamp(0.18 + comet * 0.82 + headCore, 0.0, 1.0);
                    gl_FragColor = vec4(col, alpha);
                }
            `,
        });

        const mesh = new THREE.Mesh(tubeGeo, tubeMat);
        mesh.rotation.set(cfg.tiltX, cfg.tiltY, cfg.tiltZ);
        vaultGroup.add(mesh);
        ribbons.push({ mesh, speed: cfg.speed * 0.18 });
    }

    // -------------------------------------------------------------------------
    // LAYER 4: 8 Procedural Electric Discharge Arcs
    // -------------------------------------------------------------------------
    const arcCount = 8;
    const arcVertices = 19;
    const arcs = [];
    const arcMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(0xd8ff33).multiplyScalar(1.45),
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
    });

    for (let i = 0; i < arcCount; i += 1) {
        const positions = new Float32Array(arcVertices * 3);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const line = new THREE.Line(geo, arcMat);
        vaultGroup.add(line);

        const theta = (i / arcCount) * Math.PI * 2;
        const phi = 0.55 + ((i * 1.73) % 1.9);
        arcs.push({
            line,
            geo,
            positions,
            theta,
            phi,
            outerR: 3.15 + (i % 3) * 0.42,
        });
    }

    const arcStart = new THREE.Vector3();
    const arcEnd = new THREE.Vector3();
    const arcAxis = new THREE.Vector3();
    const arcSide = new THREE.Vector3();
    const arcOrtho = new THREE.Vector3();
    const arcPt = new THREE.Vector3();

    function updateArcs(jitterScale) {
        for (const arc of arcs) {
            const sPhi = Math.sin(arc.phi);
            arcAxis.set(
                sPhi * Math.cos(arc.theta),
                Math.cos(arc.phi),
                sPhi * Math.sin(arc.theta),
            ).normalize();

            arcStart.copy(arcAxis).multiplyScalar(1.26);
            arcEnd.copy(arcAxis).multiplyScalar(arc.outerR);

            const ref = Math.abs(arcAxis.y) < 0.9 ? upVec : altUp;
            arcSide.crossVectors(arcAxis, ref).normalize();
            arcOrtho.crossVectors(arcAxis, arcSide).normalize();

            const arr = arc.positions;
            for (let i = 0; i < arcVertices; i += 1) {
                const t = i / (arcVertices - 1);
                arcPt.lerpVectors(arcStart, arcEnd, t);
                if (i > 0 && i < arcVertices - 1) {
                    const env = Math.sin(t * Math.PI);
                    const j1 = (Math.random() - 0.5) * jitterScale * env;
                    const j2 = (Math.random() - 0.5) * jitterScale * env;
                    arcPt.addScaledVector(arcSide, j1);
                    arcPt.addScaledVector(arcOrtho, j2);
                }
                arr[i * 3] = arcPt.x;
                arr[i * 3 + 1] = arcPt.y;
                arr[i * 3 + 2] = arcPt.z;
            }
            arc.geo.attributes.position.needsUpdate = true;
            arc.theta += (Math.random() - 0.5) * 0.14;
            arc.phi = Math.max(0.35, Math.min(Math.PI - 0.35, arc.phi + (Math.random() - 0.5) * 0.12));
        }
    }
    updateArcs(0.45);

    // -------------------------------------------------------------------------
    // LAYER 5: GPU Vortex Nebula + Warp Starfield (7,500 desktop / 2,800 mobile)
    // -------------------------------------------------------------------------
    const pCount = isMobile ? 2800 : 7500;
    const pBase = new Float32Array(pCount * 3);
    const pOrbit = new Float32Array(pCount * 4);
    const pSize = new Float32Array(pCount);
    const pPhase = new Float32Array(pCount);
    const pKind = new Float32Array(pCount);

    for (let i = 0; i < pCount; i += 1) {
        const isStar = i >= Math.floor(pCount * 0.65);
        pKind[i] = isStar ? 1.0 : 0.0;
        pPhase[i] = Math.random() * Math.PI * 2;

        if (!isStar) {
            // Accretion vortex swirling around the vault
            const r = 2.55 + Math.pow(Math.random(), 0.72) * 5.6;
            const angle = Math.random() * Math.PI * 2;
            const yOff = (Math.random() - 0.5) * (1.2 + (r - 2.4) * 0.42);
            const speed = (0.14 + Math.random() * 0.24) * (4.2 / Math.max(r, 2.2));
            pOrbit[i * 4] = r;
            pOrbit[i * 4 + 1] = angle;
            pOrbit[i * 4 + 2] = yOff;
            pOrbit[i * 4 + 3] = speed;
            pBase[i * 3] = Math.cos(angle) * r;
            pBase[i * 3 + 1] = yOff;
            pBase[i * 3 + 2] = Math.sin(angle) * r;
            pSize[i] = 1.4 + Math.random() * 2.8;
        } else {
            // Deep cylindrical warp tunnel starfield
            const r = 1.8 + Math.pow(Math.random(), 0.65) * 14.5;
            const angle = Math.random() * Math.PI * 2;
            const z = (Math.random() - 0.5) * 34.0;
            pOrbit[i * 4] = r;
            pOrbit[i * 4 + 1] = angle;
            pOrbit[i * 4 + 2] = z;
            pOrbit[i * 4 + 3] = 0.6 + Math.random() * 1.4;
            pBase[i * 3] = Math.cos(angle) * r;
            pBase[i * 3 + 1] = Math.sin(angle) * r;
            pBase[i * 3 + 2] = z;
            pSize[i] = 1.0 + Math.random() * 2.6;
        }
    }

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pBase, 3));
    pGeo.setAttribute('aOrbit', new THREE.BufferAttribute(pOrbit, 4));
    pGeo.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1));
    pGeo.setAttribute('aPhase', new THREE.BufferAttribute(pPhase, 1));
    pGeo.setAttribute('aKind', new THREE.BufferAttribute(pKind, 1));

    const pointerWorld = new THREE.Vector3(0, 0, 0);
    const pMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
            uTime: { value: 0 },
            uShock: { value: 0 },
            uWarp: { value: 0 },
            uWaveRadius: { value: -1 },
            uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
            uPointer3D: { value: pointerWorld },
        },
        vertexShader: `
            attribute vec4 aOrbit;
            attribute float aSize;
            attribute float aPhase;
            attribute float aKind;
            uniform float uTime;
            uniform float uShock;
            uniform float uWarp;
            uniform float uWaveRadius;
            uniform float uPixelRatio;
            uniform vec3 uPointer3D;
            varying float vAlpha;
            varying float vHot;

            void main() {
                vec3 p;
                if (aKind < 0.5) {
                    // Swirling accretion vortex
                    float r = aOrbit.x + sin(uTime * 0.55 + aPhase) * 0.16;
                    float ang = aOrbit.y + uTime * aOrbit.w * (1.0 + uWarp * 1.65);
                    float y = aOrbit.z + sin(uTime * 0.8 + aPhase * 1.7 + r * 0.7) * 0.22;
                    p = vec3(cos(ang) * r, y, sin(ang) * r);
                } else {
                    // Deep warp tunnel starfield
                    float r = aOrbit.x;
                    float ang = aOrbit.y + uTime * 0.025;
                    float flow = uTime * aOrbit.w * (0.35 + uWarp * 9.5);
                    float z = mod(aOrbit.z + flow + 17.0, 34.0) - 17.0;
                    p = vec3(cos(ang) * r, sin(ang) * r, z);
                }

                // Cursor repulsion + highlight
                vec3 toP = p - uPointer3D;
                float dPtr = length(toP);
                float ptrInfluence = smoothstep(2.4, 0.0, dPtr);
                if (dPtr > 0.001) {
                    p += (toP / dPtr) * ptrInfluence * 0.55;
                }

                // Synchronized shockwave ring illumination
                float distOrigin = length(p);
                float waveHit = 0.0;
                if (uWaveRadius > 0.0) {
                    waveHit = exp(-pow((distOrigin - uWaveRadius) * 1.35, 2.0)) * uShock;
                    if (distOrigin > 0.001) {
                        p += (p / distOrigin) * waveHit * 0.35;
                    }
                }

                vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
                float depth = max(-mvPos.z, 1.2);
                float sizeBoost = 1.0 + waveHit * 1.25 + ptrInfluence * 0.6 + (aKind * uWarp * 0.85);
                gl_PointSize = aSize * uPixelRatio * sizeBoost * (19.0 / depth);
                gl_Position = projectionMatrix * mvPos;

                float twinkle = 0.55 + 0.45 * sin(uTime * 1.8 + aPhase);
                vAlpha = clamp((aKind < 0.5 ? 0.36 : 0.28) * twinkle + waveHit * 0.72 + ptrInfluence * 0.45 + uWarp * 0.16, 0.0, 1.0);
                vHot = clamp(waveHit * 1.25 + ptrInfluence * 0.85 + (aKind < 0.5 ? 0.28 : 0.08) + uWarp * 0.22, 0.0, 1.0);
            }
        `,
        fragmentShader: `
            varying float vAlpha;
            varying float vHot;
            void main() {
                float d = length(gl_PointCoord - vec2(0.5));
                if (d > 0.5) discard;
                float soft = smoothstep(0.5, 0.04, d);
                vec3 silver = vec3(0.88, 0.90, 0.86);
                vec3 lime = vec3(0.8, 1.0, 0.0) * 1.55;
                vec3 col = mix(silver, lime, vHot * smoothstep(0.45, 0.0, d));
                gl_FragColor = vec4(col, soft * vAlpha);
            }
        `,
    });
    const particles = new THREE.Points(pGeo, pMat);
    scene.add(particles);

    // -------------------------------------------------------------------------
    // LAYER 6: Precision Astrolabe Tick Ring + Expanding Volumetric Shockwave Halo
    // -------------------------------------------------------------------------
    const tickCount = 120;
    const tickPositions = new Float32Array(tickCount * 2 * 3);
    const tickR = 4.35;
    for (let i = 0; i < tickCount; i += 1) {
        const a = (i / tickCount) * Math.PI * 2;
        const isMajor = i % 10 === 0;
        const inner = tickR - (isMajor ? 0.28 : 0.11);
        const outer = tickR + (isMajor ? 0.14 : 0.04);
        const idx = i * 6;
        tickPositions[idx] = Math.cos(a) * inner;
        tickPositions[idx + 1] = 0;
        tickPositions[idx + 2] = Math.sin(a) * inner;
        tickPositions[idx + 3] = Math.cos(a) * outer;
        tickPositions[idx + 4] = 0;
        tickPositions[idx + 5] = Math.sin(a) * outer;
    }
    const tickGeo = new THREE.BufferGeometry();
    tickGeo.setAttribute('position', new THREE.BufferAttribute(tickPositions, 3));
    const tickMat = new THREE.LineBasicMaterial({
        color: 0xf0f0f0,
        transparent: true,
        opacity: 0.24,
    });
    const astrolabeRing = new THREE.LineSegments(tickGeo, tickMat);
    astrolabeRing.rotation.x = 0.28;
    vaultGroup.add(astrolabeRing);

    const haloGeo = new THREE.RingGeometry(0.86, 1.0, 96);
    const haloMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
            uAlpha: { value: 0 },
        },
        vertexShader: `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: `
            uniform float uAlpha;
            varying vec2 vUv;
            void main() {
                float r = length(vUv - vec2(0.5)) * 2.0;
                float edge = smoothstep(0.84, 0.96, r) * smoothstep(1.0, 0.96, r);
                vec3 col = mix(vec3(0.8, 1.0, 0.0), vec3(1.3, 1.4, 1.0), edge) * 1.9;
                gl_FragColor = vec4(col, edge * uAlpha);
            }
        `,
    });
    const haloEq = new THREE.Mesh(haloGeo, haloMat);
    haloEq.rotation.x = Math.PI / 2;
    scene.add(haloEq);

    const haloCam = new THREE.Mesh(haloGeo, haloMat);
    scene.add(haloCam);

    // -------------------------------------------------------------------------
    // Resize & Raycasting for cursor-ray shard lift
    // -------------------------------------------------------------------------
    const raycaster = new THREE.Raycaster();
    const ptrNdc = new THREE.Vector2();
    const dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    const hitSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2.35);
    const sphereHit = new THREE.Vector3();

    function resize() {
        const w = window.innerWidth;
        const h = window.innerHeight;
        const pr = Math.min(window.devicePixelRatio || 1, 2);
        camera.aspect = w / h;
        baseCamDist = w < 640 ? 8.2 : 6.5;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(pr);
        renderer.setSize(w, h);
        if (composer) {
            composer.setPixelRatio(pr);
            composer.setSize(w, h);
        }
        if (bloomPass) {
            bloomPass.resolution.set(w, h);
        }
        pMat.uniforms.uPixelRatio.value = pr;
    }
    window.addEventListener('resize', resize);
    resize();

    let simTime = 0;
    let arcTimer = 0;
    let lastNow = performance.now();
    const localPtr = new THREE.Vector3();
    const invVaultMat = new THREE.Matrix4();

    function renderFrame(dt) {
        const isHidden = document.visibilityState === 'hidden';
        const activeDt = isHidden ? 0 : dt;

        // Smooth Warp blend always responds even while paused
        const warpTarget = warpActive ? 1.0 : 0.0;
        warpBlend += (warpTarget - warpBlend) * Math.min(1, activeDt * 3.8);

        // Shockwave decays even if paused so clicking [Shockwave] always shows feedback
        const decayDt = paused ? activeDt * (shockEnergy > 0.005 ? 1 : 0) : activeDt;
        if (!paused) {
            simTime += activeDt * (1.0 + warpBlend * 0.45);
        }
        if (shockEnergy > 0.001) {
            shockEnergy = Math.max(0, shockEnergy - decayDt * 0.62);
        }
        if (waveRadius > 0) {
            waveRadius += decayDt * (7.2 + warpBlend * 2.5);
            if (waveRadius > 12.0) waveRadius = -1;
        }

        // Camera orbit inertia + gentle parallax when idle
        pointer.x += (pointer.tx - pointer.x) * Math.min(1, activeDt * 4.0);
        pointer.y += (pointer.ty - pointer.y) * Math.min(1, activeDt * 4.0);

        if (!orbit.dragging) {
            orbit.velYaw *= Math.pow(0.06, activeDt);
            orbit.velPitch *= Math.pow(0.06, activeDt);
            orbit.yaw += orbit.velYaw;
            orbit.pitch = Math.max(-1.12, Math.min(1.12, orbit.pitch + orbit.velPitch));
            if (!paused) {
                orbit.yaw += activeDt * (0.045 + warpBlend * 0.06);
            }
        } else {
            orbit.velYaw *= 0.6;
            orbit.velPitch *= 0.6;
        }

        const viewYaw = orbit.yaw + pointer.x * 0.22;
        const viewPitch = orbit.pitch - pointer.y * 0.16;
        const camDist = baseCamDist + warpBlend * 0.45;
        camera.position.set(
            Math.sin(viewYaw) * Math.cos(viewPitch) * camDist,
            Math.sin(viewPitch) * camDist,
            Math.cos(viewYaw) * Math.cos(viewPitch) * camDist,
        );
        camera.lookAt(0, 0, 0);

        const targetFov = 46 + warpBlend * 16 + shockEnergy * 4.5;
        if (Math.abs(camera.fov - targetFov) > 0.05) {
            camera.fov += (targetFov - camera.fov) * Math.min(1, activeDt * 5.0);
            camera.updateProjectionMatrix();
        }

        // Project cursor into 3D world space for particle repulsion & front-face shard parting
        ptrNdc.set(pointer.x, -pointer.y);
        dragPlane.normal.copy(camera.position).normalize();
        dragPlane.constant = 0;
        raycaster.setFromCamera(ptrNdc, camera);
        raycaster.ray.intersectPlane(dragPlane, pointerWorld);
        const hitOnShell = raycaster.ray.intersectSphere(hitSphere, sphereHit);

        // Rotate core, ribbons, astrolabe
        coreMesh.rotation.y = simTime * 0.22;
        coreMesh.rotation.x = Math.sin(simTime * 0.16) * 0.24;
        astrolabeRing.rotation.y = -simTime * (0.08 + warpBlend * 0.12);

        for (const r of ribbons) {
            r.mesh.rotation.y += (paused ? 0 : activeDt) * r.speed * (1.0 + warpBlend * 2.2);
            r.mesh.rotation.z += (paused ? 0 : activeDt) * r.speed * 0.35;
        }

        // Update instanced geodesic armor shards with spring physics + front-face cursor lift
        invVaultMat.copy(vaultGroup.matrixWorld).invert();
        if (hitOnShell) {
            localPtr.copy(sphereHit).applyMatrix4(invVaultMat).normalize();
        }

        const physDt = Math.min(paused && shockEnergy <= 0.005 ? 0 : activeDt, 0.033);
        for (let i = 0; i < shards.length; i += 1) {
            const s = shards[i];
            if (physDt > 0) {
                const springK = 15.5;
                const damping = 5.4;
                const acc = -springK * s.offset - damping * s.vel;
                s.vel += acc * physDt;
                s.offset += s.vel * physDt;

                const tAcc = -12.0 * s.tumble - 4.8 * s.tumbleVel;
                s.tumbleVel += tAcc * physDt;
                s.tumble += s.tumbleVel * physDt;
            }

            const breath = Math.sin(simTime * 1.45 + s.phase) * 0.065;
            const warpOpen = warpBlend * 0.42;
            const cursorDot = hitOnShell ? s.dir.dot(localPtr) : -1;
            const cursorLift = hitOnShell ? Math.max(0, (cursorDot - 0.52) * 0.95) : 0;

            const totalDisp = Math.max(-0.18, s.offset + breath + warpOpen + cursorLift);
            tmpPos.copy(s.basePos).addScaledVector(s.dir, totalDisp);

            const scaleMod = 1.0 + Math.min(cursorLift * 0.14, 0.15) - Math.min(Math.max(s.offset, 0) * 0.08, 0.18);
            dummy.position.copy(tmpPos);
            qTumble.setFromAxisAngle(s.spinAxis, s.tumble + cursorLift * 0.25);
            dummy.quaternion.copy(s.baseQuat).multiply(qTumble);
            dummy.scale.setScalar(scaleMod);
            dummy.updateMatrix();
            plateInst.setMatrixAt(i, dummy.matrix);
            rimInst.setMatrixAt(i, dummy.matrix);
        }
        plateInst.instanceMatrix.needsUpdate = true;
        rimInst.instanceMatrix.needsUpdate = true;

        // Throttled lightning arc jitter (~45ms)
        arcTimer += activeDt;
        if ((!paused || shockEnergy > 0.02) && arcTimer >= 0.045) {
            arcTimer = 0;
            updateArcs(0.38 + shockEnergy * 0.65 + warpBlend * 0.35);
        }
        arcMat.opacity = Math.min(1.0, 0.24 + shockEnergy * 0.72 + warpBlend * 0.38);

        // Expanding dual shockwave halos
        if (waveRadius > 0) {
            const norm = (waveRadius - 1.25) / 10.75;
            const hScale = waveRadius;
            haloEq.visible = true;
            haloCam.visible = true;
            haloEq.scale.setScalar(hScale);
            haloCam.scale.setScalar(hScale * 0.88);
            haloCam.quaternion.copy(camera.quaternion);
            haloMat.uniforms.uAlpha.value = Math.max(0, (1.0 - norm) * shockEnergy * 0.92);
        } else {
            haloEq.visible = false;
            haloCam.visible = false;
            haloMat.uniforms.uAlpha.value = 0;
        }

        // Dynamic lights, bloom surge & shader uniforms
        coreLight.intensity = 14 + shockEnergy * 34 + warpBlend * 10;
        rimMat.opacity = Math.min(1.0, 0.78 + shockEnergy * 0.22 + warpBlend * 0.14);
        tickMat.opacity = 0.22 + shockEnergy * 0.25 + warpBlend * 0.12;

        coreMat.uniforms.uTime.value = simTime;
        coreMat.uniforms.uShock.value = shockEnergy;
        coreMat.uniforms.uWarp.value = warpBlend;

        ribbonUniforms.uTime.value = simTime;
        ribbonUniforms.uShock.value = shockEnergy;
        ribbonUniforms.uWarp.value = warpBlend;

        pMat.uniforms.uTime.value = simTime;
        pMat.uniforms.uShock.value = shockEnergy;
        pMat.uniforms.uWarp.value = warpBlend;
        pMat.uniforms.uWaveRadius.value = waveRadius;

        if (bloomPass) {
            const baseBloom = 0.82 + warpBlend * 0.36;
            bloomPass.strength = Math.min(1.55, baseBloom + shockEnergy * 0.65);
        }

        if (composer) {
            composer.render();
        } else {
            renderer.render(scene, camera);
        }
    }

    // Trigger subtle entrance bloom on initial load when motion is allowed
    if (!reduceMotion) {
        shockEnergy = 0.45;
        waveRadius = 1.25;
    }

    // Draw initial dramatic frame immediately (even when prefers-reduced-motion pauses)
    renderFrame(0.016);

    function loop(now) {
        const dt = Math.min((now - lastNow) / 1000, 0.05);
        lastNow = now;
        renderFrame(dt);
        requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
}

function startFallback2d() {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let w = 0;
    let h = 0;
    let t = 0;
    const pts = Array.from({ length: 160 }, () => ({
        a: Math.random() * Math.PI * 2,
        r: 0.18 + Math.random() * 0.38,
        s: 0.002 + Math.random() * 0.005,
        sz: 1 + Math.random() * 2.2,
    }));

    function resize() {
        w = canvas.width = window.innerWidth;
        h = canvas.height = window.innerHeight;
    }
    window.addEventListener('resize', resize);
    resize();

    function draw() {
        if (!paused) {
            t += warpActive ? 0.028 : 0.012;
        }
        if (shockEnergy > 0.001) {
            shockEnergy = Math.max(0, shockEnergy - 0.02);
        }
        ctx.fillStyle = '#0a0a0a';
        ctx.fillRect(0, 0, w, h);

        const cx = w / 2;
        const cy = h / 2;
        const baseR = Math.min(w, h) * 0.28;

        for (let i = 0; i < 4; i += 1) {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(t * (0.22 + i * 0.09) * (i % 2 ? -1 : 1));
            ctx.scale(1, 0.38 + i * 0.14);
            ctx.beginPath();
            ctx.arc(0, 0, baseR * (1 + i * 0.15 + shockEnergy * 0.12), 0, Math.PI * 2);
            ctx.strokeStyle = i % 2 ? 'rgba(240,240,240,0.2)' : `rgba(204,255,0,${0.28 + shockEnergy * 0.35})`;
            ctx.lineWidth = 1.4;
            ctx.stroke();
            ctx.restore();
        }

        for (const p of pts) {
            if (!paused) p.a += p.s * (warpActive ? 2.4 : 1);
            const px = cx + Math.cos(p.a) * Math.min(w, h) * p.r;
            const py = cy + Math.sin(p.a * 1.1) * Math.min(w, h) * p.r * 0.72;
            ctx.fillStyle = 'rgba(204,255,0,0.5)';
            ctx.beginPath();
            ctx.arc(px, py, p.sz, 0, Math.PI * 2);
            ctx.fill();
        }

        requestAnimationFrame(draw);
    }
    requestAnimationFrame(draw);
}

startThree().catch(() => {
    startFallback2d();
});
