// Minimal MCP server (Streamable HTTP) for running without Google accounts.
// append_to_notes -> outputs/notes.md ; create_email_draft -> outputs/email_draft.eml (never sends).
import http from 'node:http';
import { appendFileSync, writeFileSync, mkdirSync } from 'node:fs';
const OUT = new URL('../outputs/', import.meta.url);
mkdirSync(OUT, { recursive: true });
const str = { type: 'string' };
const tools = [
  { name: 'append_to_notes', description: 'Append an entry to the notes document',
    inputSchema: { type: 'object', properties: { text: str }, required: ['text'] } },
  { name: 'create_email_draft', description: 'Save an email draft. Does not send.',
    inputSchema: { type: 'object', properties: { to: str, subject: str, body: str }, required: ['subject', 'body'] } }
];
function call(name, a = {}) {
  if (name === 'append_to_notes' && a.text) { appendFileSync(new URL('notes.md', OUT), a.text); return 'Appended to outputs/notes.md'; }
  if (name === 'create_email_draft' && a.subject && a.body) {
    const subject = `=?UTF-8?B?${Buffer.from(a.subject.replace(/[\r\n]/g, ' ')).toString('base64')}?=`;
    writeFileSync(new URL('email_draft.eml', OUT),
      `To: ${String(a.to ?? '').replace(/[\r\n]/g, ' ')}\nSubject: ${subject}\nX-Unsent: 1\nMIME-Version: 1.0\nContent-Type: text/plain; charset=utf-8\nContent-Transfer-Encoding: 8bit\n\n${a.body}\n`);
    return 'Draft saved to outputs/email_draft.eml (not sent)';
  }
  throw new Error(`Unknown tool or missing arguments: ${name}`);
}
http.createServer((req, res) => {
  // Local clients only: reject browser requests from other origins.
  if (req.method !== 'POST' || req.headers.origin) { res.writeHead(req.headers.origin ? 403 : 405).end(); return; }
  let body = '';
  req.on('data', c => { body += c; });
  req.on('end', () => {
    let m;
    try { m = JSON.parse(body); } catch { res.writeHead(400).end(); return; }
    if (m.id === undefined) { res.writeHead(202).end(); return; }
    const reply = x => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: m.id, ...x }));
    if (m.method === 'initialize') return reply({ result: { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'pulse-local', version: '1.0' } } });
    if (m.method === 'ping') return reply({ result: {} });
    if (m.method === 'tools/list') return reply({ result: { tools } });
    if (m.method === 'tools/call') {
      try { return reply({ result: { content: [{ type: 'text', text: call(m.params.name, m.params.arguments) }] } }); }
      catch (e) { return reply({ result: { isError: true, content: [{ type: 'text', text: e.message }] } }); }
    }
    reply({ error: { code: -32601, message: 'Method not found' } });
  });
}).listen(3333, '127.0.0.1', () => console.log('MCP server on http://127.0.0.1:3333/mcp'));
