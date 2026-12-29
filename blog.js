// адрес воркера из worker/worker.js — после деплоя замени на свой
const WORKER_URL = 'https://steep-salad-d4f0.ghastling-main.workers.dev/';
const CHANNEL = 'd33blog';
const CHANNEL_URL = 'https://t.me/d33blog';
const REFRESH_MS = 60_000;

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const ALLOWED_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'INS', 'S', 'STRIKE', 'DEL', 'CODE', 'PRE', 'BLOCKQUOTE', 'MARK']);

const ICONS = {
  telegram: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg>',
  paperclip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>',
};

const listEl = document.getElementById('blog-posts');
const syncEl = document.getElementById('blog-sync');
const syncTimeEl = document.getElementById('blog-sync-time');

let lastHtml = '';
let lastFetch = 0;
let hasPosts = false;
let loading = false;

if (listEl) {
  if (WORKER_URL.includes('PASTE-WORKER-URL')) {
    console.warn('[blog] укажи адрес воркера в WORKER_URL (blog.js)');
    showState('error', 'блог пока не подключён.');
  } else {
    refresh();
    window.setInterval(() => {
      if (!document.hidden && !loading && Date.now() - lastFetch >= REFRESH_MS) refresh();
    }, 15_000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !loading && Date.now() - lastFetch >= REFRESH_MS) refresh();
    });
  }
}

async function refresh() {
  if (loading) return;
  loading = true;
  lastFetch = Date.now();

  try {
    const res = await fetch(WORKER_URL, { cache: 'no-store' });
    if (!res.ok) throw new Error(`worker ответил ${res.status}`);

    const html = await res.text();
    if (html === lastHtml && hasPosts) {
      markSynced();
      return;
    }

    const posts = parseFeed(html);
    lastHtml = html;
    hasPosts = true;
    renderPosts(posts);
    markSynced();
  } catch (err) {
    console.error('[blog]', err);
    if (!hasPosts) showState('error', 'не получилось загрузить посты. телеграм или воркер не ответили.');
  } finally {
    loading = false;
  }
}

function parseFeed(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const posts = [];

  doc.querySelectorAll('.tgme_widget_message_wrap').forEach(wrap => {
    const msg = wrap.querySelector('.tgme_widget_message');
    if (!msg || msg.classList.contains('service_message')) return;

    const dataPost = msg.getAttribute('data-post') || '';
    const id = dataPost.includes('/') ? dataPost.split('/').pop() : '';
    const bubble = msg.querySelector('.tgme_widget_message_bubble') || msg;
    const textEl = bubble.querySelector(':scope > .tgme_widget_message_text') || msg.querySelector('.tgme_widget_message_text');
    const dateLink = msg.querySelector('.tgme_widget_message_date');
    const timeEl = dateLink?.querySelector('time');
    const datetime = timeEl?.getAttribute('datetime') || '';
    const timeText = timeEl?.textContent.trim() || '';
    const textHtml = textEl ? serializeChildren(textEl) : '';
    const media = extractMedia(bubble);
    const url = safeUrl(dateLink?.getAttribute('href')) || (id ? `https://t.me/${CHANNEL}/${id}` : CHANNEL_URL);

    if (!id && !textHtml && !media.length) return;
    posts.push({ id, url, datetime, timeText, textHtml, media });
  });

  posts.sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));
  return posts;
}

