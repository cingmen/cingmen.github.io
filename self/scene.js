/**
 * Lightweight Quantum Bloch-Field & Wavefunction Collapse scene for /self/.
 * Optimized for minimal memory: zero post-processing FBOs, zero textures,
 * capped DPR (<= 1.5), GPU-only morph/glow shaders, paused rAF when hidden,
 * and full resource disposal on pagehide.
 * Falls back cleanly to a minimal Canvas 2D renderer if WebGL or CDN fails.
 */

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

const canvas = document.getElementById('scene');
const collapseBtn = document.getElementById('collapseBtn');
const stateBtn = document.getElementById('stateBtn');
const toggleBtn = document.getElementById('toggleBtn');
const statusEl = document.getElementById('sceneStatus');

const QUANTUM_STATES = [
    { label: '|ψ⟩', name: 'Superposition' },
    { label: '|3d⟩', name: 'Dipole orbital' },
    { label: '|Φ+⟩', name: 'Entangled helix' },
];

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let paused = reduceMotion;
let stateFrom = 0;
let stateTo = 0;
let morphProgress = 1.0;
let collapseEnergy = 0.0;
let pulseRadius = -1.0;

function announce(msg) {
    if (statusEl) statusEl.textContent = msg;
}

function updateToggleUi() {
    if (!toggleBtn) return;
    toggleBtn.textContent = paused ? '[ Resume ]' : '[ Pause ]';
    toggleBtn.setAttribute('aria-pressed', paused ? 'true' : 'false');
}

function updateStateUi() {
    if (!stateBtn) return;
    const st = QUANTUM_STATES[stateTo];
    stateBtn.textContent = `[ State: ${st.label} ]`;
    stateBtn.setAttribute('aria-label', `Switch quantum state, current ${st.name}`);
}

let wakeLoop = null;

function triggerCollapse() {
    collapseEnergy = 1.0;
    pulseRadius = 1.1;
    announce('Wavefunction collapsed');
    if (wakeLoop) wakeLoop();
}

function cycleState() {
    stateFrom = stateTo;
    stateTo = (stateTo + 1) % QUANTUM_STATES.length;
    morphProgress = 0.0;
    updateStateUi();
    announce(`Quantum state switched to ${QUANTUM_STATES[stateTo].name}`);
    if (wakeLoop) wakeLoop();
}

function setPaused(next) {
    paused = next;
    updateToggleUi();
    announce(paused ? 'Animation paused' : 'Animation running');
    if (wakeLoop) wakeLoop();
}

updateToggleUi();
updateStateUi();

if (collapseBtn) collapseBtn.addEventListener('click', triggerCollapse);
if (stateBtn) stateBtn.addEventListener('click', cycleState);
if (toggleBtn) toggleBtn.addEventListener('click', () => setPaused(!paused));

window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest('a, button')) return;
    if (e.code === 'Space') {
        e.preventDefault();
        setPaused(!paused);
    } else if (e.key === 'c' || e.key === 'C' || e.key === 'p' || e.key === 'P') {
        triggerCollapse();
    } else if (e.key === 's' || e.key === 'S') {
        cycleState();
    }
});

// Smooth pointer parallax + 360-degree drag-to-orbit with clean inertia
const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
const orbit = {
    dragging: false,
    startedOnCanvas: false,
    moved: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    yaw: 0.25,
    pitch: 0.16,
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
        if (wakeLoop) wakeLoop();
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
    if (wasClick) triggerCollapse();
}

window.addEventListener('pointerup', endPointerDrag);
window.addEventListener('pointercancel', endPointerDrag);

