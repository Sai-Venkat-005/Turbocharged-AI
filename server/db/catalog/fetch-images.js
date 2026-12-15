/*
 * npm run catalog:images [-- --force] [-- slug1 slug2 ...]
 *
 * Downloads one freely licensed photo per catalog vehicle from Wikimedia
 * Commons into public/uploads/cars/<slug>.<ext> and records attribution
 * (author, licence, source page) in image-credits.json next to this file.
 *
 * By default the photo is the lead image of the model's English Wikipedia
 * article (titles tried in order from `wiki` in vehicles.js). Where that
 * photo is the wrong market's version or a poor shot, pin a specific
 * Commons file in OVERRIDES below.
 *
 * Images already on disk are skipped unless --force is passed. Only ever
 * run this against Wikimedia: do not point it at car portals, whose photos
 * are not licensed for reuse.
 *
 * Entries marked `"source": "own"` in image-credits.json are the workshop's
 * own photos (dropped into public/uploads/cars/<slug>.jpg by hand). This
 * script never touches them, not even with --force or --reencode.
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { VEHICLES } = require('./vehicles');

const OUT_DIR = path.join(__dirname, '..', '..', 'public', 'uploads', 'cars');
const CREDITS_FILE = path.join(__dirname, 'image-credits.json');
const UA = 'TurbochargedCatalog/1.0 (car workshop catalog builder)';
const WIDTH = 1280;

// Everything is stored as a ~1200px JPEG. Transparent cut-outs (several
// Commons photos are) are flattened onto the same light "studio" grey the
// UI uses behind car photos, so cut-outs and regular photos sit together.
const STUDIO_BG = '#eceef1';
const encode = (buf) =>
    sharp(buf).resize({ width: 1200, withoutEnlargement: true }).flatten({ background: STUDIO_BG }).jpeg({ quality: 78, mozjpeg: true }).toBuffer();

// slug → exact Commons file name (without "File:"), when the article's lead
// image shows the wrong generation or a non-Indian-market version.
// Rebadged twins sold abroad (Baojun 530 = MG Hector, Baojun Yunduo = MG
// Windsor, Wuling Air = MG Comet, Tata Buzzard = Harrier) share the body and
// are kept as-is.
const OVERRIDES = {
    'maruti-alto-k10': 'Maruti Suzuki Alto K10 - front.jpg',
    'maruti-wagon-r': 'Maruti Wagon R 2019 (rear).png',
    'maruti-baleno': '2022 Maruti Suzuki Baleno Alpha (India) front view.jpg',
    'toyota-glanza': 'Toyota Glanza 2022 Facelift.jpg',
    'hyundai-grand-i10-nios': '2021 Hyundai Grand i10 Nios 1.0AT Standard red front view in Brunei.jpg',
    'kia-carens-clavis': '2022 Kia Carens 1.4 (India) front view 01.jpg',
    'toyota-innova-crysta': 'Toyota Innova Crysta 2.4 Z front right.jpg',
    'toyota-hyryder': '2022 Toyota Urban Cruiser Hyryder V Hybrid (India) front view.jpg',
};

// No freely licensed photo of the current Indian model was found on Commons:
// these show the UI's placeholder until an admin uploads a photo.
const NO_PHOTO = new Set(['hyundai-verna', 'tata-safari']);

const args = process.argv.slice(2);
const force = args.includes('--force');
const reencodeOnly = args.includes('--reencode'); // re-process files on disk, no network
const only = new Set(args.filter((a) => !a.startsWith('--')));

const isOwn = (c) => c && c.source === 'own';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// GET with retry/backoff — Wikimedia answers 429 when requests come too fast.
async function fetchRetry(url) {
    for (let attempt = 0; ; attempt++) {
        const res = await fetch(url, { headers: { 'User-Agent': UA } });
        if (res.ok) return res;
        if (res.status !== 429 || attempt >= 5) throw new Error(`HTTP ${res.status} for ${url}`);
        const wait = Number(res.headers.get('retry-after')) * 1000 || 2000 * 2 ** attempt;
        await sleep(wait);
    }
}

const getJson = async (url) => (await fetchRetry(url)).json();

function stripHtml(html) {
    return String(html || '')
        .replace(/<[^>]*>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#039;/g, "'")
        .replace(/\s+/g, ' ')
        .trim();
}

// title → lead image file name, for up to 50 titles per request.
async function leadImages(titles) {
    const out = {};
    for (let i = 0; i < titles.length; i += 50) {
        const chunk = titles.slice(i, i + 50);
        const data = await getJson(
            'https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageimages&piprop=name&titles=' +
                encodeURIComponent(chunk.join('|'))
        );
        const q = data.query || {};
        const resolve = (t) => {
            for (const step of [q.normalized, q.redirects]) {
                const hit = (step || []).find((x) => x.from === t);
                if (hit) t = hit.to;
            }
            return t;
        };
        const byTitle = {};
        Object.values(q.pages || {}).forEach((p) => (byTitle[p.title] = p.pageimage || null));
        chunk.forEach((t) => (out[t] = byTitle[resolve(t)] || null));
        await sleep(500);
    }
    return out;
}

// Commons file name → { thumbUrl, pageUrl, author, license, licenseUrl }, batched.
async function fileInfos(names) {
    const out = {};
    for (let i = 0; i < names.length; i += 50) {
        const chunk = names.slice(i, i + 50);
        const data = await getJson(
            'https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=' +
                WIDTH +
                '&titles=' +
                encodeURIComponent(chunk.map((n) => 'File:' + n).join('|'))
        );
        const q = data.query || {};
        const norm = {};
        (q.normalized || []).forEach((x) => (norm[x.to] = x.from));
        Object.values(q.pages || {}).forEach((p) => {
            const info = p.imageinfo?.[0];
            if (!info) return;
            const meta = info.extmetadata || {};
            const name = (norm[p.title] || p.title).replace(/^File:/, '');
            out[name] = {
                thumbUrl: info.thumburl || info.url,
                pageUrl: info.descriptionurl,
                author: stripHtml(meta.Artist?.value) || 'Unknown author',
                license: stripHtml(meta.LicenseShortName?.value) || 'See source',
                licenseUrl: meta.LicenseUrl?.value || null,
            };
        });
        await sleep(500);
    }
    return out;
}

async function main() {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const credits = fs.existsSync(CREDITS_FILE) ? JSON.parse(fs.readFileSync(CREDITS_FILE, 'utf8')) : {};
    if (reencodeOnly) {
        for (const [slug, c] of Object.entries(credits)) {
            if (isOwn(c)) continue;
            const src = path.join(OUT_DIR, c.image);
            const out = await encode(fs.readFileSync(src));
            if (c.image !== `${slug}.jpg`) fs.rmSync(src);
            c.image = `${slug}.jpg`;
            fs.writeFileSync(path.join(OUT_DIR, c.image), out);
        }
        fs.writeFileSync(CREDITS_FILE, JSON.stringify(credits, null, 2) + '\n');
        console.log(`Re-encoded ${Object.values(credits).filter((c) => !isOwn(c)).length} images.`);
        return;
    }

    for (const slug of NO_PHOTO) {
        if (credits[slug] && !isOwn(credits[slug])) {
            fs.rmSync(path.join(OUT_DIR, credits[slug].image), { force: true });
            delete credits[slug];
        }
    }
    const todo = VEHICLES.filter(
        (v) =>
            !NO_PHOTO.has(v.slug) &&
            !isOwn(credits[v.slug]) &&
            (!only.size || only.has(v.slug)) &&
            (force || !credits[v.slug] || !fs.existsSync(path.join(OUT_DIR, credits[v.slug].image)))
    );

    // Resolve a file name per vehicle: override, else first wiki title with a lead image.
    const leads = await leadImages([...new Set(todo.flatMap((v) => v.wiki))]);
    const chosen = {};
    for (const v of todo) {
        if (OVERRIDES[v.slug]) chosen[v.slug] = { file: OVERRIDES[v.slug], fromArticle: null };
        else {
            const title = v.wiki.find((t) => leads[t]);
            if (title) chosen[v.slug] = { file: leads[title], fromArticle: title };
        }
    }
    const infos = await fileInfos([...new Set(Object.values(chosen).map((c) => c.file.replace(/_/g, ' ')))]);

    const failed = [];
    for (const v of todo) {
        try {
            const c = chosen[v.slug];
            if (!c) throw new Error('no lead image found');
            const info = infos[c.file.replace(/_/g, ' ')];
            if (!info) throw new Error(`no Commons info for ${c.file}`);

            const image = `${v.slug}.jpg`;
            const res = await fetchRetry(info.thumbUrl);
            fs.writeFileSync(path.join(OUT_DIR, image), await encode(Buffer.from(await res.arrayBuffer())));

            const { thumbUrl, ...rest } = info; // eslint-disable-line no-unused-vars
            credits[v.slug] = { image, file: c.file, fromArticle: c.fromArticle, ...rest };
            console.log(`✓ ${v.slug.padEnd(28)} ${info.license.padEnd(14)} ${c.file}`);
        } catch (err) {
            failed.push(v.slug);
            console.log(`✗ ${v.slug.padEnd(28)} ${err.message}`);
        }
        fs.writeFileSync(CREDITS_FILE, JSON.stringify(credits, null, 2) + '\n');
        await sleep(1000); // be polite to upload.wikimedia.org
    }

    console.log(`\nDone. ${failed.length ? 'Failed: ' + failed.join(', ') : 'All images present.'}`);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
