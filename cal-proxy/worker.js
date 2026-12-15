const ALLOWED_ORIGINS = ['https://logan-does-things.github.io'];

export default {
  async fetch(request) {
    const origin = request.headers.get('Origin') || '';
    if (!ALLOWED_ORIGINS.includes(origin)) {
      return new Response('Forbidden origin', { status: 403 });
    }
    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Vary': 'Origin',
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: cors });

    let target;
    try {
      const raw = new URL(request.url).searchParams.get('url');
      target = new URL(raw.replace(/^webcal:/i, 'https:'));
    } catch {
      return new Response('Bad url', { status: 400, headers: cors });
    }
    if (target.protocol !== 'https:') return new Response('HTTPS only', { status: 400, headers: cors });

    const upstream = await fetch(target.toString(), { headers: { 'User-Agent': 'cal-proxy' } });
    if (!upstream.ok) return new Response(`Upstream HTTP ${upstream.status}`, { status: 502, headers: cors });

    const body = await upstream.text();
    if (!body.trim().startsWith('BEGIN:VCALENDAR')) {
      return new Response('Not an iCal feed', { status: 422, headers: cors });
    }
    return new Response(body, {
      headers: { ...cors, 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  },
};
