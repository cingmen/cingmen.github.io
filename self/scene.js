/**
 * Lightweight 3-Qubit Quantum Computing Pipeline visualization for /self/.
 * Demonstrates how a quantum register executes a 4-stage algorithm:
 *   01 / H-GATE · SUPERPOSITION   -> Hadamard tilts |0⟩ qubits to equator (12.5% x 8)
 *   02 / CNOT · ENTANGLEMENT      -> Bell/GHZ bridges lock qubits (50% |000⟩ / 50% |111⟩)
 *   03 / PHASE · INTERFERENCE     -> Constructive/destructive waves amplify target state
 *   04 / MEASURE · COLLAPSE       -> Wavefunction collapses to classical 3-bit output
 *
 * Memory optimized: zero post-processing FBOs, zero textures, DPR <= 1.5,
 * shared geometries, pure GPU analytical glow, stopped rAF when hidden,
 * and full resource disposal on pagehide.
 */

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

const canvas = document.getElementById('scene');
const measureBtn = document.getElementById('measureBtn');
const stepBtn = document.getElementById('stepBtn');
const toggleBtn = document.getElementById('toggleBtn');
const stageLabelEl = document.getElementById('stageLabel');
const statusEl = document.getElementById('sceneStatus');

const TARGET_OUTCOMES = [
    [1, 0, 1], // |101⟩ (index 5)
    [1, 1, 1], // |111⟩ (index 7)
    [0, 1, 0], // |010⟩ (index 2)
    [1, 0, 0], // |100⟩ (index 4)
];

const STAGES = [
    { key: 'superposition', text: '01 / H-GATE · SUPERPOSITION', announce: 'Hadamard gate: superposition across 8 basis states' },
    { key: 'entanglement', text: '02 / CNOT · ENTANGLEMENT', announce: 'CNOT gate: qubits entangled in correlated phase' },
    { key: 'interference', text: '03 / PHASE · INTERFERENCE', announce: 'Phase gate: constructive interference amplifies target state' },
    { key: 'measurement', text: '04 / MEASURE · COLLAPSE', announce: 'Measurement: wavefunction collapsed to classical output' },
];

const STAGE_DURATION = 5.2;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let paused = reduceMotion;
let stageIndex = 0;
let stageTimer = 0;
let outcomeIdx = 0;
let pulseEnergy = 0.0;
let pulseRadius = 0.0;
let wakeLoop = null;

function currentBits() {
    return TARGET_OUTCOMES[outcomeIdx];
}

function currentBitIndex() {
    const b = currentBits();
    return (b[0] << 2) | (b[1] << 1) | b[2];
}

function currentBitString() {
    const b = currentBits();
    return `|${b[0]}${b[1]}${b[2]}⟩`;
}

function updateToggleUi() {
    if (!toggleBtn) return;
    toggleBtn.textContent = paused ? '[ Resume ]' : '[ Pause ]';
    toggleBtn.setAttribute('aria-pressed', paused ? 'true' : 'false');
}

function updateStageUi() {
    if (!stageLabelEl) return;
    if (stageIndex === 3) {
        stageLabelEl.textContent = `${STAGES[3].text} → ${currentBitString()}`;
    } else {
        stageLabelEl.textContent = STAGES[stageIndex].text;
    }
}

function announce(msg) {
    if (statusEl) statusEl.textContent = msg;
}

function fireGatePulse(strength = 1.0) {
    pulseEnergy = Math.max(pulseEnergy, strength);
    pulseRadius = 0.01;
}

function enterStage(nextIdx, announceChange = true) {
    const wrapped = (nextIdx + STAGES.length) % STAGES.length;
    if (wrapped === 0 && stageIndex === 3) {
        outcomeIdx = (outcomeIdx + 1) % TARGET_OUTCOMES.length;
    }
    stageIndex = wrapped;
    stageTimer = 0;
    fireGatePulse(stageIndex === 3 ? 1.0 : 0.72);
    updateStageUi();
    if (announceChange) {
        const extra = stageIndex === 3 ? ` ${currentBitString()}` : '';
        announce(STAGES[stageIndex].announce + extra);
    }
    if (wakeLoop) wakeLoop();
}

function triggerMeasure() {
    if (stageIndex === 3) {
        // Pick a fresh outcome when measuring repeatedly
        outcomeIdx = (outcomeIdx + 1) % TARGET_OUTCOMES.length;
    }
    enterStage(3, true);
}

function nextGate() {
    enterStage(stageIndex + 1, true);
}

