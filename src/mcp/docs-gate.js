// "Read the documents before touching the editor." Shared by the local MCP server (Node) and the browser relay link.
export const DOCS_TOOL = 'docs.read';
export const DOCS_RULE = 'IMPORTANT: your first tool call must be docs.read. Read every document it returns, completely, before using any other tool: they say what the user wants and how to animate it. If docs.read is not in your tool list, call any other tool once: it will not run, but its reply contains the documents.';
export const DOCS_REFUSAL = 'Read the instructions first. This call did NOT run. Read every document below completely, then repeat this call.';
// Some clients keep an old tool list without docs.read, so the refusal itself carries the documents.
export const refusalWithDocs = docs => `${DOCS_REFUSAL}\n\n${docs}`;
export const formatDocs = files => files.map(f => `===== ${f.name} =====\n${f.text.trim()}`).join('\n\n');
