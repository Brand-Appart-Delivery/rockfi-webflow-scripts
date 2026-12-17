// deploy.js — build + mise en ligne (npm run deploy).
//
// 1. Refuse de partir hors de la branche main.
// 2. Build, puis écrit version.json avec le numéro de version suivant
//    (dernier tag vX.Y.Z + 1 au dernier chiffre ; VERSION=vX.Y.Z pour l'imposer).
// 3. Commit "update vX.Y.Z", tag de la version, push de main et du tag.
// 4. Purge @main (repli du chargeur) et contrôle que jsDelivr sert bien
//    les fichiers de cette version.
//
// Le chargeur Webflow (head code) lit version.json sur raw.githubusercontent.com
// (sans cache) et charge main.js / main.css depuis jsDelivr @<version> : une
// adresse différente à chaque deploy, jamais d'ancien fichier en cache, et pas
// de dépendance au cache de la branche @main (que jsDelivr peut garder 12 h).
// Rien à changer dans Webflow ni à republier après un deploy.

const { execSync } = require("node:child_process");
const { readFileSync, writeFileSync } = require("node:fs");
const crypto = require("node:crypto");

const REPO = "Brand-Appart-Delivery/rockfi-webflow-scripts";
const FILES = ["main.js", "main.css"];

const run = (cmd) => execSync(cmd, { stdio: "inherit" });
const out = (cmd) => execSync(cmd, { encoding: "utf8" }).trim();
const sha1 = (buf) => crypto.createHash("sha1").update(buf).digest("hex");

function fail(message) {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
}

function nextVersion() {
  const forced = process.env.VERSION;
  if (forced) {
    if (!/^v\d+\.\d+\.\d+$/.test(forced)) fail(`VERSION invalide : ${forced} (attendu vX.Y.Z)`);
    return forced;
  }
  const tags = out("git tag --list 'v*' --sort=-v:refname").split("\n").filter(Boolean);
  const latest = tags.find((t) => /^v\d+\.\d+\.\d+$/.test(t)) || "v0.0.0";
  const [major, minor, patch] = latest.slice(1).split(".").map(Number);
  return `v${major}.${minor}.${patch + 1}`;
}

async function fetchBuffer(url) {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return Buffer.from(await res.arrayBuffer());
}

// Purge @main : ne sert qu'au repli du chargeur (version.json injoignable).
// jsDelivr limite les purges répétées (« throttled ») : signalé, sans bloquer.
async function purgeMain() {
  for (const file of [...FILES, "version.json"]) {
    try {
      const res = await fetch(`https://purge.jsdelivr.net/gh/${REPO}@main/${file}`);
      const body = await res.json().catch(() => null);
      const info = body && body.paths && Object.values(body.paths)[0];
      if (!res.ok) console.log(`✗ Purge @main/${file} (HTTP ${res.status})`);
      else if (info && info.throttled) console.log(`⚠ Purge @main/${file} bloquée par jsDelivr (trop de purges) : sans effet sur la version taguée`);
      else console.log(`✓ Purge @main/${file}`);
    } catch (err) {
      console.log(`✗ Purge @main/${file} (${err.message})`);
    }
  }
}

async function verify(version) {
  // jsDelivr peut mettre quelques secondes à connaître un nouveau tag
  for (let attempt = 1; attempt <= 12; attempt++) {
    const checks = await Promise.all(
      FILES.map(async (file) => {
        try {
          const served = await fetchBuffer(`https://cdn.jsdelivr.net/gh/${REPO}@${version}/${file}`);
          return sha1(served) === sha1(readFileSync(file));
        } catch {
          return false;
        }
      }),
    );
    if (checks.every(Boolean)) return true;
    await new Promise((r) => setTimeout(r, 5000));
  }
  return false;
}

async function main() {
  const branch = out("git symbolic-ref --short HEAD");
  if (branch !== "main") {
    fail(`Deploy depuis "${branch}" refusé : passe sur main (git checkout main && git merge ${branch}).`);
  }

  run("git fetch --tags --quiet origin");
  run("node build.js");

  const version = nextVersion();
  if (out(`git tag --list ${version}`)) fail(`Le tag ${version} existe déjà.`);
  writeFileSync("version.json", JSON.stringify({ version, builtAt: new Date().toISOString() }, null, 2) + "\n");

  run("git add .");
  run(`git commit -m "update ${version}"`);
  run(`git tag ${version}`);
  run("git push origin main");
  run(`git push origin ${version}`);

  console.log("");
  await purgeMain();
  const served = await verify(version);

  console.log("");
  console.log(served ? `✓ jsDelivr sert bien ${version}` : `✗ jsDelivr ne sert pas encore ${version} (réessaie dans une minute)`);
  console.log(`\nVersion en ligne : ${version} (le site la charge via version.json, sans republier Webflow)\n`);
}

main().catch((err) => fail(err.message));
