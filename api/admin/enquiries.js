/* GET    /api/admin/enquiries                    newest first
   PATCH  /api/admin/enquiries { id, read }       mark read / unread
   DELETE /api/admin/enquiries { id }             delete */
"use strict";
const auth = require("../_lib/auth");
const store = require("../_lib/store");

module.exports = async function handler(req, res) {
    if (!auth.requireAdmin(req, res)) return;
    if (!store.configured()) return res.status(503).json({ error: "Enquiry storage is not set up yet.", setup: true });

    try {
        const b = req.body || {};
        const id = String(b.id || "");
        if (req.method === "GET") return res.status(200).json({ enquiries: await store.listEnquiries(500) });
        if (!/^[a-z0-9]{6,24}$/.test(id)) return res.status(400).json({ error: "Unknown enquiry." });
        if (req.method === "PATCH") {
            if (!(await store.setRead(id, b.read))) return res.status(404).json({ error: "That enquiry no longer exists." });
            return res.status(200).json({ ok: true });
        }
        if (req.method === "DELETE") {
            await store.removeEnquiry(id);
            return res.status(200).json({ ok: true });
        }
        res.status(405).json({ error: "Method not allowed" });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: "Could not reach enquiry storage: " + e.message });
    }
};