function setPaused(next) {
    paused = next;
    updateToggleUi();
    announce(paused ? 'Animation paused' : 'Animation running');
    if (wakeLoop) wakeLoop();
}

updateToggleUi();
updateStageUi();

if (measureBtn) measureBtn.addEventListener('click', triggerMeasure);
if (stepBtn) stepBtn.addEventListener('click', nextGate);
if (toggleBtn) toggleBtn.addEventListener('click', () => setPaused(!paused));

window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest('a, button')) return;
    if (e.code === 'Space') {
        e.preventDefault();
        setPaused(!paused);
    } else if (e.key === 'm' || e.key === 'M') {
        triggerMeasure();
    } else if (e.key === 'n' || e.key === 'N' || e.key === 's' || e.key === 'S') {
        nextGate();
    }
});

// Smooth 360-degree drag-to-orbit with clean inertia
const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
const orbit = {
    dragging: false,
    startedOnCanvas: false,
    moved: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    yaw: 0.08,
    pitch: 0.08,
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
        orbit.yaw -= dx * 0.0052;
        orbit.pitch = Math.max(-0.92, Math.min(0.92, orbit.pitch - dy * 0.0042));
        orbit.velYaw = -dx * 0.0042;
        orbit.velPitch = -dy * 0.0034;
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
    if (wasClick) triggerMeasure();
}

window.addEventListener('pointerup', endPointerDrag);
window.addEventListener('pointercancel', endPointerDrag);

function computeTargetProbs(stage, outArr) {
    const winIdx = currentBitIndex();
    if (stage === 0) {
        for (let i = 0; i < 8; i += 1) outArr[i] = 0.125;
    } else if (stage === 1) {
        for (let i = 0; i < 8; i += 1) outArr[i] = (i === 0 || i === 7) ? 0.5 : 0.006;
    } else if (stage === 2) {
        for (let i = 0; i < 8; i += 1) {
            if (i === winIdx) outArr[i] = 0.86;
            else if (Math.abs(i - winIdx) === 1) outArr[i] = 0.045;
            else outArr[i] = 0.008;
        }
    } else {
        for (let i = 0; i < 8; i += 1) outArr[i] = i === winIdx ? 1.0 : 0.0;
    }
}

