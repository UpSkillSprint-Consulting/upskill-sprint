const publisher = import('./netlify/functions/pyplot-workspace-publish.mjs');

exports.handler = async event => {
  const {default: handle} = await publisher;
  const headers = new Headers();
  for (const [name, value] of Object.entries(event.headers ?? {})) {
    if (typeof value === 'string') headers.set(name, value);
  }
  const method = event.httpMethod;
  const body = method === 'POST' && event.body
    ? Buffer.from(event.body, event.isBase64Encoded ? 'base64' : 'utf8')
    : undefined;
  const request = new Request(event.rawUrl, {method, headers, body});
  const response = await handle(request);
  const responseHeaders = Object.fromEntries(response.headers);
  const commit = process.env.PYPLOT_QUALIFICATION_COMMIT;
  if (/^[0-9a-f]{40}$/.test(commit ?? '')) {
    responseHeaders['server-timing'] = `pyplot-publisher;desc="${commit}"`;
  }
  return {
    statusCode: response.status,
    headers: responseHeaders,
    body: await response.text()
  };
};
