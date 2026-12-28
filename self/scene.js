/**
 * Interactive Three.js perimeter-lattice scene for /self/.
 * Falls back cleanly to a minimal Canvas 2D renderer if WebGL or the CDN is unavailable.
 */

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

const canvas = document.getElementById('scene');
const pulseBtn = document.getElementById('pulseBtn');
const toggleBtn = document.getElementById('toggleBtn');
const statusEl = document.getElementById('sceneStatus');

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let paused = reduceMotion;
let pulseStrength = 0;
let pulseWave = -2;

function updateToggleUi() {
    if (!toggleBtn) return;
    toggleBtn.textContent = paused ? '[ Resume ]' : '[ Pause ]';
    toggleBtn.setAttribute('aria-pressed', paused ? 'true' : 'false');
    if (statusEl) statusEl.textContent = paused ? 'Animation paused' : 'Animation running';
}

function triggerPulse() {
    pulseStrength = 1.0;
    pulseWave = -1.6;
}

function setPaused(next) {
    paused = next;
    updateToggleUi();
}

updateToggleUi();

if (pulseBtn) pulseBtn.addEventListener('click', triggerPulse);
if (toggleBtn) toggleBtn.addEventListener('click', () => setPaused(!paused));

window.addEventListener('pointerdown', (e) => {
    if (e.target.closest('a, button')) return;
    triggerPulse();
});

window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest('a, button')) return;
    if (e.code === 'Space') {
        e.preventDefault();
        setPaused(!paused);
    } else if (e.key === 'p' || e.key === 'P') {
        triggerPulse();
    }
});

const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
window.addEventListener('pointermove', (e) => {
    pointer.tx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
    pointer.ty = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
}, { passive: true });