function buildBlochWireGeometry(THREE, radius) {
    const verts = [];
    const segs = 48;

    function pushCircle(fn) {
        for (let i = 0; i < segs; i += 1) {
            const a0 = (i / segs) * Math.PI * 2;
            const a1 = ((i + 1) / segs) * Math.PI * 2;
            const p0 = fn(a0);
            const p1 = fn(a1);
            verts.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2]);
        }
    }

    pushCircle((a) => [Math.cos(a) * radius, 0, Math.sin(a) * radius]);
    pushCircle((a) => [Math.cos(a) * radius, Math.sin(a) * radius, 0]);
    pushCircle((a) => [0, Math.sin(a) * radius, Math.cos(a) * radius]);

    // 16 equatorial tick marks
    for (let i = 0; i < 16; i += 1) {
        const a = (i / 16) * Math.PI * 2;
        const rIn = radius - (i % 4 === 0 ? 0.1 : 0.04);
        const rOut = radius + (i % 4 === 0 ? 0.06 : 0.02);
        verts.push(
            Math.cos(a) * rIn, 0, Math.sin(a) * rIn,
            Math.cos(a) * rOut, 0, Math.sin(a) * rOut,
        );
    }

    // Vertical |0⟩ - |1⟩ spin axis
    verts.push(0, -radius * 1.24, 0, 0, radius * 1.24, 0);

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
    let baseCamDist = window.innerWidth < 640 ? 9.6 : 7.1;

    const disposables = [];
    const track = (obj) => {
        disposables.push(obj);
        return obj;
    };

    const root = new THREE.Group();
    scene.add(root);

    // -------------------------------------------------------------------------
    // 1. Three Qubit Bloch Spheres (q0, q1, q2) framing the center quote
    // -------------------------------------------------------------------------
    const qubitCoords = [
        new THREE.Vector3(-2.55, 0.35, 0.15),
        new THREE.Vector3(0.0, 1.92, -0.82),
        new THREE.Vector3(2.55, 0.35, 0.15),
    ];
    const blochR = 0.78;

    const sharedWireGeo = track(buildBlochWireGeometry(THREE, blochR));
    const sharedWireMat = track(new THREE.LineBasicMaterial({
        color: 0xf0f0f0,
        transparent: true,
        opacity: 0.24,
    }));

    const sharedShellGeo = track(new THREE.SphereGeometry(blochR * 0.97, 18, 18));
    const sharedShellMat = track(new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
            uLimeMix: { value: 0.35 },
        },
        vertexShader: `
            varying vec3 vN;
            varying vec3 vV;
            void main() {
                vec4 mv = modelViewMatrix * vec4(position, 1.0);
                vN = normalize(normalMatrix * normal);
                vV = normalize(-mv.xyz);
                gl_Position = projectionMatrix * mv;
            }
        `,
        fragmentShader: `
            uniform float uLimeMix;
            varying vec3 vN;
            varying vec3 vV;
            void main() {
                float f = pow(1.0 - max(dot(normalize(vN), normalize(vV)), 0.0), 2.5);
                vec3 col = mix(vec3(0.94, 0.94, 0.94), vec3(0.80, 1.00, 0.00), uLimeMix);
                gl_FragColor = vec4(col, f * (0.20 + uLimeMix * 0.22));
            }
        `,
    }));

    const sharedGlowGeo = track(new THREE.PlaneGeometry(2.15, 2.15));
    const sharedGlowMat = track(new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
            uBoost: { value: 0 },
        },
        vertexShader: `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: `
            uniform float uBoost;
            varying vec2 vUv;
            void main() {
                float d = length(vUv - vec2(0.5)) * 2.0;
                if (d > 1.0) discard;
                float g = exp(-d * d * 5.2);
                vec3 col = vec3(0.80, 1.00, 0.00);
                gl_FragColor = vec4(col, g * (0.14 + uBoost * 0.24));
            }
        `,
    }));

    const shaftGeo = track(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 8));
    shaftGeo.translate(0, 0.28, 0);
    const tipGeo = track(new THREE.ConeGeometry(0.062, 0.18, 10));
    tipGeo.translate(0, 0.62, 0);
    const tipOrbGeo = track(new THREE.SphereGeometry(0.052, 10, 10));
    tipOrbGeo.translate(0, 0.72, 0);

    const arrowMat = track(new THREE.MeshBasicMaterial({ color: 0xccff00 }));
    const poleGeo = track(new THREE.SphereGeometry(0.032, 8, 8));
    const poleMat = track(new THREE.MeshBasicMaterial({ color: 0xf0f0f0, transparent: true, opacity: 0.65 }));

    const gateRingGeo = track(new THREE.RingGeometry(0.86, 1.0, 48));
    const gateRingMat = track(new THREE.ShaderMaterial({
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
                float edge = smoothstep(0.85, 0.94, r) * smoothstep(1.0, 0.94, r);
                gl_FragColor = vec4(vec3(0.80, 1.00, 0.00), edge * uAlpha);
            }
        `,
    }));

    const qubits = qubitCoords.map((pos, idx) => {
        const group = new THREE.Group();
        group.position.copy(pos);

        const wire = new THREE.LineSegments(sharedWireGeo, sharedWireMat);
        const shell = new THREE.Mesh(sharedShellGeo, sharedShellMat);
        const glow = new THREE.Mesh(sharedGlowGeo, sharedGlowMat);
        const pulseRing = new THREE.Mesh(gateRingGeo, gateRingMat);

        const northPole = new THREE.Mesh(poleGeo, poleMat);
        northPole.position.set(0, blochR, 0);
        const southPole = new THREE.Mesh(poleGeo, poleMat);
        southPole.position.set(0, -blochR, 0);

        const arrowGroup = new THREE.Group();
        arrowGroup.add(
            new THREE.Mesh(shaftGeo, arrowMat),
            new THREE.Mesh(tipGeo, arrowMat),
            new THREE.Mesh(tipOrbGeo, arrowMat),
        );

        group.add(glow, shell, wire, northPole, southPole, arrowGroup, pulseRing);
        root.add(group);

        return {
            idx,
            group,
            glow,
            pulseRing,
            arrowGroup,
            theta: Math.PI / 2,
            phi: idx * 0.65,
        };
    });

    // -------------------------------------------------------------------------
    // 2. Quantum Circuit Bus & 3 GPU Sinusoidal Entanglement Phase Bridges
    // -------------------------------------------------------------------------
    const busPts = [];
    const busSegs = 96;
    for (let i = 0; i <= busSegs; i += 1) {
        const a = (i / busSegs) * Math.PI * 2;
        busPts.push(new THREE.Vector3(Math.cos(a) * 3.45, Math.sin(a) * 0.35 + 0.55, Math.sin(a) * 2.65));
    }
    const busGeo = track(new THREE.BufferGeometry().setFromPoints(busPts));
    const busMat = track(new THREE.LineBasicMaterial({
        color: 0xf0f0f0,
        transparent: true,
        opacity: 0.14,
    }));
    const circuitBus = new THREE.Line(busGeo, busMat);
    root.add(circuitBus);

    const pairs = [[0, 1], [1, 2], [0, 2]];
    const bridgeSegs = 48;
    const bridgeDummy = new Float32Array(bridgeSegs * 3);
    const bridgeTs = new Float32Array(bridgeSegs);
    for (let i = 0; i < bridgeSegs; i += 1) {
        const t = i / (bridgeSegs - 1);
        bridgeTs[i] = t;
        bridgeDummy[i * 3] = t;
    }

    const chordMat = track(new THREE.LineBasicMaterial({
        color: 0xf0f0f0,
        transparent: true,
        opacity: 0.18,
    }));

    const xAxis = new THREE.Vector3(1, 0, 0);
    const upAxis = new THREE.Vector3(0, 1, 0);
    const tmpVec = new THREE.Vector3();
    const tmpMid = new THREE.Vector3();

    const bridges = [];
    for (const [aIdx, bIdx] of pairs) {
        const pA = qubitCoords[aIdx];
        const pB = qubitCoords[bIdx];
        const chordGeo = track(new THREE.BufferGeometry().setFromPoints([pA, pB]));
        root.add(new THREE.Line(chordGeo, chordMat));

        const dist = pA.distanceTo(pB);
        tmpVec.subVectors(pB, pA).normalize();
        tmpMid.copy(pA);

        for (let s = 0; s < 2; s += 1) {
            const bGeo = track(new THREE.BufferGeometry());
            bGeo.setAttribute('position', new THREE.BufferAttribute(bridgeDummy, 3));
            bGeo.setAttribute('aT', new THREE.BufferAttribute(bridgeTs, 1));
            bGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.5, 0, 0), 1.0);

            const bMat = track(new THREE.ShaderMaterial({
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                uniforms: {
                    uTime: { value: 0 },
                    uStrength: { value: 0.2 },
                    uSign: { value: s === 0 ? 1.0 : -1.0 },
                    uSpan: { value: dist },
                },
                vertexShader: `
                    attribute float aT;
                    uniform float uTime;
                    uniform float uStrength;
                    uniform float uSign;
                    uniform float uSpan;
                    varying float vEnv;
                    void main() {
                        float env = sin(aT * 3.14159);
                        float x = aT * uSpan;
                        float freq = 5.0 * 3.14159;
                        float amp = (0.12 + uStrength * 0.22) * env;
                        float y = sin(aT * freq - uTime * 3.6) * amp * uSign;
                        float z = cos(aT * freq - uTime * 3.6) * amp * 0.45 * uSign;
                        vEnv = env;
                        gl_Position = projectionMatrix * modelViewMatrix * vec4(x, y, z, 1.0);
                    }
                `,
                fragmentShader: `
                    uniform float uStrength;
                    varying float vEnv;
                    void main() {
                        vec3 col = mix(vec3(0.94, 0.94, 0.94), vec3(0.80, 1.00, 0.00), clamp(uStrength * 1.1, 0.0, 1.0));
                        float alpha = (0.08 + uStrength * 0.72) * (0.35 + 0.65 * vEnv);
                        gl_FragColor = vec4(col, alpha);
                    }
                `,
            }));

            const line = new THREE.Line(bGeo, bMat);
            line.position.copy(tmpMid);
            line.quaternion.setFromUnitVectors(xAxis, tmpVec);
            root.add(line);
            bridges.push(bMat);
        }
    }

    // -------------------------------------------------------------------------
    // 3. 8-State 3D Amplitude Histogram Arc (|000⟩ .. |111⟩)
    // -------------------------------------------------------------------------
    const barBaseY = -2.18;
    const barGeo = track(new THREE.BoxGeometry(0.28, 1.0, 0.14));
    barGeo.translate(0, 0.5, 0);
    const capGeo = track(new THREE.BoxGeometry(0.30, 0.036, 0.16));

    const barBaselinePts = [];
    const bars = [];
    const currentProbs = new Float32Array(8);
    const targetProbs = new Float32Array(8);
    computeTargetProbs(stageIndex, targetProbs);
    currentProbs.set(targetProbs);

    const colDim = new THREE.Color(0x282d26);
    const colLime = new THREE.Color(0xccff00);
    const colSilver = new THREE.Color(0xf0f0f0);

    for (let i = 0; i < 8; i += 1) {
        const t = i / 7;
        const x = (t * 2 - 1) * 2.45;
        const z = 0.55 + Math.sin(t * Math.PI) * 0.48;
        barBaselinePts.push(new THREE.Vector3(x, barBaseY, z));

        const mat = track(new THREE.MeshBasicMaterial({
            color: colDim.clone(),
            transparent: true,
            opacity: 0.9,
        }));
        const capMat = track(new THREE.MeshBasicMaterial({
            color: colSilver.clone(),
            transparent: true,
            opacity: 0.65,
        }));

        const mesh = new THREE.Mesh(barGeo, mat);
        mesh.position.set(x, barBaseY, z);
        const cap = new THREE.Mesh(capGeo, capMat);
        cap.position.set(x, barBaseY + 0.25, z);
        root.add(mesh, cap);
        bars.push({ mesh, mat, cap, capMat });
    }

    const baseLineGeo = track(new THREE.BufferGeometry().setFromPoints(barBaselinePts));
    const baseLineMat = track(new THREE.LineBasicMaterial({
        color: 0xf0f0f0,
        transparent: true,
        opacity: 0.3,
    }));
    root.add(new THREE.Line(baseLineGeo, baseLineMat));

    // -------------------------------------------------------------------------
    // 4. GPU Quantum Flux & Superposition Particles (1,100 desktop / 650 mobile)
    // -------------------------------------------------------------------------
    const pCount = isMobile ? 650 : 1100;
    const pPos = new Float32Array(pCount * 3);
    const pSeed = new Float32Array(pCount * 4);
    const pMeta = new Float32Array(pCount * 3); // x: mode(0=qubit,1=bus), y: owner/phase, z: size

    for (let i = 0; i < pCount; i += 1) {
        const isBus = i >= Math.floor(pCount * 0.56);
        pMeta[i * 3] = isBus ? 1.0 : 0.0;
        pMeta[i * 3 + 2] = isBus ? (1.6 + Math.random() * 2.2) : (1.5 + Math.random() * 2.4);

        if (!isBus) {
            const owner = i % 3;
            pMeta[i * 3 + 1] = owner;
            pSeed[i * 4] = Math.random() * Math.PI * 2;
            pSeed[i * 4 + 1] = Math.random() * 2 - 1;
            pSeed[i * 4 + 2] = 0.68 + Math.random() * 0.58;
            pSeed[i * 4 + 3] = (0.45 + Math.random() * 0.85) * (Math.random() < 0.5 ? 1 : -1);
            pPos[i * 3] = qubitCoords[owner].x;
            pPos[i * 3 + 1] = qubitCoords[owner].y;
            pPos[i * 3 + 2] = qubitCoords[owner].z;
        } else {
            pMeta[i * 3 + 1] = Math.random() * Math.PI * 2;
            pSeed[i * 4] = Math.random() * Math.PI * 2;
            pSeed[i * 4 + 1] = (Math.random() - 0.5) * 0.45;
            pSeed[i * 4 + 2] = (Math.random() - 0.5) * 0.36;
            pSeed[i * 4 + 3] = 0.14 + Math.random() * 0.28;
            pPos[i * 3] = Math.cos(pSeed[i * 4]) * 3.45;
            pPos[i * 3 + 1] = 0.55;
            pPos[i * 3 + 2] = Math.sin(pSeed[i * 4]) * 2.65;
        }
    }

    const pGeo = track(new THREE.BufferGeometry());
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    pGeo.setAttribute('aSeed', new THREE.BufferAttribute(pSeed, 4));
    pGeo.setAttribute('aMeta', new THREE.BufferAttribute(pMeta, 3));
    pGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.3, 0), 5.0);

    const pMat = track(new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
            uTime: { value: 0 },
            uPixelRatio: { value: maxDpr },
            uQ0: { value: qubitCoords[0] },
            uQ1: { value: qubitCoords[1] },
            uQ2: { value: qubitCoords[2] },
            uBits: { value: new THREE.Vector3(1, 0, 1) },
            uEntangle: { value: 0 },
            uInterfere: { value: 0 },
            uCollapse: { value: 0 },
            uPulse: { value: 0 },
        },
        vertexShader: `
            attribute vec4 aSeed;
            attribute vec3 aMeta;
            uniform float uTime;
            uniform float uPixelRatio;
            uniform vec3 uQ0;
            uniform vec3 uQ1;
            uniform vec3 uQ2;
            uniform vec3 uBits;
            uniform float uEntangle;
            uniform float uInterfere;
            uniform float uCollapse;
            uniform float uPulse;
            varying float vAlpha;
            varying float vLime;

            void main() {
                vec3 p;
                float hot = 0.35;
                if (aMeta.x < 0.5) {
                    // Probability cloud orbiting its assigned qubit Bloch sphere
                    vec3 center = aMeta.y < 0.5 ? uQ0 : (aMeta.y < 1.5 ? uQ1 : uQ2);
                    float bit = aMeta.y < 0.5 ? uBits.x : (aMeta.y < 1.5 ? uBits.y : uBits.z);
                    float ang = aSeed.x + uTime * aSeed.w * (1.0 + uEntangle * 0.85);
                    float r = aSeed.z * (1.0 - uCollapse * 0.58 + uPulse * 0.16);
                    float yWave = aSeed.y * (0.95 - uEntangle * 0.55 - uCollapse * 0.72);
                    float poleY = mix(0.76, -0.76, bit);
                    vec3 cloudOff = vec3(cos(ang) * r, yWave, sin(ang) * r);
                    vec3 poleOff = vec3(cos(ang) * 0.22, poleY + yWave * 0.18, sin(ang) * 0.22);
                    p = center + mix(cloudOff, poleOff, uCollapse * 0.86);
                    hot = clamp(0.35 + uEntangle * 0.35 + uCollapse * 0.65 + uPulse * 0.4, 0.0, 1.0);
                } else {
                    // Quantum circuit interference stream
                    float a = aSeed.x + uTime * aSeed.w * (1.0 + uInterfere * 0.7);
                    float rx = 3.45 + aSeed.y;
                    float rz = 2.65 + aSeed.z;
                    float wave = sin(a * 6.0 - uTime * 2.4) * (0.14 + uInterfere * 0.48);
                    p = vec3(cos(a) * rx, 0.55 + sin(a) * 0.35 + wave, sin(a) * rz);
                    float crest = abs(sin(a * 3.0 - uTime * 1.2));
                    hot = clamp(0.25 + uInterfere * crest * 0.95 + uPulse * 0.35, 0.0, 1.0);
                }

                vec4 mv = modelViewMatrix * vec4(p, 1.0);
                float depth = max(-mv.z, 1.0);
                gl_PointSize = aMeta.z * uPixelRatio * (1.0 + uPulse * 0.35 + uCollapse * 0.25) * (20.0 / depth);
                gl_Position = projectionMatrix * mv;
                vAlpha = clamp(0.45 + hot * 0.42 - uCollapse * aMeta.x * 0.22, 0.0, 1.0);
                vLime = hot;
            }
        `,
        fragmentShader: `
            varying float vAlpha;
            varying float vLime;
            void main() {
                float d = length(gl_PointCoord - vec2(0.5));
                if (d > 0.5) discard;
                float glow = exp(-d * d * 26.0) + 0.34 * exp(-d * d * 5.5);
                vec3 col = mix(vec3(0.94, 0.94, 0.94), vec3(0.80, 1.00, 0.00), vLime);
                gl_FragColor = vec4(col * glow, glow * vAlpha);
            }
        `,
    }));
    const particles = new THREE.Points(pGeo, pMat);
    root.add(particles);

    function resize() {
        const w = window.innerWidth;
        const h = window.innerHeight;
        const pr = Math.min(window.devicePixelRatio || 1, 1.5);
        camera.aspect = w / h;
        baseCamDist = w < 640 ? 9.6 : 7.1;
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

    let entangleBlend = 0;
    let interfereBlend = 0;
    let collapseBlend = 0;

    function renderFrame(dt) {
        if (!paused) {
            simTime += dt;
            stageTimer += dt;
            if (stageTimer >= STAGE_DURATION) {
                enterStage(stageIndex + 1, false);
            }
        }

        // Gate pulse ring decays even when paused for responsive buttons
        const pulseDt = paused ? dt * (pulseEnergy > 0.005 || pulseRadius > 0 ? 1 : 0) : dt;
        if (pulseEnergy > 0.001) pulseEnergy = Math.max(0, pulseEnergy - pulseDt * 1.15);
        if (pulseRadius > 0) {
            pulseRadius += pulseDt * 2.2;
            if (pulseRadius > 1.75) pulseRadius = 0;
        }

        // Smooth stage factor blending (also progresses cleanly when user clicks Next Gate / Measure while paused)
        const lerpRate = Math.min(1, dt * 3.6);
        entangleBlend += ((stageIndex === 1 ? 1 : 0) - entangleBlend) * lerpRate;
        interfereBlend += ((stageIndex === 2 ? 1 : 0) - interfereBlend) * lerpRate;
        collapseBlend += ((stageIndex === 3 ? 1 : 0) - collapseBlend) * lerpRate;

        // Smooth camera orbit + subtle pointer parallax
        pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 4.2);
        pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 4.2);

        if (!orbit.dragging) {
            orbit.velYaw *= Math.pow(0.06, dt);
            orbit.velPitch *= Math.pow(0.06, dt);
            orbit.yaw += orbit.velYaw;
            orbit.pitch = Math.max(-0.92, Math.min(0.92, orbit.pitch + orbit.velPitch));
            if (!paused) {
                orbit.yaw += dt * 0.04;
            }
        } else {
            orbit.velYaw *= 0.6;
            orbit.velPitch *= 0.6;
        }

        const viewYaw = orbit.yaw + pointer.x * 0.16;
        const viewPitch = orbit.pitch - pointer.y * 0.1;
        camera.position.set(
            Math.sin(viewYaw) * Math.cos(viewPitch) * baseCamDist,
            Math.sin(viewPitch) * baseCamDist + 0.18,
            Math.cos(viewYaw) * Math.cos(viewPitch) * baseCamDist,
        );
        camera.lookAt(0, 0.05, 0);

        // Update 3 Bloch spheres & state vector arrows
        const bits = currentBits();
        const winIdx = currentBitIndex();
        for (let i = 0; i < qubits.length; i += 1) {
            const q = qubits[i];
            let targetTheta = Math.PI / 2;
            let targetPhi = simTime * 1.45 + i * 0.7;

            if (stageIndex === 0) {
                targetTheta = Math.PI / 2;
                targetPhi = simTime * 1.55 + i * 0.85;
            } else if (stageIndex === 1) {
                targetTheta = Math.PI / 2;
                targetPhi = simTime * 2.15;
            } else if (stageIndex === 2) {
                targetTheta = bits[i] === 1 ? Math.PI * 0.68 : Math.PI * 0.32;
                targetPhi = simTime * 1.9 + (i % 2 === 0 ? 0 : Math.PI * 0.5);
            } else {
                targetTheta = bits[i] === 1 ? Math.PI : 0.0;
                targetPhi = q.phi;
            }

            q.theta += (targetTheta - q.theta) * Math.min(1, dt * 4.5);
            const dPhi = targetPhi - q.phi;
            q.phi += dPhi * Math.min(1, dt * 4.2);

            const sx = Math.sin(q.theta) * Math.cos(q.phi);
            const sy = Math.cos(q.theta);
            const sz = Math.sin(q.theta) * Math.sin(q.phi);
            tmpVec.set(sx, sy, sz).normalize();
            q.arrowGroup.quaternion.setFromUnitVectors(upAxis, tmpVec);

            q.glow.quaternion.copy(camera.quaternion);
            q.pulseRing.quaternion.copy(camera.quaternion);
            if (pulseRadius > 0) {
                q.pulseRing.visible = true;
                q.pulseRing.scale.setScalar(0.8 + pulseRadius * 0.95);
            } else {
                q.pulseRing.visible = false;
            }
        }

        sharedShellMat.uniforms.uLimeMix.value = 0.25 + entangleBlend * 0.45 + interfereBlend * 0.35 + collapseBlend * 0.55;
        sharedGlowMat.uniforms.uBoost.value = pulseEnergy * 0.9 + collapseBlend * 0.55;
        gateRingMat.uniforms.uAlpha.value = pulseRadius > 0 ? Math.max(0, (1 - pulseRadius / 1.75) * pulseEnergy * 0.9) : 0;

        // Entanglement bridges
        const bridgeStrength = Math.max(0.08, entangleBlend * 0.95 + interfereBlend * 0.65 + pulseEnergy * 0.28 - collapseBlend * 0.4);
        for (const bm of bridges) {
            bm.uniforms.uTime.value = simTime;
            bm.uniforms.uStrength.value = Math.max(0.04, bridgeStrength);
        }

        // Update 8-state amplitude histogram bars
        computeTargetProbs(stageIndex, targetProbs);
        for (let i = 0; i < 8; i += 1) {
            currentProbs[i] += (targetProbs[i] - currentProbs[i]) * Math.min(1, dt * 5.2);
            const p = currentProbs[i];
            const h = 0.05 + Math.pow(Math.max(0, p), 0.72) * 1.05;
            const b = bars[i];
            b.mesh.scale.y = h;
            b.cap.position.y = barBaseY + h + 0.02;

            const emphasis = stageIndex === 3 ? (i === winIdx ? 1.0 : 0.05) : Math.min(1, p * 1.45);
            b.mat.color.copy(colDim).lerp(colLime, emphasis * 0.9);
            b.mat.opacity = 0.42 + emphasis * 0.56;
            b.capMat.color.copy(colSilver).lerp(colLime, emphasis);
            b.capMat.opacity = 0.25 + emphasis * 0.75;
        }

        // GPU particle uniforms
        pMat.uniforms.uTime.value = simTime;
        pMat.uniforms.uBits.value.set(bits[0], bits[1], bits[2]);
        pMat.uniforms.uEntangle.value = entangleBlend;
        pMat.uniforms.uInterfere.value = interfereBlend;
        pMat.uniforms.uCollapse.value = collapseBlend;
        pMat.uniforms.uPulse.value = pulseEnergy;

        renderer.render(scene, camera);
    }

    function needsAnimation() {
        let barsSettling = false;
        for (let i = 0; i < 8; i += 1) {
            if (Math.abs(currentProbs[i] - targetProbs[i]) > 0.004) {
                barsSettling = true;
                break;
            }
        }
        const settling = barsSettling || pulseEnergy > 0.005 || pulseRadius > 0
            || Math.abs((stageIndex === 1 ? 1 : 0) - entangleBlend) > 0.01
            || Math.abs((stageIndex === 2 ? 1 : 0) - interfereBlend) > 0.01
            || Math.abs((stageIndex === 3 ? 1 : 0) - collapseBlend) > 0.01;
        return !paused || settling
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

    window.addEventListener('pagehide', () => {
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
    }, { once: true });

    // Initial composed frame
    fireGatePulse(0.65);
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

    function draw() {
        rafId = 0;
        if (document.hidden) return;
        if (!paused) {
            t += 0.02;
            stageTimer += 0.016;
            if (stageTimer >= STAGE_DURATION) enterStage(stageIndex + 1, false);
        }

        ctx.fillStyle = '#0a0a0a';
        ctx.fillRect(0, 0, w, h);

        const cx = w / 2;
        const cy = h / 2;
        const spread = Math.min(w * 0.28, 260);
        const nodes = [
            [cx - spread, cy - 20],
            [cx, cy - Math.min(h * 0.28, 175)],
            [cx + spread, cy - 20],
        ];
        const bits = currentBits();

        ctx.strokeStyle = stageIndex === 1 || stageIndex === 2 ? 'rgba(204,255,0,0.45)' : 'rgba(240,240,240,0.18)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(nodes[0][0], nodes[0][1]);
        ctx.lineTo(nodes[1][0], nodes[1][1]);
        ctx.lineTo(nodes[2][0], nodes[2][1]);
        ctx.stroke();

        nodes.forEach(([nx, ny], i) => {
            const r = Math.min(w, h) * 0.08;
            ctx.beginPath();
            ctx.arc(nx, ny, r, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(240,240,240,0.32)';
            ctx.stroke();

            const ang = stageIndex === 3 ? (bits[i] ? Math.PI / 2 : -Math.PI / 2) : t * 1.4 + i;
            ctx.beginPath();
            ctx.moveTo(nx, ny);
            ctx.lineTo(nx + Math.cos(ang) * r * 0.85, ny + Math.sin(ang) * r * 0.85);
            ctx.strokeStyle = '#ccff00';
            ctx.lineWidth = 2;
            ctx.stroke();
        });

        const probs = new Float32Array(8);
        computeTargetProbs(stageIndex, probs);
        const barW = Math.min(w * 0.055, 36);
        const gap = 8;
        const startX = cx - (8 * barW + 7 * gap) / 2;
        const baseY = h - 78;
        for (let i = 0; i < 8; i += 1) {
            const bh = 6 + probs[i] * 64;
            ctx.fillStyle = probs[i] > 0.25 ? '#ccff00' : 'rgba(240,240,240,0.28)';
            ctx.fillRect(startX + i * (barW + gap), baseY - bh, barW, bh);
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
