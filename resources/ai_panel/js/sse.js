// Lume AI - minimal SSE reader.
// Model APIs stream `text/event-stream` frames separated by a blank line.
// We only need the `data:` payloads; `event:` and comment lines are ignored.
// Works with CRLF, multi-line data, keep-alive comments and a truncated tail.

export async function consumeSSE(response, onEvent) {
  if (!response.body) {
    throw new Error('当前浏览器不支持流式响应');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const event = parseFrame(frame);
        if (event) await onEvent(event);
        boundary = buffer.indexOf('\n\n');
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      const event = parseFrame(buffer);
      if (event) await onEvent(event);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // The stream may already be closed after an abort.
    }
  }
}

function parseFrame(frame) {
  const data = [];
  let event = 'message';

  for (const line of frame.split('\n')) {
    if (!line || line.startsWith(':')) continue;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);

    if (field === 'data') data.push(value);
    else if (field === 'event') event = value || 'message';
  }

  if (!data.length) return null;
  return { event, data: data.join('\n') };
}
