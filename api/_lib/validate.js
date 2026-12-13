/* Checks and tidies what the admin panel sends before it is published.
   Returns { value } or { error: "message for the admin" }. */
"use strict";

const str = (v, max) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max);
// a site file (e.g. assets/uploads/x.jpg?v=2) or an https link; anything else is dropped
function path(v) {
    v = String(v == null ? "" : v).trim();
    if (/^https:\/\/[^\s"'<>]+$/i.test(v)) return v;
    if (/^[a-z0-9._~\-\/%?=&]+$/i.test(v) && v.indexOf("//") < 0 && v.indexOf("..") < 0 && v[0] !== "/") return v;
    return "";
}
const slug = (v) => str(v, 60).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function products(list) {
    if (!Array.isArray(list)) return { error: "Products must be a list." };
    if (list.length > 200) return { error: "Too many products." };
    const seen = new Set(), out = [];
    for (const p of list) {
        const name = str(p && p.name, 80);
        if (!name) return { error: "Every product needs a name." };
        const image = path(p.image);
        if (!image) return { error: `"${name}" needs a photo.` };
        let id = slug(p.id || name) || "product";
        while (seen.has(id)) id += "-2";
        seen.add(id);
        out.push({
            id, name,
            badge: str(p.badge, 30),
            badgeColor: ["green", "blue", "yellow"].indexOf(p.badgeColor) >= 0 ? p.badgeColor : "blue",
            image, imageAlt: str(p.imageAlt, 160) || name,
            description: str(p.description, 300),
            features: (Array.isArray(p.features) ? p.features : []).map((f) => str(f, 80)).filter(Boolean).slice(0, 8),
            link: path(p.link) || "contact.html",
            showOnHome: !!p.showOnHome,
            homeLabel: str(p.homeLabel, 40),
            homeImage: path(p.homeImage)
        });
    }
    return { value: out };
}

function clients(list) {
    if (!Array.isArray(list)) return { error: "Client logos must be a list." };
    if (list.length < 3) return { error: "Keep at least 3 client logos so the strip can run." };
    if (list.length > 120) return { error: "Too many client logos." };
    const out = [];
    for (const c of list) {
        const name = str(c && c.name, 80);
        if (!name) return { error: "Every client logo needs a name." };
        const logo = path(c.logo);
        if (!logo) return { error: `"${name}" needs a logo image.` };
        out.push({ name, caption: str(c.caption, 120) || "Dynasty Max client", logo, alt: str(c.alt, 160) || name });
    }
    return { value: out };
}

function media(m) {
    if (!m || typeof m !== "object") return { error: "Missing media settings." };
    const out = {
        whyVideo: path(m.whyVideo), whyPoster: path(m.whyPoster),
        whyTop: path(m.whyTop), whyTopAlt: str(m.whyTopAlt, 160),
        whyBottom: path(m.whyBottom), whyBottomAlt: str(m.whyBottomAlt, 160)
    };
    if (!out.whyVideo || !out.whyTop || !out.whyBottom) return { error: "The video and both photos are needed." };
    return { value: out };
}

function enquiry(b) {
    b = b || {};
    const e = {
        name: str(b.name, 100), phone: str(b.phone, 30), email: str(b.email, 200),
        subject: str(b.subject, 200), message: String(b.message == null ? "" : b.message).trim().slice(0, 5000),
        page: str(b.page, 100)
    };
    if (!e.name || !e.message) return { error: "Please fill in your name and message." };
    if (e.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.email)) return { error: "Please enter a valid email address." };
    if (e.phone && e.phone.replace(/\D/g, "").length < 10) return { error: "Please enter a valid contact number." };
    return { value: e };
}

module.exports = { products, clients, media, enquiry, slug };
