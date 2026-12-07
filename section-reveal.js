/* Content appears as you scroll, the way sparklayer.io does it (their sl-kit.js "reveal"):
     - anything that starts further down than 1.25 screens is hidden and sits 12px lower
     - when 12% of it comes into view it fades in and rises into place:
       0.55s, cubic-bezier(.22,.8,.3,1), once
     - whatever is on (or just below) the first screen when the page opens simply shows,
       so the top of the page never waits
   What reveals, each on its own: cards (a row of 3+ look-alike boxes), carousels and
   logo strips as one block, and every other heading, paragraph, list item, image,
   button, form ... (the outermost one wins: a paragraph in a card goes with the card).
   Left alone: the header and menus, the preloader, the top strips, dialogs.
   Blocks marked .reveal are left to the sparklayer kit, which animates them the same way.
   The rise uses the "translate" property, not "transform", so cards that already use a
   transform (tilt, lift, centring) reveal without jumping; once shown, the element is
   handed back to its own styles. Nothing is hidden without JavaScript or with reduced motion. */
(function () {
    "use strict";
    if (!("IntersectionObserver" in window)) return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    var SKIP = ".site-header, header.header, .dm-preloader, .mobile-nav, .mega-panel, nav, dialog, [aria-modal='true'], [hidden], .dm-unb, .dm-topbar, .ssi-floating-actions";
    var MOVING = "[class*='track'], [class*='marquee'], [class*='swiper'], [class*='slider'], [class*='carousel'], [class*='ticker'], [class*='viewport']";
    var CONTENT = "h1, h2, h3, h4, h5, h6, p, li, blockquote, figure, img, video, iframe, table, form, dl, details, " +
                  ".btn, a[class*='btn'], a[class*='button'], button, [class*='label'], [class*='eyebrow'], [class*='kicker']";

    var css = document.createElement("style");
    css.textContent =
        ".dm-rv{opacity:0;translate:0 12px;transition:opacity .55s cubic-bezier(.22,.8,.3,1),translate .55s cubic-bezier(.22,.8,.3,1)}" +
        ".dm-rv.dm-rv-in{opacity:1;translate:0 0}";
    document.head.appendChild(css);

    // the site's older scroll-in effects: shown straight away, this one takes over
    [].forEach.call(document.querySelectorAll(".dm-reveal, .ds-rv, .fx-rise"), function (el) {
        el.classList.remove("dm-reveal", "ds-rv", "fx-rise");
        el.classList.add("dm-visible", "ds-in", "is-visible", "fx-in");
    });

    function shown(el) { return el.getClientRects().length > 0; }
    function eligible(el) { return !el.closest(SKIP) && !el.closest(MOVING) && !el.closest(".reveal") && shown(el); }
    var targets = [];
    function add(el) { if (targets.indexOf(el) < 0) targets.push(el); }
    function taken(el) { return targets.some(function (t) { return t === el || t.contains(el) || el.contains(t); }); }

    function collect() {
        // 1. cards: a run of 3+ look-alike siblings (same tag and first class), each a real box
        [].forEach.call(document.querySelectorAll("main *, body > section *, footer *"), function (el) {
            if (el.closest(SKIP) || el.closest(MOVING)) return;
            var kids = [].filter.call(el.children, function (k) { return shown(k) && !/^(SCRIPT|STYLE|BR|svg|LI)$/i.test(k.tagName); });
            if (kids.length < 3) return;
            var key = function (k) { return k.tagName + "." + (k.classList[0] || ""); };
            var same = kids.filter(function (k) { return key(k) === key(kids[0]); });
            if (same.length < 3 || same.length < kids.length * .6) return;
            var boxy = same.every(function (k) {
                var r = k.getBoundingClientRect();
                return r.width >= 140 && r.height >= 120 && k.querySelector("h2, h3, h4, h5, img, svg, p");
            });
            if (!boxy) return;
            same.forEach(function (c) { if (eligible(c) && !taken(c)) add(c); });
        });
        // 2. carousels and strips: the whole block, so its own sliding is not disturbed
        [].forEach.call(document.querySelectorAll(MOVING), function (m) {
            var box = m;
            while (box.parentElement && box.parentElement.closest(MOVING)) box = box.parentElement.closest(MOVING);
            var wrap = box.parentElement;
            if (!wrap || wrap.closest(SKIP) || wrap === document.body || /^(MAIN|SECTION|FOOTER)$/.test(wrap.tagName) || !shown(wrap) || taken(wrap)) return;
            add(wrap);
        });
        // 3. every other piece of content, the outermost one
        [].forEach.call(document.querySelectorAll(CONTENT), function (el) {
            if (!eligible(el) || taken(el)) return;
            var up = el.parentElement && el.parentElement.closest(CONTENT);
            if (up && eligible(up)) return;
            var r = el.getBoundingClientRect();
            if (r.width < 8 || r.height < 8) return;
            add(el);
        });
    }

    function show(el) {
        if (!el.classList.contains("dm-rv") || el.classList.contains("dm-rv-in")) return;
        el.classList.add("dm-rv-in");
        // once in place, back to its own styles (hover lift, photo zoom ...)
        setTimeout(function () { el.classList.remove("dm-rv", "dm-rv-in"); }, 650);
    }

    function start() {
        collect();
        var io = new IntersectionObserver(function (es) {
            es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); show(e.target); } });
        }, { threshold: .12 });
        var h = window.innerHeight || document.documentElement.clientHeight;
        var waiting = [];
        targets.forEach(function (el) {
            if (el.getBoundingClientRect().top >= 1.25 * h) {   // further down: hide and wait
                el.classList.add("dm-rv");
                io.observe(el);
                waiting.push(el);
            }
        });
        // backup for the observer: a plain position check while scrolling, so nothing
        // can stay hidden
        var queued = false;
        function check() {
            queued = false;
            var vh = window.innerHeight || document.documentElement.clientHeight;
            waiting = waiting.filter(function (el) {
                if (!el.classList.contains("dm-rv")) return false;
                var r = el.getBoundingClientRect();
                if (r.top < vh - Math.min(r.height * .12, 80)) { io.unobserve(el); show(el); return false; }
                return true;
            });
            if (!waiting.length) { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); }
        }
        function onScroll() { if (!queued) { queued = true; setTimeout(check, 80); } }
        window.addEventListener("scroll", onScroll, { passive: true });
        window.addEventListener("resize", onScroll, { passive: true });
    }

    // this script runs at the end of <body>, so the page is already parsed
    start();
}());
