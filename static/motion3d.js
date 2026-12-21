/**
 * SKYTRACKER — 3D SPATIAL MOTION & INTERACTIVE TILT ENGINE
 * Lightweight 60fps 3D Orbital Globe + Perspective Card Physics
 */
(function (window, document) {
    'use strict';

    var prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    /* -------------------------------------------------------------------------
       1. 3D ROTATING ORBITAL GLOBE & FLIGHT ARCS (CANVAS 3D PROJECTION)
       ------------------------------------------------------------------------- */
    function init3DGlobe() {
        var canvas = document.getElementById('av3DGlobeCanvas');
        if (!canvas || prefersReduced) return;

        var ctx = canvas.getContext('2d');
        if (!ctx) return;

        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        var width = 0, height = 0;
        var mouseX = 0, mouseY = 0;
        var targetTiltX = 0.22, targetTiltY = 0;
        var rotY = 0.6;

        // Generate Fibonacci sphere points for crisp 3D globe
        var POINTS = 220;
        var pts = [];
        var goldenAngle = Math.PI * (3 - Math.sqrt(5));
        for (var i = 0; i < POINTS; i++) {
            var y = 1 - (i / (POINTS - 1)) * 2;
            var r = Math.sqrt(1 - y * y);
            var theta = goldenAngle * i;
            pts.push({
                x: Math.cos(theta) * r,
                y: y,
                z: Math.sin(theta) * r
            });
        }

        // Great-circle flight arc rings (Champagne Gold & Warm Ivory)
        var rings = [
            { tiltX: 0.45, tiltZ: 0.3, speed: 0.008, color: 'rgba(212, 175, 55, 0.58)' },
            { tiltX: -0.55, tiltZ: -0.4, speed: -0.006, color: 'rgba(229, 199, 107, 0.42)' },
            { tiltX: 0.15, tiltZ: 0.85, speed: 0.005, color: 'rgba(249, 247, 242, 0.34)' }
        ];

        function resize() {
            var rect = canvas.parentElement.getBoundingClientRect();
            width = rect.width || window.innerWidth;
            height = rect.height || 640;
            canvas.width = width * dpr;
            canvas.height = height * dpr;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        resize();
        window.addEventListener('resize', resize, { passive: true });

        window.addEventListener('mousemove', function (e) {
            mouseX = (e.clientX / window.innerWidth - 0.5) * 2;
            mouseY = (e.clientY / window.innerHeight - 0.5) * 2;
            targetTiltX = 0.22 + mouseY * 0.18;
            targetTiltY = mouseX * 0.22;
        }, { passive: true });

        var currentTiltX = 0.22;
        var rafId = null;

        function project(x, y, z, radius, cx, cy, tiltX) {
            // Rotate around Y
            var cosY = Math.cos(rotY + targetTiltY);
            var sinY = Math.sin(rotY + targetTiltY);
            var x1 = x * cosY - z * sinY;
            var z1 = x * sinY + z * cosY;

            // Tilt around X
            var cosX = Math.cos(tiltX);
            var sinX = Math.sin(tiltX);
            var y2 = y * cosX - z1 * sinX;
            var z2 = y * sinX + z1 * cosX;

            var fov = 3.2;
            var scale = fov / (fov - z2);
            return {
                px: cx + x1 * radius * scale,
                py: cy + y2 * radius * scale,
                z: z2,
                scale: scale
            };
        }

        function draw(now) {
            ctx.clearRect(0, 0, width, height);
            rotY += 0.0022;
            currentTiltX += (targetTiltX - currentTiltX) * 0.06;

            var radius = Math.min(width, height) * 0.44;
            var cx = width * 0.5;
            var cy = height * 0.54;

            // Outer atmospheric 3D halo (Warm Champagne Gold)
            var grad = ctx.createRadialGradient(cx, cy, radius * 0.65, cx, cy, radius * 1.28);
            grad.addColorStop(0, 'rgba(212, 175, 55, 0.14)');
            grad.addColorStop(0.6, 'rgba(154, 116, 33, 0.07)');
            grad.addColorStop(1, 'rgba(7, 8, 11, 0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(cx, cy, radius * 1.28, 0, Math.PI * 2);
            ctx.fill();

            // Draw orbital flight rings & moving beacons
            for (var rIdx = 0; rIdx < rings.length; rIdx++) {
                var ring = rings[rIdx];
                ctx.beginPath();
                var steps = 72;
                var beaconStep = Math.floor(((now * 0.03 * (rIdx + 1)) % steps + steps) % steps);
                var beaconPos = null;

                for (var s = 0; s <= steps; s++) {
                    var a = (s / steps) * Math.PI * 2;
                    var rx = Math.cos(a) * 1.14;
                    var ry = Math.sin(a) * Math.sin(ring.tiltX) * 1.14;
                    var rz = Math.sin(a) * Math.cos(ring.tiltX) * 1.14;

                    // Apply Z-tilt
                    var cz = Math.cos(ring.tiltZ), sz = Math.sin(ring.tiltZ);
                    var rx2 = rx * cz - ry * sz;
                    var ry2 = rx * sz + ry * cz;

                    var p = project(rx2, ry2, rz, radius, cx, cy, currentTiltX);
                    if (s === 0) ctx.moveTo(p.px, p.py);
                    else ctx.lineTo(p.px, p.py);

                    if (s === beaconStep) beaconPos = p;
                }
                ctx.strokeStyle = ring.color;
                ctx.lineWidth = 1.15;
                ctx.stroke();

                if (beaconPos && beaconPos.z > -0.3) {
                    ctx.beginPath();
                    ctx.arc(beaconPos.px, beaconPos.py, 3.2 * beaconPos.scale, 0, Math.PI * 2);
                    ctx.fillStyle = '#FFFBEB';
                    ctx.shadowColor = '#D4AF37';
                    ctx.shadowBlur = 14;
                    ctx.fill();
                    ctx.shadowBlur = 0;
                }
            }

            // Draw 3D sphere lattice points
            for (var i = 0; i < pts.length; i++) {
                var pt = pts[i];
                var proj = project(pt.x, pt.y, pt.z, radius, cx, cy, currentTiltX);
                if (proj.z < -0.25) continue;
                var alpha = Math.max(0.08, (proj.z + 0.3) * 0.42);
                ctx.beginPath();
                ctx.arc(proj.px, proj.py, 1.45 * proj.scale, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(255, 255, 255, ' + alpha.toFixed(2) + ')';
                ctx.fill();
            }

            rafId = window.requestAnimationFrame(draw);
        }

        rafId = window.requestAnimationFrame(draw);
        document.addEventListener('visibilitychange', function () {
            if (document.hidden && rafId) {
                window.cancelAnimationFrame(rafId);
                rafId = null;
            } else if (!document.hidden && !rafId) {
                rafId = window.requestAnimationFrame(draw);
            }
        });
    }

    /* -------------------------------------------------------------------------
       2. INTERACTIVE 3D TILT & SPECULAR SHEEN ON CARDS
       ------------------------------------------------------------------------- */
    function init3DTilt() {
        if (prefersReduced || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) return;

        var selectors = '.av-route-card, .av-glass-card, .av-story-card, .av-impact-card, .dash-stat-card, .principle-card, .av-3d-tilt';
        var cards = document.querySelectorAll(selectors);

        cards.forEach(function (card) {
            card.classList.add('av-3d-surface');
            card.addEventListener('mousemove', function (e) {
                var rect = card.getBoundingClientRect();
                var x = (e.clientX - rect.left) / rect.width;
                var y = (e.clientY - rect.top) / rect.height;
                var rx = (0.5 - y) * 7;
                var ry = (x - 0.5) * 7;
                card.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
                card.style.setProperty('--my', (y * 100).toFixed(1) + '%');
                card.style.transform = 'perspective(1000px) rotateX(' + rx.toFixed(2) + 'deg) rotateY(' + ry.toFixed(2) + 'deg) translateY(-4px)';
            }, { passive: true });

            card.addEventListener('mouseleave', function () {
                card.style.transform = '';
            }, { passive: true });
        });
    }

    /* -------------------------------------------------------------------------
       3. 3D SCROLL-REVEAL OBSERVER
       ------------------------------------------------------------------------- */
    function init3DReveal() {
        var targets = document.querySelectorAll(
            '[data-reveal], .glass-panel, .spatial-glass-panel, .dash-stat-card, .principle-card, .contact-form-card, .auth-card, .about-narrative-card, .settings-section'
        );
        if (!targets.length) return;

        if ('IntersectionObserver' in window && !prefersReduced) {
            var io = new IntersectionObserver(function (entries) {
                entries.forEach(function (entry) {
                    if (entry.isIntersecting) {
                        entry.target.classList.add('is-revealed');
                        io.unobserve(entry.target);
                    }
                });
            }, { threshold: 0.06, rootMargin: '0px 0px -24px 0px' });

            targets.forEach(function (el) {
                el.setAttribute('data-reveal', '');
                io.observe(el);
            });
        } else {
            targets.forEach(function (el) { el.classList.add('is-revealed'); });
        }
    }

    /* -------------------------------------------------------------------------
       4. 3D INTERACTIVE ROUTE CARD DECK SHOWCASE
       ------------------------------------------------------------------------- */
    function init3DShowcase() {
        var deck = document.getElementById('av3DShowcaseDeck');
        if (!deck) return;

        var cards = Array.prototype.slice.call(deck.querySelectorAll('.av-deck-card'));
        var dots = Array.prototype.slice.call(document.querySelectorAll('[data-deck-dot]'));
        var prevBtn = document.getElementById('avDeckPrev');
        var nextBtn = document.getElementById('avDeckNext');
        var active = 0;
        var total = cards.length;
        if (!total) return;

        function render() {
            cards.forEach(function (card, idx) {
                var offset = idx - active;
                if (offset > total / 2) offset -= total;
                if (offset < -total / 2) offset += total;
                card.setAttribute('data-offset', String(offset));
                card.classList.toggle('is-active', offset === 0);
                card.setAttribute('aria-hidden', offset === 0 ? 'false' : 'true');
            });
            dots.forEach(function (dot, idx) {
                dot.classList.toggle('is-active', idx === active);
                dot.setAttribute('aria-selected', idx === active ? 'true' : 'false');
            });
        }

        function go(delta) {
            active = (active + delta + total) % total;
            render();
        }

        cards.forEach(function (card, idx) {
            card.addEventListener('click', function () {
                if (idx !== active) {
                    active = idx;
                    render();
                }
            });
        });

        dots.forEach(function (dot, idx) {
            dot.addEventListener('click', function () {
                active = idx;
                render();
            });
        });

        if (prevBtn) prevBtn.addEventListener('click', function () { go(-1); });
        if (nextBtn) nextBtn.addEventListener('click', function () { go(1); });

        render();
    }

    function boot() {
        init3DGlobe();
        init3DTilt();
        init3DReveal();
        init3DShowcase();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})(window, document);
