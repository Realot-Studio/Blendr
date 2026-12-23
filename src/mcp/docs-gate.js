// "Read the documents before touching the editor." Shared by the local MCP server (Node) and the browser relay link.
export const DOCS_TOOL = 'docs.read';
export const DOCS_RULE = 'IMPORTANT: your first tool call must be docs.read. Read every document it returns, completely, before using any other tool: they say what the user wants and how to animate it. Other tools are refused until you have done this.';
export const DOCS_REFUSAL = 'Read the instructions first: call docs.read, read every document it returns, then repeat this call.';
export const formatDocs = files => files.map(f => `===== ${f.name} =====\n${f.text.trim()}`).join('\n\n');
