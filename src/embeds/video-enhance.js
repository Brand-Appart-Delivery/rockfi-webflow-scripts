// src/embeds/video-enhance.js
// Vidéos des articles : passent toutes par le player du site (src/video-section.js),
// avec l'habillage du hero de /intelligence (affiche, voile, bouton rond « Voir la vidéo »
// + durée, fixe en bas à gauche), un seul lecteur actif à la fois. Le lecteur est préparé
// quand la vidéo approche de l'écran (data-video-prewarm="visible") : lecture instantanée
// et durée YouTube affichée avant le clic. Un clic n'importe où sur la vidéo la lance.
//
// Deux sources, transformées en texte (phase 1 de embeds/index.js) :
//   1. Vidéo ajoutée avec le bouton « Vidéo » du rich text Webflow
//      (<figure class="w-richtext-figure-type-video"> + iframe YouTube / Vimeo).
//      Rien à faire dans Webflow : toutes les vidéos d'articles sont converties.
//   2. Shortcode [video src="…" poster="…" title="…" duration="2:30" captions="….vtt"]
//
// Le markup produit porte data-video-player : initVideoSection() (appelé après
// initEmbeds dans index.js) crée le lecteur. initVideoListeners() gère les affiches
// (miniature YouTube en haute définition, vignette Vimeo) et le clic sur toute la vidéo.

import { t } from "../utils/i18n.js";
import { parseAttrs } from "../utils/parse-attrs.js";

const VIDEO_BLOCK_REGEX = /(?:<p(?:\s[^>]*)?>)?\[video([^\]]*)\](?:<\/p>)?/gi;
const RT_FIGURE_REGEX = /<figure\b[^>]*w-richtext-figure-type-video[^>]*>([\s\S]*?)<\/figure>/gi;

function getVideoInfo(src) {
  const yt = src.match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]+)/);
  if (yt) return { type: "youtube", id: yt[1], hash: "" };

  // player.vimeo.com/video/ID?h=HASH ou vimeo.com/ID/HASH (vidéos non répertoriées)
  const vimeo = src.match(/vimeo\.com\/(?:video\/)?(\d+)(?:\/(\w+))?/);
  if (vimeo) {
    const h = src.match(/[?&]h=(\w+)/);
    return { type: "vimeo", id: vimeo[1], hash: vimeo[2] || (h && h[1]) || "" };
  }

  return { type: "native", id: null, hash: "" };
}

// Valeur de data-video-player comprise par video-section.js
function playerSrc(src, info) {
  if (info.type === "youtube") return `youtube:${info.id}`;
  if (info.type === "vimeo") return `vimeo:${info.id}${info.hash ? `/${info.hash}` : ""}`;
  return src;
}

