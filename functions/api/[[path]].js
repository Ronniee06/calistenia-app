export async function onRequest({ request, env }) {
  if (!env.API_ORIGIN) {
    return Response.json(
      { error: { code: 'API_NOT_CONFIGURED', message: 'La API todavía no está configurada.' } },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const incomingUrl = new URL(request.url);
  const apiOrigin = new URL(env.API_ORIGIN);
  const upstreamUrl = new URL(`${incomingUrl.pathname}${incomingUrl.search}`, `${apiOrigin.origin}/`);
  const headers = new Headers(request.headers);
  headers.delete('host');

  try {
    const upstreamResponse = await fetch(new Request(upstreamUrl, {
      method: request.method,
      headers,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
      redirect: 'manual'
    }));
    const responseHeaders = new Headers(upstreamResponse.headers);
    responseHeaders.set('Cache-Control', 'no-store');
    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders
    });
  } catch {
    return Response.json(
      { error: { code: 'API_UNAVAILABLE', message: 'El servidor está arrancando. Vuelve a probar en un minuto.' } },
      { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' } }
    );
  }
}