function generateQuantumOrbitals(count) {
    const state0 = new Float32Array(count * 3); // |ψ⟩ Superposition: 3dz² polar lobes + equatorial ring
    const state1 = new Float32Array(count * 3); // |3d⟩ Dipole orbital: 4-lobe cloverleaf in XY/XZ planes
    const state2 = new Float32Array(count * 3); // |Φ+⟩ Entangled double helix + toroidal shell
    const phases = new Float32Array(count);
    const sizes = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
        const i3 = i * 3;
        phases[i] = Math.random() * Math.PI * 2;
        sizes[i] = 1.6 + Math.random() * 2.8;

        // --- State 0: 3d_z² superposition (polar lobes + equatorial torus) ---
        if (i < count * 0.64) {
            const sign = Math.random() < 0.5 ? 1 : -1;
            const u = Math.random();
            const cosTheta = Math.pow(u, 0.38);
            const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
            const phi = Math.random() * Math.PI * 2;
            const lobeR = (0.7 + 2.35 * cosTheta * cosTheta) * (0.72 + Math.random() * 0.36);
            state0[i3] = lobeR * sinTheta * Math.cos(phi) * 0.92;
            state0[i3 + 1] = sign * lobeR * cosTheta * 1.12;
            state0[i3 + 2] = lobeR * sinTheta * Math.sin(phi) * 0.92;
        } else {
            const ang = Math.random() * Math.PI * 2;
            const torusR = 2.05 + (Math.random() - 0.5) * 0.85;
            const thick = (Math.random() - 0.5) * 0.65;
            state0[i3] = Math.cos(ang) * torusR;
            state0[i3 + 1] = thick * Math.exp(-Math.pow((torusR - 2.05) * 1.8, 2));
            state0[i3 + 2] = Math.sin(ang) * torusR;
        }

        // --- State 1: 4-lobe 3d cloverleaf orbital (xy & xz nodal planes) ---
        const lobeIdx = i % 4;
        const baseAng = (lobeIdx * Math.PI) / 2 + Math.PI / 4;
        const inXZ = i % 2 === 0;
        const radial = Math.pow(Math.random(), 0.55);
        const spread = (Math.random() - 0.5) * 0.68;
        const ang = baseAng + spread;
        const amp = Math.abs(Math.sin(2 * ang));
        const r1 = (1.15 + 2.35 * amp) * (0.55 + radial * 0.52);
        const perp = (Math.random() - 0.5) * 0.9 * Math.sin(radial * Math.PI);
        if (inXZ) {
            state1[i3] = Math.cos(ang) * r1;
            state1[i3 + 1] = perp;
            state1[i3 + 2] = Math.sin(ang) * r1;
        } else {
            state1[i3] = Math.cos(ang) * r1;
            state1[i3 + 1] = Math.sin(ang) * r1;
            state1[i3 + 2] = perp;
        }

        // --- State 2: |Φ+⟩ Entangled double helix + outer probability shell ---
        if (i < count * 0.72) {
            const strand = i % 2 === 0 ? 0 : Math.PI;
            const t = (i / (count * 0.72)) * 2 - 1;
            const y = t * 2.85;
            const twist = t * Math.PI * 3.0 + strand;
            const envelope = 0.85 + 1.15 * Math.cos(t * 1.15);
            const jitter = (Math.random() - 0.5) * 0.42;
            const hr = envelope + jitter;
            state2[i3] = Math.cos(twist) * hr;
            state2[i3 + 1] = y + (Math.random() - 0.5) * 0.18;
            state2[i3 + 2] = Math.sin(twist) * hr;
        } else {
            const phi = Math.random() * Math.PI * 2;
            const cosT = Math.random() * 2 - 1;
            const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
            const sr = 2.85 + (Math.random() - 0.5) * 0.65;
            state2[i3] = sr * sinT * Math.cos(phi);
            state2[i3 + 1] = sr * cosT;
            state2[i3 + 2] = sr * sinT * Math.sin(phi);
        }
    }

    return { state0, state1, state2, phases, sizes };
}

function buildBlochWireframe(THREE, radius) {
    const verts = [];
    const segs = 96;

    function pushCircle(fn) {
        for (let i = 0; i < segs; i += 1) {
            const a0 = (i / segs) * Math.PI * 2;
            const a1 = ((i + 1) / segs) * Math.PI * 2;
            const p0 = fn(a0);
            const p1 = fn(a1);
            verts.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2]);
        }
    }

    // 3 orthogonal Bloch sphere great circles
    pushCircle((a) => [Math.cos(a) * radius, 0, Math.sin(a) * radius]);
    pushCircle((a) => [Math.cos(a) * radius, Math.sin(a) * radius, 0]);
    pushCircle((a) => [0, Math.sin(a) * radius, Math.cos(a) * radius]);

    // 64 equatorial precision tick marks
    const ticks = 64;
    for (let i = 0; i < ticks; i += 1) {
        const a = (i / ticks) * Math.PI * 2;
        const isMajor = i % 8 === 0;
        const rIn = radius - (isMajor ? 0.22 : 0.08);
        const rOut = radius + (isMajor ? 0.12 : 0.04);
        verts.push(
            Math.cos(a) * rIn, 0, Math.sin(a) * rIn,
            Math.cos(a) * rOut, 0, Math.sin(a) * rOut,
        );
    }

    // Subtle vertical polar spin axis (|0⟩ to |1⟩)
    verts.push(0, -radius * 1.18, 0, 0, radius * 1.18, 0);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    return geo;
}

