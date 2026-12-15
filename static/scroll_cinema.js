/**
 * SKYTRACKER — IMMERSIVE SCROLL CINEMA ENGINE
 * Motion-First, 3D Spatial Travel Experience
 * 
 * Architecture:
 * 1. Virtual Camera Rig: Drives 3D perspective, z-depth travel, pitch, and field of view.
 * 2. Continuous Scroll Physics: Momentum accumulator, lerp interpolation, trackpad / touch gesture support.
 * 3. 7 Connected Chapters:
 *    - CH 01 // THE PORTAL: Monumental architectural archway with cruising aircraft & Kyoto dawn vista.
 *    - CH 02 // THE WORLD OPENS: Spatial destination terrain with interactive corridor portals.
 *    - CH 03 // SEARCH INSTRUMENT: Floating silica glass radar console with dynamic SVG route trajectory.
 *    - CH 04 // FLIGHT RESULTS IN MOTION: Live offer cards with choreographed arrivals & airline identity.
 *    - CH 05 // FARE COMPARISON CHAMBER: Multi-provider arbitrage matrix in an architectural sanctum.
 *    - CH 06 // PRICE TRACKING OBSERVATORY: Starlit nocturnal observatory with active radar telemetry.
 *    - CH 07 // THE RETURN: Minimal closing pavilion echoing the portal with global chronometers.
 * 4. Non-Intrusive Inner Scroll: Transparently allows sub-containers (results / comparison) to scroll naturally.
 * 5. Reduced-Motion Graceful Degradation: Soft fades without spatial distortion for accessibility.
 */

