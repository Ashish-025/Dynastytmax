/* Turns the admin data (data/*.json) into the HTML blocks on the site's pages.

   Each editable block on a page sits between two markers, e.g.
       <!-- admin:home-products -->  ...cards...  <!-- /admin:home-products -->
   and publishing replaces only what is between them, so the rest of the page
   is never touched.

   Works in Node (the /api functions) and in a browser (the tests). */
(function (root) {
    "use strict";

    function esc(v) {
        return String(v == null ? "" : v)
            .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }

    // only site-relative paths and https links are allowed in src/href
    function url(v) {
        v = String(v == null ? "" : v).trim();
        if (/^https:\/\/[^\s"'<>]+$/i.test(v)) return esc(v);
        if (/^[a-z0-9._~\-\/%?=&]+$/i.test(v) && v.indexOf("//") < 0 && v.indexOf("..") < 0) return esc(v);
        return "";
    }

    var BADGE_COLORS = ["green", "blue", "yellow"];

    // ---- Home page: the product card row -------------------------------------------
    function homeProducts(products) {
        return products.filter(function (p) { return p.showOnHome; }).map(function (p) {
            return '      <a class="acn-card" href="https://www.dynastymax.in/mobility-vehicle-solutions.html" aria-label="' + esc(p.name) + '">\n' +
                '        <div class="acn-card__img"><img src="' + url(p.homeImage || p.image) + '" alt="" loading="lazy" decoding="async"></div>\n' +
                '        <div class="acn-card__label">' + esc(p.homeLabel || "GPS Device") + '</div>\n' +
                '        <div class="acn-card__title">' + esc(p.name) + '</div>\n' +
                '        <div class="acn-card__sliding">\n' +
                '          <div class="acn-card__front"></div>\n' +
                '          <div class="acn-card__back"><p class="acn-card__content">' + esc(p.description) + '</p></div>\n' +
                '        </div>\n' +
                '        <span class="acn-card__btn">Explore <span aria-hidden="true">&#8250;</span></span>\n' +
                '      </a>';
        }).join("\n");
    }

    // ---- Vehicle solutions page: the product grid ----------------------------------
    function pageProducts(products) {
        return products.map(function (p) {
            var color = BADGE_COLORS.indexOf(p.badgeColor) >= 0 ? p.badgeColor : "blue";
            var badge = p.badge ? '                    <span class="badge ' + color + '">' + esc(p.badge) + '</span>\n\n' : "";
            var feats = (p.features || []).filter(Boolean).map(function (f) {
                return "                        <li>" + esc(f) + "</li>";
            }).join("\n");
            return '            <article class="product-card dm-reveal">\n\n' +
                '                <div class="product-image-area">\n\n' +
                badge +
                '                    <img\n' +
                '                        src="' + url(p.image) + '"\n' +
                '                        alt="' + esc(p.imageAlt || p.name) + '"\n' +
                '                    >\n\n' +
                '                </div>\n\n' +
                '                <div class="product-content">\n\n' +
                '                    <h2>' + esc(p.name) + '</h2>\n\n' +
                '                    <p>\n                        ' + esc(p.description) + '\n                    </p>\n\n' +
                (feats ? '                    <ul>\n' + feats + '\n                    </ul>\n\n' : "") +
                '                    <a href="' + (url(p.link) || "contact.html") + '" class="details">\n' +
                '                        View Details\n' +
                '                        <span>→</span>\n' +
                '                    </a>\n\n' +
                '                </div>\n\n' +
                '            </article>\n';
        }).join("\n");
    }

    // ---- Home page: the running client logo strip ----------------------------------
    // split into 3 rows, as even as possible (the strip's script animates each row)
    function clients(list) {
        // e.g. 19 logos -> 7, 6, 6
        var rows = [], base = Math.floor(list.length / 3), extra = list.length % 3, at = 0;
        for (var r = 0; r < 3; r++) {
            var n = base + (r < extra ? 1 : 0);
            rows.push(list.slice(at, at + n));
            at += n;
        }
        return rows.filter(function (r) { return r.length; }).map(function (r) {
            return '<div class="sl-row">\n' + r.map(function (c) {
                var logo = url(c.logo);
                return '    <div class="sl-tile sl-tile--client" data-person="' + esc(c.name) + '" data-review="" data-role="' +
                    esc(c.caption || "Dynasty Max client") + '" data-avatar="' + logo + '"><img src="' + logo + '" alt="' +
                    esc(c.alt || c.name) + '" width="400" height="200" decoding="async" loading="lazy" /></div>';
            }).join("\n") + '\n</div>';
        }).join("\n");
    }

    // ---- Home page: Why Choose Us video and the two floating photos ----------------
    function whyMedia(m) {
        return '      <div class="dm-why-main"><video src="' + url(m.whyVideo) + '" poster="' + url(m.whyPoster) +
            '" autoplay muted loop playsinline preload="metadata" aria-hidden="true"></video></div>\n' +
            '      <div class="dm-why-float dm-why-float--x"><img src="' + url(m.whyTop) + '" alt="' + esc(m.whyTopAlt) +
            '" width="320" height="240" loading="lazy" decoding="async"></div>\n' +
            '      <div class="dm-why-float dm-why-float--y"><img src="' + url(m.whyBottom) + '" alt="' + esc(m.whyBottomAlt) +
            '" width="1536" height="1024" loading="lazy" decoding="async"></div>';
    }

    // replace what is between <!-- admin:NAME --> and <!-- /admin:NAME -->
    function fill(html, name, block) {
        var open = "<!-- admin:" + name + " -->", close = "<!-- /admin:" + name + " -->";
        var a = html.indexOf(open), b = html.indexOf(close);
        if (a < 0 || b < a || html.indexOf(open, a + 1) >= 0) throw new Error("Marker " + name + " missing or repeated");
        return html.slice(0, a + open.length) + "\n" + block + "\n" + html.slice(b);
    }

    // the pages each data file feeds, and how
    var PAGES = {
        "index.html": function (html, d) {
            html = fill(html, "home-products", homeProducts(d.products));
            html = fill(html, "clients", clients(d.clients));
            return fill(html, "why-media", whyMedia(d.media));
        },
        "mobility-vehicle-solutions.html": function (html, d) {
            return fill(html, "products", pageProducts(d.products));
        }
    };

    var api = { esc: esc, url: url, homeProducts: homeProducts, pageProducts: pageProducts, clients: clients, whyMedia: whyMedia, fill: fill, PAGES: PAGES };
    if (typeof module !== "undefined" && module.exports) module.exports = api; else root.AdminRender = api;
})(this);