function extractMedia(root) {
  const items = [];

  root.querySelectorAll('.tgme_widget_message_photo_wrap').forEach(el => {
    const url = safeUrl(bgUrl(el) || el.querySelector('img')?.getAttribute('src'), true);
    if (url) items.push({ type: 'photo', url });
  });

  root.querySelectorAll('video').forEach(video => {
    const url = safeUrl(video.getAttribute('src') || video.querySelector('source')?.getAttribute('src'), true);
    if (!url) return;
    const player = video.closest('.tgme_widget_message_video_player, .tgme_widget_message_roundvideo_player, .tgme_widget_message_video_wrap') || video.parentElement;
    const poster = safeUrl(bgUrl(player?.querySelector('.tgme_widget_message_video_thumb')) || video.getAttribute('poster'), true);
    items.push({ type: 'video', url, poster });
  });

  root.querySelectorAll('audio').forEach(audio => {
    const url = safeUrl(audio.getAttribute('src') || audio.querySelector('source')?.getAttribute('src'), true);
    if (url) items.push({ type: 'audio', url });
  });

  root.querySelectorAll('.tgme_widget_message_document').forEach(el => {
    const url = safeUrl(el.getAttribute('href'), true);
    if (!url) return;
    items.push({
      type: 'document',
      url,
      title: el.querySelector('.tgme_widget_message_document_title')?.textContent.trim() || 'файл',
      extra: el.querySelector('.tgme_widget_message_document_extra')?.textContent.trim() || '',
    });
  });

  root.querySelectorAll('a.tgme_widget_message_link_preview').forEach(el => {
    const url = safeUrl(el.getAttribute('href'));
    if (!url) return;
    const thumb = el.querySelector('.link_preview_image, .link_preview_right_image');
    const image = safeUrl(bgUrl(thumb) || thumb?.getAttribute('src') || thumb?.querySelector('img')?.getAttribute('src'), true);
    items.push({
      type: 'link',
      url,
      site: el.querySelector('.link_preview_site_name')?.textContent.trim() || '',
      title: el.querySelector('.link_preview_title')?.textContent.trim() || '',
      desc: el.querySelector('.link_preview_description')?.textContent.trim() || '',
      image,
    });
  });

  root.querySelectorAll('img.tgme_widget_message_sticker, .tgme_widget_message_sticker img').forEach(img => {
    const url = safeUrl(img.getAttribute('src'), true);
    if (url) items.push({ type: 'sticker', url });
  });

  const seen = new Set();
  return items.filter(item => {
    const key = `${item.type}|${item.url || ''}|${item.image || ''}|${item.title || ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function serializeChildren(node) {
  let out = '';

  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      out += esc(child.nodeValue);
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;

    const tag = child.tagName.toUpperCase();
    const cls = child.getAttribute('class') || '';

    if (tag === 'BR') {
      out += '<br>';
      continue;
    }
    // телеграмовские эмодзи — просто оставляем сам символ
    if (tag === 'TG-EMOJI' || (tag === 'I' && /\bemoji\b/.test(cls))) {
      out += esc(child.textContent);
      continue;
    }
    if (tag === 'TG-SPOILER' || (tag === 'SPAN' && /spoiler/i.test(cls))) {
      out += `<span class="tg-spoiler">${serializeChildren(child)}</span>`;
      continue;
    }
    if (tag === 'A') {
      const href = safeUrl(child.getAttribute('href'));
      const inner = serializeChildren(child);
      out += href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${inner}</a>` : inner;
      continue;
    }
    if (ALLOWED_TAGS.has(tag)) {
      const name = tag.toLowerCase();
      out += `<${name}>${serializeChildren(child)}</${name}>`;
      continue;
    }

    out += serializeChildren(child);
  }

  return out;
}

function renderPosts(posts) {
  if (!posts.length) {
    showState('empty', 'в канале пока нет постов.');
    return;
  }

  listEl.setAttribute('aria-busy', 'false');
  listEl.innerHTML = posts.map(renderPost).join('');
  listEl.querySelectorAll('.tg-spoiler').forEach(el => {
    el.addEventListener('click', () => el.classList.toggle('is-open'));
  });
}

function renderPost(post) {
  const dateAttr = post.datetime ? ` datetime="${esc(post.datetime)}"` : '';
  const text = post.textHtml ? `<div class="post-text">${post.textHtml}</div>` : '';
  return `<article class="post-card"${post.id ? ` id="post-${esc(post.id)}"` : ''}>
  <header class="post-head"><time class="post-date"${dateAttr}>${esc(formatDate(post.datetime, post.timeText))}</time></header>
  ${renderAttachments(post.media)}
  ${text}
  <footer class="post-foot"><a class="post-link" href="${esc(post.url)}" target="_blank" rel="noopener noreferrer">${ICONS.telegram}<span>ссылка на пост</span>${ICONS.arrow}</a></footer>
</article>`;
}

