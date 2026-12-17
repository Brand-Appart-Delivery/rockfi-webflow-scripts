// Vide le cache jsDelivr de main.js / main.css après un push sur main.
// Doit pointer sur le dépôt que charge Webflow (cdn.jsdelivr.net/gh/<repo>@main/...).
// jsDelivr limite les purges répétées (« throttled ») : la réponse est alors OK
// mais rien n'est purgé. On le signale avec le délai avant de pouvoir réessayer.
const files = ["main.js", "main.css"];
const repo = "Brand-Appart-Delivery/rockfi-webflow-scripts";

Promise.all(
  files.map((file) =>
    fetch(`https://purge.jsdelivr.net/gh/${repo}@main/${file}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json().catch(() => null);
        const info = data && data.paths && Object.values(data.paths)[0];
        if (info && info.throttled) {
          const min = Math.ceil((info.throttlingReset || 0) / 60);
          throw new Error(`purge bloquée par jsDelivr (trop de purges), réessayer dans ${min} min`);
        }
        console.log(`✓ Purgé : ${file}`);
      })
      .catch((err) => {
        console.log(`✗ Erreur : ${file} (${err.message})`);
        process.exitCode = 1;
      }),
  ),
);
