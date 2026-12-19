// MCP control center: the AI endpoint is hosted by mcp-server/, while this tab
// connects the live editor so tool calls can operate on the real open project.
import { el, row, hint, button, textInput } from '../../core/dom.js';
import { status } from '../../core/app.js';
import { registerPanel } from '../shell.js';
import { connectMcpBridge, disconnectMcpBridge, resetRelaySecret, loadToolCatalogue, mcpStatus, onMcpStatus } from '../../mcp/bridge.js';

const URL_KEY = 'blendr.mcp.serverUrl';
const lastUrl = () => { try { return localStorage.getItem(URL_KEY) || ''; } catch { return ''; } };
const saveUrl = v => { try { localStorage.setItem(URL_KEY, v); } catch {} };

const safe = fn => async () => { try { await fn(); } catch (e) { status(e.message || String(e), true); } };
function copyText(value) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(value);
  const area = document.createElement('textarea'); area.value = value; document.body.append(area); area.select();
  const ok = document.execCommand('copy'); area.remove(); if (!ok) throw new Error('Clipboard permission was denied.');
}

registerPanel({ id: 'mcp-control', title: 'AI connection · MCP server', tab: ['MCP'], open: true,
  build(b, p) {
    b.append(hint('Connect the editor to the companion MCP server or to your Cloudflare relay (paste its https://…workers.dev address; it is detected automatically and you get a private …/s/<secret>/mcp endpoint to give Claude). AI clients call the endpoint; the server forwards each operation into this live project. The MCP API includes live UI discovery/control for buttons, dropdowns, inspector fields, timeline and graph tools. Re-scan controls after selecting different object types because inspector fields change with the selection. Keep this editor tab open while the AI is working.'));
    p.url = textInput(lastUrl() || 'http://localhost:8787', v => { p.serverURL = v; saveUrl(v.trim()); }, { spellcheck: 'false' }); p.serverURL = p.url.value;
    p.token = el('input', { type: 'password', placeholder: 'Optional BLENDR_MCP_TOKEN', autocomplete: 'off' }); p.token.style.flex = '1';
    b.append(row('Server base URL', p.url), row('Access token', p.token));
    p.state = el('div', { class: 'mcp-status' }, el('span', { text: '●' }), el('span', { text: 'Disconnected' })); b.append(p.state);
    p.endpointLabel = el('div', { class: 'mcp-url', text: 'MCP endpoint: http://localhost:8787/mcp' }); b.append(p.endpointLabel);
    b.append(row('', button('Connect editor', safe(async () => {
      saveUrl(p.url.value.trim());
      const r = await connectMcpBridge(p.url.value.trim(), p.token.value);
      p.endpointLabel.textContent = `MCP endpoint: ${r.endpoint}`;
      p.state.lastTools = r.tools;
      status(r.mode === 'relay' ? `Connected to relay · give Claude ${r.endpoint}` : `Connected to MCP server · ${r.tools} tools discovered`);
      await p.loadTools();
    })), button('Disconnect', () => { disconnectMcpBridge(); status('MCP editor bridge disconnected'); })));
    b.append(row('', button('Copy MCP endpoint', safe(async () => {
      const endpoint = mcpStatus().endpoint || `${p.url.value.trim().replace(/\/$/, '').replace(/\/mcp$/, '')}/mcp`;
      await copyText(endpoint); status('MCP endpoint copied');
    })), button('Refresh tools', safe(() => p.loadTools()))));
    b.append(row('', button('New relay secret', safe(async () => {
      if (mcpStatus().mode !== 'relay') throw new Error('Connect to a relay first. This replaces the private URL Claude uses.');
      if (!confirm('Create a new private relay URL? The old one stops working and you must give Claude the new endpoint.')) return;
      const r = await resetRelaySecret(); p.endpointLabel.textContent = `MCP endpoint: ${r.endpoint}`; status('New relay secret created · update the endpoint in Claude');
    }))));
    b.append(el('h4', { text: 'Discovered AI tools' }));
    p.summary = el('div', { class: 'hint', text: 'Connect to discover the available tools.' }); b.append(p.summary);
    p.tools = el('div', { class: 'mcp-tools' }); b.append(p.tools);
    b.append(el('h4', { text: 'Server setup' }), hint('From the project folder, run: npm run mcp. The MCP endpoint is http://localhost:8787/mcp. For a remote AI client, expose the server through an HTTPS tunnel, set MCP_PUBLIC_URL to that public base URL, and configure the same access token in your MCP client and here.'));
    b.append(hint('Relay option: deploy the Worker in the relay folder (wrangler deploy), paste its address above and press Connect editor. Keep only one Blendr tab connected per relay. Renders and exports from the relay are saved to this computer\'s Downloads folder instead of being sent to the AI. The editor performs the actual scene operations. The companion server only relays tool calls and temporarily hosts exported files; it does not store your project.'));
    p.loadTools = async () => {
      const base = p.url.value.trim().replace(/\/s\/[^/]+\/mcp\/?$/, '').replace(/\/mcp\/?$/, '').replace(/\/$/, '');
      if (!base) throw new Error('Enter the MCP server URL first.');
      let list;
      if (mcpStatus().mode === 'relay') { // the relay has no /manifest; the editor's own catalogue is what it publishes
        list = await loadToolCatalogue();
        p.endpointLabel.textContent = `MCP endpoint: ${mcpStatus().endpoint}`;
      } else {
        const headers = p.token.value ? { Authorization: `Bearer ${p.token.value}` } : {};
        const response = await fetch(`${base}/manifest`, { headers });
        if (!response.ok) throw new Error(response.status === 401 ? 'The server rejected the access token.' : `Could not load tools (${response.status}).`);
        const manifest = await response.json();
        p.endpointLabel.textContent = `MCP endpoint: ${manifest.endpoint || `${base}/mcp`}`;
        list = Array.isArray(manifest.tools) ? manifest.tools : [];
      }
      p.tools.textContent = '';
      list.forEach(t => p.tools.append(el('div', { class: 'mcp-tool', text: t.name })));
      p.summary.textContent = `${list.length} tools published. Use tools/list in your MCP client to inspect the full descriptions and input schemas.`;
      return list.length;
    };
    p.updateStatus = s => {
      p.state.classList.toggle('ok', !!s.connected); p.state.classList.toggle('bad', !!s.active && !s.connected);
      p.state.textContent = s.connected ? (s.mode === 'relay' ? '● Connected to relay · editor is ready' : '● Connected · editor is ready') : s.active ? '● Connecting / reconnecting…' : '● Disconnected';
      if (s.endpoint) p.endpointLabel.textContent = `MCP endpoint: ${s.endpoint}`;
    };
    p.updateStatus(mcpStatus());
    p.off = onMcpStatus(p.updateStatus);
  },
  refresh(p) { p.updateStatus?.(mcpStatus()); },
});
