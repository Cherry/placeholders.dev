import { McpServer, fromJsonSchema } from '@modelcontextprotocol/server';
import { createMcpHandler } from 'agents/mcp/server';

import { name, title, version } from '../server.json';
import { createGenerateTool, explainTool } from '../shared/placeholder-tools';
import { sanitizeColor } from './sanitizers';

const generateTool = createGenerateTool({
	isColor: value => sanitizeColor(value) === value,
	baseUrl: 'https://images.placeholders.dev',
});
const tools = [generateTool, explainTool];

function createServer() {
	const server = new McpServer({ name, title, version });
	for (const { name: toolName, inputSchema, execute, ...config } of tools) {
		server.registerTool(toolName, {
			...config,
			inputSchema: fromJsonSchema<Record<string, unknown>>(inputSchema),
		}, async (input) => {
			try {
				const result = await execute(input);
				return { content: [{ type: 'text', text: JSON.stringify(result) }] };
			} catch (err) {
				// The SDK would catch this too, but only after the runtime logs it as an unhandled rejection
				return { content: [{ type: 'text', text: (err as Error).message }], isError: true };
			}
		});
	}
	return server;
}

const handler = createMcpHandler(createServer);

export default {
	fetch: (request, env, ctx) => handler(request, env, ctx),
} satisfies ExportedHandler;
