/* Reads and writes the website's files in its GitHub repository. Every change the admin
   publishes becomes one commit on the live branch; Vercel sees the commit and redeploys
   the site (about a minute).

   Needs, in Vercel's environment variables:
     GITHUB_TOKEN   a fine-grained token with "Contents: read and write" on this repository only
     GITHUB_REPO    owner/name, e.g. Ashish-025/Dynastytmax
     GITHUB_BRANCH  the branch Vercel publishes (default: main) */
"use strict";

const API = "https://api.github.com";

function cfg() {
    return {
        token: process.env.GITHUB_TOKEN || "",
        repo: process.env.GITHUB_REPO || "",
        branch: process.env.GITHUB_BRANCH || "main"
    };
}
function configured() {
    const c = cfg();
    return !!(c.token && /^[\w.-]+\/[\w.-]+$/.test(c.repo));
}

async function gh(path, opts) {
    const c = cfg();
    const res = await fetch(API + path, Object.assign({}, opts, {
        headers: {
            "Authorization": "Bearer " + c.token,
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "dmax-admin",
            "Content-Type": "application/json"
        }
    }));
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
    if (!res.ok) {
        const err = new Error("GitHub " + res.status + ": " + ((data && data.message) || text).toString().slice(0, 200));
        err.status = res.status;
        throw err;
    }
    return data;
}
const repoPath = () => "/repos/" + cfg().repo;
const encPath = (p) => p.split("/").map(encodeURIComponent).join("/");

async function headSha() {
    const ref = await gh(repoPath() + "/git/ref/heads/" + encodeURIComponent(cfg().branch));
    return ref.object.sha;
}

// a text file's contents at a commit (or the branch tip); null if it does not exist
async function readText(path, ref) {
    try {
        const f = await gh(repoPath() + "/contents/" + encPath(path) + "?ref=" + encodeURIComponent(ref || cfg().branch));
        if (f.content) return Buffer.from(f.content, "base64").toString("utf8");
        const blob = await gh(repoPath() + "/git/blobs/" + f.sha);          // files over 1 MB
        return Buffer.from(blob.content, "base64").toString("utf8");
    } catch (e) {
        if (e.status === 404) return null;
        throw e;
    }
}

// files in a folder (not recursive); [] if the folder does not exist
async function list(path) {
    try {
        const items = await gh(repoPath() + "/contents/" + encPath(path) + "?ref=" + encodeURIComponent(cfg().branch));
        return Array.isArray(items) ? items.filter((i) => i.type === "file").map((i) => ({ path: i.path, name: i.name, size: i.size })) : [];
    } catch (e) {
        if (e.status === 404) return [];
        throw e;
    }
}

/* Make one commit. build(readAtHead) returns the changes:
     [{ path, text }]           a text file to write
     [{ path, base64 }]         a binary file to write
     [{ path, remove: true }]   a file to delete
   If someone else committed in the meantime, it starts again from the new tip, so the
   change is always made against the latest files. */
async function commit(message, build) {
    for (let attempt = 0; attempt < 3; attempt++) {
        const parent = await headSha();
        const parentCommit = await gh(repoPath() + "/git/commits/" + parent);
        const changes = await build((p) => readText(p, parent));
        if (!changes.length) return { sha: parent, unchanged: true };

        const tree = [];
        for (const ch of changes) {
            if (ch.remove) { tree.push({ path: ch.path, mode: "100644", type: "blob", sha: null }); continue; }
            const blob = await gh(repoPath() + "/git/blobs", {
                method: "POST",
                body: JSON.stringify(ch.base64 != null ? { content: ch.base64, encoding: "base64" } : { content: ch.text, encoding: "utf-8" })
            });
            tree.push({ path: ch.path, mode: "100644", type: "blob", sha: blob.sha });
        }
        const newTree = await gh(repoPath() + "/git/trees", { method: "POST", body: JSON.stringify({ base_tree: parentCommit.tree.sha, tree }) });
        const newCommit = await gh(repoPath() + "/git/commits", {
            method: "POST",
            body: JSON.stringify({ message: message + "\n\nPublished from the website admin panel.", tree: newTree.sha, parents: [parent] })
        });
        try {
            await gh(repoPath() + "/git/refs/heads/" + encodeURIComponent(cfg().branch), { method: "PATCH", body: JSON.stringify({ sha: newCommit.sha, force: false }) });
            return { sha: newCommit.sha };
        } catch (e) {
            if (e.status !== 422 || attempt === 2) throw e;                    // 422: the branch moved on, try again
        }
    }
}

// the last few admin publishes, for the dashboard
async function recentPublishes(n) {
    const c = await gh(repoPath() + "/commits?sha=" + encodeURIComponent(cfg().branch) + "&path=data&per_page=" + (n || 6));
    return c.map((x) => ({ sha: x.sha.slice(0, 7), message: x.commit.message.split("\n")[0], date: x.commit.author.date }));
}

module.exports = { configured, readText, list, commit, recentPublishes };
