// Placeholder URL building, shared by the on-page builder and the agent tools

export type PlaceholderOptions = {
	width?: number;
	height?: number;
	text?: string;
	fontFamily?: string;
	fontWeight?: number;
	fontSize?: number;
	dy?: number;
	bgColor?: string;
	textColor?: string;
	darkBgColor?: string;
	darkTextColor?: string;
	textWrap?: boolean;
};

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
] as const satisfies Array<keyof PlaceholderOptions>;

export function buildUrl(options: PlaceholderOptions, baseUrl: string) {
	const set = OPTION_ORDER.filter(key => options[key] !== undefined);
	// The `/{width}x{height}` shorthand only matches the query form when both are given,
	// since a single-segment path sets height to width.
	if (set.length === 2 && options.width !== undefined && options.height !== undefined) {
		return `${baseUrl}/${options.width}x${options.height}`;
	}
	const params = new URLSearchParams();
	for (const key of set) {
		params.set(key, String(options[key]));
	}
	const query = params.toString();
	return query ? `${baseUrl}/?${query}` : baseUrl;
}

function escapeHtml(value: string) {
	return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
}

export function describeUrl(url: string, options: PlaceholderOptions) {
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
