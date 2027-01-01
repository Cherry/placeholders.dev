// Placeholder URL building, shared by the on-page builder and the WebMCP tools

// Local and staging deploys serve images from `/api` rather than the images subdomain.
function imageBase() {
	if (location.hostname === 'placeholders.dev') {
		return 'https://images.placeholders.dev';
	}
	return `${location.origin}/api`;
}

export const OPTION_ORDER = [
	'width',
	'height',
	'text',
	'fontFamily',
	'fontWeight',
	'fontSize',
	'dy',
	'bgColor',
	'textColor',
	'darkBgColor',
	'darkTextColor',
	'textWrap',
];

export function buildUrl(options) {
	const base = imageBase();
	const set = OPTION_ORDER.filter(key => options[key] !== undefined);
	// The `/{width}x{height}` shorthand only matches the query form when both are given,
	// since a single-segment path sets height to width.
	if (set.length === 2 && options.width !== undefined && options.height !== undefined) {
		return `${base}/${options.width}x${options.height}`;
	}
	const params = new URLSearchParams();
	for (const key of set) {
		params.set(key, String(options[key]));
	}
	return params.size > 0 ? `${base}/?${params}` : base;
}

function escapeHtml(value) {
	return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
}

export function describeUrl(url, options) {
	const width = options.width ?? 300;
	const height = options.height ?? 150;
	const alt = options.text ?? `${width}x${height} placeholder image`;
	return {
		url,
		width,
		height,
		options,
		html: `<img src="${escapeHtml(url)}" width="${width}" height="${height}" alt="${escapeHtml(alt)}">`,
		markdown: `![${alt}](${url})`,
	};
}
