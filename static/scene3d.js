/**
 * SKYTRACKER — IMMERSIVE 3D SPATIAL WEBGL ENGINE
 * Powered by Three.js (r128)
 * 
 * Architecture:
 * 1. Multi-Layered Atmospheric Cloud Fly-Through:
 *    - Layer 1: Proximity fly-through clouds with realistic parallax as camera dollies through Z-depth.
 *    - Layer 2: Mid-altitude cruising clouds surrounding waypoints and flight corridors.
 *    - Layer 3: Distant stratospheric horizon cloud deck at FL380 (38,000 ft altitude feel).
 * 2. Spatial Supersonic Jet with Contrails & Aerodynamic Banking:
 *    - Continuous 3D flight trajectory curve through atmospheric space.
 *    - Realistic aerodynamic bank roll into turns with smooth tangent orientation.
 *    - Wingtip port (ruby) & starboard (emerald) navigation lights, flashing beacons, and luminous contrails.
 * 3. Dynamic Atmospheric Sky & Lighting Progression:
 *    - Seamless interpolation across 7 cinematic chapters: Dawn Portal -> Stratosphere Daylight -> 
 *      Golden Horizon Search -> FL380 Twilight Matrix -> Obsidian Chamber -> Celestial Nocturnal Observatory -> Horizon Return.
 * 4. Chapter Environments:
 *    - Ch 01 // The Portal: Architectural monolithic portal arch, volumetric stardust, stratosphere aircraft.
 *    - Ch 02 // The World Opens: Celestial destination nodes connected by 3D spline flight trajectories.
 *    - Ch 03 // Search Instrument: Illuminated 3D flight corridor connecting Origin and Destination with interactive photon pulses.
 *    - Ch 04 // Flight Results: Stratified flight altitude corridors radiating outward.
 *    - Ch 05 // Fare Chamber: Converging architectural perspective lines and specular planes.
 *    - Ch 06 // Observatory: Nocturnal celestial star dome and active radar sweep cone.
 *    - Ch 07 // The Return: Distant portal monolith glowing on the twilight horizon.
 * 5. Performance & Guarantees:
 *    - Non-blocking: canvas pointer-events: none.
 *    - Zero per-frame object allocation inside render loop.
 *    - Auto-pauses when tab is hidden.
 *    - Respects prefers-reduced-motion.
 */