(function (window, document) {
    'use strict';

    // State & Constants
    const TOTAL_CHAPTERS = 7;
    const CHAPTER_IDS = [
        'chapter-portal',
        'chapter-world',
        'chapter-search',
        'chapter-results',
        'chapter-compare',
        'chapter-tracking',
        'chapter-return'
    ];

    const CHAPTER_LABELS = [
        '01 // DISCOVER THE SKY',
        '02 // EXPLORE DESTINATIONS',
        '03 // SEARCH FLIGHTS',
        '04 // FLIGHT RESULTS',
        '05 // FARE COMPARISON',
        '06 // PRICE TRACKING',
        '07 // JOURNEY ONWARD'
    ];

    let currentTargetProgress = 0.0;
    let currentRenderProgress = 0.0;
    let isAnimating = false;
    let isTouchActive = false;
    let touchStartY = 0;
    let touchLastY = 0;
    let touchVelocity = 0;
    let isReducedMotion = false;
    let animFrameId = null;

    let wheelSettleTimeout = null;
    let wheelVelocityTracker = 0;
    let lastWheelTime = Date.now();

    // DOM Elements Cache
    let viewportEl = null;
    let cameraEl = null;
    let hudScrubberEl = null;
    let hudProgressBar = null;
    let chapterNodes = [];
    let hudPillNodes = [];

    // Pre-calculated Backdrop Imagery per Chapter
    const CHAPTER_BACKDROPS = [
        '/static/images/kyoto.jpg',     // 01 The Portal
        '/static/images/kyoto.jpg',     // 02 The World Opens
        '/static/images/stmoritz.jpg',  // 03 Search Instrument
        '/static/images/stmoritz.jpg',  // 04 Flight Results
        '/static/images/amalfi.jpg',    // 05 Fare Chamber
        '/static/images/reykjavik.jpg', // 06 Observatory
        '/static/images/kyoto.jpg'      // 07 The Return
    ];

    /**
     * Check if user or system prefers reduced motion
     */
    function checkReducedMotion() {
        const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        const appearancePrefs = JSON.parse(localStorage.getItem('skytracker_appearance_prefs') || '{}');
        isReducedMotion = mediaQuery.matches || appearancePrefs.reducedMotion === true;
    }

    /**
     * Check if an event target is inside a scrollable sub-container that hasn't reached its scroll boundary
     */
    function isEventInsideScrollableContent(target, deltaY) {
        let el = target;
        while (el && el !== document.body && el !== document.documentElement) {
            // Check if element has vertical scrollbar and is scrollable
            const overflowY = window.getComputedStyle(el).overflowY;
            if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 4) {
                // If scrolling down and not at bottom, or scrolling up and not at top
                if (deltaY > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 4) {
                    return true;
                }
                if (deltaY < 0 && el.scrollTop > 4) {
                    return true;
                }
            }
            // Check form inputs or dropdowns
            if (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || 
                (el.classList && (el.classList.contains('airport-suggestions') || el.classList.contains('autocomplete-dropdown') || el.classList.contains('passenger-popover')))) {
                return true;
            }
            el = el.parentElement;
        }
        return false;
    }

    /**
     * Initialize DOM references and build Chapter HUD Scrubber
     */
    function initDOM() {
        viewportEl = document.getElementById('cinemaViewport');
        cameraEl = document.getElementById('cinemaCamera');
        if (!viewportEl || !cameraEl) {
            const staleHud = document.getElementById('cinemaHudScrubber');
            if (staleHud) staleHud.remove();
            return false;
        }

        // Cache chapter nodes — map numeric chapter index to .cinema-layer data-chapter attribute
        chapterNodes = CHAPTER_IDS.map(function (_id, idx) {
            return document.querySelector('[data-chapter="' + idx + '"]');
        });

        // Build or bind Cinema HUD Scrubber
        buildCinemaHUD();

        // Connect SVG Route Trajectory dynamic drawing
        initSvgRouteTrajectory();

        // Connect Destination Card interactions with 3D engine
        initDestinationCardInteractions();

        return true;
    }

    /**
     * Build the floating right-edge vertical chapter navigation HUD
     */
    function buildCinemaHUD() {
        let existingHud = document.getElementById('cinemaHudScrubber');
        if (existingHud) {
            hudScrubberEl = existingHud;
        } else {
            hudScrubberEl = document.createElement('nav');
            hudScrubberEl.id = 'cinemaHudScrubber';
            hudScrubberEl.className = 'cinema-hud-scrubber';
            hudScrubberEl.setAttribute('aria-label', 'Cinema Chapter Navigation');

            const trackWrap = document.createElement('div');
            trackWrap.className = 'hud-track-wrap';

            hudProgressBar = document.createElement('div');
            hudProgressBar.className = 'hud-progress-bar';
            trackWrap.appendChild(hudProgressBar);

            const pillsList = document.createElement('div');
            pillsList.className = 'hud-pills-list';

            CHAPTER_LABELS.forEach(function (label, idx) {
                const pill = document.createElement('button');
                pill.type = 'button';
                pill.className = 'hud-chapter-pill' + (idx === 0 ? ' active' : '');
                pill.setAttribute('data-chapter-index', idx);
                pill.setAttribute('aria-label', 'Jump to ' + label);

                const dot = document.createElement('span');
                dot.className = 'hud-pill-dot';

                const tooltip = document.createElement('span');
                tooltip.className = 'hud-pill-tooltip font-mono';
                tooltip.textContent = label;

                pill.appendChild(dot);
                pill.appendChild(tooltip);

                pill.addEventListener('click', function () {
                    jumpToChapter(idx);
                });

                pillsList.appendChild(pill);
            });

            hudScrubberEl.appendChild(trackWrap);
            hudScrubberEl.appendChild(pillsList);
            document.body.appendChild(hudScrubberEl);
        }

        hudPillNodes = Array.from(hudScrubberEl.querySelectorAll('.hud-chapter-pill'));
        hudProgressBar = hudScrubberEl.querySelector('.hud-progress-bar');
    }

    /**
     * Jump virtual camera directly to a given chapter index
     */
    function jumpToChapter(index, instant) {
        if (index < 0) index = 0;
        if (index > TOTAL_CHAPTERS - 1) index = TOTAL_CHAPTERS - 1;
        currentTargetProgress = index;
        if (instant) {
            currentRenderProgress = index;
            applySceneTransforms(index);
            updateHudScrubber(index);
            if (window.SkyTrackerScene3D && window.SkyTrackerScene3D.updateProgress) {
                window.SkyTrackerScene3D.updateProgress(index);
            }
        } else {
            startAnimationLoop();
        }
    }

    /**
     * Handle mouse wheel and trackpad scroll events
     */
    function onWheel(e) {
        // If event is inside a scrollable child that has more content to scroll, let it scroll naturally
        if (isEventInsideScrollableContent(e.target, e.deltaY)) {
            return;
        }

        e.preventDefault();

        const now = Date.now();
        const timeDiff = Math.max(1, now - lastWheelTime);
        lastWheelTime = now;

        // Normalize delta based on deltaMode (pixels, lines, pages)
        let delta = e.deltaY;
        if (e.deltaMode === 1) delta *= 32; // Line mode
        if (e.deltaMode === 2) delta *= 400; // Page mode

        wheelVelocityTracker = delta / timeDiff;

        // Smooth normalized sensitivity (0.0016 per pixel)
        const sensitivity = 0.0016;
        currentTargetProgress += delta * sensitivity;

        // Clamp between 0 and TOTAL_CHAPTERS - 1
        currentTargetProgress = Math.max(0, Math.min(TOTAL_CHAPTERS - 1, currentTargetProgress));

        startAnimationLoop();

        // Gentle non-intrusive alignment only after extended user rest (1000ms) and when close to a chapter boundary (< 0.18)
        if (wheelSettleTimeout) {
            clearTimeout(wheelSettleTimeout);
        }
        wheelSettleTimeout = setTimeout(function () {
            const nearest = Math.round(currentTargetProgress);
            if (Math.abs(currentTargetProgress - nearest) < 0.18) {
                currentTargetProgress = nearest;
                startAnimationLoop();
            }
        }, 1000);
    }

    /**
     * Handle keyboard navigation for accessibility
     */
    function onKeyDown(e) {
        // Ignore if user is typing in an active input field
        const activeTag = document.activeElement ? document.activeElement.tagName : '';
        if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
            return;
        }

        let handled = false;
        if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') {
            currentTargetProgress = Math.min(TOTAL_CHAPTERS - 1, Math.floor(currentRenderProgress + 1));
            handled = true;
        } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
            currentTargetProgress = Math.max(0, Math.ceil(currentRenderProgress - 1));
            handled = true;
        } else if (e.key === 'Home') {
            currentTargetProgress = 0;
            handled = true;
        } else if (e.key === 'End') {
            currentTargetProgress = TOTAL_CHAPTERS - 1;
            handled = true;
        }

        if (handled) {
            e.preventDefault();
            startAnimationLoop();
        }
    }

    /**
     * Touch navigation support for mobile & tablet
     */
    function onTouchStart(e) {
        if (e.touches.length !== 1) return;
        isTouchActive = true;
        touchStartY = e.touches[0].clientY;
        touchLastY = touchStartY;
        touchVelocity = 0;
    }

    function onTouchMove(e) {
        if (!isTouchActive || e.touches.length !== 1) return;
        const currentY = e.touches[0].clientY;
        const deltaY = touchLastY - currentY;
        touchVelocity = deltaY;
        touchLastY = currentY;

        // If inside scrollable container, allow native touch scrolling
        if (isEventInsideScrollableContent(e.target, deltaY)) {
            return;
        }

        // Apply smooth touch drag
        const touchSensitivity = 0.0028;
        currentTargetProgress += deltaY * touchSensitivity;
        currentTargetProgress = Math.max(0, Math.min(TOTAL_CHAPTERS - 1, currentTargetProgress));

        startAnimationLoop();
    }

    function onTouchEnd() {
        isTouchActive = false;
        // Apply slight inertial glide if swiped quickly
        if (Math.abs(touchVelocity) > 8) {
            const inertia = (touchVelocity / 180);
            currentTargetProgress += inertia;
            currentTargetProgress = Math.max(0, Math.min(TOTAL_CHAPTERS - 1, currentTargetProgress));
            startAnimationLoop();
        }
        // Magnetic settle on touch release
        setTimeout(function () {
            currentTargetProgress = Math.round(currentTargetProgress);
            startAnimationLoop();
        }, 120);
    }

    /**
     * Start the requestAnimationFrame rendering loop
     */
    function startAnimationLoop() {
        if (!isAnimating) {
            isAnimating = true;
            animFrameId = requestAnimationFrame(renderFrame);
        }
    }

    /**
     * Main Physics & Camera Rendering Frame
     */
    function renderFrame() {
        // Lerp interpolation (spring/friction physics)
        const lerpFactor = isReducedMotion ? 0.35 : 0.095;
        const diff = currentTargetProgress - currentRenderProgress;

        if (Math.abs(diff) < 0.0004) {
            currentRenderProgress = currentTargetProgress;
            isAnimating = false;
        } else {
            currentRenderProgress += diff * lerpFactor;
            animFrameId = requestAnimationFrame(renderFrame);
        }

        applySceneTransforms(currentRenderProgress);
        updateHudScrubber(currentRenderProgress);

        // Synchronize typography reveals tied to each chapter's settle point
        chapterNodes.forEach(function (chapter, idx) {
            if (!chapter) return;
            var isActive = chapter.classList.contains('cinema-chapter-active');
            if (!isActive) {
                chapter.style.setProperty('--reveal-alpha', '0');
                return;
            }
            var dist = idx - currentRenderProgress;
            var defer = idx === 0 ? 0.1 : (idx <= 2 ? 0.12 : 0.05);
            var alpha = 1 - Math.max(0, Math.min(1, (Math.abs(dist) - defer) * 0.4));
            chapter.style.setProperty('--reveal-alpha', String(Math.max(0, Math.min(1, alpha))));
        });

        // Synchronize WebGL 3D Virtual Camera & Spatial Objects
        if (window.SkyTrackerScene3D && window.SkyTrackerScene3D.updateProgress) {
            window.SkyTrackerScene3D.updateProgress(currentRenderProgress);
        }
    }

    /**
     * Compute and apply 3D transforms to Virtual Camera, Chapters, and Dynamic Backdrops
     */
    function applySceneTransforms(progress) {
        if (!cameraEl) return;

        const activeChapterFloat = progress; // 0.00 to 6.00
        const activeChapterIdx = Math.round(progress);

        // Update body data attribute for styling hooks
        document.documentElement.setAttribute('data-active-chapter', activeChapterIdx);

        // 1. VIRTUAL CAMERA COORDINATES
        if (!isReducedMotion) {
            // Camera traverses smoothly along Z with gentle orbital pitch/yaw, avoiding abrupt modulo jumps
            const cameraZ = progress * 32; // monotonic, steady forward progression
            const cameraPitch = Math.sin(progress * Math.PI) * 1.2; // subtle orbital pitch
            const cameraYaw = Math.cos(progress * Math.PI * 0.5) * 0.8;
            cameraEl.style.transform = `translate3d(0, 0, ${-cameraZ}px) rotateX(${cameraPitch}deg) rotateY(${cameraYaw}deg)`;
        } else {
            cameraEl.style.transform = 'none';
        }

        // 2. CHAPTER SPECIFIC 3D SPATIAL CHOREOGRAPHY
        chapterNodes.forEach(function (chapter, idx) {
            if (!chapter) return;

            // Distance from current camera progress:
            // dist = 0: dead center active
            // dist > 0: chapter is ahead of camera
            // dist < 0: chapter is behind camera
            const dist = idx - activeChapterFloat;
            const absDist = Math.abs(dist);

            // STRICT FOREGROUND CHAPTER ISOLATION (ZERO BLEED-THROUGH)
            // Active chapter foreground content is fully legible and interactive.
            // Outgoing chapter clears out cleanly before incoming chapter settles into view.
            // STRICT FOREGROUND CHAPTER ISOLATION (ZERO BLEED-THROUGH, ZERO BLACK DEAD ZONE)
            // Chapters with absDist >= 1.0 are completely out of view frustum: strictly hidden & inert.
            if (absDist >= 1.0) {
                chapter.style.visibility = 'hidden';
                chapter.style.pointerEvents = 'none';
                chapter.style.opacity = '0';
                chapter.classList.remove('cinema-chapter-active');
                return;
            }

            // Visible only within active transition corridor (absDist < 1.0)
            chapter.style.visibility = 'visible';

            // Pointer events & focus strictly granted only to the settled active scene
            const isSettledActive = (absDist <= 0.20);
            if (isSettledActive) {
                chapter.style.pointerEvents = 'auto';
                chapter.classList.add('cinema-chapter-active');
            } else {
                chapter.style.pointerEvents = 'none';
                chapter.classList.remove('cinema-chapter-active');
            }

            // Mathematical cosine crossfade across [0, 1]:
            // Guarantees sum of opacities of adjacent chapters is ~1.0 everywhere (zero black gaps)
            let computedOpacity = 0.5 * (1 + Math.cos(absDist * Math.PI));
            if (absDist <= 0.05) {
                computedOpacity = 1.0;
            } else if (absDist >= 0.95) {
                computedOpacity = 0.0;
            }

            let translateY = 0;
            let scale = 1.0;

            if (dist < 0) {
                // Outgoing chapter dissolves slightly upward into the cloud layer
                translateY = -absDist * 28;
                scale = 1.0 + (absDist * 0.02);
            } else {
                // Incoming chapter rises smoothly from the horizon
                translateY = absDist * 28;
                scale = 1.0 - (absDist * 0.02);
            }

            if (isReducedMotion) {
                chapter.style.opacity = computedOpacity.toFixed(3);
                chapter.style.transform = 'none';
                return;
            }

            chapter.style.opacity = computedOpacity.toFixed(3);
            chapter.style.transform = `translate3d(0, ${translateY.toFixed(1)}px, 0) scale3d(${scale.toFixed(3)}, ${scale.toFixed(3)}, 1)`;
        });

        // 3. SYNCHRONIZE ACTIVE BACKDROP IMAGE & HORIZON
        updateCinematicBackdrop(activeChapterIdx, progress);
    }

    /**
     * Crossfade background atmosphere & horizon luminescence to match the current cinematic scene
     */
    function updateCinematicBackdrop(activeIdx, progress) {
        const backdropImg = document.getElementById('cinemaBackdropImage');
        if (!backdropImg) return;

        const targetSrc = CHAPTER_BACKDROPS[activeIdx] || CHAPTER_BACKDROPS[0];
        const currentSrc = backdropImg.getAttribute('data-active-src');

        if (currentSrc !== targetSrc) {
            backdropImg.style.transition = 'opacity 0.6s cubic-bezier(0.2, 0.8, 0.2, 1)';
            backdropImg.style.opacity = '0.35';
            setTimeout(function () {
                backdropImg.style.backgroundImage = `url('${targetSrc}')`;
                backdropImg.setAttribute('data-active-src', targetSrc);
                backdropImg.style.opacity = '0.72';
            }, 180);
        }

        // Subtly shift backdrop parallax zoom with progress
        const parallaxZoom = 1.0 + (progress * 0.024);
        backdropImg.style.transform = `scale(${parallaxZoom})`;
    }

    /**
     * Update HUD vertical progress bar and pill states
     */
    function updateHudScrubber(progress) {
        if (!hudProgressBar || !hudPillNodes.length) return;

        const percent = (progress / (TOTAL_CHAPTERS - 1)) * 100;
        hudProgressBar.style.height = `${Math.min(100, Math.max(0, percent))}%`;

        const activeIdx = Math.round(progress);
        hudPillNodes.forEach(function (pill, idx) {
            if (idx === activeIdx) {
                pill.classList.add('active');
            } else {
                pill.classList.remove('active');
            }
        });
    }

    /**
     * Interactive SVG Route Trajectory Line (Chapter 3)
     * Animates an illuminated flight corridor between Departure and Arrival inputs
     */
    function initSvgRouteTrajectory() {
        const swapBtn = document.getElementById('swapAirports') || document.getElementById('swapAirportsBtn');
        const departureInput = document.getElementById('departure');
        const arrivalInput = document.getElementById('arrival');
        const routeContainer = document.getElementById('interactiveRouteContainer');

        if (!swapBtn) return;

        // Animate swap button rotation & toggle route flow visually + pulse 3D trajectory
        swapBtn.addEventListener('click', function () {
            swapBtn.classList.add('is-swapping');
            if (routeContainer) {
                routeContainer.classList.toggle('route-reversed');
            }
            if (window.SkyTrackerScene3D && window.SkyTrackerScene3D.pulseRouteSwap) {
                window.SkyTrackerScene3D.pulseRouteSwap();
            }
            setTimeout(function () {
                swapBtn.classList.remove('is-swapping');
            }, 450);
        });

        // Highlight trajectory when inputs gain focus
        if (departureInput && arrivalInput && routeContainer) {
            function updateRouteActive() {
                if (departureInput.value.trim() && arrivalInput.value.trim()) {
                    routeContainer.classList.add('route-illuminated');
                } else {
                    routeContainer.classList.remove('route-illuminated');
                }
            }
            departureInput.addEventListener('input', updateRouteActive);
            arrivalInput.addEventListener('input', updateRouteActive);
            departureInput.addEventListener('change', updateRouteActive);
            arrivalInput.addEventListener('change', updateRouteActive);
            updateRouteActive();
        }
    }

    /**
     * Destination Cards (Chapter 2) Interactions with 3D Engine & Search Bridge
     */
    function initDestinationCardInteractions() {
        const cards = document.querySelectorAll('.destination-card');
        cards.forEach(function (card, idx) {
            card.addEventListener('mouseenter', function () {
                if (window.SkyTrackerScene3D && window.SkyTrackerScene3D.highlightDestination) {
                    window.SkyTrackerScene3D.highlightDestination(idx);
                }
            });
        });

        // Bridge Select Route buttons directly into Search Instrument
        document.querySelectorAll('.btn-select-route').forEach(function (btn) {
            btn.addEventListener('click', function (e) {
                e.stopPropagation();
                const toIata = btn.getAttribute('data-to-iata');
                const arrivalInput = document.getElementById('arrival');
                const departureInput = document.getElementById('departure');

                if (arrivalInput && toIata) {
                    arrivalInput.value = toIata;
                    arrivalInput.dispatchEvent(new Event('input', { bubbles: true }));
                    arrivalInput.dispatchEvent(new Event('change', { bubbles: true }));
                    if (departureInput && !departureInput.value.trim()) {
                        departureInput.value = 'DEL';
                        departureInput.dispatchEvent(new Event('input', { bubbles: true }));
                        departureInput.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                }

                setTimeout(function () {
                    jumpToChapter(2); // Jump directly to Flight Search Console (Chapter 3)
                }, 160);
            });
        });
    }

    /**
     * Public API
     */
    window.SkyTrackerCinema = {
        jumpToChapter: jumpToChapter,
        getProgress: function () { return currentRenderProgress; },
        refresh: function () {
            checkReducedMotion();
            applySceneTransforms(currentRenderProgress);
        }
    };

    /**
     * Lifecycle Initialization
     */
    document.addEventListener('DOMContentLoaded', function () {
        checkReducedMotion();
        if (initDOM()) {
            // Bind wheel & gesture listeners to viewport
            window.addEventListener('wheel', onWheel, { passive: false });
            window.addEventListener('keydown', onKeyDown, { passive: false });
            window.addEventListener('touchstart', onTouchStart, { passive: true });
            window.addEventListener('touchmove', onTouchMove, { passive: false });
            window.addEventListener('touchend', onTouchEnd, { passive: true });

            // Listen for motion preference changes
            window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', checkReducedMotion);

            // Initial render
            applySceneTransforms(0);

            // Bind Scroll Trigger CTA button on Chapter 1
            const scrollTrigger = document.getElementById('scrollIndicator');
            if (scrollTrigger) {
                scrollTrigger.addEventListener('click', function () {
                    jumpToChapter(1);
                });
            }

            const ctaExplore = document.getElementById('ctaExploreDestinations');
            if (ctaExplore) {
                ctaExplore.addEventListener('click', function (e) {
                    if (window.location.pathname === '/') {
                        e.preventDefault();
                        jumpToChapter(2); // Advance directly to Flight Search Console (Chapter 3)
                    }
                });
            }

            const ctaCompare = document.getElementById('ctaDiscoverSkyTracker');
            if (ctaCompare) {
                ctaCompare.addEventListener('click', function (e) {
                    if (window.location.pathname === '/') {
                        e.preventDefault();
                        jumpToChapter(4); // Fare chamber
                    }
                });
            }

            // Handle Hash Navigation (deep linking to chapters)
            function handleHashNavigation() {
                const hash = window.location.hash;
                if (!hash) return;
                if (hash === '#hero' || hash === '#portal' || hash === '#chapter-portal') {
                    jumpToChapter(0);
                } else if (hash === '#destinations' || hash === '#world' || hash === '#chapter-world') {
                    jumpToChapter(1);
                } else if (hash === '#search' || hash === '#chapter-search') {
                    jumpToChapter(2);
                } else if (hash === '#results-section' || hash === '#results' || hash === '#chapter-results') {
                    jumpToChapter(3);
                } else if (hash.startsWith('#compare') || hash === '#comparison-section' || hash === '#chapter-compare') {
                    jumpToChapter(4);
                } else if (hash === '#tracked-section' || hash === '#tracking' || hash === '#trends-section' || hash === '#chapter-tracking') {
                    jumpToChapter(5);
                } else if (hash === '#return' || hash === '#chapter-return') {
                    jumpToChapter(6);
                }
            }

            window.addEventListener('hashchange', handleHashNavigation);
            if (window.location.hash) {
                setTimeout(handleHashNavigation, 250);
            }

            // Intercept internal page anchor clicks
            document.addEventListener('click', function (e) {
                const link = e.target.closest('a[href^="#"]');
                if (link && window.location.pathname === '/') {
                    const href = link.getAttribute('href');
                    if (href === '#hero' || href === '#') {
                        e.preventDefault();
                        jumpToChapter(0);
                    } else if (href === '#destinations') {
                        e.preventDefault();
                        jumpToChapter(1);
                    } else if (href === '#search') {
                        e.preventDefault();
                        jumpToChapter(2);
                    } else if (href === '#results-section' || href === '#results') {
                        e.preventDefault();
                        jumpToChapter(3);
                    } else if (href === '#comparison-section' || href === '#compare') {
                        e.preventDefault();
                        jumpToChapter(4);
                    } else if (href === '#tracked-section' || href === '#tracking' || href === '#trends-section') {
                        e.preventDefault();
                        jumpToChapter(5);
                    }
                }
            });
        }
    });

})(window, document);
