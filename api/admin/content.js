/* GET /api/admin/content                       products, client logos and media, as on GitHub now
   PUT /api/admin/content { section, data }     publish one section: saves data/<section>.json
                                                and rebuilds the page blocks it feeds, in one commit */
"use strict";
const auth = require("../_lib/auth");
const github = require("../_lib/github");
const render = require("../_lib/render");
const validate = require("../_lib/validate");

const SECTIONS = {
    products: { file: "data/products.json", label: "products" },
    clients: { file: "data/clients.json", label: "client logos" },
    media: { file: "data/media.json", label: "Why Choose Us media" }
};

async function readAll(read) {
    const out = {};
    for (const k of Object.keys(SECTIONS)) {
        const t = await read(SECTIONS[k].file);
        if (t == null) throw new Error(SECTIONS[k].file + " is missing from the repository.");
        out[k] = JSON.parse(t);
    }
    return out;
}

module.exports = async function handler(req, res) {
    if (!auth.requireAdmin(req, res)) return;
    if (!github.configured()) return res.status(503).json({ error: "Publishing is not set up yet (GITHUB_TOKEN and GITHUB_REPO)." });

    try {
        if (req.method === "GET") {
            const data = await readAll((p) => github.readText(p));
            let recent = [];
            try { recent = await github.recentPublishes(6); } catch (e) { /* the dashboard can live without it */ }
            return res.status(200).json(Object.assign(data, { recent }));
        }

        if (req.method === "PUT") {
            const body = req.body || {};
            const sec = SECTIONS[body.section];
            if (!sec) return res.status(400).json({ error: "Unknown section." });
            const checked = validate[body.section](body.data);
            if (checked.error) return res.status(400).json({ error: checked.error });

            const result = await github.commit("Admin: update " + sec.label, async (read) => {
                const all = await readAll(read);
                all[body.section] = checked.value;
                const changes = [{ path: sec.file, text: JSON.stringify(checked.value, null, 2) + "\n" }];
                // every page is rebuilt from all the data, so the pages always match data/
                for (const page of Object.keys(render.PAGES)) {
                    const html = await read(page);
                    if (html == null) throw new Error(page + " is missing from the repository.");
                    const next = render.PAGES[page](html, all);
                    if (next !== html) changes.push({ path: page, text: next });
                }
                return changes;
            });
            return res.status(200).json({ ok: true, commit: result.sha, data: checked.value });
        }

        res.status(405).json({ error: "Method not allowed" });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: "Could not publish: " + e.message });
    }
};
