// Placeholder tools for AI agents, kept apart from the page so they can run anywhere

import {
	OPTION_ORDER,
	type PlaceholderOptions,
	buildUrl,
	describeUrl,
} from './placeholder-url';

type Input = Record<string, unknown>;
type ColorCheck = (value: string) => boolean;

export type AgentTool<Result extends object = object> = {
	name: string;
	title: string;
	description: string;
	inputSchema: {
		type: 'object';
		properties: Record<string, {
			type: 'string' | 'integer' | 'number' | 'boolean';
			description: string;
			minimum?: number;
			maximum?: number;
			minLength?: number;
		}>;
		required?: string[];
	};
	annotations: {
		readOnlyHint?: boolean;
		destructiveHint?: boolean;
	};
	execute: (input: Input) => Promise<Result>;
};

function fail(message: string): never {
	throw new Error(message);
}

function readString(input: Input, key: string) {
	const value = input[key];
	if ((value ?? '') === '') {
		return;
	}
	if (typeof value !== 'string') {
		fail(`\`${key}\` must be a string.`);
	}
	return value;
}

function readNumber(input: Input, key: string, min: number, max: number) {
	const value = input[key];
	if (value === undefined || value === null) {
		return;
	}
	if (typeof value !== 'number' || !Number.isFinite(value)) {
		fail(`\`${key}\` must be a number.`);
	}
	if (value < min || value > max) {
		fail(`\`${key}\` must be between ${min} and ${max}, got ${value}.`);
	}
	return value;
}

function readInteger(input: Input, key: string, min: number, max: number) {
	const value = readNumber(input, key, min, max);
	return value === undefined ? undefined : Math.round(value);
}

function readBoolean(input: Input, key: string) {
	const value = input[key];
	if (value === undefined || value === null) {
		return;
	}
	if (typeof value !== 'boolean') {
		fail(`\`${key}\` must be true or false.`);
	}
	return value;
}

// The API drops any color it cannot parse, so rejecting here tells the agent instead of
// silently handing back a URL that renders with the default grey.
function readColor(input: Input, key: string, isColor: ColorCheck) {
	const value = readString(input, key);
	if (value === undefined) {
		return;
	}
	if (!isColor(value)) {
		fail(`\`${value}\` is not a valid CSS color for \`${key}\`. Use a hex, rgb(a), hsl(a) or named color.`);
	}
	return value;
}

// The API strips these from `fontFamily` before it reaches the SVG, so a font stack
// containing them would not render as asked.
function readFontFamily(input: Input) {
	const value = readString(input, 'fontFamily');
	if (value !== undefined && /["<>:;]/.test(value)) {
		fail('`fontFamily` cannot contain quotes, angle brackets, colons or semicolons. Pass an unquoted stack like `Inter, sans-serif`.');
	}
	return value;
}

function readOptions(input: Input, isColor: ColorCheck): PlaceholderOptions {
	return {
		width: readInteger(input, 'width', 1, 10000),
		height: readInteger(input, 'height', 1, 10000),
		text: readString(input, 'text'),
		fontFamily: readFontFamily(input),
		fontWeight: readInteger(input, 'fontWeight', 100, 900),
		fontSize: readInteger(input, 'fontSize', 1, 2000),
		dy: readNumber(input, 'dy', -2000, 2000),
		bgColor: readColor(input, 'bgColor', isColor),
		textColor: readColor(input, 'textColor', isColor),
		darkBgColor: readColor(input, 'darkBgColor', isColor),
		darkTextColor: readColor(input, 'darkTextColor', isColor),
		textWrap: readBoolean(input, 'textWrap'),
	};
}

function parseUrl(raw: string) {
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		fail(`\`${raw}\` is not a valid absolute URL.`);
	}
	const path = url.pathname.replace(/^\/api/, '').replaceAll(/^\/|(\.[a-z]+)?\/?$/gi, '');
	const options: Partial<Record<keyof PlaceholderOptions, string | number>> = {};
	const ignored: string[] = [];
	if (path) {
		const [width, height] = path.split('x', 2);
		if (!Number.isFinite(Number(width)) || width === '') {
			fail(`\`${path}\` is not a size path. Expected a path like \`/350\` or \`/350x150\`.`);
		}
		options.width = Number(width);
		// A single-segment path sets both dimensions, which is the part people misread.
		options.height = Number(height === undefined ? width : height);
	}
	for (const [key, value] of url.searchParams) {
		const option = OPTION_ORDER.find(name => name === key);
		if (option) {
			options[option] = value;
		} else {
			ignored.push(key);
		}
	}
	return { options, ignored };
}