async function startThree() {
    const THREE = await import(THREE_URL);

    const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x0a0a0a, 1);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0a0a0a, 0.085);

    const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 60);
    camera.position.set(0, 0.25, 6.4);

    const root = new THREE.Group();
    scene.add(root);

    // 1. Inner obsidian core with custom GLSL Fresnel rim shader
    const coreGeo = new THREE.IcosahedronGeometry(1.52, 2);
    const coreMat = new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 },
            uPulse: { value: 0 },
            uColorBase: { value: new THREE.Color(0x0d0f0b) },
            uColorRim: { value: new THREE.Color(0xccff00) },
        },
        vertexShader: `
            varying vec3 vNormal;
            varying vec3 vViewPos;
            void main() {
                vNormal = normalize(normalMatrix * normal);
                vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
                vViewPos = -mvPos.xyz;
                gl_Position = projectionMatrix * mvPos;
            }
        `,
        fragmentShader: `
            uniform float uTime;
            uniform float uPulse;
            uniform vec3 uColorBase;
            uniform vec3 uColorRim;
            varying vec3 vNormal;
            varying vec3 vViewPos;
            void main() {
                vec3 n = normalize(vNormal);
                vec3 v = normalize(vViewPos);
                float fresnel = pow(1.0 - max(dot(n, v), 0.0), 3.1);
                float sheen = 0.04 * sin(n.y * 10.0 + uTime * 1.4);
                float boost = 0.42 + uPulse * 0.72;
                vec3 col = uColorBase + uColorRim * fresnel * boost + uColorRim * max(sheen, 0.0) * 0.25;
                gl_FragColor = vec4(col, 1.0);
            }
        `,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    root.add(coreMesh);

    // 2. Breathing geodesic defense lattice with shockwave vertex ripple
    const latticeGeo = new THREE.IcosahedronGeometry(2.16, 3);
    const posAttr = latticeGeo.attributes.position;
    const basePositions = new Float32Array(posAttr.array.length);
    basePositions.set(posAttr.array);

    const latticeMat = new THREE.MeshBasicMaterial({
        color: 0xccff00,
        wireframe: true,
        transparent: true,
        opacity: 0.22,
    });
    const latticeMesh = new THREE.Mesh(latticeGeo, latticeMat);
    root.add(latticeMesh);

    // Crisp outer structural shell edges
    const shellGeo = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(2.68, 1));
    const shellMat = new THREE.LineBasicMaterial({
        color: 0xf0f0f0,
        transparent: true,
        opacity: 0.14,
    });
    const shellLines = new THREE.LineSegments(shellGeo, shellMat);
    root.add(shellLines);

    // 3. Three gyroscopic telemetry rings + orbiting signal nodes
    const ringConfigs = [
        { radius: 3.15, tiltX: 1.08, tiltY: 0.25, speed: 0.29, color: 0xccff00, opacity: 0.42 },
        { radius: 3.62, tiltX: 0.52, tiltY: -0.78, speed: -0.19, color: 0xf0f0f0, opacity: 0.18 },
        { radius: 4.05, tiltX: 1.38, tiltY: 0.92, speed: 0.13, color: 0xccff00, opacity: 0.22 },
    ];
    const rings = [];
    const nodeGeo = new THREE.SphereGeometry(0.055, 12, 12);

    for (const cfg of ringConfigs) {
        const pivot = new THREE.Group();
        pivot.rotation.set(cfg.tiltX, cfg.tiltY, 0);

        const torus = new THREE.Mesh(
            new THREE.TorusGeometry(cfg.radius, 0.009, 8, 140),
            new THREE.MeshBasicMaterial({
                color: cfg.color,
                transparent: true,
                opacity: cfg.opacity,
            }),
        );
        pivot.add(torus);

        const nodeCount = 2;
        for (let i = 0; i < nodeCount; i += 1) {
            const angle = (Math.PI * 2 * i) / nodeCount;
            const node = new THREE.Mesh(
                nodeGeo,
                new THREE.MeshBasicMaterial({ color: 0xccff00 }),
            );
            node.position.set(Math.cos(angle) * cfg.radius, Math.sin(angle) * cfg.radius, 0);
            pivot.add(node);
        }

        root.add(pivot);
        rings.push({ pivot, speed: cfg.speed });
    }

    // 4. Depth-attenuated circular GLSL particle shell (1,400 points)
    const count = 1400;
    const pPositions = new Float32Array(count * 3);
    const pSizes = new Float32Array(count);
    const pPhases = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
        const u = Math.random();
        const v = Math.random();
        const theta = u * 2.0 * Math.PI;
        const phi = Math.acos(2.0 * v - 1.0);
        const r = 3.2 + Math.pow(Math.random(), 0.7) * 5.8;
        pPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        pPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
        pPositions[i * 3 + 2] = r * Math.cos(phi);
        pSizes[i] = 1.6 + Math.random() * 2.8;
        pPhases[i] = Math.random() * Math.PI * 2;
    }

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    pGeo.setAttribute('aSize', new THREE.BufferAttribute(pSizes, 1));
    pGeo.setAttribute('aPhase', new THREE.BufferAttribute(pPhases, 1));

    const pMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
            uTime: { value: 0 },
            uPulse: { value: 0 },
            uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        },
        vertexShader: `
            attribute float aSize;
            attribute float aPhase;
            uniform float uTime;
            uniform float uPulse;
            uniform float uPixelRatio;
            varying float vAlpha;
            void main() {
                vec3 p = position;
                float drift = sin(uTime * 0.45 + aPhase) * 0.14;
                p += normalize(p) * (drift + uPulse * 0.25);
                vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
                gl_PointSize = aSize * uPixelRatio * (18.0 / max(-mvPos.z, 1.0));
                gl_Position = projectionMatrix * mvPos;
                vAlpha = 0.26 + 0.34 * (0.5 + 0.5 * sin(uTime * 1.1 + aPhase)) + uPulse * 0.25;
            }
        `,
        fragmentShader: `
            varying float vAlpha;
            void main() {
                float d = length(gl_PointCoord - vec2(0.5));
                if (d > 0.5) discard;
                float soft = smoothstep(0.5, 0.08, d);
                vec3 col = mix(vec3(0.94, 0.94, 0.94), vec3(0.8, 1.0, 0.0), smoothstep(0.35, 0.0, d));
                gl_FragColor = vec4(col, soft * vAlpha);
            }
        `,
    });
    const particles = new THREE.Points(pGeo, pMat);
    scene.add(particles);

    function resize() {
        const w = window.innerWidth;
        const h = window.innerHeight;
        const pr = Math.min(window.devicePixelRatio || 1, 2);
        camera.aspect = w / h;
        camera.position.z = w < 640 ? 7.8 : 6.4;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(pr);
        renderer.setSize(w, h);
        pMat.uniforms.uPixelRatio.value = pr;
    }
    window.addEventListener('resize', resize);
    resize();

    let simTime = 0;
    let lastNow = performance.now();

    function renderFrame(dt) {
        if (!paused) {
            simTime += dt;
            pulseStrength = Math.max(0, pulseStrength - dt * 0.85);
            if (pulseWave > -1.9) {
                pulseWave += dt * 4.4;
                if (pulseWave > 3.2) pulseWave = -2.0;
            }
        }

        // Smooth pointer-damped camera parallax
        pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 3.5);
        pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 3.5);
        camera.position.x = pointer.x * 0.85;
        camera.position.y = 0.25 - pointer.y * 0.58;
        camera.lookAt(0, 0, 0);

        // Rotate core, lattice, shell, rings, particles
        coreMesh.rotation.y = simTime * 0.16;
        coreMesh.rotation.x = Math.sin(simTime * 0.12) * 0.18;
        latticeMesh.rotation.y = -simTime * 0.11;
        latticeMesh.rotation.z = simTime * 0.05;
        shellLines.rotation.y = simTime * 0.06;
        shellLines.rotation.x = -simTime * 0.04;
        particles.rotation.y = simTime * 0.032;

        for (const r of rings) {
            r.pivot.rotation.z += dt * (paused ? 0 : r.speed);
        }

        // Displace geodesic lattice vertices smoothly + shockwave band
        const arr = posAttr.array;
        for (let i = 0; i < arr.length; i += 3) {
            const bx = basePositions[i];
            const by = basePositions[i + 1];
            const bz = basePositions[i + 2];
            const len = Math.sqrt(bx * bx + by * by + bz * bz) || 1;
            const nx = bx / len;
            const ny = by / len;
            const nz = bz / len;

            const breathe = Math.sin(simTime * 1.15 + bx * 1.6 + by * 1.2 + bz * 1.4) * 0.055;
            const band = pulseWave > -1.9
                ? Math.exp(-Math.pow((ny * 1.6 - pulseWave) * 2.2, 2)) * pulseStrength * 0.36
                : 0;
            const disp = 1 + (breathe + band) / len;
            arr[i] = bx * disp;
            arr[i + 1] = by * disp;
            arr[i + 2] = bz * disp;
        }
        posAttr.needsUpdate = true;

        latticeMat.opacity = 0.2 + pulseStrength * 0.24;
        shellMat.opacity = 0.13 + pulseStrength * 0.16;
        coreMat.uniforms.uTime.value = simTime;
        coreMat.uniforms.uPulse.value = pulseStrength;
        pMat.uniforms.uTime.value = simTime;
        pMat.uniforms.uPulse.value = pulseStrength;

        renderer.render(scene, camera);
    }

    // Draw initial frame immediately (important when prefers-reduced-motion starts paused)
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
    const pts = Array.from({ length: 120 }, () => ({
        a: Math.random() * Math.PI * 2,
        r: 0.22 + Math.random() * 0.34,
        s: 0.002 + Math.random() * 0.004,
        sz: 1 + Math.random() * 2,
    }));

    function resize() {
        w = canvas.width = window.innerWidth;
        h = canvas.height = window.innerHeight;
    }
    window.addEventListener('resize', resize);
    resize();

    function draw() {
        if (!paused) {
            t += 0.012;
            pulseStrength = Math.max(0, pulseStrength - 0.02);
        }
        ctx.fillStyle = '#0a0a0a';
        ctx.fillRect(0, 0, w, h);

        const cx = w / 2;
        const cy = h / 2;
        const baseR = Math.min(w, h) * 0.28;

        for (let i = 0; i < 3; i += 1) {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(t * (0.25 + i * 0.1) * (i % 2 ? -1 : 1));
            ctx.scale(1, 0.42 + i * 0.16);
            ctx.beginPath();
            ctx.arc(0, 0, baseR * (1 + i * 0.16 + pulseStrength * 0.08), 0, Math.PI * 2);
            ctx.strokeStyle = i === 1 ? 'rgba(240,240,240,0.18)' : `rgba(204,255,0,${0.25 + pulseStrength * 0.3})`;
            ctx.lineWidth = 1.2;
            ctx.stroke();
            ctx.restore();
        }

        for (const p of pts) {
            if (!paused) p.a += p.s;
            const px = cx + Math.cos(p.a) * Math.min(w, h) * p.r;
            const py = cy + Math.sin(p.a * 1.1) * Math.min(w, h) * p.r * 0.72;
            ctx.fillStyle = 'rgba(204,255,0,0.45)';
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