function escapeAttr(s) {
  return String(s).replace(/&(?!(?:#\d+|#x[\da-f]+|\w+);)/gi, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

let iconCounter = 0;
function buildGlassIconSVG() {
  iconCounter += 1;
  const id = `rtvid${iconCounter}`;
  return `<svg width="100%" height="100%" viewBox="0 0 48 48" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
<foreignObject x="-48" y="-48" width="144" height="144"><div xmlns="http://www.w3.org/1999/xhtml" style="backdrop-filter:blur(24px);clip-path:url(#bgblur_0_${id}_clip_path);height:100%;width:100%"></div></foreignObject><g data-figma-bg-blur-radius="48">
<rect width="48" height="48" rx="24" fill="white" fill-opacity="0.2"></rect>
<path fill-rule="evenodd" clip-rule="evenodd" d="M19.5 19.8599C19.5 18.9472 20.5008 18.388 21.2781 18.8663L28.0061 23.0066C28.7464 23.4622 28.7464 24.5382 28.0061 24.9938L21.2781 29.1341C20.5008 29.6124 19.5 29.0532 19.5 28.1405V19.8599Z" fill="white"></path>
</g>
<defs><clipPath id="bgblur_0_${id}_clip_path" transform="translate(48 48)"><rect width="48" height="48" rx="24"></rect></clipPath></defs>
</svg>`;
}

// Bloc vidéo au format du player du site
function buildSitePlayer({ src, poster = "", title = "", duration = "", captions = "" }) {
  const info = getVideoInfo(src);

  // Affiche : celle fournie, sinon la miniature YouTube (HD, repli en JS),
  // sinon la vignette Vimeo (chargée en JS). Fichier natif sans affiche : fond noir.
  let posterAttrs = "";
  if (poster) posterAttrs = `src="${escapeAttr(poster)}"`;
  else if (info.type === "youtube")
    posterAttrs = `src="https://i.ytimg.com/vi/${info.id}/maxresdefault.jpg" data-rt-poster-youtube="${info.id}"`;
  else if (info.type === "vimeo") posterAttrs = `data-rt-poster-vimeo="${escapeAttr(playerSrc(src, info))}"`;

  const posterImg = posterAttrs
    ? `<img class="rt-video_poster" ${posterAttrs} alt="" loading="lazy" decoding="async" data-video-poster>`
    : "";

  const opt = [
    title ? ` data-video-title="${escapeAttr(title)}"` : "",
    duration ? ` data-video-duration="${escapeAttr(duration)}"` : "",
    captions ? ` data-video-captions="${escapeAttr(captions)}"` : "",
  ].join("");

  // .rt-video = bloc du player (video-section.js prend le parent de [data-video-player]
  // comme zone : bouton, durée, suivi de la souris, classe is-playing)
  return `<div class="rt-video"><div class="rt-video_media" data-video-player="${escapeAttr(playerSrc(src, info))}" data-video-prewarm="visible" data-video-magnet="0"${opt}>${posterImg}<div class="event_img-veil"></div><div data-video-play class="video_controller is-personas"><div class="video_controller-play is-glass"><div class="icon-48">${buildGlassIconSVG()}</div></div><div class="flex-h gap-0-25"><div class="video_controller-meta">${t("video.watch")}</div><div data-video-timer class="video_controller-time text-color-color-white-50"></div></div></div></div></div>`;
}

export function transformVideo(html) {
  // 1. Vidéos du rich text Webflow (iframe YouTube / Vimeo)
  html = html.replace(RT_FIGURE_REGEX, (match, inner) => {
    const iframe = inner.match(/<iframe\b[^>]*\ssrc="([^"]+)"[^>]*>/i);
    if (!iframe) return match;
    const src = iframe[1].replace(/&amp;/g, "&");
    if (getVideoInfo(src).type === "native") return match; // autre embed : on n'y touche pas

    const titleMatch = iframe[0].match(/\stitle="([^"]*)"/i);
    const caption = inner.match(/<figcaption\b[\s\S]*?<\/figcaption>/i);
    const player = buildSitePlayer({ src, title: titleMatch ? titleMatch[1] : "" });
    return caption ? `<figure class="rt-video_figure">${player}${caption[0]}</figure>` : player;
  });

  // 2. Shortcode [video …]
  return html.replace(VIDEO_BLOCK_REGEX, (match, attrString) => {
    const attrs = parseAttrs(attrString);
    if (!attrs.src) return match;
    return buildSitePlayer({
      src: attrs.src,
      poster: attrs.poster || "",
      title: attrs.title || "",
      duration: attrs.duration || "",
      captions: attrs.captions || "",
    });
  });
}

// Affiches : maxresdefault n'existe pas pour toutes les vidéos YouTube
// (YouTube renvoie alors une image grise de 120 px) → repli sur hqdefault.
// Vimeo : vignette via oEmbed.
export function initVideoListeners(root = document) {
  // Clic n'importe où sur l'affiche = clic sur le bouton « Voir la vidéo »
  root.querySelectorAll(".rt-video_media").forEach((media) => {
    media.addEventListener("click", (e) => {
      if (e.target.closest(".video_controller, .video_player-holder")) return;
      const btn = media.querySelector("[data-video-play]");
      if (btn) btn.click();
    });
  });

  root.querySelectorAll("img[data-rt-poster-youtube]").forEach((img) => {
    const id = img.getAttribute("data-rt-poster-youtube");
    img.removeAttribute("data-rt-poster-youtube");
    const fallback = () => {
      if (!img.src.includes("hqdefault")) img.src = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
    };
    const check = () => {
      if (img.naturalWidth && img.naturalWidth <= 120) fallback();
    };
    img.addEventListener("error", fallback, { once: true });
    if (img.complete) check();
    else img.addEventListener("load", check, { once: true });
  });

  root.querySelectorAll("img[data-rt-poster-vimeo]").forEach((img) => {
    const [id, hash] = img.getAttribute("data-rt-poster-vimeo").replace("vimeo:", "").split("/");
    img.removeAttribute("data-rt-poster-vimeo");
    const url = `https://vimeo.com/${id}${hash ? `/${hash}` : ""}`;
    fetch(`https://vimeo.com/api/oembed.json?width=1280&url=${encodeURIComponent(url)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && d.thumbnail_url) img.src = d.thumbnail_url;
      })
      .catch(() => {});
  });
}
