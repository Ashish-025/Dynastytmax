/* Header, Products dropdown (every page): pointing at a product name shows that product's
   photo, zooming in, with its name and one line in the overview card; leaving the dropdown
   puts the card back. Works with the home page header (#nav) and the site header
   (.site-header, the nav item marked data-pnav-products). Zoom styles: index.html and
   header-v2.css (.pnav-zoom). */
(function () {
    "use strict";
    // [photo, one line, "cover" for real-world photos / "contain" for product shots on white]
    var MAP = {
        "AIS-140 VLTD": ["images/ais140.png", "Certified tracking for commercial and public vehicles.", "contain"],
        "Mining VTS": ["images/mining%20gps.jpg", "Live tracking built for mining fleets and i3MS.", "cover"],
        "GPS Trackers": ["images/v5-GPS.jpg", "Know where every vehicle is, right now.", "contain"],
        "Fuel Sensor": ["images/dd3665_702a944f78e74d37863e2e3ce3bd6f4c~mv2.avif", "Every litre measured, every theft flagged.", "contain"],
        "Dash Camera": ["images/ee202l-1-s-jpg-500x500.webp", "A clear record of every trip.", "contain"],
        "Speed Governor": ["images/autograde-speed-governor-1000x1000.jpg", "Safe speeds, enforced on every road.", "contain"],
        "FDSS": ["images/fire-detection-suppression-system-fdss-1000x1000.webp", "Fire detected and put out before it spreads.", "contain"],
        "Reflective Tape": ["images/41B6Zv325xL._SX342_SY445_QL70_FMwebp_.webp", "Seen from far away, day and night.", "contain"],
        "CCTV": ["images/cctv%206.png", "Cameras for offices, sites and industries.", "cover"],
        "Biometrics & Access Control": ["images/security.jpg", "Attendance and entry, one fingerprint away.", "cover"]
    };

    function setup(box) {
        var art = box.querySelector(".pnav-art"), title = box.querySelector(".pnav-hero-t"), sub = box.querySelector(".pnav-hero-s");
        if (!art || !title || !sub || box.hasAttribute("data-pnav-ready")) return;
        box.setAttribute("data-pnav-ready", "");
        var titleText = title.firstChild;               // the text before the arrow
        var start = { title: titleText ? titleText.nodeValue : "", sub: sub.textContent };

        // the product photo sits in its own layer over the card, so it can zoom in
        var zoom = document.createElement("img");
        zoom.className = "pnav-zoom";
        zoom.alt = "";
        zoom.setAttribute("aria-hidden", "true");
        art.appendChild(zoom);

        // load the photos the first time the menu opens, and keep the text area as tall
        // as the default text so nothing below it jumps
        var loaded = false;
        box.addEventListener("mouseenter", function () {
            if (loaded) return;
            loaded = true;
            Object.keys(MAP).forEach(function (k) { var im = new Image(); im.src = MAP[k][0]; });
            setTimeout(function () { if (sub.offsetHeight) sub.style.minHeight = sub.offsetHeight + "px"; }, 50);
        });

        var current = null;
        function show(name) {
            if (name === current) return;
            current = name;
            if (name && MAP[name]) {
                var m = MAP[name];
                zoom.className = "pnav-zoom pnav-zoom--" + m[2];
                zoom.src = m[0];
                void zoom.offsetWidth;                 // restart the zoom for every product
                zoom.classList.add("is-in");
                if (titleText) titleText.nodeValue = name;
                sub.textContent = m[1];
            } else {
                zoom.className = "pnav-zoom";          // back to the card's own photo
                if (titleText) titleText.nodeValue = start.title;
                sub.textContent = start.sub;
            }
        }
        [].forEach.call(box.querySelectorAll(".pnav-col--cap .pnav-item, .pnav-col--mod .pnav-item"), function (a) {
            var t = a.querySelector(".pnav-t");
            if (!t) return;
            var name = t.textContent.trim();
            a.addEventListener("mouseenter", function () { show(name); });
            a.addEventListener("focus", function () { show(name); });
        });
        box.addEventListener("mouseleave", function () { show(null); });
    }

    // home page header
    [].forEach.call(document.querySelectorAll("#nav .nav-desktop > ul > li.with-menu"), function (li) {
        var s = li.querySelector(".menu-link span");
        if (s && s.textContent.trim() === "Products") setup(li);
    });
    // site header on the other pages
    [].forEach.call(document.querySelectorAll("[data-pnav-products]"), setup);
}());