async function startThree() {
    const THREE = await import(THREE_URL);
    const isMobile = window.innerWidth < 640 || (navigator.hardwareConcurrency || 4) <= 2;

    const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'default',
    });
    const maxDpr = Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(maxDpr);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x0a0a0a, 1);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 50);
    let baseCamDist = window.innerWidth < 640 ? 8.2 : 6.7;

    // Track GPU resources for clean disposal on pagehide
    const disposables = [];
    const track = (obj) => {
        disposables.push(obj);
        return obj;
    };

    const root = new THREE.Group();
    scene.add(root);

    // -------------------------------------------------------------------------
    // LAYER 1: Quantum Probability Cloud (GPU morphing + analytical Gaussian glow)
    // -------------------------------------------------------------------------
    const pCount = isMobile ? 900 : 1600;
    const orbitals = generateQuantumOrbitals(pCount);

    const pGeo = track(new THREE.BufferGeometry());
    pGeo.setAttribute('position', new THREE.BufferAttribute(orbitals.state0, 3));
    pGeo.setAttribute('aState1', new THREE.BufferAttribute(orbitals.state1, 3));
    pGeo.setAttribute('aState2', new THREE.BufferAttribute(orbitals.state2, 3));
    pGeo.setAttribute('aPhase', new THREE.BufferAttribute(orbitals.phases, 1));
    pGeo.setAttribute('aSize', new THREE.BufferAttribute(orbitals.sizes, 1));
    pGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 4.5);

    const pointerWorld = new THREE.Vector3(0, 0, 0);
    const pMat = track(new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
            uTime: { value: 0 },
            uStateA: { value: 0 },
            uStateB: { value: 0 },
            uMorph: { value: 1 },
            uCollapse: { value: 0 },
            uPixelRatio: { value: maxDpr },
            uPointer: { value: pointerWorld },
        },
        vertexShader: `
            attribute vec3 aState1;
            attribute vec3 aState2;
            attribute float aPhase;
            attribute float aSize;
            uniform float uTime;
            uniform float uStateA;
            uniform float uStateB;
            uniform float uMorph;
            uniform float uCollapse;
            uniform float uPixelRatio;
            uniform vec3 uPointer;
            varying float vAlpha;
            varying float vLime;

            vec3 pickState(float id) {
                if (id < 0.5) return position;
                if (id < 1.5) return aState1;
                return aState2;
            }

            void main() {
                vec3 pA = pickState(uStateA);
                vec3 pB = pickState(uStateB);
                float smoothM = uMorph * uMorph * (3.0 - 2.0 * uMorph);
                vec3 p = mix(pA, pB, smoothM);

                // Gentle quantum phase drift (uncertainty shimmer)
                float drift = 0.085 * (1.0 - uCollapse * 0.8);
                p.x += sin(uTime * 1.15 + aPhase + p.y * 0.8) * drift;
                p.y += cos(uTime * 0.95 + aPhase * 1.3 + p.x * 0.7) * drift;
                p.z += sin(uTime * 1.05 + aPhase * 0.7 + p.z * 0.8) * drift;

                // Wavefunction collapse: snap onto discrete quantized eigenstate rings
                if (uCollapse > 0.001) {
                    float qY = floor(p.y * 1.15 + 0.5) / 1.15;
                    qY = clamp(qY, -1.8, 1.8);
                    float ang = atan(p.z, p.x);
                    float qAng = floor(ang * 2.546 + 0.5) / 2.546;
                    float ringR = max(0.38, sqrt(max(0.15, 2.35 * 2.35 - qY * qY * 0.72)));
                    vec3 collapsed = vec3(cos(qAng) * ringR, qY, sin(qAng) * ringR);
                    float snap = pow(uCollapse, 0.75);
                    p = mix(p, collapsed, snap * 0.86);
                }

                // Subtle cursor wave perturbation
                vec3 toP = p - uPointer;
                float dPtr = length(toP);
                float nearPtr = smoothstep(1.9, 0.0, dPtr);
                if (dPtr > 0.001) {
                    p += (toP / dPtr) * nearPtr * 0.28;
                }

                vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
                float depth = max(-mvPos.z, 1.0);
                float sizeScale = 1.0 + uCollapse * 0.65 + nearPtr * 0.45;
                gl_PointSize = aSize * uPixelRatio * sizeScale * (21.0 / depth);
                gl_Position = projectionMatrix * mvPos;

                float twinkle = 0.62 + 0.38 * sin(uTime * 1.8 + aPhase);
                vAlpha = clamp(0.46 * twinkle + uCollapse * 0.38 + nearPtr * 0.28, 0.0, 1.0);
                vLime = clamp(0.35 + 0.35 * sin(aPhase + uTime * 0.6) + uCollapse * 0.65 + nearPtr * 0.55, 0.0, 1.0);
            }
        `,
        fragmentShader: `
            varying float vAlpha;
            varying float vLime;
            void main() {
                float d = length(gl_PointCoord - vec2(0.5));
                if (d > 0.5) discard;
                // Dual-layer analytical Gaussian glow (zero post-processing FBO needed)
                float coreGlow = exp(-d * d * 26.0);
                float haloGlow = 0.36 * exp(-d * d * 5.5);
                float intensity = coreGlow + haloGlow;
                vec3 silver = vec3(0.94, 0.94, 0.94);
                vec3 lime = vec3(0.80, 1.00, 0.00);
                vec3 col = mix(silver, lime, vLime);
                gl_FragColor = vec4(col * intensity, intensity * vAlpha);
            }
        `,
    }));

    const cloud = new THREE.Points(pGeo, pMat);
    root.add(cloud);

    // -------------------------------------------------------------------------
    // LAYER 2: Translucent Quantum Core, Bloch Armillary & Radial Glow Billboard
    // -------------------------------------------------------------------------
    const coreGeo = track(new THREE.SphereGeometry(0.95, 24, 24));
    const coreMat = track(new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
            uTime: { value: 0 },
            uCollapse: { value: 0 },
        },
        vertexShader: `
            varying vec3 vN;
            varying vec3 vV;
            varying vec3 vL;
            void main() {
                vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
                vN = normalize(normalMatrix * normal);
                vV = normalize(-mvPos.xyz);
                vL = position;
                gl_Position = projectionMatrix * mvPos;
            }
        `,
        fragmentShader: `
            uniform float uTime;
            uniform float uCollapse;
            varying vec3 vN;
            varying vec3 vV;
            varying vec3 vL;
            void main() {
                float fresnel = pow(1.0 - max(dot(normalize(vN), normalize(vV)), 0.0), 2.8);
                float bands = 0.5 + 0.5 * sin(vL.y * 12.0 - uTime * 1.9 + vL.x * 3.0);
                float ringLine = smoothstep(0.82, 0.98, bands);
                vec3 lime = vec3(0.80, 1.00, 0.00);
                vec3 silver = vec3(0.94, 0.94, 0.94);
                vec3 col = mix(lime, silver, uCollapse * 0.45);
                float alpha = fresnel * (0.28 + uCollapse * 0.42) + ringLine * (0.08 + uCollapse * 0.16);
                gl_FragColor = vec4(col, alpha);
            }
        `,
    }));
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    root.add(coreMesh);

    const armillaryGeo = track(buildBlochWireframe(THREE, 2.65));
    const armillaryMat = track(new THREE.LineBasicMaterial({
        color: 0xf0f0f0,
        transparent: true,
        opacity: 0.16,
    }));
    const armillary = new THREE.LineSegments(armillaryGeo, armillaryMat);
    root.add(armillary);

    const glowGeo = track(new THREE.PlaneGeometry(3.8, 3.8));
    const glowMat = track(new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
            uCollapse: { value: 0 },
        },
        vertexShader: `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: `
            uniform float uCollapse;
            varying vec2 vUv;
            void main() {
                float d = length(vUv - vec2(0.5)) * 2.0;
                if (d > 1.0) discard;
                float falloff = exp(-d * d * 4.6);
                vec3 col = vec3(0.80, 1.00, 0.00);
                gl_FragColor = vec4(col, falloff * (0.14 + uCollapse * 0.28));
            }
        `,
    }));
    const coreGlowBillboard = new THREE.Mesh(glowGeo, glowMat);
    scene.add(coreGlowBillboard);

    // -------------------------------------------------------------------------
    // LAYER 3: 3 Quantum Standing-Wave (de Broglie) Interference Rings (GPU)
    // -------------------------------------------------------------------------
    const ringConfigs = [
        { radius: 2.95, n: 3.0, m: 1.0, speed: 1.25, tiltX: 1.22, tiltY: 0.28, amp: 0.15, rotSpeed: 0.09 },
        { radius: 3.55, n: 5.0, m: 1.3, speed: -1.0, tiltX: 0.68, tiltY: -0.82, amp: 0.17, rotSpeed: -0.06 },
        { radius: 4.15, n: 7.0, m: 0.8, speed: 0.85, tiltX: 1.44, tiltY: 0.94, amp: 0.14, rotSpeed: 0.045 },
    ];
    const waveRings = [];
    const ringVerts = 160;
    const sharedAngles = new Float32Array(ringVerts);
    const sharedRingPos = new Float32Array(ringVerts * 3);
    for (let i = 0; i < ringVerts; i += 1) {
        sharedAngles[i] = (i / ringVerts) * Math.PI * 2;
    }

    for (const cfg of ringConfigs) {
        const geo = track(new THREE.BufferGeometry());
        geo.setAttribute('position', new THREE.BufferAttribute(sharedRingPos, 3));
        geo.setAttribute('aAngle', new THREE.BufferAttribute(sharedAngles, 1));
        geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), cfg.radius + 0.5);

        const mat = track(new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            uniforms: {
                uTime: { value: 0 },
                uCollapse: { value: 0 },
                uRadius: { value: cfg.radius },
                uN: { value: cfg.n },
                uM: { value: cfg.m },
                uSpeed: { value: cfg.speed },
                uAmp: { value: cfg.amp },
            },
            vertexShader: `
                attribute float aAngle;
                uniform float uTime;
                uniform float uCollapse;
                uniform float uRadius;
                uniform float uN;
                uniform float uM;
                uniform float uSpeed;
                uniform float uAmp;
                varying float vWave;
                void main() {
                    float standing = sin(uN * aAngle - uSpeed * uTime) * cos(uM * uTime);
                    float boost = 1.0 + uCollapse * 1.15;
                    float r = uRadius + standing * uAmp * boost;
                    float y = sin(uN * aAngle + uTime * uSpeed * 0.5) * uAmp * 0.65 * boost;
                    vec3 p = vec3(cos(aAngle) * r, y, sin(aAngle) * r);
                    vWave = abs(standing);
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
                }
            `,
            fragmentShader: `
                uniform float uCollapse;
                varying float vWave;
                void main() {
                    vec3 silver = vec3(0.94, 0.94, 0.94);
                    vec3 lime = vec3(0.80, 1.00, 0.00);
                    vec3 col = mix(silver * 0.45, lime, smoothstep(0.18, 0.85, vWave));
                    float alpha = 0.14 + vWave * (0.42 + uCollapse * 0.42);
                    gl_FragColor = vec4(col, alpha);
                }
            `,
        }));

        const loop = new THREE.LineLoop(geo, mat);
        loop.rotation.set(cfg.tiltX, cfg.tiltY, 0);
        root.add(loop);
        waveRings.push({ loop, mat, rotSpeed: cfg.rotSpeed });
    }

    // -------------------------------------------------------------------------
    // LAYER 4: Entangled Qubit Pair (|ψ⟩ & |ψ̄⟩) + GPU Bell-State Phase Bridge
    // -------------------------------------------------------------------------
    const qubitRadius = 3.15;
    const qubitOrbGeo = track(new THREE.SphereGeometry(0.085, 12, 12));
    const qubitOrbMat = track(new THREE.MeshBasicMaterial({ color: 0xccff00 }));
    const qubitHaloGeo = track(new THREE.PlaneGeometry(0.75, 0.75));
    const qubitHaloMat = track(new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
            uCollapse: { value: 0 },
        },
        vertexShader: `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: `
            uniform float uCollapse;
            varying vec2 vUv;
            void main() {
                float d = length(vUv - vec2(0.5)) * 2.0;
                if (d > 1.0) discard;
                float g = exp(-d * d * 7.2);
                vec3 col = mix(vec3(0.80, 1.00, 0.00), vec3(0.95, 0.98, 0.90), g * 0.5);
                gl_FragColor = vec4(col, g * (0.65 + uCollapse * 0.35));
            }
        `,
    }));

    const qubitA = new THREE.Group();
    const qubitB = new THREE.Group();
    const haloA = new THREE.Mesh(qubitHaloGeo, qubitHaloMat);
    const haloB = new THREE.Mesh(qubitHaloGeo, qubitHaloMat);
    qubitA.add(new THREE.Mesh(qubitOrbGeo, qubitOrbMat), haloA);
    qubitB.add(new THREE.Mesh(qubitOrbGeo, qubitOrbMat), haloB);
    root.add(qubitA, qubitB);

    // 2 counter-phased 64-vertex GPU sinusoidal entanglement lines
    const bridgeSegs = 64;
    const bridgeTs = new Float32Array(bridgeSegs);
    const bridgeDummy = new Float32Array(bridgeSegs * 3);
    for (let i = 0; i < bridgeSegs; i += 1) {
        const t = i / (bridgeSegs - 1);
        bridgeTs[i] = t;
        bridgeDummy[i * 3] = (t * 2 - 1) * qubitRadius;
    }

    const bridgeGroup = new THREE.Group();
    root.add(bridgeGroup);
    const bridgeMats = [];

    for (let s = 0; s < 2; s += 1) {
        const bGeo = track(new THREE.BufferGeometry());
        bGeo.setAttribute('position', new THREE.BufferAttribute(bridgeDummy, 3));
        bGeo.setAttribute('aT', new THREE.BufferAttribute(bridgeTs, 1));
        bGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), qubitRadius + 0.8);

        const bMat = track(new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            uniforms: {
                uTime: { value: 0 },
                uCollapse: { value: 0 },
                uSign: { value: s === 0 ? 1.0 : -1.0 },
                uSpan: { value: qubitRadius },
            },
            vertexShader: `
                attribute float aT;
                uniform float uTime;
                uniform float uCollapse;
                uniform float uSign;
                uniform float uSpan;
                varying float vEnv;
                void main() {
                    float x = (aT * 2.0 - 1.0) * uSpan;
                    float env = sin(aT * 3.14159);
                    float freq = 5.0 * 3.14159;
                    float amp = (0.24 + uCollapse * 0.28) * env;
                    float y = sin(aT * freq - uTime * 3.2) * amp * uSign;
                    float z = cos(aT * freq - uTime * 3.2) * amp * 0.45 * uSign;
                    vEnv = env;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(x, y, z, 1.0);
                }
            `,
            fragmentShader: `
                uniform float uCollapse;
                varying float vEnv;
                void main() {
                    vec3 col = mix(vec3(0.94, 0.94, 0.94), vec3(0.80, 1.00, 0.00), 0.7 + uCollapse * 0.3);
                    float alpha = (0.14 + uCollapse * 0.56) * (0.35 + 0.65 * vEnv);
                    gl_FragColor = vec4(col, alpha);
                }
            `,
        }));
        bridgeMats.push(bMat);
        bridgeGroup.add(new THREE.Line(bGeo, bMat));
    }

    // -------------------------------------------------------------------------
    // LAYER 5: Expanding Quantum Interference Pulse Ring
    // -------------------------------------------------------------------------
    const pulseGeo = track(new THREE.RingGeometry(0.92, 1.0, 72));
    const pulseMat = track(new THREE.ShaderMaterial({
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
                float edge = smoothstep(0.91, 0.96, r) * smoothstep(1.0, 0.96, r);
                vec3 col = mix(vec3(0.80, 1.00, 0.00), vec3(0.96, 0.98, 0.92), edge);
                gl_FragColor = vec4(col, edge * uAlpha);
            }
        `,
    }));
    const pulseRing = new THREE.Mesh(pulseGeo, pulseMat);
    pulseRing.visible = false;
    scene.add(pulseRing);

    const raycaster = new THREE.Raycaster();
    const ptrNdc = new THREE.Vector2();
    const ptrPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    const xAxis = new THREE.Vector3(1, 0, 0);
    const dirNorm = new THREE.Vector3();

    function resize() {
        const w = window.innerWidth;
        const h = window.innerHeight;
        const pr = Math.min(window.devicePixelRatio || 1, 1.5);
        camera.aspect = w / h;
        baseCamDist = w < 640 ? 8.2 : 6.7;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(pr);
        renderer.setSize(w, h);
        pMat.uniforms.uPixelRatio.value = pr;
    }
    window.addEventListener('resize', resize);
    resize();

    let simTime = 0;
    let lastNow = performance.now();
    let rafId = 0;
    let disposed = false;

    function renderFrame(dt) {
        // State morph & collapse always respond smoothly even if paused
        if (morphProgress < 1.0) {
            morphProgress = Math.min(1.0, morphProgress + dt * 1.15);
        }
        const decayDt = paused ? dt * (collapseEnergy > 0.004 || pulseRadius > 0 ? 1 : 0) : dt;
        if (!paused) {
            simTime += dt;
        }
        if (collapseEnergy > 0.001) {
            collapseEnergy = Math.max(0, collapseEnergy - decayDt * 0.68);
        }
        if (pulseRadius > 0) {
            pulseRadius += decayDt * 6.8;
            if (pulseRadius > 8.5) pulseRadius = -1;
        }

        // Smooth camera orbit + gentle pointer parallax
        pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 4.2);
        pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 4.2);

        if (!orbit.dragging) {
            orbit.velYaw *= Math.pow(0.06, dt);
            orbit.velPitch *= Math.pow(0.06, dt);
            orbit.yaw += orbit.velYaw;
            orbit.pitch = Math.max(-1.12, Math.min(1.12, orbit.pitch + orbit.velPitch));
            if (!paused) {
                orbit.yaw += dt * 0.055;
            }
        } else {
            orbit.velYaw *= 0.6;
            orbit.velPitch *= 0.6;
        }

        const viewYaw = orbit.yaw + pointer.x * 0.2;
        const viewPitch = orbit.pitch - pointer.y * 0.14;
        camera.position.set(
            Math.sin(viewYaw) * Math.cos(viewPitch) * baseCamDist,
            Math.sin(viewPitch) * baseCamDist,
            Math.cos(viewYaw) * Math.cos(viewPitch) * baseCamDist,
        );
        camera.lookAt(0, 0, 0);

        // Project pointer to camera-facing plane for subtle quantum ripple
        ptrNdc.set(pointer.x, -pointer.y);
        ptrPlane.normal.copy(camera.position).normalize();
        ptrPlane.constant = 0;
        raycaster.setFromCamera(ptrNdc, camera);
        raycaster.ray.intersectPlane(ptrPlane, pointerWorld);

        // Rotate Bloch armillary, core & standing-wave rings
        armillary.rotation.y = simTime * 0.07;
        coreMesh.rotation.y = -simTime * 0.12;
        coreGlowBillboard.quaternion.copy(camera.quaternion);
        for (const r of waveRings) {
            r.loop.rotation.y += (paused ? 0 : dt) * r.rotSpeed;
            r.mat.uniforms.uTime.value = simTime;
            r.mat.uniforms.uCollapse.value = collapseEnergy;
        }

        // Orbit entangled qubit pair + align Bell-state bridge along their axis
        const qAng = simTime * 0.36;
        const qTilt = 0.42;
        const qx = Math.cos(qAng) * qubitRadius;
        const qy = Math.sin(qAng) * Math.sin(qTilt) * qubitRadius;
        const qz = Math.sin(qAng) * Math.cos(qTilt) * qubitRadius;
        qubitA.position.set(qx, qy, qz);
        qubitB.position.set(-qx, -qy, -qz);
        haloA.quaternion.copy(camera.quaternion);
        haloB.quaternion.copy(camera.quaternion);

        dirNorm.copy(qubitA.position).normalize();
        bridgeGroup.quaternion.setFromUnitVectors(xAxis, dirNorm);
        for (const bm of bridgeMats) {
            bm.uniforms.uTime.value = simTime;
            bm.uniforms.uCollapse.value = collapseEnergy;
        }

        // Expanding interference pulse ring
        if (pulseRadius > 0) {
            const norm = (pulseRadius - 1.1) / 7.4;
            pulseRing.visible = true;
            pulseRing.scale.setScalar(pulseRadius);
            pulseRing.quaternion.copy(camera.quaternion);
            pulseMat.uniforms.uAlpha.value = Math.max(0, (1 - norm) * 0.78);
        } else {
            pulseRing.visible = false;
            pulseMat.uniforms.uAlpha.value = 0;
        }

        // Update GPU uniforms
        pMat.uniforms.uTime.value = simTime;
        pMat.uniforms.uStateA.value = stateFrom;
        pMat.uniforms.uStateB.value = stateTo;
        pMat.uniforms.uMorph.value = morphProgress;
        pMat.uniforms.uCollapse.value = collapseEnergy;
        pMat.uniforms.uPointer.value.copy(pointerWorld);

        coreMat.uniforms.uTime.value = simTime;
        coreMat.uniforms.uCollapse.value = collapseEnergy;
        glowMat.uniforms.uCollapse.value = collapseEnergy;
        qubitHaloMat.uniforms.uCollapse.value = collapseEnergy;
        armillaryMat.opacity = 0.16 + collapseEnergy * 0.22;

        renderer.render(scene, camera);
    }

    function needsAnimation() {
        return !paused || morphProgress < 1.0 || collapseEnergy > 0.004 || pulseRadius > 0
            || Math.abs(orbit.velYaw) > 0.0001 || Math.abs(orbit.velPitch) > 0.0001 || orbit.dragging;
    }

    function loop(now) {
        rafId = 0;
        if (disposed || document.hidden) return;
        const dt = Math.min((now - lastNow) / 1000, 0.05);
        lastNow = now;
        renderFrame(dt);
        if (needsAnimation()) {
            rafId = requestAnimationFrame(loop);
        }
    }

    wakeLoop = () => {
        if (disposed || document.hidden || rafId) return;
        lastNow = performance.now();
        rafId = requestAnimationFrame(loop);
    };

    const onVisibility = () => {
        if (document.hidden) {
            if (rafId) {
                cancelAnimationFrame(rafId);
                rafId = 0;
            }
        } else {
            lastNow = performance.now();
            renderFrame(0.016);
            wakeLoop();
        }
    };
    document.addEventListener('visibilitychange', onVisibility);

    const onPageHide = () => {
        disposed = true;
        if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
        }
        document.removeEventListener('visibilitychange', onVisibility);
        window.removeEventListener('resize', resize);
        for (const item of disposables) {
            if (item && typeof item.dispose === 'function') item.dispose();
        }
        renderer.dispose();
    };
    window.addEventListener('pagehide', onPageHide, { once: true });

    // Initial composed frame
    renderFrame(0.016);
    if (!paused) {
        wakeLoop();
    }
}

function startFallback2d() {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let w = 0;
    let h = 0;
    let t = 0;
    let rafId = 0;

    function resize() {
        w = canvas.width = window.innerWidth;
        h = canvas.height = window.innerHeight;
    }
    window.addEventListener('resize', resize);
    resize();

    const pts = Array.from({ length: 120 }, (_, i) => ({
        a: (i / 120) * Math.PI * 2,
        r: 0.18 + Math.random() * 0.28,
        s: 0.004 + Math.random() * 0.006,
        sz: 1 + Math.random() * 2,
    }));

    function draw() {
        rafId = 0;
        if (document.hidden) return;
        if (!paused) t += 0.015;
        if (collapseEnergy > 0.001) collapseEnergy = Math.max(0, collapseEnergy - 0.025);

        ctx.fillStyle = '#0a0a0a';
        ctx.fillRect(0, 0, w, h);

        const cx = w / 2;
        const cy = h / 2;
        const baseR = Math.min(w, h) * 0.26;

        for (let i = 0; i < 3; i += 1) {
            const n = 3 + i * 2;
            ctx.beginPath();
            for (let s = 0; s <= 120; s += 1) {
                const a = (s / 120) * Math.PI * 2;
                const r = baseR * (0.95 + i * 0.18) + Math.sin(n * a + t * (i % 2 ? -1 : 1)) * 14;
                const x = cx + Math.cos(a) * r;
                const y = cy + Math.sin(a) * r * (0.5 + i * 0.16);
                if (s === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.closePath();
            ctx.strokeStyle = i === 1 ? 'rgba(240,240,240,0.22)' : `rgba(204,255,0,${0.28 + collapseEnergy * 0.35})`;
            ctx.lineWidth = 1.2;
            ctx.stroke();
        }

        for (const p of pts) {
            if (!paused) p.a += p.s;
            const pr = baseR * (stateTo === 2 ? 0.85 : 1.0) * (1 - collapseEnergy * 0.25);
            const px = cx + Math.cos(p.a) * pr * (0.6 + p.r * 1.8);
            const py = cy + Math.sin(p.a * (stateTo === 1 ? 2 : 1)) * pr * 0.72;
            ctx.fillStyle = 'rgba(204,255,0,0.52)';
            ctx.beginPath();
            ctx.arc(px, py, p.sz, 0, Math.PI * 2);
            ctx.fill();
        }

        rafId = requestAnimationFrame(draw);
    }

    document.addEventListener('visibilitychange', () => {
        if (document.hidden && rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
        } else if (!document.hidden && !rafId) {
            rafId = requestAnimationFrame(draw);
        }
    });

    rafId = requestAnimationFrame(draw);
}

startThree().catch(() => {
    startFallback2d();
});
