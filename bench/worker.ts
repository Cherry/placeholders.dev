import worker from '../src/index';

import type { Env } from '../src/types';

const urls: Record<string, string> = {
	path: '/api/350x150',
	typical: '/api/?width=1055&height=100&text=Hello%20World&bgColor=%23434343&textColor=%23dfdfde',
	rgba: '/api/?width=200&height=100&bgColor=%23000&textColor=rgba(255,255,255,0.5)',
	markup: '/api/?width=350&text=Fish%20%26%20%3Cb%3EChips%3C%2Fb%3E',
	wrapped: '/api/?width=250&height=200&text=This%20text%20is%20too%20long&fontFamily=Inter,%20sans-serif&darkBgColor=black&darkTextColor=white&textWrap=true',
	landing: '/',
};

// workerd freezes clocks between I/O, so loop here and let the caller time the whole request
export default {
	async fetch(request: Request, env: Env) {
		const { searchParams } = new URL(request.url);
		const target = `https://example.com${urls[searchParams.get('case') ?? 'path']}`;
		const iterations = Number(searchParams.get('n'));
		let bytes = 0;
		for (let i = 0; i < iterations; i++) {
			const response = await worker.fetch(new Request(target), env);
			const body = await response.text();
			bytes += body.length;
		}
		return new Response(String(bytes));
	},
};
