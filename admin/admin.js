/* Dynasty Max admin panel.
   Talks to /api/admin/*. Changes to products, client logos and media are kept here until
   "Publish to website"; that sends the section to the server, which commits it to GitHub
   and Vercel redeploys the site (about a minute). Uploads are saved straight away. */
(function () {
    "use strict";

    // ---------------------------------------------------------------- helpers
    var $ = function (s, el) { return (el || document).querySelector(s); };

    // h("div.cls", {attr}, child, child...) -> element; strings become text (never HTML)
    function h(tag, attrs) {
        var m = tag.split("."), el = document.createElement(m[0]);
        if (m.length > 1) el.className = m.slice(1).join(" ");
        var kids = [].slice.call(arguments, 2);
        if (attrs != null && (attrs.nodeType || typeof attrs !== "object" || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
        Object.keys(attrs || {}).forEach(function (k) {
            var v = attrs[k];
            if (v == null || v === false) return;
            if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
            else if (k === "html") el.innerHTML = v;                  // only ever used with fixed strings
            else if (k in el && k !== "list" && typeof v !== "string") el[k] = v;
            else el.setAttribute(k, v === true ? "" : v);
        });
        (function add(list) {
            list.forEach(function (c) {
                if (c == null || c === false) return;
                if (Array.isArray(c)) return add(c);
                el.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
            });
        })(kids);
        return el;
    }
    function icon(d) {
        var s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        s.setAttribute("viewBox", "0 0 24 24");
        s.innerHTML = '<path d="' + d + '"/>';
        return s;
    }
    var I = {
        up: "M12 19V5M5 12l7-7 7 7", down: "M12 5v14M5 12l7 7 7-7", edit: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
        trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13", plus: "M12 5v14M5 12h14", copy: "M8 8h12v12H8zM4 16V4h12"
    };
    function clone(x) { return JSON.parse(JSON.stringify(x)); }
    function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

    // site files are referenced without a leading slash (e.g. images/x.png); the panel lives in /admin/
    var localPreview = {};                      // just-uploaded files, shown before the site redeploys
    function src(p) {
        if (!p) return "";
        if (localPreview[p]) return localPreview[p];
        return /^https:\/\//.test(p) ? p : "/" + p;
    }
    function bg(p) { return p ? { style: "background-image:url('" + src(p).replace(/'/g, "%27") + "')" } : {}; }

    function toast(msg, bad) {
        var t = h("div.toast" + (bad ? ".bad" : ""), msg);
        $("#toasts").appendChild(t);
        setTimeout(function () { t.remove(); }, bad ? 7000 : 4500);
    }

    function api(path, method, body) {
        return fetch("/api/admin/" + path, {
            method: method || "GET",
            credentials: "same-origin",
            headers: body !== undefined ? { "Content-Type": "application/json", "X-DM-Admin": "1" } : { "X-DM-Admin": "1" },
            body: body !== undefined ? JSON.stringify(body) : undefined
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) {
                if (r.status === 401 && path !== "session") { showLogin(); throw new Error(d.error || "Please log in again."); }
                if (!r.ok) { var e = new Error(d.error || "Something went wrong (" + r.status + ")."); e.status = r.status; e.data = d; throw e; }
                return d;
            });
        });
    }

    function when(iso) {
        var d = new Date(iso);
        if (isNaN(d)) return "";
        var mins = Math.round((Date.now() - d) / 60000);
        if (mins < 1) return "just now";
        if (mins < 60) return mins + " min ago";
        if (mins < 1440) return Math.round(mins / 60) + " h ago";
        return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
    }

    // ---------------------------------------------------------------- state
    var S = {
        setup: {},
        live: null,           // as last loaded / published
        draft: null,          // what is being edited
        enquiries: null,
        enqFilter: "all",
        files: null,
        view: "dashboard"
    };
    var SECTIONS = { products: "Products", clients: "Client logos", media: "Photos & video" };
    function dirty(sec) { return S.live && !same(S.live[sec], S.draft[sec]); }

    function refreshDirty() {
        Object.keys(SECTIONS).forEach(function (sec) {
            var dot = $('[data-dirty="' + sec + '"]');
            if (dot) dot.classList.toggle("is-on", !!dirty(sec));
        });
        var sec = SECTIONS[S.view] ? S.view : null, bar = $("#publishBar");
        bar.hidden = !(sec && dirty(sec));
        if (sec) $("#publishText").textContent = "Unpublished changes to " + SECTIONS[sec].toLowerCase() + ".";
    }
    window.addEventListener("beforeunload", function (e) {
        if (S.live && Object.keys(SECTIONS).some(dirty)) { e.preventDefault(); e.returnValue = ""; }
    });

    // ---------------------------------------------------------------- log in / out
    function showLogin() {
        $("#app").hidden = true;
        $("#login").hidden = false;
        setTimeout(function () { $("#password").focus(); }, 50);
    }
    $("#loginForm").addEventListener("submit", function (e) {
        e.preventDefault();
        var btn = $("#loginForm button"), err = $("#loginError");
        btn.disabled = true; err.textContent = "";
        api("session", "POST", { password: $("#password").value }).then(function () {
            $("#password").value = "";
            start();
        }).catch(function (x) { err.textContent = x.message; }).then(function () { btn.disabled = false; });
    });
    $("#logout").addEventListener("click", function () {
        if (S.live && Object.keys(SECTIONS).some(dirty) && !confirm("You have unpublished changes. Log out anyway?")) return;
        api("session", "DELETE").catch(function () {}).then(function () { S.live = S.draft = null; showLogin(); });
    });

    function start() {
        api("session").then(function (d) {
            S.setup = d.setup || {};
            $("#login").hidden = true;
            $("#app").hidden = false;
            go(location.hash.slice(1) || "dashboard");
            loadContent();
            loadEnquiries(true);
        }).catch(function () { showLogin(); });
    }

    function loadContent() {
        if (!S.setup.github) { render(); return; }
        return api("content").then(function (d) {
            S.recent = d.recent || [];
            S.live = { products: d.products, clients: d.clients, media: d.media };
            S.draft = clone(S.live);
            render();
        }).catch(function (e) { S.loadError = e.message; render(); });
    }
    function loadEnquiries(quiet) {
        if (!S.setup.enquiries) return;
        return api("enquiries").then(function (d) {
            S.enquiries = d.enquiries;
            updateUnread();
            if (S.view === "enquiries" || S.view === "dashboard") render();
        }).catch(function (e) { if (!quiet) toast(e.message, true); });
    }
    function updateUnread() {
        var n = (S.enquiries || []).filter(function (e) { return !e.read; }).length, c = $("#unreadCount");
        c.hidden = !n; c.textContent = n;
    }

    // ---------------------------------------------------------------- navigation
    var VIEWS = { dashboard: "Dashboard", products: "Products", clients: "Client logos", media: "Photos & video", enquiries: "Enquiries" };
    function go(view) {
        if (!VIEWS[view]) view = "dashboard";
        S.view = view;
        if (location.hash.slice(1) !== view) history.replaceState(null, "", "#" + view);
        [].forEach.call(document.querySelectorAll("#nav a"), function (a) { a.classList.toggle("is-on", a.getAttribute("data-view") === view); });
        $("#app").classList.remove("nav-open");
        render();
        window.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", function () { go(location.hash.slice(1)); });
    $("#menuBtn").addEventListener("click", function () { $("#app").classList.toggle("nav-open"); });

    function render() {
        var view = $("#view"), actions = $("#viewActions");
        $("#viewTitle").textContent = VIEWS[S.view];
        view.textContent = ""; actions.textContent = "";
        var needsContent = SECTIONS[S.view] || S.view === "dashboard";
        if (needsContent && !S.setup.github && S.view !== "dashboard") view.appendChild(setupNotice("github"));
        else if (needsContent && S.loadError && !S.live) view.appendChild(h("div.notice", h("div", h("b", "Could not load the website content."), h("p", S.loadError))));
        else if (needsContent && S.setup.github && !S.live) view.appendChild(h("div.loading", h("span.spin"), "Loading…"));
        else ({ dashboard: viewDashboard, products: viewProducts, clients: viewClients, media: viewMedia, enquiries: viewEnquiries })[S.view](view, actions);
        refreshDirty();
    }

    function setupNotice(what) {
        if (what === "github") return h("div.notice", h("div",
            h("b", "Publishing is not set up yet."),
            h("p", "In Vercel, add the environment variables ", h("code", "GITHUB_TOKEN"), " and ", h("code", "GITHUB_REPO"),
                " (see ADMIN-SETUP.md in the project), then redeploy.")));
        return h("div.notice", h("div",
            h("b", "Enquiry storage is not set up yet."),
            h("p", "In Vercel, open Storage, create a free Upstash Redis database and connect it to this project, then redeploy. Until then, the contact form still sends enquiries to WhatsApp.")));
    }

    // ---------------------------------------------------------------- publish bar
    $("#publishBtn").addEventListener("click", function () {
        var sec = S.view, btn = this;
        if (!SECTIONS[sec] || !dirty(sec)) return;
        btn.disabled = true; btn.textContent = "Publishing…";
        api("content", "PUT", { section: sec, data: S.draft[sec] }).then(function (d) {
            S.live[sec] = clone(d.data);
            S.draft[sec] = clone(d.data);
            S.recent = [{ sha: (d.commit || "").slice(0, 7), message: "Admin: update " + SECTIONS[sec].toLowerCase(), date: new Date().toISOString() }].concat(S.recent || []).slice(0, 6);
            toast("Published. The website updates in about a minute.");
            render();
        }).catch(function (e) { toast(e.message, true); }).then(function () { btn.disabled = false; btn.textContent = "Publish to website"; });
    });
    $("#discardBtn").addEventListener("click", function () {
        var sec = S.view;
        if (!SECTIONS[sec] || !confirm("Discard your unpublished changes to " + SECTIONS[sec].toLowerCase() + "?")) return;
        S.draft[sec] = clone(S.live[sec]);
        render();
    });

    // ---------------------------------------------------------------- dashboard
    function viewDashboard(view) {
        var d = S.draft || {}, products = d.products || [], unread = (S.enquiries || []).filter(function (e) { return !e.read; }).length;
        view.appendChild(h("div.stats",
            h("a.stat", { href: "#products" }, h("b", S.draft ? products.length : "–"), h("span", "Products")),
            h("a.stat", { href: "#products" }, h("b", S.draft ? products.filter(function (p) { return p.showOnHome; }).length : "–"), h("span", "On the home page")),
            h("a.stat", { href: "#clients" }, h("b", S.draft ? (d.clients || []).length : "–"), h("span", "Client logos")),
            h("a.stat", { href: "#enquiries" }, h("b", S.setup.enquiries ? (S.enquiries ? unread : "…") : "–"), h("span", "Unread enquiries"))
        ));
        var items = [
            [true, "Logged in", "The admin password is set."],
            [S.setup.github, "Publishing", S.setup.github ? "Changes go live on the " + S.setup.branch + " branch." : "Add GITHUB_TOKEN and GITHUB_REPO in Vercel."],
            [S.setup.enquiries, "Enquiry storage", S.setup.enquiries ? "Contact form messages are saved here." : "Connect a free Upstash Redis database in Vercel → Storage."]
        ];
        view.appendChild(h("div.dash",
            h("div.card", h("h2", "Recent publishes"),
                (S.recent && S.recent.length) ? h("ul.timeline", S.recent.map(function (c) {
                    return h("li", h("span", c.message), h("time", { datetime: c.date, title: new Date(c.date).toLocaleString() }, when(c.date)));
                })) : h("p.muted", S.setup.github ? "Nothing published from the panel yet." : "Publishing is not set up yet.")),
            h("div.card", h("h2", "Setup"), h("ul.checklist", items.map(function (it) {
                return h("li." + (it[0] ? "yes" : "no"), h("i", it[0] ? "✓" : "!"), h("div", h("b", it[1]), h("div.muted", it[2])));
            })))
        ));
    }

    // ---------------------------------------------------------------- image preparation (in the browser)
    function loadImage(file) {
        return new Promise(function (ok, fail) {
            var url = URL.createObjectURL(file), img = new Image();
            img.onload = function () { ok(img); };
            img.onerror = function () { fail(new Error("That file could not be opened as a picture.")); };
            img.src = url;
        });
    }
    // the box around everything that is not white / transparent
    function contentBox(img) {
        var c = document.createElement("canvas"), w = c.width = img.naturalWidth, hgt = c.height = img.naturalHeight, x = c.getContext("2d");
        x.drawImage(img, 0, 0);
        var d = x.getImageData(0, 0, w, hgt).data, minX = w, minY = hgt, maxX = -1, maxY = -1;
        for (var y = 0; y < hgt; y += 2) for (var i = 0; i < w; i += 2) {
            var o = (y * w + i) * 4;
            if (d[o + 3] > 20 && d[o] + d[o + 1] + d[o + 2] < 690) { if (i < minX) minX = i; if (i > maxX) maxX = i; if (y < minY) minY = y; if (y > maxY) maxY = y; }
        }
        if (maxX < 0) return { x: 0, y: 0, w: w, h: hgt };
        minX = Math.max(0, minX - 4); minY = Math.max(0, minY - 4);
        return { x: minX, y: minY, w: Math.min(w, maxX + 5) - minX, h: Math.min(hgt, maxY + 5) - minY };
    }
    // draw the picture into a box on a canvas; align "bottom" or "center"
    function compose(img, box, W, H, bx, by, bw, bhh, align, white) {
        var c = document.createElement("canvas"); c.width = W; c.height = H;
        var x = c.getContext("2d");
        if (white) { x.fillStyle = "#fff"; x.fillRect(0, 0, W, H); }
        x.imageSmoothingQuality = "high";
        var s = Math.min(bw / box.w, bhh / box.h), w = box.w * s, hh = box.h * s;
        x.drawImage(img, box.x, box.y, box.w, box.h, bx + (bw - w) / 2, align === "bottom" ? by + bhh - hh : by + (bhh - hh) / 2, w, hh);
        return c;
    }
    function canvasData(c, type, q) {
        return c.toDataURL(type, q).split(",")[1];
    }
    // product photo -> the GPS page picture (800x800) and the home card picture (520x800), like the existing ones
    function prepareProduct(file) {
        return loadImage(file).then(function (img) {
            var box = contentBox(img);
            return {
                page: canvasData(compose(img, box, 800, 800, 60, 60, 680, 680, "center", true), "image/jpeg", .88),
                card: canvasData(compose(img, box, 520, 800, 60, 330, 400, 430, "bottom", true), "image/jpeg", .88)
            };
        });
    }
    // client logo -> 600x300 PNG, logo centred with a little room, background kept transparent
    function prepareLogo(file) {
        return loadImage(file).then(function (img) {
            var box = contentBox(img);
            return canvasData(compose(img, box, 600, 300, 40, 30, 520, 240, "center", false), "image/png");
        });
    }
    // photo -> at most 1600 px wide JPEG
    function preparePhoto(file) {
        return loadImage(file).then(function (img) {
            var s = Math.min(1, 1600 / img.naturalWidth), w = Math.round(img.naturalWidth * s), hh = Math.round(img.naturalHeight * s);
            return canvasData(compose(img, { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight }, w, hh, 0, 0, w, hh, "center", true), "image/jpeg", .85);
        });
    }
    function fileBase64(file) {
        return new Promise(function (ok, fail) {
            var r = new FileReader();
            r.onload = function () { ok(String(r.result).split(",")[1]); };
            r.onerror = function () { fail(new Error("Could not read the file.")); };
            r.readAsDataURL(file);
        });
    }
    function upload(name, base64, mime) {
        return api("files", "POST", { name: name, base64: base64 }).then(function (d) {
            if (mime) localPreview[d.path] = "data:" + mime + ";base64," + base64;
            S.files = null;
            return d.path;
        });
    }
    function baseName(file) { return (file.name || "file").replace(/\.[^.]+$/, ""); }

    // a picture field with a preview and an Upload button; onFile(file) returns a promise
    function photoPicker(opts) {
        var thumb = h("div.thumb" + (opts.wide ? ".wide" : ""), bg(opts.value)),
            input = h("input", { type: "file", accept: opts.accept || "image/*" }),
            btn = h("button.btn.btn-sm", { type: "button", onclick: function () { input.click(); } }, opts.value ? "Replace" : "Upload"),
            note = h("p", opts.note || "");
        input.addEventListener("change", function () {
            var f = input.files[0];
            input.value = "";
            if (!f) return;
            btn.disabled = true; btn.textContent = "Uploading…";
            opts.onFile(f).then(function (p) {
                thumb.setAttribute("style", "background-image:url('" + src(p) + "')");
                btn.textContent = "Replace";
            }).catch(function (e) { toast(e.message, true); btn.textContent = opts.value ? "Replace" : "Upload"; })
              .then(function () { btn.disabled = false; });
        });
        return h("div.field", opts.label, h("div.photo-pick" + (opts.wide ? ".wide" : ""), thumb, h("div", btn, input, note)));
    }

    // ---------------------------------------------------------------- dialog
    function openDialog(title, body, onSave, saveLabel) {
        var dlg = $("#dialog"), err = h("p.form-error", { role: "alert" });
        dlg.textContent = "";
        var form = h("form", { method: "dialog" },
            h("header", h("h2", title), h("button.btn.btn-ghost.btn-icon", { type: "button", "aria-label": "Close", onclick: function () { dlg.close(); } }, "✕")),
            h("div.body", body, err),
            h("footer", h("button.btn", { type: "button", onclick: function () { dlg.close(); } }, "Cancel"),
                h("button.btn.btn-primary", { type: "submit" }, saveLabel || "Save")));
        form.addEventListener("submit", function (e) {
            e.preventDefault();
            var msg = onSave();
            if (msg) { err.textContent = msg; return; }
            dlg.close();
            render();
        });
        dlg.appendChild(form);
        dlg.showModal();
        var first = form.querySelector(".body input:not([type=file]), .body textarea");
        if (first) first.focus();
    }
    function field(label, input, hint) { return h("label.field", label, hint ? h("small", hint) : null, input); }

    function moveItem(list, i, by) {
        var j = i + by;
        if (j < 0 || j >= list.length) return;
        var t = list[i]; list[i] = list[j]; list[j] = t;
        render();
    }

    // ---------------------------------------------------------------- products
    function viewProducts(view, actions) {
        var list = S.draft.products, q = (S.productSearch || "").toLowerCase();
        actions.appendChild(h("button.btn.btn-primary", { type: "button", onclick: function () { editProduct(-1); } }, icon(I.plus), "Add product"));
        view.appendChild(h("div.notice.info", h("div",
            h("b", "Shown on the Vehicle solutions page in this order."),
            h("p", "Switch on “Home” to also show a product in the home page product row (8 fill it evenly)."))));
        var search = h("input", { type: "search", placeholder: "Search products", value: S.productSearch || "", oninput: function () { S.productSearch = this.value; drawRows(); } });
        view.appendChild(h("div.toolbar", h("label.field.search", search), h("span.muted", list.filter(function (p) { return p.showOnHome; }).length + " on the home page")));
        var rows = h("div.rows");
        view.appendChild(rows);
        function drawRows() {
            q = (S.productSearch || "").toLowerCase();
            rows.textContent = "";
            if (!list.length) { rows.appendChild(h("div.empty", "No products yet.")); return; }
            list.forEach(function (p, i) {
                if (q && (p.name + " " + p.description).toLowerCase().indexOf(q) < 0) return;
                var toggle = h("input", { type: "checkbox", checked: !!p.showOnHome, onchange: function () { p.showOnHome = this.checked; render(); } });
                rows.appendChild(h("div.row",
                    h("div.thumb", bg(p.image)),
                    h("div.row-main",
                        h("h3", p.name, p.badge ? h("span.chip." + p.badgeColor, p.badge) : null, p.showOnHome ? h("span.chip.home", "Home") : null),
                        h("p", p.description)),
                    h("div.row-actions",
                        h("label.switch", { title: "Show on the home page" }, toggle, h("i"), "Home"),
                        h("button.btn.btn-ghost.btn-icon", { type: "button", title: "Move up", "aria-label": "Move " + p.name + " up", disabled: i === 0, onclick: function () { moveItem(list, i, -1); } }, icon(I.up)),
                        h("button.btn.btn-ghost.btn-icon", { type: "button", title: "Move down", "aria-label": "Move " + p.name + " down", disabled: i === list.length - 1, onclick: function () { moveItem(list, i, 1); } }, icon(I.down)),
                        h("button.btn.btn-sm", { type: "button", onclick: function () { editProduct(i); } }, icon(I.edit), "Edit"),
                        h("button.btn.btn-ghost.btn-icon.btn-danger", { type: "button", title: "Delete", "aria-label": "Delete " + p.name, onclick: function () {
                            if (confirm("Delete “" + p.name + "”? It goes from the website when you publish.")) { list.splice(i, 1); render(); }
                        } }, icon(I.trash)))));
            });
        }
        drawRows();
    }

    function editProduct(i) {
        var isNew = i < 0, p = isNew ? { name: "", badge: "", badgeColor: "blue", image: "", imageAlt: "", description: "", features: ["", "", "", ""], link: "contact.html", showOnHome: false, homeLabel: "GPS Device", homeImage: "" } : clone(S.draft.products[i]);
        while (p.features.length < 4) p.features.push("");
        var name = h("input", { value: p.name, maxlength: 80, required: true }),
            badge = h("input", { value: p.badge, maxlength: 30, placeholder: "e.g. New, 4G, AIS140" }),
            color = h("select", ["blue", "green", "yellow"].map(function (c) { return h("option", { value: c, selected: p.badgeColor === c }, c[0].toUpperCase() + c.slice(1)); })),
            desc = h("textarea", { maxlength: 300 }, p.description),
            alt = h("input", { value: p.imageAlt, maxlength: 160, placeholder: "What the photo shows" }),
            home = h("input", { type: "checkbox", checked: p.showOnHome }),
            homeLabel = h("input", { value: p.homeLabel, maxlength: 40, placeholder: "e.g. GPS Device · New" }),
            feats = h("div.features");
        function drawFeats() {
            feats.textContent = "";
            p.features.forEach(function (f, k) {
                var inp = h("input", { value: f, maxlength: 80, placeholder: "Feature " + (k + 1), oninput: function () { p.features[k] = this.value; } });
                feats.appendChild(h("div", h("span.field", { style: "flex:1" }, inp),
                    h("button.btn.btn-ghost.btn-icon", { type: "button", "aria-label": "Remove feature", onclick: function () { p.features.splice(k, 1); drawFeats(); } }, icon(I.trash))));
            });
            if (p.features.length < 8) feats.appendChild(h("div", h("button.btn.btn-sm", { type: "button", onclick: function () { p.features.push(""); drawFeats(); } }, icon(I.plus), "Add feature")));
        }
        drawFeats();
        var photo = photoPicker({
            label: "Photo", value: p.image,
            note: "A product shot on a white background works best. It is trimmed and sized for the product page and the home card automatically.",
            onFile: function (f) {
                return prepareProduct(f).then(function (out) {
                    var n = baseName(f);
                    // both pictures in one request, so they arrive in one commit / one redeploy
                    return api("files", "POST", { files: [{ name: n + "-page.jpg", base64: out.page }, { name: n + "-card.jpg", base64: out.card }] }).then(function (d) {
                        p.image = d.files[0].path; p.homeImage = d.files[1].path;
                        localPreview[p.image] = "data:image/jpeg;base64," + out.page;
                        localPreview[p.homeImage] = "data:image/jpeg;base64," + out.card;
                        S.files = null;
                        return p.image;
                    });
                });
            }
        });
        var homeBox = h("div.grid-2", field("Home card label", homeLabel, "Small line above the name"), h("div"));
        function syncHome() { homeBox.hidden = !home.checked; }
        home.addEventListener("change", syncHome); syncHome();

        openDialog(isNew ? "Add product" : "Edit " + p.name, [
            h("div.grid-2", field("Name", name), h("div.grid-2", field("Badge", badge, "Optional"), field("Badge colour", color))),
            photo,
            field("Photo description", alt, "For screen readers and Google"),
            field("Short description", desc),
            h("div.field", "Features", feats),
            h("label.check", home, "Show on the home page"),
            homeBox
        ], function () {
            p.name = name.value.trim(); p.badge = badge.value.trim(); p.badgeColor = color.value; p.description = desc.value.trim();
            p.imageAlt = alt.value.trim(); p.showOnHome = home.checked; p.homeLabel = homeLabel.value.trim();
            p.features = p.features.map(function (f) { return f.trim(); }).filter(Boolean);
            if (!p.name) return "Please give the product a name.";
            if (!p.image) return "Please upload a photo.";
            if (!p.description) return "Please add a short description.";
            if (S.draft.products.some(function (o, k) { return k !== i && o.name.toLowerCase() === p.name.toLowerCase(); })) return "There is already a product with this name.";
            if (isNew) S.draft.products.push(p); else S.draft.products[i] = p;
            return null;
        }, isNew ? "Add product" : "Save");
    }

    // ---------------------------------------------------------------- client logos
    function viewClients(view, actions) {
        var list = S.draft.clients;
        actions.appendChild(h("button.btn.btn-primary", { type: "button", onclick: function () { editClient(-1); } }, icon(I.plus), "Add logo"));
        view.appendChild(h("div.notice.info", h("div",
            h("b", "The running logo strip under the home page hero."),
            h("p", "Logos are split over 3 rows in this order. Hovering a logo on the website shows the name and the caption."))));
        var rows = h("div.rows");
        if (!list.length) rows.appendChild(h("div.empty", "No logos yet."));
        list.forEach(function (c, i) {
            rows.appendChild(h("div.row.logo-row",
                h("div.thumb.wide", bg(c.logo)),
                h("div.row-main", h("h3", c.name), h("p", c.caption)),
                h("div.row-actions",
                    h("button.btn.btn-ghost.btn-icon", { type: "button", title: "Move up", "aria-label": "Move " + c.name + " up", disabled: i === 0, onclick: function () { moveItem(list, i, -1); } }, icon(I.up)),
                    h("button.btn.btn-ghost.btn-icon", { type: "button", title: "Move down", "aria-label": "Move " + c.name + " down", disabled: i === list.length - 1, onclick: function () { moveItem(list, i, 1); } }, icon(I.down)),
                    h("button.btn.btn-sm", { type: "button", onclick: function () { editClient(i); } }, icon(I.edit), "Edit"),
                    h("button.btn.btn-ghost.btn-icon.btn-danger", { type: "button", title: "Delete", "aria-label": "Delete " + c.name, onclick: function () {
                        if (list.length <= 3) return toast("Keep at least 3 logos so the strip can run.", true);
                        if (confirm("Remove “" + c.name + "” from the logo strip?")) { list.splice(i, 1); render(); }
                    } }, icon(I.trash)))));
        });
        view.appendChild(rows);
    }

    function editClient(i) {
        var isNew = i < 0, c = isNew ? { name: "", caption: "", logo: "", alt: "" } : clone(S.draft.clients[i]);
        var name = h("input", { value: c.name, maxlength: 80, required: true }),
            caption = h("input", { value: c.caption, maxlength: 120, placeholder: "e.g. Travel & Hospitality, Dynasty Max client" });
        var logo = photoPicker({
            label: "Logo", value: c.logo, wide: true,
            note: "PNG with a transparent or white background. It is centred and sized to fit the strip.",
            onFile: function (f) {
                return prepareLogo(f).then(function (b64) {
                    return upload(baseName(f) + "-logo.png", b64, "image/png").then(function (p) { c.logo = p; return p; });
                });
            }
        });
        openDialog(isNew ? "Add client logo" : "Edit " + c.name, [
            field("Client name", name), logo, field("Caption", caption, "Shown under the name when the logo is hovered")
        ], function () {
            c.name = name.value.trim(); c.caption = caption.value.trim(); c.alt = c.name;
            if (!c.name) return "Please give the client a name.";
            if (!c.logo) return "Please upload a logo.";
            if (isNew) S.draft.clients.push(c); else S.draft.clients[i] = c;
            return null;
        }, isNew ? "Add logo" : "Save");
    }

    // ---------------------------------------------------------------- photos & video
    function viewMedia(view) {
        var m = S.draft.media;
        view.appendChild(h("div.notice.info", h("div",
            h("b", "The Why Choose Us section on the home page."),
            h("p", "Photos are resized for the web automatically. Videos must be MP4 or WebM and under 3 MB (muted, they loop on the page)."))));

        function slot(title, key, altKey, kind) {
            var preview = h("div.slot-preview",
                kind === "video" ? h("video", { src: src(m[key]), poster: src(m.whyPoster), muted: true, loop: true, autoplay: true, playsinline: true })
                    : h("img", { src: src(m[key]), alt: "" }),
                h("span.tag", title));
            var input = h("input", { type: "file", accept: kind === "video" ? "video/mp4,video/webm" : "image/*", hidden: true });
            var btn = h("button.btn.btn-sm", { type: "button", onclick: function () { input.click(); } }, "Replace " + (kind === "video" ? "video" : "photo"));
            input.addEventListener("change", function () {
                var f = input.files[0]; input.value = "";
                if (!f) return;
                btn.disabled = true; btn.textContent = "Uploading…";
                var job = kind === "video"
                    ? (f.size > 3 * 1024 * 1024 ? Promise.reject(new Error("That video is over 3 MB. Please compress it first (e.g. with HandBrake) and try again.")) :
                        fileBase64(f).then(function (b64) { return upload(baseName(f) + "." + (/webm$/i.test(f.type) ? "webm" : "mp4"), b64); }))
                    : preparePhoto(f).then(function (b64) { return upload(baseName(f) + ".jpg", b64, "image/jpeg"); });
                job.then(function (p) { m[key] = p; render(); toast("Uploaded. Publish to put it on the website."); })
                   .catch(function (e) { toast(e.message, true); btn.disabled = false; btn.textContent = "Replace " + (kind === "video" ? "video" : "photo"); });
            });
            var altInput = altKey ? field("Photo description", h("input", { value: m[altKey] || "", maxlength: 160, oninput: function () { m[altKey] = this.value; refreshDirty(); } })) : null;
            return h("div.card.slot", preview, h("div", btn, input), altInput);
        }
        view.appendChild(h("div.slots",
            slot("Big video", "whyVideo", null, "video"),
            slot("Upper floating photo", "whyTop", "whyTopAlt", "image"),
            slot("Lower floating photo", "whyBottom", "whyBottomAlt", "image")));

        // uploaded files
        var box = h("div.card", h("h2", "Uploaded files"));
        view.appendChild(box);
        if (!S.files) {
            box.appendChild(h("div.loading", h("span.spin"), "Loading…"));
            api("files").then(function (d) { S.files = d.files; if (S.view === "media") render(); })
                .catch(function (e) { box.appendChild(h("p.form-error", e.message)); });
            return;
        }
        if (!S.files.length) { box.appendChild(h("p.muted", "Files you upload in the panel are listed here.")); return; }
        box.appendChild(h("div.files", S.files.map(function (f) {
            return h("div.file",
                f.kind === "image" ? h("div.thumb", bg(f.path)) : h("div.thumb", { style: "display:grid;place-items:center;color:#7b7d98" }, f.kind === "video" ? "Video" : "File"),
                h("b", { title: f.name }, f.name),
                h("span.muted", Math.max(1, Math.round(f.size / 1024)) + " KB"),
                h("div",
                    h("button.btn.btn-sm", { type: "button", title: "Copy link", onclick: function () {
                        navigator.clipboard.writeText(location.origin + "/" + f.path).then(function () { toast("Link copied."); });
                    } }, icon(I.copy)),
                    h("button.btn.btn-sm.btn-danger", { type: "button", title: "Delete file", onclick: function () {
                        if (!confirm("Delete " + f.name + " for good?")) return;
                        api("files", "DELETE", { path: f.path }).then(function () { S.files = null; toast("Deleted."); render(); })
                            .catch(function (e) { toast(e.message, true); });
                    } }, icon(I.trash))));
        })));
    }

    // ---------------------------------------------------------------- enquiries
    function viewEnquiries(view, actions) {
        if (!S.setup.enquiries) { view.appendChild(setupNotice("enquiries")); return; }
        actions.appendChild(h("button.btn", { type: "button", onclick: function () { S.enquiries = null; render(); loadEnquiries(); } }, "Refresh"));
        if (!S.enquiries) { view.appendChild(h("div.loading", h("span.spin"), "Loading…")); loadEnquiries(); return; }
        var all = S.enquiries, unread = all.filter(function (e) { return !e.read; });
        view.appendChild(h("div.toolbar", h("div.filters",
            h("button", { type: "button", class: S.enqFilter === "all" ? "is-on" : "", onclick: function () { S.enqFilter = "all"; render(); } }, "All (" + all.length + ")"),
            h("button", { type: "button", class: S.enqFilter === "unread" ? "is-on" : "", onclick: function () { S.enqFilter = "unread"; render(); } }, "Unread (" + unread.length + ")"))));
        var list = S.enqFilter === "unread" ? unread : all;
        if (!list.length) { view.appendChild(h("div.empty", S.enqFilter === "unread" ? "No unread enquiries." : "No enquiries yet. Messages sent through the website's contact form appear here.")); return; }

        list.forEach(function (e) {
            var phone = (e.phone || "").replace(/\D/g, ""), wa = phone ? (phone.length === 10 ? "91" + phone : phone) : "";
            var item = h("details.enq" + (e.read ? "" : ".is-unread"),
                h("summary", h("i.unread-dot"), h("div", h("b", e.name + (e.subject ? " · " + e.subject : "")), h("span", e.message)),
                    h("time", { datetime: e.at, title: new Date(e.at).toLocaleString() }, when(e.at))),
                h("div.enq-body",
                    h("dl",
                        h("dt", "Name"), h("dd", e.name),
                        e.phone ? [h("dt", "Phone"), h("dd", h("a", { href: "tel:" + phone }, e.phone))] : null,
                        e.email ? [h("dt", "Email"), h("dd", h("a", { href: "mailto:" + e.email }, e.email))] : null,
                        e.subject ? [h("dt", "Subject"), h("dd", e.subject)] : null,
                        h("dt", "Received"), h("dd", new Date(e.at).toLocaleString()),
                        e.page ? [h("dt", "From page"), h("dd", e.page)] : null),
                    h("p.msg", e.message),
                    h("div.acts",
                        wa ? h("a.btn.btn-primary.btn-sm", { href: "https://wa.me/" + wa + "?text=" + encodeURIComponent("Hello " + e.name + ", thank you for contacting Dynasty Max. "), target: "_blank", rel: "noopener" }, "Reply on WhatsApp") : null,
                        e.email ? h("a.btn.btn-sm", { href: "mailto:" + e.email + "?subject=" + encodeURIComponent("Re: " + (e.subject || "Your enquiry")) }, "Reply by email") : null,
                        h("button.btn.btn-sm", { type: "button", onclick: function () { setRead(e, !e.read); } }, e.read ? "Mark unread" : "Mark read"),
                        h("button.btn.btn-sm.btn-danger", { type: "button", onclick: function () {
                            if (!confirm("Delete this enquiry from " + e.name + "?")) return;
                            api("enquiries", "DELETE", { id: e.id }).then(function () {
                                S.enquiries = S.enquiries.filter(function (x) { return x.id !== e.id; });
                                updateUnread(); render(); toast("Enquiry deleted.");
                            }).catch(function (x) { toast(x.message, true); });
                        } }, "Delete"))));
            item.addEventListener("toggle", function () { if (item.open && !e.read) setRead(e, true, true); });
            view.appendChild(item);
        });
    }
    function setRead(e, read, quiet) {
        e.read = read;
        updateUnread();
        if (!quiet) render();
        else { var el = document.activeElement && document.activeElement.closest(".enq"); if (el) el.classList.toggle("is-unread", !read); }
        api("enquiries", "PATCH", { id: e.id, read: read }).catch(function (x) { e.read = !read; updateUnread(); render(); toast(x.message, true); });
    }

    start();
})();