function renderAttachments(media) {
  if (!media || !media.length) return '';
  const parts = [];

  const visuals = media.filter(item => item.type === 'photo' || item.type === 'video' || item.type === 'sticker');
  if (visuals.length) {
    const multi = visuals.length > 1 ? ' is-multi' : '';
    const cells = visuals.map(item => {
      if (item.type === 'video') {
        const poster = item.poster ? ` poster="${esc(item.poster)}"` : '';
        return `<div class="post-media-item is-video"><video src="${esc(item.url)}"${poster} controls playsinline preload="metadata"></video></div>`;
      }
      const cls = item.type === 'sticker' ? ' is-sticker' : '';
      return `<a class="post-media-item${cls}" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer"><img src="${esc(item.url)}" alt="вложение из поста" loading="lazy" decoding="async" referrerpolicy="no-referrer"></a>`;
    }).join('');
    parts.push(`<div class="post-media${multi}">${cells}</div>`);
  }

  media.filter(item => item.type === 'link').forEach(item => {
    const image = item.image ? `<img src="${esc(item.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : '';
    const site = item.site ? `<span class="post-preview-site">${esc(item.site)}</span>` : '';
    const title = item.title ? `<span class="post-preview-title">${esc(item.title)}</span>` : '';
    const desc = item.desc ? `<span class="post-preview-desc">${esc(item.desc)}</span>` : '';
    parts.push(`<a class="post-preview" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${image}<span class="post-preview-info">${site}${title}${desc}</span></a>`);
  });

  media.filter(item => item.type === 'document').forEach(item => {
    const extra = item.extra ? `<span class="post-file-extra">${esc(item.extra)}</span>` : '';
    parts.push(`<a class="post-file" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${ICONS.paperclip}<span class="post-file-name">${esc(item.title)}</span>${extra}</a>`);
  });

  media.filter(item => item.type === 'audio').forEach(item => {
    parts.push(`<audio class="post-audio" src="${esc(item.url)}" controls preload="metadata"></audio>`);
  });

  return `<div class="post-attachments">${parts.join('')}</div>`;
}

function formatDate(iso, fallback) {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return fallback || '';
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}, ${hh}:${mm}`;
}

function showState(kind, message) {
  if (!listEl) return;
  listEl.setAttribute('aria-busy', kind === 'loading' ? 'true' : 'false');
  const loader = kind === 'loading' ? '<span class="blog-loader" aria-hidden="true"></span>' : '';
  const retry = kind === 'error' ? '<button type="button" class="blog-btn" data-retry>попробовать снова</button>' : '';
  const actions = kind === 'loading' ? '' : `<div class="blog-state-actions">${retry}<a class="blog-btn" href="${CHANNEL_URL}" target="_blank" rel="noopener noreferrer">открыть канал ↗</a></div>`;
  listEl.innerHTML = `<div class="blog-state">${loader}<p>${esc(message)}</p>${actions}</div>`;

  listEl.querySelector('[data-retry]')?.addEventListener('click', () => {
    showState('loading', 'подгружаю посты из телеграма…');
    lastFetch = 0;
    refresh();
  });
}

function markSynced() {
  if (!syncEl || !syncTimeEl) return;
  const now = new Date();
  syncTimeEl.textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  syncEl.hidden = false;
}

function bgUrl(el) {
  if (!el) return '';
  const style = `${el.getAttribute('style') || ''};${el.querySelector('[style*="background-image"]')?.getAttribute('style') || ''}`;
  const match = style.match(/background-image\s*:\s*url\(\s*(['"]?)(.*?)\1\s*\)/i);
  return match ? match[2].trim() : '';
}

function safeUrl(href, onlyHttp = false) {
  if (!href) return '';
  try {
    const url = new URL(href, 'https://t.me/');
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
    if (!onlyHttp && (url.protocol === 'mailto:' || url.protocol === 'tg:')) return url.href;
  } catch (err) {}
  return '';
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ESCAPES[ch]);
}
