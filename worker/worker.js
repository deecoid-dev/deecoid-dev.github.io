// Cloudflare Worker для блога: отдаёт html-превью t.me/s/d33blog с CORS,
// чтобы страница на github pages могла парсить посты прямо в браузере.
//
// как задеплоить (бесплатно, без карты):
// 1. dash.cloudflare.com → Workers & Pages → Create → Create Worker
// 2. имя любое (например deecoid-blog) → Deploy
// 3. Edit code → стереть всё → вставить этот файл → Deploy
// 4. скопировать адрес вида https://deecoid-blog.<твой-субдомен>.workers.dev
//    и вставить его в blog.js вместо PASTE-WORKER-URL

const CHANNEL = 'd33blog';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    if (request.method !== 'GET') {
      return new Response('method not allowed', { status: 405, headers: CORS });
    }

    try {
      const upstream = await fetch(`https://t.me/s/${CHANNEL}`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
          'Accept-Language': 'ru,en;q=0.9',
        },
        cf: { cacheTtl: 30, cacheEverything: true },
      });

      if (!upstream.ok) {
        return new Response(`telegram returned ${upstream.status}`, {
          status: 502,
          headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8' },
        });
      }

      return new Response(await upstream.text(), {
        headers: {
          ...CORS,
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    } catch (err) {
      return new Response(`upstream request failed: ${err.message}`, {
        status: 502,
        headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
  },
};
