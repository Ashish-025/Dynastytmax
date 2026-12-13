/* Admin login: one password (ADMIN_PASSWORD in Vercel's environment variables).
   A successful login sets an HttpOnly cookie holding a signed expiry time; every admin
   API call checks that signature. Changing the password logs everyone out. */
"use strict";
const crypto = require("crypto");

const COOKIE = "dm_admin";
const HOURS = 8;

function secret() {
    const pw = process.env.ADMIN_PASSWORD || "";
    return crypto.createHash("sha256").update("dmax-admin|" + pw + "|" + (process.env.ADMIN_SECRET || "")).digest();
}
function sign(data) {
    return crypto.createHmac("sha256", secret()).update(data).digest("base64url");
}
function same(a, b) {
    const x = Buffer.from(String(a)), y = Buffer.from(String(b));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function checkPassword(given) {
    const pw = process.env.ADMIN_PASSWORD;
    if (!pw || pw.length < 10) return false;                 // refuse to run with no / a weak password
    // compare hashes so the length of the real password is not leaked
    const h = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
    return same(h(given), h(pw));
}

function makeToken() {
    const body = Buffer.from(JSON.stringify({ exp: Date.now() + HOURS * 3600e3 })).toString("base64url");
    return body + "." + sign(body);
}
function readToken(token) {
    if (!token || token.indexOf(".") < 0) return null;
    const [body, sig] = token.split(".");
    if (!same(sig, sign(body))) return null;
    try {
        const data = JSON.parse(Buffer.from(body, "base64url").toString());
        return data.exp > Date.now() ? data : null;
    } catch (e) { return null; }
}

function cookies(req) {
    const out = {};
    String(req.headers.cookie || "").split(";").forEach((part) => {
        const i = part.indexOf("=");
        if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    });
    return out;
}

function setSession(res) {
    res.setHeader("Set-Cookie", `${COOKIE}=${makeToken()}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${HOURS * 3600}`);
}
function clearSession(res) {
    res.setHeader("Set-Cookie", `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`);
}

/* Use at the top of every admin endpoint:  if (!requireAdmin(req, res)) return;
   Changes also need the X-DM-Admin header, which a form on another site cannot send. */
function requireAdmin(req, res) {
    res.setHeader("Cache-Control", "no-store");
    if (!readToken(cookies(req)[COOKIE])) {
        res.status(401).json({ error: "Please log in again." });
        return false;
    }
    if (req.method !== "GET" && req.headers["x-dm-admin"] !== "1") {
        res.status(403).json({ error: "Request refused." });
        return false;
    }
    return true;
}

function clientIp(req) {
    return String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
}

module.exports = { checkPassword, setSession, clearSession, requireAdmin, clientIp };
