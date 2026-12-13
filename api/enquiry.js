/* POST /api/enquiry   the public contact form saves a copy of each message here,
   so it shows up in the admin panel (it still opens WhatsApp as before). */
"use strict";
const auth = require("./_lib/auth");
const store = require("./_lib/store");
const validate = require("./_lib/validate");

module.exports = async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");
    if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
    if (!store.configured()) return res.status(202).json({ ok: true, stored: false });   // WhatsApp still works

    const b = req.body || {};
    if (b.website) return res.status(200).json({ ok: true });            // hidden field only bots fill in
    const checked = validate.enquiry(b);
    if (checked.error) return res.status(400).json({ error: checked.error });

    try {
        if (!(await store.allow("enq:" + auth.clientIp(req), 10, 3600))) {
            return res.status(429).json({ error: "Too many messages. Please try again later." });
        }
        await store.addEnquiry(checked.value);
        res.status(200).json({ ok: true, stored: true });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: "Could not save the message." });
    }
};
