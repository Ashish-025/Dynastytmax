/* Contact-form enquiries are kept in a small Redis database (Upstash, free tier),
   added from Vercel's Storage tab / Marketplace. Connecting it to this project sets
   KV_REST_API_URL and KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_URL / _TOKEN).

   They are deliberately NOT stored in the GitHub repository: they hold customers'
   names, phone numbers and email addresses. */
"use strict";

function cfg() {
    return {
        url: (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "").replace(/\/$/, ""),
        token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || ""
    };
}
function configured() {
    const c = cfg();
    return !!(c.url && c.token);
}

// run several Redis commands in one request; returns their results in order
async function run(commands) {
    const c = cfg();
    const res = await fetch(c.url + "/pipeline", {
        method: "POST",
        headers: { "Authorization": "Bearer " + c.token, "Content-Type": "application/json" },
        body: JSON.stringify(commands)
    });
    if (!res.ok) throw new Error("Storage error " + res.status);
    const out = await res.json();
    return out.map((r) => {
        if (r.error) throw new Error("Storage error: " + r.error);
        return r.result;
    });
}

// at most `max` hits per `seconds` for this key; returns false when over the limit
async function allow(key, max, seconds) {
    if (!configured()) return true;
    const [n] = await run([["INCR", "rl:" + key], ["EXPIRE", "rl:" + key, String(seconds), "NX"]]);
    return n <= max;
}

const HASH = "enq", INDEX = "enq:t";

async function addEnquiry(e) {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const item = Object.assign({ id, at: new Date().toISOString(), read: false }, e);
    await run([["HSET", HASH, id, JSON.stringify(item)], ["ZADD", INDEX, String(Date.now()), id]]);
    return id;
}

async function listEnquiries(limit) {
    const [ids] = await run([["ZRANGE", INDEX, "0", String((limit || 300) - 1), "REV"]]);
    if (!ids || !ids.length) return [];
    const [rows] = await run([["HMGET", HASH].concat(ids)]);
    return rows.filter(Boolean).map((r) => JSON.parse(r));
}

async function setRead(id, read) {
    const [row] = await run([["HGET", HASH, id]]);
    if (!row) return false;
    const item = JSON.parse(row);
    item.read = !!read;
    await run([["HSET", HASH, id, JSON.stringify(item)]]);
    return true;
}

async function removeEnquiry(id) {
    await run([["HDEL", HASH, id], ["ZREM", INDEX, id]]);
}

module.exports = { configured, allow, addEnquiry, listEnquiries, setRead, removeEnquiry };
