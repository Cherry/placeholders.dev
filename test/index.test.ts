import { env, exports } from 'cloudflare:workers';
import {
	describe,
	expect,
	it,
	test,
} from 'vitest';

import worker from '../src/index';
import { CloudflarePoPs, description, getKeys } from '../src/utils';

describe('Worker', () => {
	it('should return html landing page', async () => {
		const resp = await exports.default.fetch('https://example.com');
		expect(resp.status).toBe(200);

		// check if html is returned
		const headers = resp.headers;
		expect(headers.get('content-type')).toBe('text/html; charset=utf-8');
		const text = await resp.text();
		expect(text).toMatch(/^<!DOCTYPE html>/);

		// ensure cache header is set (so worker is running)
		expect(headers.get('cache-control')).toBe('public, max-age=3600');
	});

	it('should set right headers for static assets', async () => {
		const resp = await exports.default.fetch('https://example.com/share.png');
		expect(resp.status).toBe(200);

		const headers = resp.headers;
		expect(headers.get('content-type')).toBe('image/png');
		expect(headers.get('cache-control')).toBe('public, max-age=2592000');
	});

	it('should only cache missing static files briefly', async () => {
		const resp = await exports.default.fetch('https://example.com/missing.png');
		expect(resp.status).toBe(404);
		expect(resp.headers.get('cache-control')).toBe('public, max-age=300');
	});

	it('should keep the long cache lifetime when revalidating static files', async () => {
		const first = await exports.default.fetch('https://example.com/share.png');
		const resp = await exports.default.fetch('https://example.com/share.png', {
			headers: { 'if-none-match': first.headers.get('etag') ?? '' },
		});
		expect(resp.status).toBe(304);
		expect(resp.headers.get('cache-control')).toBe('public, max-age=2592000');
	});

	it('should fill in the edge location count on the landing page', async () => {
		const resp = await exports.default.fetch('https://example.com');
		const text = await resp.text();
		expect(text).toContain(`<title>${description}</title>`);
		expect(text).toContain(`<meta name="description" content="${description}">`);
		expect(text).toContain(`<meta property="og:description" content="${description}">`);
		expect(text).toContain(`<meta name="twitter:description" content="${description}">`);
		expect(text.split(`<span class="edgeLocations">${CloudflarePoPs}</span>`)).toHaveLength(3);
	});

	test.each([
		['special characters as typed', 'text=Fish %26 Chips <3', '>Fish &amp; Chips &lt;3</text>'],
		['font names containing an ampersand', 'fontFamily=Ink %26 Paper', 'font-family="Ink &amp; Paper"'],
		['text containing control characters', 'text=a%00b%08c%26%231;d', '>abcd</text>'],
		['wrapped text containing special characters', 'textWrap=true&text=Q%26A', '>Q&amp;A</div>'],
		['a font weight keyword', 'fontWeight=normal', 'font-weight="normal"'],
		['a numeric font weight', 'fontWeight=300', 'font-weight="300"'],
		['the default for an unknown font weight', 'fontWeight=heavy"/><script>', 'font-weight="bold"'],
	])('should render %s', async (_name, query, expected) => {
		const resp = await exports.default.fetch(`https://example.com/api/?${query}`);
		expect(await resp.text()).toContain(expected);
	});

	test.each([
		'?width=-5',
		'?height=-5',
		'?width=Infinity',
		'?width=1e999',
		'?fontSize=Infinity',
		'Infinity',
		'-5x100',
	])('should fall back to the defaults for unusable numbers in %s', async (path) => {
		const [resp, fallback] = await Promise.all([
			exports.default.fetch(`https://example.com/api/${path}`),
			exports.default.fetch('https://example.com/api/'),
		]);
		expect(await resp.text()).toBe(await fallback.text());
	});

	it('should sanitize for XSS', async () => {
		const req = new Request('https://example.com/api/?width=350&height=100&text=Hello%20World&bgColor=%22%3E%3Cscript%3Ealert(%22XSS%22);%3C/script%3E');
		const resp = await worker.fetch(req, env);
		expect(resp.status).toBe(200);

		const text = await resp.text();
		expect(text).toMatchSnapshot();
	});

	it('should sanitize for CSS prop injection', async () => {
		const req = new Request('https://example.com/api/?width=450&height=450&text=James&fontFamily=test;background:url(https://avatars.githubusercontent.com/u/856748?v=4)&textWrap=true');
		const resp = await worker.fetch(req, env);
		expect(resp.status).toBe(200);

		const text = await resp.text();
		expect(text).toMatchSnapshot();
	});

	test.each([
		// basic tests
		[
			{
				width: 350,
				height: 100,
			},
		],
		[
			{
				width: 200,
				height: 100,
				bgColor: '#000',
				textColor: 'rgba(255,255,255,0.5)',
			},
		],
		[
			{
				width: 140,
				height: 100,
				bgColor: '#313131',
				textColor: '#dfdfde',
			},
		],
		[
			{
				width: 350,
				height: 100,
				text: 'placeholders.dev',
			},
		],
		[
			{
				width: 1055,
				height: 100,
				text: 'Hello World',
				bgColor: '#434343',
				textColor: '#dfdfde',
			},
		],
		// text wrapping
		[
			{
				width: 250,
				height: 200,
				text: 'This text is too long',
				bgColor: '#f7f6f6',
				textWrap: false,
			},
		],
		[
			{
				width: 250,
				height: 200,
				text: 'This text is too long',
				bgColor: '#f7f6f6',
				textWrap: true,
			},
		],
		// apostrophes in text
		[
			{
				width: 350,
				height: 100,
				text: 'Hello \'World\'',
				bgColor: '#f7f6f6',
			},
		],
		[
			{
				width: 350,
				height: 100,
				text: 'Hello \'World\'',
				bgColor: '#f7f6f6',
				textWrap: true,
			},
		],
	])('should return accurate svg image with query params %j', async (query) => {
		const searchParams = new URLSearchParams();
		for (const key of getKeys(query)) {
			searchParams.set(key, String(query[key]));
		}
		const req = new Request(`https://example.com/api/?${searchParams.toString()}`, { method: 'GET' });
		const resp = await worker.fetch(req, env);
		expect(resp.status).toBe(200);

		const text = await resp.text();
		expect(text).toMatchSnapshot();
	});

	it('should return accurate svg image with simple path', async () => {
		const req = new Request('https://example.com/api/350');
		const resp = await worker.fetch(req, env);
		expect(resp.status).toBe(200);

		const text = await resp.text();
		expect(text).toMatchSnapshot();
	});

	it('should return accurate svg image with full url path', async () => {
		const req = new Request('https://example.com/api/350x100');
		const resp = await worker.fetch(req, env);
		expect(resp.status).toBe(200);

		const text = await resp.text();
		expect(text).toMatchSnapshot();
	});

	test.each([
		['350x150/', '350x150'],
		['350x150.png', '350x150'],
		['350/', '350'],
		['350.png', '350'],
		['350.5x150', '?width=350.5&height=150'],
	])('should read the size from %s', async (path, equivalent) => {
		const [resp, expected] = await Promise.all([
			exports.default.fetch(`https://example.com/api/${path}`),
			exports.default.fetch(`https://example.com/api/${equivalent}`),
		]);
		expect(await resp.text()).toBe(await expected.text());
	});

	it('should return accurate svg image with url path and query params', async () => {
		const req = new Request('https://example.com/api/350x100?bgColor=%23f7f6f6&text=Hello%20World');
		const resp = await worker.fetch(req, env);
		expect(resp.status).toBe(200);

		const text = await resp.text();
		expect(text).toMatchSnapshot();
	});

	it('should return accurate svg image with url path and query params overriding', async () => {
		const req = new Request('https://example.com/api/350x100?width=360&height=200');
		const resp = await worker.fetch(req, env);
		expect(resp.status).toBe(200);

		const text = await resp.text();
		expect(text).toMatchSnapshot();
	});
});
