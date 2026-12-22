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

        var dragVel = 0;
        var isGlobeDragging = false;
        var lastDragX = 0;
        var heroSection = canvas.closest('.av-hero');
        if (heroSection) {
            heroSection.addEventListener('pointerdown', function (e) {
                if (e.target.closest('a, button, input, select')) return;
                isGlobeDragging = true;
                lastDragX = e.clientX;
            });
            window.addEventListener('pointermove', function (e) {
                if (!isGlobeDragging) return;
                var dx = e.clientX - lastDragX;
                lastDragX = e.clientX;
                dragVel = dx * 0.004;
                rotY += dragVel * 2.2;
            }, { passive: true });
            window.addEventListener('pointerup', function () {
                isGlobeDragging = false;
            });
        }

        function draw(now) {
            ctx.clearRect(0, 0, width, height);
            rotY += 0.0022 + dragVel;
            dragVel *= 0.94;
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

        var selectors = '.av-route-card, .av-glass-card, .av-story-card, .av-impact-card, .dash-stat-card, .principle-card, .av-india-card, .av-gallery-tile, .av-3d-tilt';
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

        // Swipe / Drag support for tactile deck interaction
        var startX = 0, isDragging = false;
        deck.addEventListener('pointerdown', function (e) {
            if (e.target.closest('button')) return;
            startX = e.clientX;
            isDragging = true;
        });
        window.addEventListener('pointerup', function (e) {
            if (!isDragging) return;
            isDragging = false;
            var dx = e.clientX - startX;
            if (Math.abs(dx) > 48) go(dx < 0 ? 1 : -1);
        });

        // Keyboard Arrow navigation when focused
        deck.setAttribute('tabindex', '0');
        deck.addEventListener('keydown', function (e) {
            if (e.key === 'ArrowRight') go(1);
            else if (e.key === 'ArrowLeft') go(-1);
        });

        // Subtle autoplay that pauses on hover or reduced motion
        var autoplay = null;
        function startAuto() {
            if (prefersReduced || autoplay) return;
            autoplay = window.setInterval(function () { go(1); }, 5200);
        }
        function stopAuto() {
            if (autoplay) { window.clearInterval(autoplay); autoplay = null; }
        }
        deck.addEventListener('mouseenter', stopAuto);
        deck.addEventListener('mouseleave', startAuto);
        startAuto();

        render();
    }

    /* -------------------------------------------------------------------------
       5. SCROLL PROGRESS RAIL & SMART HIDE/REVEAL NAVBAR
       ------------------------------------------------------------------------- */
    function initScrollChrome() {
        var rail = document.createElement('div');
        rail.id = 'avScrollProgress';
        rail.setAttribute('aria-hidden', 'true');
        document.body.appendChild(rail);

        var nav = document.querySelector('.av-nav-wrapper');
        var lastY = window.scrollY || 0;
        var ticking = false;

        function update() {
            var y = window.scrollY || 0;
            var max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
            var pct = Math.min(1, Math.max(0, y / max));
            rail.style.transform = 'scaleX(' + pct.toFixed(4) + ')';

            if (nav) {
                nav.classList.toggle('is-scrolled', y > 36);
                if (!prefersReduced) {
                    if (y > 260 && y > lastY + 8) nav.classList.add('is-hidden');
                    else if (y < lastY - 6 || y < 120) nav.classList.remove('is-hidden');
                }
            }
            lastY = y;
            ticking = false;
        }

        window.addEventListener('scroll', function () {
            if (!ticking) {
                ticking = true;
                window.requestAnimationFrame(update);
            }
        }, { passive: true });
        update();
    }

    /* -------------------------------------------------------------------------
       6. MAGNETIC PILL BUTTONS & CLICK RIPPLE
       ------------------------------------------------------------------------- */
    function initMagneticButtons() {
        var buttons = document.querySelectorAll('.av-btn-dark, .av-btn-white, .av-deck-cta, .av-nav-pill');
        var canHover = window.matchMedia && !window.matchMedia('(pointer: coarse)').matches;

        buttons.forEach(function (btn) {
            if (canHover && !prefersReduced) {
                btn.addEventListener('mousemove', function (e) {
                    var r = btn.getBoundingClientRect();
                    var dx = (e.clientX - (r.left + r.width / 2)) * 0.16;
                    var dy = (e.clientY - (r.top + r.height / 2)) * 0.18;
                    btn.style.transform = 'translate3d(' + dx.toFixed(1) + 'px, ' + dy.toFixed(1) + 'px, 0)';
                }, { passive: true });
                btn.addEventListener('mouseleave', function () {
                    btn.style.transform = '';
                }, { passive: true });
            }

            btn.addEventListener('click', function (e) {
                var r = btn.getBoundingClientRect();
                var ripple = document.createElement('span');
                ripple.className = 'av-ripple';
                var size = Math.max(r.width, r.height) * 1.4;
                ripple.style.width = ripple.style.height = size + 'px';
                ripple.style.left = (e.clientX - r.left - size / 2) + 'px';
                ripple.style.top = (e.clientY - r.top - size / 2) + 'px';
                btn.appendChild(ripple);
                window.setTimeout(function () { ripple.remove(); }, 550);
            });
        });
    }

    /* -------------------------------------------------------------------------
       7. ANIMATED NUMBER COUNTERS (.av-impact-num)
       ------------------------------------------------------------------------- */
    function initCounters() {
        var nums = document.querySelectorAll('.av-impact-num');
        if (!nums.length || prefersReduced || !('IntersectionObserver' in window)) return;

        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                var el = entry.target;
                io.unobserve(el);
                var raw = el.textContent.trim();
                if (raw.indexOf('/') !== -1) return; // keep ratios like 24/7 static
                var match = raw.match(/^([\d,]+)(.*)$/);
                if (!match) return;
                var target = parseInt(match[1].replace(/,/g, ''), 10);
                var suffix = match[2] || '';
                var start = performance.now();
                var dur = 1200;

                function step(now) {
                    var t = Math.min(1, (now - start) / dur);
                    var eased = 1 - Math.pow(1 - t, 3);
                    var val = Math.round(target * eased);
                    el.textContent = val.toLocaleString('en-US') + suffix;
                    if (t < 1) window.requestAnimationFrame(step);
                }
                window.requestAnimationFrame(step);
            });
        }, { threshold: 0.4 });

        nums.forEach(function (el) { io.observe(el); });
    }

    /* -------------------------------------------------------------------------
       8. INTERACTIVE COMMAND PALETTE (Cmd+K / Ctrl+K)
       ------------------------------------------------------------------------- */
    function initCommandPalette() {
        var commands = [
            { label: 'Home Overview', group: 'Pages', action: function () { window.location.href = '/'; } },
            { label: 'Search Flights', group: 'Pages', action: function () { window.location.href = '/flights'; } },
            { label: 'Compare Fares', group: 'Pages', action: function () { window.location.href = '/compare'; } },
            { label: 'Price Tracking Radar', group: 'Pages', action: function () { window.location.href = '/tracking'; } },
            { label: 'About SkyTracker', group: 'Pages', action: function () { window.location.href = '/about'; } },
            { label: 'Contact Support', group: 'Pages', action: function () { window.location.href = '/contact'; } },
            { label: 'Appearance & Themes', group: 'Settings', action: function () { window.location.href = '/settings/appearance'; } },
            { label: 'Toggle Light / Dark Theme', group: 'Actions', action: function () { var t = document.getElementById('themeToggle'); if (t) t.click(); } },
            { label: 'Route: Delhi → Kyoto (DEL → ITM)', group: 'Quick Routes', action: function () { if (window.prefillSkyRoute) window.prefillSkyRoute('DEL', 'ITM'); else window.location.href = '/flights'; } },
            { label: 'Route: Delhi → Reykjavík (DEL → KEF)', group: 'Quick Routes', action: function () { if (window.prefillSkyRoute) window.prefillSkyRoute('DEL', 'KEF'); else window.location.href = '/flights'; } },
            { label: 'Route: Delhi → Zurich (DEL → ZRH)', group: 'Quick Routes', action: function () { if (window.prefillSkyRoute) window.prefillSkyRoute('DEL', 'ZRH'); else window.location.href = '/flights'; } },
            { label: 'Route: Delhi → Amalfi (DEL → NAP)', group: 'Quick Routes', action: function () { if (window.prefillSkyRoute) window.prefillSkyRoute('DEL', 'NAP'); else window.location.href = '/flights'; } }
        ];

        var modal = document.createElement('div');
        modal.id = 'avCmdModal';
        modal.className = 'av-cmd-modal';
        modal.setAttribute('aria-hidden', 'true');
        modal.innerHTML =
            '<div class="av-cmd-backdrop"></div>' +
            '<div class="av-cmd-dialog" role="dialog" aria-modal="true" aria-label="Quick Command Palette">' +
                '<div class="av-cmd-input-wrap">' +
                    '<input type="text" id="avCmdInput" placeholder="Jump to page, route, or action…" autocomplete="off" />' +
                    '<kbd class="av-cmd-kbd">ESC</kbd>' +
                '</div>' +
                '<div id="avCmdList" class="av-cmd-list" role="listbox"></div>' +
            '</div>';
        document.body.appendChild(modal);

        var input = modal.querySelector('#avCmdInput');
        var list = modal.querySelector('#avCmdList');
        var backdrop = modal.querySelector('.av-cmd-backdrop');
        var filtered = commands.slice();
        var sel = 0;

        function renderList() {
            list.innerHTML = '';
            if (!filtered.length) {
                list.innerHTML = '<div class="av-cmd-empty">No matching commands.</div>';
                return;
            }
            filtered.forEach(function (cmd, idx) {
                var item = document.createElement('button');
                item.type = 'button';
                item.className = 'av-cmd-item' + (idx === sel ? ' is-selected' : '');
                item.innerHTML = '<span>' + cmd.label + '</span><span class="av-cmd-group">' + cmd.group + '</span>';
                item.addEventListener('click', function () {
                    close();
                    cmd.action();
                });
                list.appendChild(item);
            });
        }

        function open() {
            modal.classList.add('is-open');
            modal.setAttribute('aria-hidden', 'false');
            input.value = '';
            filtered = commands.slice();
            sel = 0;
            renderList();
            window.setTimeout(function () { input.focus(); }, 20);
        }

        function close() {
            modal.classList.remove('is-open');
            modal.setAttribute('aria-hidden', 'true');
        }

        input.addEventListener('input', function () {
            var q = input.value.trim().toLowerCase();
            filtered = commands.filter(function (c) {
                return c.label.toLowerCase().indexOf(q) !== -1 || c.group.toLowerCase().indexOf(q) !== -1;
            });
            sel = 0;
            renderList();
        });

        input.addEventListener('keydown', function (e) {
            if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % Math.max(1, filtered.length); renderList(); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + Math.max(1, filtered.length)) % Math.max(1, filtered.length); renderList(); }
            else if (e.key === 'Enter' && filtered[sel]) { e.preventDefault(); var act = filtered[sel].action; close(); act(); }
            else if (e.key === 'Escape') { close(); }
        });

        backdrop.addEventListener('click', close);

        window.addEventListener('keydown', function (e) {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                if (modal.classList.contains('is-open')) close();
                else open();
            } else if (e.key === 'Escape' && modal.classList.contains('is-open')) {
                close();
            }
        });

        // Add subtle Ctrl+K hint pill next to navbar actions
        var navActions = document.querySelector('.av-navbar .nav-actions');
        if (navActions && !document.getElementById('avCmdTrigger')) {
            var trig = document.createElement('button');
            trig.type = 'button';
            trig.id = 'avCmdTrigger';
            trig.className = 'av-cmd-trigger font-mono';
            trig.title = 'Quick jump (Ctrl+K)';
            trig.setAttribute('aria-label', 'Open quick command palette');
            trig.textContent = 'Search';
            trig.addEventListener('click', open);
            navActions.insertBefore(trig, navActions.firstChild);
        }
    }

    /* -------------------------------------------------------------------------
       9. INTERACTIVE DESTINATION SPOTLIGHT (AIRPORT INPUT HIGHLIGHTS)
       ------------------------------------------------------------------------- */
    function initDestinationSpotlight() {
        var arrivalInput = document.getElementById('arrival');
        if (!arrivalInput) return;

        var host = document.getElementById('searchConsoleCard') || document.querySelector('.av-search-card');
        if (!host) return;

        var DEST_INFO = {
            DEL: { city: 'New Delhi', region: 'Delhi, India', season: 'Oct – Mar', desc: 'Historic Mughal landmarks, tree-lined boulevards, and vibrant culinary neighborhoods.', tags: ['India Gate', 'Qutub Minar', 'Humayun’s Tomb', 'Street Food'] },
            BOM: { city: 'Mumbai', region: 'Maharashtra, India', season: 'Nov – Feb', desc: 'India’s coastal financial capital known for Art Deco architecture, Marine Drive, and sea breezes.', tags: ['Marine Drive', 'Gateway of India', 'Colaba', 'Bandstand'] },
            BLR: { city: 'Bengaluru', region: 'Karnataka, India', season: 'Oct – Feb', desc: 'High-altitude garden city blending lush parks, specialty coffee culture, and modern design.', tags: ['Cubbon Park', 'Indiranagar Cafés', 'Nandi Hills', 'Tech Hub'] },
            GOI: { city: 'Goa (Dabolim)', region: 'Goa, India', season: 'Nov – Feb', desc: 'Sun-drenched Arabian Sea beaches, Portuguese-era churches, and laid-back coastal dining.', tags: ['Palolem Beach', 'Old Goa', 'Chapora Fort', 'Coastal Seafood'] },
            GOX: { city: 'Goa (Mopa)', region: 'North Goa, India', season: 'Nov – Feb', desc: 'Gateway to North Goa’s quiet cliffside beaches, boutique stays, and golden sunsets.', tags: ['Morjim & Ashwem', 'Arambol Cliffs', 'Boutique Cafés', 'Sunsets'] },
            JAI: { city: 'Jaipur', region: 'Rajasthan, India', season: 'Oct – Mar', desc: 'The Pink City of sandstone palaces, hilltop forts, artisan jewelry, and royal hospitality.', tags: ['Hawa Mahal', 'Amber Fort', 'City Palace', 'Bazaars'] },
            COK: { city: 'Kochi', region: 'Kerala, India', season: 'Oct – Mar', desc: 'Serene backwaters gateway with spice markets, colonial Fort Kochi lanes, and lagoon stays.', tags: ['Alleppey Backwaters', 'Fort Kochi', 'Chinese Nets', 'Ayurveda'] },
            IXL: { city: 'Leh, Ladakh', region: 'Ladakh, India', season: 'May – Sep', desc: 'High-altitude Himalayan wonderland of glacial mirror lakes, monasteries, and crisp mountain skies.', tags: ['Pangong Lake', 'Nubra Valley', 'Shanti Stupa', 'Stargazing'], img: '/static/images/india-ladakh.jpg' },
            HYD: { city: 'Hyderabad', region: 'Telangana, India', season: 'Oct – Feb', desc: 'City of pearls and palaces, famed for Charminar, Golconda Fort, and iconic Hyderabadi biryani.', tags: ['Charminar', 'Golconda Fort', 'Hussain Sagar', 'Biryani'] },
            CCU: { city: 'Kolkata', region: 'West Bengal, India', season: 'Oct – Feb', desc: 'Cultural capital celebrated for grand colonial architecture, literary cafés, and sweet heritage.', tags: ['Victoria Memorial', 'Howrah Bridge', 'Park Street', 'Arts'] },
            MAA: { city: 'Chennai', region: 'Tamil Nadu, India', season: 'Nov – Feb', desc: 'Coastal gateway to Dravidian temples, Carnatic music, filter coffee, and Mahabalipuram.', tags: ['Marina Beach', 'Mylapore Temples', 'Mahabalipuram', 'Filter Coffee'] },
            SXR: { city: 'Srinagar', region: 'Jammu & Kashmir, India', season: 'Apr – Oct', desc: 'Alpine valley of Dal Lake houseboats, Mughal terraced gardens, and snow-dusted Himalayan peaks.', tags: ['Dal Lake', 'Gulmarg', 'Shalimar Bagh', 'Houseboats'] },
            VNS: { city: 'Varanasi', region: 'Uttar Pradesh, India', season: 'Oct – Mar', desc: 'One of the world’s oldest living cities, serene sunrise boat rides, and timeless river ghats.', tags: ['Ganga Aarti', 'Sunrise Boat', 'Sarnath', 'Silk Craft'] },
            UDR: { city: 'Udaipur', region: 'Rajasthan, India', season: 'Oct – Mar', desc: 'City of Lakes framed by marble palaces, calm sunset reflections, and Aravalli hills.', tags: ['Lake Pichola', 'City Palace', 'Sunset Boats', 'Rooftops'] },
            HND: { city: 'Tokyo (Haneda)', region: 'Japan', season: 'Mar – May / Oct – Nov', desc: 'Precision transit, serene shrines, Michelin ramen counters, and views of Mount Fuji at dusk.', tags: ['Shibuya & Ginza', 'Mount Fuji', 'Senso-ji', 'Design'], img: '/static/images/tokyo-dusk.jpg' },
            NRT: { city: 'Tokyo (Narita)', region: 'Japan', season: 'Mar – May / Oct – Nov', desc: 'Seamless rail access into Tokyo’s minimalist architecture, cafés, and seasonal cherry blossoms.', tags: ['Sakura Season', 'Meiji Shrine', 'Shinjuku', 'Culinary'], img: '/static/images/tokyo-dusk.jpg' },
            ITM: { city: 'Kyoto / Osaka', region: 'Japan', season: 'Mar – May / Oct – Nov', desc: 'Timeless cedar temples, moss gardens, tea houses, and calm stone-paved lantern alleys.', tags: ['Arashiyama', 'Fushimi Inari', 'Tea Houses', 'Ryokans'], img: '/static/images/kyoto.jpg' },
            ZRH: { city: 'Zurich & Swiss Alps', region: 'Switzerland', season: 'Dec – Mar / Jun – Sep', desc: 'Crisp lakeside elegance and direct alpine rail connections toward Engadin and St. Moritz.', tags: ['Alpine Lakes', 'St. Moritz', 'Scenic Rail', 'Skiing'], img: '/static/images/stmoritz.jpg' },
            KEF: { city: 'Reykjavík', region: 'Iceland', season: 'Sep – Mar / Jun – Aug', desc: 'Basalt cliffs, steaming geothermal lagoons, waterfalls, and northern lights skies.', tags: ['Blue Lagoon', 'Northern Lights', 'Black Sand', 'Glaciers'], img: '/static/images/reykjavik.jpg' },
            NAP: { city: 'Naples & Amalfi', region: 'Italy', season: 'May – Sep', desc: 'Cliffside lemon groves, turquoise Tyrrhenian coves, and warm Mediterranean sunsets.', tags: ['Positano', 'Ravello', 'Coastal Drives', 'Capri'], img: '/static/images/amalfi.jpg' }
        };

        var card = document.createElement('div');
        card.id = 'avDestSpotlight';
        card.className = 'av-dest-spotlight';
        card.style.display = 'none';
        host.appendChild(card);

        function extractCode(val) {
            if (!val) return null;
            var paren = val.match(/\(([A-Z]{3})\)/i);
            if (paren) return paren[1].toUpperCase();
            var trimmed = val.trim().toUpperCase();
            if (/^[A-Z]{3}$/.test(trimmed) && DEST_INFO[trimmed]) return trimmed;
            var low = val.trim().toLowerCase();
            for (var code in DEST_INFO) {
                if (Object.prototype.hasOwnProperty.call(DEST_INFO, code)) {
                    if (low.indexOf(DEST_INFO[code].city.toLowerCase().split(' ')[0]) !== -1) return code;
                }
            }
            return null;
        }

        function render() {
            var code = extractCode(arrivalInput.value);
            var info = code ? DEST_INFO[code] : null;
            if (!info) {
                card.style.display = 'none';
                return;
            }
            var depInput = document.getElementById('departure');
            var origCode = depInput ? extractCode(depInput.value) : null;
            var arcHtml = '';
            if (origCode && origCode !== code) {
                arcHtml =
                    '<div class="av-spot-arc-bar">' +
                        '<span class="av-spot-iata font-mono">' + origCode + '</span>' +
                        '<svg class="av-spot-arc-svg" viewBox="0 0 180 28" fill="none" aria-hidden="true">' +
                            '<path d="M 4 22 Q 90 -6 176 22" stroke="rgba(226,190,78,0.55)" stroke-width="1.5" stroke-dasharray="4 4" />' +
                            '<circle r="3.5" fill="#E2BE4E">' +
                                '<animateMotion dur="2.8s" repeatCount="indefinite" path="M 4 22 Q 90 -6 176 22" />' +
                            '</circle>' +
                        '</svg>' +
                        '<span class="av-spot-iata font-mono">' + code + '</span>' +
                    '</div>';
            }
            card.className = 'av-dest-spotlight av-3d-surface' + (info.img ? '' : ' no-photo');
            var imgHtml = info.img ? '<img class="av-spot-img" src="' + info.img + '" alt="' + info.city + '" loading="lazy">' : '';
            var tagsHtml = info.tags.map(function (t) { return '<span class="av-spot-chip">' + t + '</span>'; }).join('');
            card.innerHTML =
                imgHtml +
                '<div class="av-spot-body">' +
                    '<div class="av-spot-top">' +
                        '<h3 class="av-spot-title">' + info.city + ' &middot; ' + info.region + '</h3>' +
                        '<span class="av-spot-meta">' + code + ' &bull; Best: ' + info.season + '</span>' +
                    '</div>' +
                    arcHtml +
                    '<p class="av-spot-desc">' + info.desc + '</p>' +
                    '<div class="av-spot-chips">' + tagsHtml + '</div>' +
                '</div>';
            card.style.display = 'grid';
        }

        var depEl = document.getElementById('departure');
        if (depEl) {
            depEl.addEventListener('input', render);
            depEl.addEventListener('change', render);
        }
        arrivalInput.addEventListener('input', render);
        arrivalInput.addEventListener('change', render);
        document.addEventListener('click', function () {
            window.setTimeout(render, 80);
        });
        render();
    }

    /* -------------------------------------------------------------------------
       10. INTERACTIVE 3D RIM GLOW ON SEARCH CONSOLE
       ------------------------------------------------------------------------- */
    function initSearchConsoleRim() {
        var panels = document.querySelectorAll('.av-search-card, .search-console-card');
        if (!panels.length || prefersReduced) return;
        panels.forEach(function (panel) {
            panel.classList.add('av-rim-glow');
            panel.addEventListener('mousemove', function (e) {
                var r = panel.getBoundingClientRect();
                panel.style.setProperty('--rx', (((e.clientX - r.left) / r.width) * 100).toFixed(1) + '%');
                panel.style.setProperty('--ry', (((e.clientY - r.top) / r.height) * 100).toFixed(1) + '%');
            }, { passive: true });
        });
    }

    function boot() {
        init3DGlobe();
        init3DTilt();
        init3DReveal();
        init3DShowcase();
        initScrollChrome();
        initMagneticButtons();
        initCounters();
        initCommandPalette();
        initDestinationSpotlight();
        initSearchConsoleRim();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})(window, document);