export const explainTool: AgentTool = {
	name: 'explain_placeholder_image_url',
	title: 'Explain a Placeholder Image URL',
	description: 'Break an existing placeholders.dev URL into the options it actually uses, filling in the defaults the image API would apply and listing any query parameters it ignores. Useful before editing placeholder URLs already in a codebase.',
	inputSchema: {
		type: 'object',
		properties: {
			url: {
				type: 'string',
				description: 'An absolute placeholders.dev image URL, e.g. `https://images.placeholders.dev/?width=350&text=Hello`.',
				minLength: 1,
			},
		},
		required: ['url'],
	},
	annotations: {
		readOnlyHint: true,
	},
	execute: (input) => {
		const raw = readString(input, 'url') ?? fail('`url` is required.');
		const { options, ignored } = parseUrl(raw);
		const width = Number(options.width ?? 300);
		const height = Number(options.height ?? 150);
		const fontSize = options.fontSize === undefined ? Math.floor(Math.min(width, height) * 0.2) : Number(options.fontSize);
		return Promise.resolve({
			url: raw,
			options,
			resolved: {
				width,
				height,
				text: options.text ?? `${width}×${height}`,
				fontFamily: options.fontFamily ?? 'sans-serif',
				fontWeight: options.fontWeight ?? 'bold',
				fontSize,
				dy: Number(options.dy ?? fontSize * 0.35),
				bgColor: options.bgColor ?? '#ddd',
				textColor: options.textColor ?? 'rgba(0,0,0,0.5)',
				textWrap: options.textWrap === 'true' || options.textWrap === '1',
			},
			...(ignored.length > 0 && { ignoredParameters: ignored }),
		});
	},
};

// The caller supplies these because color checks differ between runtimes, and image URLs between deploys
export function createGenerateTool({ isColor, baseUrl }: {
	isColor: ColorCheck;
	baseUrl: string;
}): AgentTool<ReturnType<typeof describeUrl>> {
	return {
		name: 'generate_placeholder_image_url',
		title: 'Generate a Placeholder Image URL',
		description: 'Build a placeholders.dev image URL from a description of the placeholder wanted, such as "1200x630 dark social share image saying Hello World". Returns the URL plus ready-to-paste HTML and Markdown. Every value is validated the way the image API validates it, so an unusable color or font stack is reported rather than silently ignored.',
		inputSchema: {
			type: 'object',
			properties: {
				width: {
					type: 'integer',
					description: 'Image width in pixels. Defaults to 300.',
					minimum: 1,
					maximum: 10000,
				},
				height: {
					type: 'integer',
					description: 'Image height in pixels. Defaults to 150.',
					minimum: 1,
					maximum: 10000,
				},
				text: {
					type: 'string',
					description: 'Text to draw on the image. Defaults to the image dimensions.',
				},
				fontFamily: {
					type: 'string',
					description: 'Unquoted CSS font stack, e.g. `Inter, sans-serif`. Defaults to `sans-serif`.',
				},
				fontWeight: {
					type: 'integer',
					description: 'Numeric font weight between 100 and 900, e.g. 400 for normal or 700 for bold. Defaults to bold.',
					minimum: 100,
					maximum: 900,
				},
				fontSize: {
					type: 'integer',
					description: 'Font size in pixels. Defaults to 20% of the shortest image dimension.',
					minimum: 1,
					maximum: 2000,
				},
				dy: {
					type: 'number',
					description: 'Vertical nudge applied to the text baseline in pixels. Defaults to 35% of the font size.',
				},
				bgColor: {
					type: 'string',
					description: 'CSS background color, e.g. `#313131` or `rgba(0,0,0,0.5)`. Defaults to `#ddd`.',
				},
				textColor: {
					type: 'string',
					description: 'CSS text color. Use an rgba or hsla value for transparency. Defaults to `rgba(0,0,0,0.5)`.',
				},
				darkBgColor: {
					type: 'string',
					description: 'CSS background color used when the viewer prefers a dark color scheme.',
				},
				darkTextColor: {
					type: 'string',
					description: 'CSS text color used when the viewer prefers a dark color scheme.',
				},
				textWrap: {
					type: 'boolean',
					description: 'Wrap long text onto multiple lines. Font size is not reduced, so very long strings can still overflow. Defaults to false.',
				},
			},
		},
		annotations: {
			readOnlyHint: true,
		},
		execute: (input) => {
			const options = readOptions(input, isColor);
			return Promise.resolve(describeUrl(buildUrl(options, baseUrl), options));
		},
	};
}
