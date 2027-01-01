import { createExecutionContext, env } from 'cloudflare:test';
import {
	describe,
	expect,
	it,
	test,
} from 'vitest';

import mcp from '../src/mcp';

async function call(method: string, params: object) {
	const request = new Request<unknown, IncomingRequestCfProperties>('https://placeholders.dev/mcp', {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			'accept': 'application/json, text/event-stream',
		},
		body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
	});
	const response = await mcp.fetch(request, env, createExecutionContext());
	expect(response.status).toBe(200);
	const event = await response.text();
	return JSON.parse(event.slice(event.indexOf('{'))).result;
}

describe('MCP server', () => {
	it('should only offer read-only tools', async () => {
		const { tools } = await call('tools/list', {});
		expect(tools).toMatchObject([
			{ name: 'generate_placeholder_image_url', annotations: { readOnlyHint: true } },
			{ name: 'explain_placeholder_image_url', annotations: { readOnlyHint: true } },
		]);
	});

	it('should build production image URLs', async () => {
		const { content } = await call('tools/call', {
			name: 'generate_placeholder_image_url',
			arguments: { width: 800, text: 'Fish & Chips', bgColor: '#123' },
		});
		expect(JSON.parse(content[0].text)).toMatchObject({
			url: 'https://images.placeholders.dev/?width=800&text=Fish+%26+Chips&bgColor=%23123',
			html: '<img src="https://images.placeholders.dev/?width=800&amp;text=Fish+%26+Chips&amp;bgColor=%23123" width="800" height="150" alt="Fish &amp; Chips">',
		});
	});

	it('should explain which parameters a URL uses and which are ignored', async () => {
		const { content } = await call('tools/call', {
			name: 'explain_placeholder_image_url',
			arguments: { url: 'https://images.placeholders.dev/350?color=red' },
		});
		expect(JSON.parse(content[0].text)).toMatchObject({
			resolved: { width: 350, height: 350, bgColor: '#ddd' },
			ignoredParameters: ['color'],
		});
	});

	test.each([
		['generate_placeholder_image_url', { bgColor: 'notacolor' }, '`notacolor` is not a valid CSS color for `bgColor`'],
		['generate_placeholder_image_url', { fontFamily: '"Inter"' }, '`fontFamily` cannot contain quotes'],
		['generate_placeholder_image_url', { width: 0 }, 'width'],
		['explain_placeholder_image_url', { url: 'nope' }, '`nope` is not a valid absolute URL'],
	])('should tell the agent why %s rejected %j', async (name, args, message) => {
		const result = await call('tools/call', { name, arguments: args });
		expect(result.isError).toBe(true);
		expect(result.content[0].text).toContain(message);
	});
});