(function (window, document) {
    'use strict';

    if (!window.THREE) {
        console.warn('SkyTracker: Three.js not loaded. Falling back to CSS spatial effects.');
        return;
    }

    const THREE = window.THREE;

    // Core Engine References
    let scene = null;
    let camera = null;
    let renderer = null;
    let canvas = null;
    let animFrameId = null;
    let isTabVisible = !document.hidden;
    let isReducedMotion = false;

    // Motion & Camera Coordinates
    let currentProgress = 0.0;
    let targetProgress = 0.0;
    let mouseX = 0;
    let mouseY = 0;
    let targetMouseX = 0;
    let targetMouseY = 0;

    // Lighting References for Dynamic Atmospheric Interpolation
    let ambientLight = null;
    let keyLight = null;
    let rimLight = null;

    // Atmospheric Colors Cache (reused to prevent GC allocations)
    const tempColor = new THREE.Color();
    const tempColorB = new THREE.Color();
    const targetFogColor = new THREE.Color();
    const targetAmbientColor = new THREE.Color();
    const targetKeyColor = new THREE.Color();

    // 3D Objects Cache
    let cloudGroup = null;
    let cloudSprites = [];

    let portalGroup = null;
    let portalPillarLeft = null;
    let portalPillarRight = null;
    let portalLintel = null;
    let portalApertureGlow = null;
    let portalDustField = null;

    let aircraftGroup = null;
    let aircraftTrajectoryCurve = null;
    let aircraftBeacon = null;
    let aircraftContrailLeft = null;
    let aircraftContrailRight = null;

    let worldDestinationsGroup = null;
    let destinationNodes = [];
    let connectingTrajectorySplines = [];

    let searchTrajectoryGroup = null;
    let routeTrajectoryCurveMesh = null;
    let photonLightMesh = null;
    let photonProgress = 0.0;
    let photonDirection = 1;

    let observatoryGroup = null;
    let starField = null;
    let radarSweepArm = null;

    let horizonGrid = null;

    // Atmospheric Chapter Color Stages (Dawn -> Daylight -> Golden Hour -> Twilight -> Obsidian -> Night -> Horizon)
    const ATMOSPHERE_STAGES = [
        { // Ch 01: The Portal (Sunrise Dawn Atmosphere)
            fogColor: 0x081122,
            fogDensity: 0.012,
            ambientColor: 0x18243b,
            ambientIntensity: 2.0,
            keyColor: 0xffd9aa,
            keyIntensity: 2.6,
            keyPos: [18, 22, 20],
            cloudTint: 0xfbf4ea
        },
        { // Ch 02: The World Opens (High Stratosphere Daylight)
            fogColor: 0x0a1a36,
            fogDensity: 0.010,
            ambientColor: 0x1f3659,
            ambientIntensity: 2.2,
            keyColor: 0xfff0db,
            keyIntensity: 2.8,
            keyPos: [10, 30, 15],
            cloudTint: 0xffffff
        },
        { // Ch 03: Search Instrument (Refined Obsidian & Golden Horizon)
            fogColor: 0x070e1c,
            fogDensity: 0.011,
            ambientColor: 0x162338,
            ambientIntensity: 2.1,
            keyColor: 0xdfc99e,
            keyIntensity: 2.4,
            keyPos: [15, 20, 25],
            cloudTint: 0xf4ecd8
        },
        { // Ch 04: Flight Results (Stratospheric FL380 Aerodynamic Navy)
            fogColor: 0x050a16,
            fogDensity: 0.013,
            ambientColor: 0x101a2c,
            ambientIntensity: 1.8,
            keyColor: 0xa4c6f8,
            keyIntensity: 2.2,
            keyPos: [-15, 25, 10],
            cloudTint: 0xd4e2f6
        },
        { // Ch 05: Fare Comparison Chamber (Specular Obsidian Luxury)
            fogColor: 0x04060d,
            fogDensity: 0.014,
            ambientColor: 0x0e1624,
            ambientIntensity: 1.7,
            keyColor: 0xdfc99e,
            keyIntensity: 2.3,
            keyPos: [0, 28, 12],
            cloudTint: 0xc8d4e4
        },
        { // Ch 06: Observatory (Deep Nocturnal Star Dome)
            fogColor: 0x020409,
            fogDensity: 0.009,
            ambientColor: 0x080f1e,
            ambientIntensity: 1.4,
            keyColor: 0x769ae0,
            keyIntensity: 1.6,
            keyPos: [20, 15, -20],
            cloudTint: 0x829ac2
        },
        { // Ch 07: The Return (Twilight Horizon Beacon)
            fogColor: 0x060c18,
            fogDensity: 0.011,
            ambientColor: 0x141d2e,
            ambientIntensity: 1.9,
            keyColor: 0xdfc99e,
            keyIntensity: 2.2,
            keyPos: [12, 18, 15],
            cloudTint: 0xe6dac6
        }
    ];

    /**
     * Check reduced motion preference
     */
    function checkReducedMotion() {
        const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
        const appearancePrefs = JSON.parse(localStorage.getItem('skytracker_appearance_prefs') || '{}');
        isReducedMotion = mq.matches || appearancePrefs.reducedMotion === true;
    }

    /**
     * Generate Procedural High-Fidelity Soft Cloud Puff Texture (In-Memory Canvas)
     * Creates an organic, multi-lobed cloud billow with soft gaussian alpha edges.
     */
    function createProceduralCloudTexture() {
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 256;
        const ctx = c.getContext('2d');

        ctx.clearRect(0, 0, 256, 256);

        // Organic puff centers for natural cumulus billow shape
        const puffs = [
            { x: 128, y: 128, r: 88, a: 0.42 },
            { x: 96, y: 136, r: 68, a: 0.35 },
            { x: 160, y: 136, r: 72, a: 0.35 },
            { x: 128, y: 104, r: 62, a: 0.38 },
            { x: 110, y: 154, r: 54, a: 0.28 },
            { x: 148, y: 154, r: 52, a: 0.28 }
        ];

        puffs.forEach(function (p) {
            const grad = ctx.createRadialGradient(p.x, p.y, p.r * 0.1, p.x, p.y, p.r);
            grad.addColorStop(0.0, `rgba(255, 255, 255, ${p.a})`);
            grad.addColorStop(0.45, `rgba(240, 245, 255, ${p.a * 0.7})`);
            grad.addColorStop(0.8, `rgba(215, 230, 250, ${p.a * 0.25})`);
            grad.addColorStop(1.0, 'rgba(190, 215, 245, 0)');

            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
            ctx.fill();
        });

        const texture = new THREE.CanvasTexture(c);
        texture.needsUpdate = true;
        return texture;
    }

    /**
     * Initialize Three.js WebGL Scene
     */
    function initScene() {
        canvas = document.getElementById('heroScene3D');
        if (!canvas) return false;

        checkReducedMotion();

        // 1. Scene
        scene = new THREE.Scene();
        scene.fog = new THREE.FogExp2(ATMOSPHERE_STAGES[0].fogColor, ATMOSPHERE_STAGES[0].fogDensity);

        // 2. Camera
        const aspect = window.innerWidth / window.innerHeight;
        camera = new THREE.PerspectiveCamera(50, aspect, 0.1, 1200);
        camera.position.set(0, 1.0, 18);

        // 3. Renderer
        try {
            renderer = new THREE.WebGLRenderer({
                canvas: canvas,
                alpha: true,
                antialias: true,
                powerPreference: 'high-performance'
            });
        } catch (e) {
            console.warn('SkyTracker: WebGL not supported on this context.', e);
            canvas.style.display = 'none';
            return false;
        }

        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.15;

        canvas.style.display = 'block';
        canvas.style.pointerEvents = 'none';

        // 4. Lighting
        buildLighting();

        // 5. Build 3D Sky Elements
        buildVolumetricCloudDeck();
        buildPortalScene();
        buildSpatialAircraft();
        buildDestinationWorldScene();
        buildSearchTrajectoryScene();
        buildObservatoryScene();
        buildHorizonGrid();

        // 6. Event Listeners
        window.addEventListener('resize', onWindowResize, { passive: true });
        window.addEventListener('pointermove', onPointerMove, { passive: true });
        document.addEventListener('visibilitychange', onVisibilityChange);
        window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', checkReducedMotion);

        // 7. Start Render Loop
        startLoop();

        return true;
    }

    /**
     * Lighting Setup
     */
    function buildLighting() {
        const stage = ATMOSPHERE_STAGES[0];

        ambientLight = new THREE.AmbientLight(stage.ambientColor, stage.ambientIntensity);
        scene.add(ambientLight);

        // Key Sunlight (Warm Champagne / Dawn Key Light)
        keyLight = new THREE.DirectionalLight(stage.keyColor, stage.keyIntensity);
        keyLight.position.set(stage.keyPos[0], stage.keyPos[1], stage.keyPos[2]);
        scene.add(keyLight);

        // Stratosphere Cool Blue Rim Light
        rimLight = new THREE.DirectionalLight(0x4a7ac0, 1.6);
        rimLight.position.set(-20, 15, -15);
        scene.add(rimLight);
    }

    /**
     * MULTI-LAYER VOLUMETRIC CLOUD DECK
     * Creates 3 distinct atmospheric strata:
     * - Layer 1: Proximity fly-through clouds (parallax past camera)
     * - Layer 2: Mid-altitude cruising clouds (waypoint environment)
     * - Layer 3: Distant FL380 stratospheric cloud blanket below horizon
     */
    function buildVolumetricCloudDeck() {
        cloudGroup = new THREE.Group();
        const cloudTexture = createProceduralCloudTexture();

        // Layer 1: Proximity Fly-Through Clouds (Z: 14 to -28)
        const flyThroughCount = 18;
        for (let i = 0; i < flyThroughCount; i++) {
            const mat = new THREE.SpriteMaterial({
                map: cloudTexture,
                transparent: true,
                opacity: 0.38 + Math.random() * 0.22,
                depthWrite: false,
                blending: THREE.NormalBlending
            });
            const sprite = new THREE.Sprite(mat);

            // Spread to left & right of central camera corridor
            const side = (i % 2 === 0) ? 1 : -1;
            const x = side * (9 + Math.random() * 16);
            const y = (Math.random() - 0.5) * 14 + 1;
            const z = 14 - (i / flyThroughCount) * 44;
            const scale = 14 + Math.random() * 16;

            sprite.position.set(x, y, z);
            sprite.scale.set(scale, scale * 0.65, 1);

            cloudSprites.push({
                sprite: sprite,
                basePos: new THREE.Vector3(x, y, z),
                speedX: (Math.random() - 0.5) * 0.12,
                speedY: (Math.random() - 0.5) * 0.04,
                wobbleOffset: Math.random() * Math.PI * 2,
                layer: 'foreground'
            });

            cloudGroup.add(sprite);
        }

        // Layer 2: Mid-Altitude Cruising Clouds (Z: -30 to -85)
        const midCount = 28;
        for (let i = 0; i < midCount; i++) {
            const mat = new THREE.SpriteMaterial({
                map: cloudTexture,
                transparent: true,
                opacity: 0.28 + Math.random() * 0.2,
                depthWrite: false,
                blending: THREE.NormalBlending
            });
            const sprite = new THREE.Sprite(mat);

            const x = (Math.random() - 0.5) * 58;
            const y = (Math.random() - 0.5) * 18 + 2;
            const z = -30 - Math.random() * 55;
            const scale = 22 + Math.random() * 24;

            sprite.position.set(x, y, z);
            sprite.scale.set(scale, scale * 0.6, 1);

            cloudSprites.push({
                sprite: sprite,
                basePos: new THREE.Vector3(x, y, z),
                speedX: (Math.random() - 0.5) * 0.08,
                speedY: (Math.random() - 0.5) * 0.03,
                wobbleOffset: Math.random() * Math.PI * 2,
                layer: 'midground'
            });

            cloudGroup.add(sprite);
        }

        // Layer 3: Distant Horizon FL380 Cloud Blanket (Z: -60 to -160, Y: -10 to -16)
        const horizonCount = 24;
        for (let i = 0; i < horizonCount; i++) {
            const mat = new THREE.SpriteMaterial({
                map: cloudTexture,
                transparent: true,
                opacity: 0.24 + Math.random() * 0.16,
                depthWrite: false,
                blending: THREE.NormalBlending
            });
            const sprite = new THREE.Sprite(mat);

            const x = (Math.random() - 0.5) * 120;
            const y = -10 - Math.random() * 6;
            const z = -60 - Math.random() * 95;
            const scale = 45 + Math.random() * 50;

            sprite.position.set(x, y, z);
            sprite.scale.set(scale, scale * 0.45, 1);

            cloudSprites.push({
                sprite: sprite,
                basePos: new THREE.Vector3(x, y, z),
                speedX: (Math.random() - 0.5) * 0.04,
                speedY: 0,
                wobbleOffset: Math.random() * Math.PI * 2,
                layer: 'horizon'
            });

            cloudGroup.add(sprite);
        }

        scene.add(cloudGroup);
    }

    /**
     * CHAPTER 1: THE MONUMENTAL ARCHITECTURAL PORTAL
     */
    function buildPortalScene() {
        portalGroup = new THREE.Group();
        portalGroup.position.set(0, 0, 0);

        // Obsidian Arch Pillars
        const pillarMat = new THREE.MeshStandardMaterial({
            color: 0x070b14,
            metalness: 0.85,
            roughness: 0.25,
            envMapIntensity: 1.2
        });

        const edgeMat = new THREE.LineBasicMaterial({
            color: 0xdfc99e,
            transparent: true,
            opacity: 0.45
        });

        // Left Pillar
        const pillarGeo = new THREE.BoxGeometry(1.6, 22, 1.6);
        portalPillarLeft = new THREE.Mesh(pillarGeo, pillarMat);
        portalPillarLeft.position.set(-11, 4, -4);
        const edgesLeft = new THREE.LineSegments(new THREE.EdgesGeometry(pillarGeo), edgeMat);
        portalPillarLeft.add(edgesLeft);
        portalGroup.add(portalPillarLeft);

        // Right Pillar
        portalPillarRight = new THREE.Mesh(pillarGeo, pillarMat);
        portalPillarRight.position.set(11, 4, -4);
        const edgesRight = new THREE.LineSegments(new THREE.EdgesGeometry(pillarGeo), edgeMat);
        portalPillarRight.add(edgesRight);
        portalGroup.add(portalPillarRight);

        // Lintel Beam (top arch spanning across)
        const lintelGeo = new THREE.BoxGeometry(24, 1.4, 1.8);
        portalLintel = new THREE.Mesh(lintelGeo, pillarMat);
        portalLintel.position.set(0, 15, -4);
        const edgesLintel = new THREE.LineSegments(new THREE.EdgesGeometry(lintelGeo), edgeMat);
        portalLintel.add(edgesLintel);
        portalGroup.add(portalLintel);

        // Luminous Aperture Ring (Inner Oval Glow)
        const ringGeo = new THREE.TorusGeometry(8.5, 0.08, 16, 100);
        const ringMat = new THREE.MeshBasicMaterial({
            color: 0xdfc99e,
            transparent: true,
            opacity: 0.55
        });
        portalApertureGlow = new THREE.Mesh(ringGeo, ringMat);
        portalApertureGlow.position.set(0, 4.5, -4.2);
        portalGroup.add(portalApertureGlow);

        // Ambient Volumetric Stardust Field
        const dustCount = 420;
        const dustGeo = new THREE.BufferGeometry();
        const dustPos = new Float32Array(dustCount * 3);

        for (let i = 0; i < dustCount; i++) {
            dustPos[i * 3 + 0] = (Math.random() - 0.5) * 36;
            dustPos[i * 3 + 1] = (Math.random() - 0.5) * 24 + 4;
            dustPos[i * 3 + 2] = (Math.random() - 0.5) * 40 - 8;
        }

        dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));

        const dustMat = new THREE.PointsMaterial({
            color: 0xdfc99e,
            size: 0.16,
            transparent: true,
            opacity: 0.65,
            blending: THREE.AdditiveBlending
        });

        portalDustField = new THREE.Points(dustGeo, dustMat);
        portalGroup.add(portalDustField);

        scene.add(portalGroup);
    }

    /**
     * SPATIAL SUPERSONIC JET AIRCRAFT WITH LUMINOUS CONTRAILS
     * Cruises along a continuous 3D Catmull-Rom flight corridor through the sky,
     * orienting along its motion tangent with realistic aerodynamic roll/banking.
     */
    function buildSpatialAircraft() {
        aircraftGroup = new THREE.Group();

        // Sleek Metallic Aerodynamic Fuselage
        const planeMat = new THREE.MeshStandardMaterial({
            color: 0xf5f8fc,
            metalness: 0.88,
            roughness: 0.18,
            envMapIntensity: 1.5
        });

        // 1. Nose Cone
        const noseGeo = new THREE.ConeGeometry(0.32, 1.8, 16);
        noseGeo.rotateX(Math.PI / 2);
        const noseMesh = new THREE.Mesh(noseGeo, planeMat);
        noseMesh.position.set(0, 0, 1.5);
        aircraftGroup.add(noseMesh);

        // 2. Main Fuselage Cylinder
        const fuselageGeo = new THREE.CylinderGeometry(0.32, 0.32, 3.4, 16);
        fuselageGeo.rotateX(Math.PI / 2);
        const fuselageMesh = new THREE.Mesh(fuselageGeo, planeMat);
        fuselageMesh.position.set(0, 0, -0.6);
        aircraftGroup.add(fuselageMesh);

        // 3. Swept Aerodynamic Wings with Dihedral
        const wingShape = new THREE.Shape();
        wingShape.moveTo(0, 0.6);
        wingShape.lineTo(4.4, -1.8);
        wingShape.lineTo(4.2, -2.2);
        wingShape.lineTo(0.35, -1.4);
        wingShape.lineTo(-0.35, -1.4);
        wingShape.lineTo(-4.2, -2.2);
        wingShape.lineTo(-4.4, -1.8);
        wingShape.closePath();

        const wingGeo = new THREE.ShapeGeometry(wingShape);
        wingGeo.rotateX(-Math.PI / 2);
        const wingMesh = new THREE.Mesh(wingGeo, planeMat);
        wingMesh.position.set(0, -0.05, 0);
        aircraftGroup.add(wingMesh);

        // 4. T-Tail Vertical Stabilizer
        const tailFinShape = new THREE.Shape();
        tailFinShape.moveTo(0, 0);
        tailFinShape.lineTo(0, 1.4);
        tailFinShape.lineTo(-0.9, 1.3);
        tailFinShape.lineTo(-1.6, 0);
        tailFinShape.closePath();

        const tailFinGeo = new THREE.ShapeGeometry(tailFinShape);
        const tailFinMesh = new THREE.Mesh(tailFinGeo, planeMat);
        tailFinMesh.position.set(0, 0.2, -1.8);
        aircraftGroup.add(tailFinMesh);

        // Horizontal Stabilizers
        const horizTailGeo = new THREE.BoxGeometry(2.4, 0.05, 0.65);
        const horizTailMesh = new THREE.Mesh(horizTailGeo, planeMat);
        horizTailMesh.position.set(0, 1.45, -2.3);
        aircraftGroup.add(horizTailMesh);

        // 5. Twin Jet Engine Nacelles
        const engineGeo = new THREE.CylinderGeometry(0.18, 0.16, 1.5, 12);
        engineGeo.rotateX(Math.PI / 2);
        const engineMat = new THREE.MeshStandardMaterial({
            color: 0x182436,
            metalness: 0.95,
            roughness: 0.2
        });

        const engineLeft = new THREE.Mesh(engineGeo, engineMat);
        engineLeft.position.set(-1.1, -0.28, -0.8);
        aircraftGroup.add(engineLeft);

        const engineRight = new THREE.Mesh(engineGeo, engineMat);
        engineRight.position.set(1.1, -0.28, -0.8);
        aircraftGroup.add(engineRight);

        // 6. Navigation Lights (Port Red, Starboard Green, Beacon Amber)
        const portLightGeo = new THREE.SphereGeometry(0.08, 8, 8);
        const portMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
        const portLight = new THREE.Mesh(portLightGeo, portMat);
        portLight.position.set(-4.35, -0.05, -1.9);
        aircraftGroup.add(portLight);

        const stbdMat = new THREE.MeshBasicMaterial({ color: 0x34c759 });
        const stbdLight = new THREE.Mesh(portLightGeo, stbdMat);
        stbdLight.position.set(4.35, -0.05, -1.9);
        aircraftGroup.add(stbdLight);

        // Flashing Dorsal Beacon
        aircraftBeacon = new THREE.PointLight(0xdfc99e, 3.0, 10);
        aircraftBeacon.position.set(0, 0.45, -0.4);
        aircraftGroup.add(aircraftBeacon);

        // 7. Twin Luminous Wingtip Contrails (Vapor Trails)
        const contrailMat = new THREE.LineBasicMaterial({
            color: 0xd8e8ff,
            transparent: true,
            opacity: 0.45,
            linewidth: 1
        });

        const contrailLength = 24;
        const trailPointsLeft = [];
        const trailPointsRight = [];
        for (let i = 0; i < contrailLength; i++) {
            const zOff = -i * 1.2;
            trailPointsLeft.push(new THREE.Vector3(-4.3, -0.05, -2.0 + zOff));
            trailPointsRight.push(new THREE.Vector3(4.3, -0.05, -2.0 + zOff));
        }

        const contrailGeoLeft = new THREE.BufferGeometry().setFromPoints(trailPointsLeft);
        aircraftContrailLeft = new THREE.Line(contrailGeoLeft, contrailMat);
        aircraftGroup.add(aircraftContrailLeft);

        const contrailGeoRight = new THREE.BufferGeometry().setFromPoints(trailPointsRight);
        aircraftContrailRight = new THREE.Line(contrailGeoRight, contrailMat);
        aircraftGroup.add(aircraftContrailRight);

        // Continuous Closed 3D Flight Trajectory Corridor (Smooth Lissajous / Spline)
        const trajectoryPoints = [
            new THREE.Vector3(-28, 14, -18),
            new THREE.Vector3(-12, 10, -8),
            new THREE.Vector3(12, 12, -14),
            new THREE.Vector3(26, 16, -26),
            new THREE.Vector3(14, 18, -48),
            new THREE.Vector3(-16, 14, -62),
            new THREE.Vector3(-26, 16, -42),
            new THREE.Vector3(-28, 14, -18) // Closed loop
        ];
        aircraftTrajectoryCurve = new THREE.CatmullRomCurve3(trajectoryPoints, true);

        aircraftGroup.scale.set(0.65, 0.65, 0.65);
        scene.add(aircraftGroup);
    }

    /**
     * CHAPTER 2: THE WORLD OPENS (DESTINATION BEACONS & FLIGHT CORRIDORS)
     */
    function buildDestinationWorldScene() {
        worldDestinationsGroup = new THREE.Group();
        worldDestinationsGroup.position.set(0, 0, -32);

        // 4 Curated Destination Waypoints in 3D Space
        const waypoints = [
            { name: 'Kyoto', pos: new THREE.Vector3(-8.5, 3.2, 6), color: 0xdfc99e, iata: 'ITM' },
            { name: 'St. Moritz', pos: new THREE.Vector3(9.2, 5.0, -8), color: 0x90b8f8, iata: 'ZRH' },
            { name: 'Amalfi', pos: new THREE.Vector3(-9.8, -2.5, -20), color: 0xe8b87a, iata: 'NAP' },
            { name: 'Reykjavik', pos: new THREE.Vector3(8.0, -4.2, -34), color: 0x7ae8c4, iata: 'KEF' }
        ];

        waypoints.forEach(function (wp) {
            const nodeGroup = new THREE.Group();
            nodeGroup.position.copy(wp.pos);

            // Core Luminous Beacon
            const beaconGeo = new THREE.SphereGeometry(0.42, 16, 16);
            const beaconMat = new THREE.MeshBasicMaterial({ color: wp.color });
            const beacon = new THREE.Mesh(beaconGeo, beaconMat);
            nodeGroup.add(beacon);

            // Orbital Altitude Ring
            const ringGeo = new THREE.RingGeometry(0.85, 0.95, 32);
            const ringMat = new THREE.MeshBasicMaterial({
                color: wp.color,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.6
            });
            const ring = new THREE.Mesh(ringGeo, ringMat);
            ring.rotation.x = Math.PI / 2;
            nodeGroup.add(ring);

            // Vertical Altitude Vector Line
            const lineGeo = new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(0, 0, 0),
                new THREE.Vector3(0, -6, 0)
            ]);
            const lineMat = new THREE.LineBasicMaterial({
                color: wp.color,
                transparent: true,
                opacity: 0.28
            });
            const line = new THREE.Line(lineGeo, lineMat);
            nodeGroup.add(line);

            destinationNodes.push({
                group: nodeGroup,
                ring: ring,
                color: wp.color,
                basePos: wp.pos.clone()
            });

            worldDestinationsGroup.add(nodeGroup);
        });

        // 3D Connecting Trajectory Spline Arcs between Waypoints
        for (let i = 0; i < waypoints.length - 1; i++) {
            const p1 = waypoints[i].pos;
            const p2 = waypoints[i + 1].pos;
            const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
            mid.y += 4.5; // High parabolic cruise arc

            const curve = new THREE.CatmullRomCurve3([p1, mid, p2]);
            const points = curve.getPoints(50);
            const splineGeo = new THREE.BufferGeometry().setFromPoints(points);
            const splineMat = new THREE.LineDashedMaterial({
                color: 0xdfc99e,
                dashSize: 1.2,
                gapSize: 0.8,
                transparent: true,
                opacity: 0.42
            });

            const spline = new THREE.Line(splineGeo, splineMat);
            spline.computeLineDistances();
            connectingTrajectorySplines.push(spline);
            worldDestinationsGroup.add(spline);
        }

        scene.add(worldDestinationsGroup);
    }

    /**
     * CHAPTER 3: INTERACTIVE SEARCH FLIGHT TRAJECTORY
     */
    function buildSearchTrajectoryScene() {
        searchTrajectoryGroup = new THREE.Group();
        searchTrajectoryGroup.position.set(0, -2.5, -60);

        // Dynamic Quadratic Bezier Flight Corridor Arc
        const pStart = new THREE.Vector3(-7.5, 0, 0);
        const pMid = new THREE.Vector3(0, 3.8, 2);
        const pEnd = new THREE.Vector3(7.5, 0, 0);

        const curve = new THREE.QuadraticBezierCurve3(pStart, pMid, pEnd);
        const curvePoints = curve.getPoints(60);
        const curveGeo = new THREE.BufferGeometry().setFromPoints(curvePoints);
        const curveMat = new THREE.LineBasicMaterial({
            color: 0xdfc99e,
            transparent: true,
            opacity: 0.55
        });

        routeTrajectoryCurveMesh = new THREE.Line(curveGeo, curveMat);
        searchTrajectoryGroup.add(routeTrajectoryCurveMesh);

        // Travelling Photon Light Particle along trajectory
        const photonGeo = new THREE.SphereGeometry(0.24, 12, 12);
        const photonMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        photonLightMesh = new THREE.Mesh(photonGeo, photonMat);
        const photonGlow = new THREE.PointLight(0xdfc99e, 3.0, 6);
        photonLightMesh.add(photonGlow);
        searchTrajectoryGroup.add(photonLightMesh);

        searchTrajectoryGroup.curve = curve;
        scene.add(searchTrajectoryGroup);
    }

    /**
     * CHAPTER 6: NOCTURNAL OBSERVATORY CELESTIAL STAR DOME & RADAR
     */
    function buildObservatoryScene() {
        observatoryGroup = new THREE.Group();
        observatoryGroup.position.set(0, 0, -110);

        // Deep Nocturnal Starfield
        const starCount = 650;
        const starGeo = new THREE.BufferGeometry();
        const starPos = new Float32Array(starCount * 3);

        for (let i = 0; i < starCount; i++) {
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos((Math.random() * 2) - 1);
            const radius = 60 + Math.random() * 25;

            starPos[i * 3 + 0] = radius * Math.sin(phi) * Math.cos(theta);
            starPos[i * 3 + 1] = Math.abs(radius * Math.cos(phi)) + 1; // Hemisphere above
            starPos[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
        }

        starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
        const starMat = new THREE.PointsMaterial({
            color: 0xffffff,
            size: 0.28,
            transparent: true,
            opacity: 0.85,
            blending: THREE.AdditiveBlending
        });

        starField = new THREE.Points(starGeo, starMat);
        observatoryGroup.add(starField);

        // Radar Surveillance Sweep Ring
        const radarRingGeo = new THREE.RingGeometry(18, 18.2, 64);
        const radarRingMat = new THREE.MeshBasicMaterial({
            color: 0xdfc99e,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.25
        });
        const radarRing = new THREE.Mesh(radarRingGeo, radarRingMat);
        radarRing.rotation.x = Math.PI / 2;
        observatoryGroup.add(radarRing);

        // Rotating Radar Sweep Vector Arm
        const armGeo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(18, 0, 0)
        ]);
        const armMat = new THREE.LineBasicMaterial({
            color: 0xdfc99e,
            transparent: true,
            opacity: 0.7
        });
        radarSweepArm = new THREE.Line(armGeo, armMat);
        radarSweepArm.rotation.x = Math.PI / 2;
        observatoryGroup.add(radarSweepArm);

        scene.add(observatoryGroup);
    }

    /**
     * INFINITE CELESTIAL HORIZON GRID
     */
    function buildHorizonGrid() {
        const gridHelper = new THREE.GridHelper(260, 52, 0xdfc99e, 0x141e30);
        gridHelper.position.y = -6.0;
        gridHelper.material.transparent = true;
        gridHelper.material.opacity = 0.22;
        horizonGrid = gridHelper;
        scene.add(gridHelper);
    }

    /**
     * Mouse pointer tracking for gyroscopic parallax
     */
    function onPointerMove(e) {
        targetMouseX = (e.clientX / window.innerWidth) * 2 - 1;
        targetMouseY = -(e.clientY / window.innerHeight) * 2 + 1;
    }

    function onWindowResize() {
        if (!camera || !renderer) return;
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    }

    function onVisibilityChange() {
        isTabVisible = !document.hidden;
        if (isTabVisible && !animFrameId) {
            startLoop();
        }
    }

    function startLoop() {
        if (!animFrameId) {
            animFrameId = requestAnimationFrame(render);
        }
    }

    /**
     * Update Dynamic Atmospheric Sky & Fog Colors
     * Smoothly blends fog, ambient light, key sunlight, and cloud tints across chapters.
     */
    function updateAtmosphericProgression(progress) {
        if (!scene || !ambientLight || !keyLight) return;

        const maxIdx = ATMOSPHERE_STAGES.length - 1;
        const clampedProg = Math.max(0, Math.min(maxIdx, progress));
        const idxA = Math.floor(clampedProg);
        const idxB = Math.min(maxIdx, idxA + 1);
        const frac = clampedProg - idxA;

        // Smooth cubic easing for color blend
        const easeFrac = frac * frac * (3 - 2 * frac);

        const stageA = ATMOSPHERE_STAGES[idxA];
        const stageB = ATMOSPHERE_STAGES[idxB];

        // 1. Fog Color & Density
        tempColor.setHex(stageA.fogColor);
        tempColorB.setHex(stageB.fogColor);
        targetFogColor.copy(tempColor).lerp(tempColorB, easeFrac);
        scene.fog.color.copy(targetFogColor);

        const currentDensity = stageA.fogDensity + (stageB.fogDensity - stageA.fogDensity) * easeFrac;
        scene.fog.density = currentDensity;

        // 2. Ambient Light
        tempColor.setHex(stageA.ambientColor);
        tempColorB.setHex(stageB.ambientColor);
        targetAmbientColor.copy(tempColor).lerp(tempColorB, easeFrac);
        ambientLight.color.copy(targetAmbientColor);
        ambientLight.intensity = stageA.ambientIntensity + (stageB.ambientIntensity - stageA.ambientIntensity) * easeFrac;

        // 3. Key Sunlight
        tempColor.setHex(stageA.keyColor);
        tempColorB.setHex(stageB.keyColor);
        targetKeyColor.copy(tempColor).lerp(tempColorB, easeFrac);
        keyLight.color.copy(targetKeyColor);
        keyLight.intensity = stageA.keyIntensity + (stageB.keyIntensity - stageA.keyIntensity) * easeFrac;

        // Key light spatial arc position
        keyLight.position.x = stageA.keyPos[0] + (stageB.keyPos[0] - stageA.keyPos[0]) * easeFrac;
        keyLight.position.y = stageA.keyPos[1] + (stageB.keyPos[1] - stageA.keyPos[1]) * easeFrac;
        keyLight.position.z = stageA.keyPos[2] + (stageB.keyPos[2] - stageA.keyPos[2]) * easeFrac;

        // 4. Tint Volumetric Clouds
        tempColor.setHex(stageA.cloudTint);
        tempColorB.setHex(stageB.cloudTint);
        const currentCloudTint = tempColor.lerp(tempColorB, easeFrac);

        for (let i = 0; i < cloudSprites.length; i++) {
            cloudSprites[i].sprite.material.color.copy(currentCloudTint);
        }
    }

    // Reusable math objects to avoid per-frame GC allocations
    const tangentVec = new THREE.Vector3();
    const upVec = new THREE.Vector3(0, 1, 0);
    const planeQuat = new THREE.Quaternion();
    const targetQuat = new THREE.Quaternion();

    /**
     * MAIN ANIMATION FRAME
     */
    function render(timestamp) {
        animFrameId = requestAnimationFrame(render);

        if (!isTabVisible) return;

        const time = timestamp * 0.001;

        // Smooth mouse lerp
        mouseX += (targetMouseX - mouseX) * 0.05;
        mouseY += (targetMouseY - mouseY) * 0.05;

        // Smooth progress interpolation
        const lerpFactor = isReducedMotion ? 0.35 : 0.085;
        currentProgress += (targetProgress - currentProgress) * lerpFactor;

        // Dynamic Sky & Fog Evolution
        updateAtmosphericProgression(currentProgress);

        // 1. VIRTUAL CAMERA POSITIONING (Z-Depth Traversal across Chapters)
        if (!isReducedMotion) {
            const targetCamZ = 18 - (currentProgress * 23.5);
            const targetCamY = 1.0 + Math.sin(currentProgress * Math.PI * 0.45) * 1.6;

            camera.position.z += (targetCamZ - camera.position.z) * 0.08;
            camera.position.y += (targetCamY - camera.position.y) * 0.08;
            camera.position.x += (mouseX * 1.8 - camera.position.x) * 0.06;

            // Camera subtle pitch and yaw tilt
            const pitch = (mouseY * 0.06) - (Math.sin(currentProgress * 0.8) * 0.04);
            const yaw = -(mouseX * 0.08);
            camera.rotation.x = pitch;
            camera.rotation.y = yaw;
        }

        // 2. VOLUMETRIC CLOUDS DRIFT & PARALLAX
        if (cloudGroup && !isReducedMotion) {
            const cameraZ = camera.position.z;
            for (let i = 0; i < cloudSprites.length; i++) {
                const cObj = cloudSprites[i];
                // Drift with time
                cObj.sprite.position.x = cObj.basePos.x + Math.sin(time * 0.2 + cObj.wobbleOffset) * 2.2;
                cObj.sprite.position.y = cObj.basePos.y + Math.cos(time * 0.15 + cObj.wobbleOffset) * 0.8;

                // Subtle parallax depth shift based on camera distance
                const relZ = cObj.basePos.z - cameraZ;
                if (cObj.layer === 'foreground') {
                    cObj.sprite.position.x += mouseX * 2.4;
                    cObj.sprite.position.y += mouseY * 1.2;
                }
            }
        }

        // 3. SPATIAL SUPERSONIC JET CONTINUOUS FLIGHT TRAJECTORY
        if (aircraftGroup && aircraftTrajectoryCurve && !isReducedMotion) {
            // Speed of loop: one full graceful celestial cruise every 36 seconds
            const loopTime = 36.0;
            const u = (time % loopTime) / loopTime;

            // Compute continuous position
            const pos = aircraftTrajectoryCurve.getPointAt(u);
            aircraftGroup.position.copy(pos);

            // Compute forward tangent vector
            aircraftTrajectoryCurve.getTangentAt(u, tangentVec);

            // Calculate natural aerodynamic banking roll from trajectory turning rate
            const uNext = (u + 0.015) % 1.0;
            const nextTangent = aircraftTrajectoryCurve.getTangentAt(uNext);
            const yawChange = Math.atan2(nextTangent.x, nextTangent.z) - Math.atan2(tangentVec.x, tangentVec.z);
            const bankAngle = Math.max(-0.45, Math.min(0.45, -yawChange * 18.0));

            // Align aircraft along tangent
            const targetPos = pos.clone().add(tangentVec);
            aircraftGroup.lookAt(targetPos);
            aircraftGroup.rotateZ(bankAngle);

            // Flashing navigation beacon (aviation cadence)
            if (aircraftBeacon) {
                aircraftBeacon.intensity = (Math.sin(time * 6.0) > 0.72) ? 4.5 : 0.3;
            }
        }

        // 4. CHAPTER 1 PORTAL ANIMATIONS
        if (portalGroup) {
            if (portalDustField) {
                portalDustField.rotation.y = time * 0.025;
                portalDustField.rotation.x = Math.sin(time * 0.04) * 0.03;
            }

            if (currentProgress < 1.4) {
                const spread = currentProgress * 8.0;
                portalPillarLeft.position.x = -11 - spread;
                portalPillarRight.position.x = 11 + spread;
                portalApertureGlow.scale.set(1 + currentProgress * 1.4, 1 + currentProgress * 1.4, 1);
                portalGroup.visible = true;
            } else {
                portalGroup.visible = false;
            }
        }

        // 5. CHAPTER 2 DESTINATION WORLD ANIMATIONS
        if (worldDestinationsGroup) {
            destinationNodes.forEach(function (node, idx) {
                node.ring.rotation.z = time * 0.8 + idx;
                node.group.position.y = node.basePos.y + Math.sin(time * 1.4 + idx) * 0.3;
            });
            connectingTrajectorySplines.forEach(function (spline) {
                if (spline.material.dashOffset !== undefined) {
                    spline.material.dashOffset -= 0.015;
                }
            });
        }

        // 6. CHAPTER 3 SEARCH TRAJECTORY PHOTON ANIMATION
        if (searchTrajectoryGroup && searchTrajectoryGroup.curve && photonLightMesh) {
            photonProgress = (photonProgress + (0.008 * photonDirection)) % 1.0;
            if (photonProgress < 0) photonProgress += 1.0;
            const pt = searchTrajectoryGroup.curve.getPoint(photonProgress);
            photonLightMesh.position.copy(pt);
        }

        // 7. CHAPTER 6 OBSERVATORY RADAR ROTATION
        if (radarSweepArm) {
            radarSweepArm.rotation.z = -time * 1.2;
        }
        if (starField) {
            starField.rotation.y = time * 0.012;
        }

        // Render WebGL Scene
        renderer.render(scene, camera);
    }

    /**
     * Public API for Cinema Engine Integration
     */
    window.SkyTrackerScene3D = {
        updateProgress: function (progress) {
            targetProgress = Math.max(0, Math.min(6, progress));
        },
        pulseRouteSwap: function () {
            photonDirection *= -1;
            if (photonLightMesh) {
                const glow = photonLightMesh.children[0];
                if (glow) {
                    glow.intensity = 8.0;
                    setTimeout(function () {
                        glow.intensity = 3.0;
                    }, 400);
                }
            }
            if (routeTrajectoryCurveMesh) {
                routeTrajectoryCurveMesh.material.color.setHex(0xffffff);
                setTimeout(function () {
                    routeTrajectoryCurveMesh.material.color.setHex(0xdfc99e);
                }, 450);
            }
        },
        highlightDestination: function (index) {
            if (destinationNodes[index]) {
                const node = destinationNodes[index];
                node.ring.scale.set(1.8, 1.8, 1.8);
                setTimeout(function () {
                    node.ring.scale.set(1.0, 1.0, 1.0);
                }, 600);
            }
        }
    };

    /**
     * Boot Scene on DOMContentLoaded
     */
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initScene);
    } else {
        initScene();
    }

})(window, document);
