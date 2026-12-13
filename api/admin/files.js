/* GET    /api/admin/files                          uploaded files (assets/uploads)
   POST   /api/admin/files { name, base64 }         upload one file, returns its path
   DELETE /api/admin/files { path }                 delete an uploaded file that nothing uses

   The panel shrinks photos in the browser first, so uploads stay small; the request
   limit on Vercel is 4.5 MB, which leaves about 3 MB for the file itself. */
"use strict";
const crypto = require("crypto");
const auth = require("../_lib/auth");
const github = require("../_lib/github");
const validate = require("../_lib/validate");

const DIR = "assets/uploads";
const TYPES = { jpg: "image", jpeg: "image", png: "image", webp: "image", avif: "image", mp4: "video", webm: "video" };
const MAX = 3 * 1024 * 1024;

// what each file type must start with, so a renamed file cannot slip through
function looksRight(ext, buf) {
    const hex = buf.subarray(0, 12).toString("hex");
    if (ext === "jpg" || ext === "jpeg") return hex.startsWith("ffd8ff");
    if (ext === "png") return hex.startsWith("89504e47");
    if (ext === "webp") return hex.startsWith("52494646") && buf.subarray(8, 12).toString() === "WEBP";
    if (ext === "avif" || ext === "mp4") return buf.subarray(4, 8).toString() === "ftyp";
    if (ext === "webm") return hex.startsWith("1a45dfa3");
    return false;
}

module.exports = async function handler(req, res) {
    if (!auth.requireAdmin(req, res)) return;
    if (!github.configured()) return res.status(503).json({ error: "Publishing is not set up yet (GITHUB_TOKEN and GITHUB_REPO)." });

    try {
        if (req.method === "GET") {
            const files = await github.list(DIR);
            return res.status(200).json({ files: files.map((f) => Object.assign(f, { kind: TYPES[f.name.split(".").pop().toLowerCase()] || "file" })) });
        }

        if (req.method === "POST") {
            // one file { name, base64 } or several { files: [{ name, base64 }] }, saved in one commit
            const b = req.body || {};
            const items = Array.isArray(b.files) ? b.files.slice(0, 4) : [b];
            const out = [];
            let total = 0;
            for (const it of items) {
                const m = /^(.*?)\.([a-z0-9]+)$/i.exec(String((it && it.name) || ""));
                const ext = m ? m[2].toLowerCase() : "";
                if (!TYPES[ext]) return res.status(400).json({ error: "Use a JPG, PNG, WebP or AVIF photo, or an MP4 or WebM video." });
                const buf = Buffer.from(String(it.base64 || ""), "base64");
                if (!buf.length) return res.status(400).json({ error: "The file is empty." });
                total += buf.length;
                if (buf.length > MAX || total > MAX) return res.status(413).json({ error: "The file is over 3 MB. Please use a smaller one." });
                if (!looksRight(ext, buf)) return res.status(400).json({ error: "That file does not look like a real ." + ext + " file." });
                const name = (validate.slug(m[1]) || "file") + "-" + crypto.randomBytes(3).toString("hex") + "." + ext;
                out.push({ path: DIR + "/" + name, name, kind: TYPES[ext], base64: buf.toString("base64") });
            }
            await github.commit("Admin: upload " + out.map((f) => f.name).join(", "),
                async () => out.map((f) => ({ path: f.path, base64: f.base64 })));
            const files = out.map((f) => ({ path: f.path, kind: f.kind }));
            return res.status(200).json(Object.assign({ ok: true, files }, files[0]));
        }

        if (req.method === "DELETE") {
            const p = String((req.body || {}).path || "");
            if (!/^assets\/uploads\/[a-z0-9-]+\.[a-z0-9]+$/.test(p)) return res.status(400).json({ error: "Only uploaded files can be deleted here." });
            let inUse = null;
            await github.commit("Admin: delete " + p.split("/").pop(), async (read) => {
                for (const f of ["data/products.json", "data/clients.json", "data/media.json"]) {
                    const t = await read(f);
                    if (t && t.indexOf(p) >= 0) { inUse = f; return []; }
                }
                return [{ path: p, remove: true }];
            });
            if (inUse) return res.status(409).json({ error: "This file is still used (" + inUse.replace("data/", "").replace(".json", "") + "). Change that first." });
            return res.status(200).json({ ok: true });
        }

        res.status(405).json({ error: "Method not allowed" });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: "Could not save the file: " + e.message });
    }
};
