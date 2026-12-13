/* POST   /api/admin/session  { password }  log in
   GET    /api/admin/session               am I logged in? + what is set up
   DELETE /api/admin/session               log out */
"use strict";
const auth = require("../_lib/auth");
const github = require("../_lib/github");
const store = require("../_lib/store");

module.exports = async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");

    if (req.method === "POST") {
        const ip = auth.clientIp(req);
        if (!(await store.allow("login:" + ip, 8, 900))) {
            return res.status(429).json({ error: "Too many tries. Please wait 15 minutes." });
        }
        await new Promise((r) => setTimeout(r, 400));                       // slows down guessing
        if (!process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 10) {
            return res.status(503).json({ error: "The admin password has not been set up yet (ADMIN_PASSWORD, at least 10 characters)." });
        }
        if (!auth.checkPassword((req.body || {}).password)) {
            return res.status(401).json({ error: "Wrong password." });
        }
        auth.setSession(res);
        return res.status(200).json({ ok: true });
    }

    if (req.method === "DELETE") {
        auth.clearSession(res);
        return res.status(200).json({ ok: true });
    }

    if (req.method === "GET") {
        if (!auth.requireAdmin(req, res)) return;
        return res.status(200).json({
            ok: true,
            setup: { github: github.configured(), enquiries: store.configured(), branch: process.env.GITHUB_BRANCH || "main" }
        });
    }

    res.status(405).json({ error: "Method not allowed" });
};
