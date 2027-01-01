import { writeDataPoint } from './analytics';
import { processOption, sanitizeDimension, sanitizers } from './sanitizers';
import { type Options, simpleSvgPlaceholder } from './simple-svg-placeholder';
import { type Env } from './types';
import { addHeaders } from './utils';
import {
	errorCacheHeader,
	imageCacheHeader,
	isStaticFile,
	rewritePoPs,
} from './utils';

async function handleEvent(request: Request, env: Env) {
	const url = new URL(request.url);
	// when publishing to prod, we serve images from an `images` subdomain
	// when in dev, we serve from `/api`
	if (url.host === 'images.placeholders.dev' || url.pathname.startsWith('/api')) {
		// do our API work
		const imageOptions: Options = {
			dataUri: false, // always return an unencoded SVG source
			width: 300,
			height: 150,
			fontFamily: 'sans-serif',
			fontWeight: 'bold',
			bgColor: '#ddd',
			textColor: 'rgba(0,0,0,0.5)',
		};


		const baseURL = url.pathname.replace('/api', '');
		if (baseURL !== '/') {
			// URL might be /350, in which case validate and set height and width
			// or if it's /350x150, then set both height and width
			// a trailing slash or file extension isn't part of the size, and would otherwise make the height unreadable
			const size = baseURL.replace('/', '').replace(/(\.[a-z]+)?\/?$/i, '');
			const sizeParts = size.split('x');
			const width = sanitizeDimension(sizeParts[0]);
			const height = sizeParts[1] ? sanitizeDimension(sizeParts[1]) : null;
			if (height && width) {
				imageOptions.width = width;
				imageOptions.height = height;
			} else if (width) {
				imageOptions.width = width;
				imageOptions.height = width;
			}
		}
		// options that can be overwritten via query
		processOption(imageOptions, 'width', url.searchParams.get('width'), sanitizers.width);
		processOption(imageOptions, 'height', url.searchParams.get('height'), sanitizers.height);
		processOption(imageOptions, 'text', url.searchParams.get('text'), sanitizers.text);
		processOption(imageOptions, 'dy', url.searchParams.get('dy'), sanitizers.dy);
		processOption(imageOptions, 'fontFamily', url.searchParams.get('fontFamily'), sanitizers.fontFamily);
		processOption(imageOptions, 'fontWeight', url.searchParams.get('fontWeight'), sanitizers.fontWeight);
		processOption(imageOptions, 'fontSize', url.searchParams.get('fontSize'), sanitizers.fontSize);
		processOption(imageOptions, 'bgColor', url.searchParams.get('bgColor'), sanitizers.bgColor);
		processOption(imageOptions, 'textColor', url.searchParams.get('textColor'), sanitizers.textColor);
		processOption(imageOptions, 'darkBgColor', url.searchParams.get('darkBgColor'), sanitizers.darkBgColor);
		processOption(imageOptions, 'darkTextColor', url.searchParams.get('darkTextColor'), sanitizers.darkTextColor);
		processOption(imageOptions, 'textWrap', url.searchParams.get('textWrap'), sanitizers.textWrap);
		writeDataPoint(env.PLACEHOLDERS_ANALYTICS, request);
		// building the SVG takes microseconds, so an edge cache lookup here only adds latency
		return new Response(simpleSvgPlaceholder(imageOptions), {
			headers: {
				'content-type': 'image/svg+xml; charset=utf-8',
				'access-control-allow-origin': '*',
				'Cache-Control': imageCacheHeader,
			},
		});
	}

	// else get the assets from Workers Assets
	// And then finally run any necessary code on the asset, like setting headers, HTMLRewriter, etc.
	let browserTTL = 60 * 60; // 1 hour
	if (isStaticFile(url.pathname)) {
		browserTTL = 60 * 60 * 24 * 30; // 30 days
	}

	let asset;
	try {
		asset = await env.ASSETS.fetch(request);
	} catch (err) {
		const probableError = err as Error;
		return new Response(probableError?.message || probableError.toString(), { status: 500 });
	}

	// recreate response so that headers are mutable
	asset = new Response(asset.body, {
		status: asset.status,
		statusText: asset.statusText,
		headers: asset.headers,
	});
	// a missing file may be deployed later, so don't let its 404 stick around like a real asset
	if (asset.status >= 400) {
		asset.headers.set('Cache-Control', errorCacheHeader);
	} else {
		asset.headers.set('Cache-Control', `public, max-age=${browserTTL}`);
	}

	// only process HTML with security headers and HTMLRewriter
	const isHtml = asset.headers.get('content-type')?.includes('text/html');
	if (isHtml) {
		// set security headers on html pages
		for (const name of Object.keys(addHeaders)) {
			const keyedName = name as keyof typeof addHeaders;
			asset.headers.set(name, addHeaders[keyedName]);
		}
		return rewritePoPs(asset);
	}

	return asset;
}

export default {
	async fetch(request: Request, env: Env) {
		try {
			const response = await handleEvent(request, env);
			return response;
		} catch (err) {
			console.error(err);
			return new Response('Internal Error', { status: 500 });
		}
	},
};
