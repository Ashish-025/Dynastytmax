# Admin panel: setup and how it works

The admin panel is at **https://www.dynastymax.in/admin/**. It manages:

- **Products**: the Vehicle solutions page and the product row on the home page
- **Client logos**: the running logo strip under the home page hero
- **Photos & video**: the Why Choose Us video and the two floating photos
- **Enquiries**: messages sent through the contact form

## One-time setup (about 10 minutes)

### 1. Make a GitHub token so the panel can publish

1. Go to https://github.com/settings/personal-access-tokens/new (signed in as the owner of the repository).
2. Fill in:
   - **Token name**: `Dynasty Max admin panel`
   - **Expiration**: 1 year (set a reminder to renew it)
   - **Repository access**: *Only select repositories*, then pick **Dynastytmax**
   - **Permissions → Repository permissions → Contents**: **Read and write**
3. Click **Generate token** and copy it. You only see it once.

### 2. Add the settings in Vercel

Vercel → the **dynastytmax** project → **Settings → Environment Variables**. Add these for **Production**:

| Name | Value |
|---|---|
| `ADMIN_PASSWORD` | the panel password: at least 10 characters, not used anywhere else |
| `GITHUB_TOKEN` | the token from step 1 |
| `GITHUB_REPO` | `Ashish-025/Dynastytmax` |
| `GITHUB_BRANCH` | the branch Vercel publishes (Settings → Git → *Production Branch*), normally `main` |

### 3. Add free storage for enquiries

Vercel → the project → **Storage → Create Database → Upstash for Redis** (free plan) → connect it to this project. It adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` automatically.

Without this step, everything else works and the contact form still opens WhatsApp. Enquiries are just not saved in the panel.

### 4. Redeploy

Vercel → **Deployments** → the newest one → **⋯ → Redeploy**. Then open `/admin/` and log in.

## How it works

- Edits are kept in the panel until you press **Publish to website**. Publishing saves the change to GitHub as one commit, and Vercel puts it live in about a minute.
- Photos are trimmed and resized in the browser before upload. A product photo becomes two files: one for the product page and one for the home card. Uploads are limited to 3 MB, so videos must be compressed first.
- Enquiries are stored in the Upstash database, **not** in GitHub, because they contain customers' personal details.
- Changing `ADMIN_PASSWORD` logs everyone out. After 8 failed logins from one address, logins pause for 15 minutes.

## For whoever edits the code

- The editable blocks in `index.html` and `mobility-vehicle-solutions.html` sit between markers such as `<!-- admin:products -->` and `<!-- /admin:products -->`. Publishing rewrites what is between them from `data/*.json`, so **change those blocks in the data files, not in the HTML**, and keep the markers.
- The panel commits straight to the live branch. **Pull before you start work** (`git pull origin main`), or your next push may clash with changes made in the panel.
- The code: `admin/` is the panel, `api/admin/*` holds the logged-in endpoints, `api/enquiry.js` takes the public contact form, and `api/_lib/render.js` builds the page blocks.
