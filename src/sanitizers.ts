import { Parser } from 'htmlparser2';
import validateColor from 'validate-color';

import type { Options } from './simple-svg-placeholder';
import type { availableImageOptions } from './utils';

export function sanitizeNumber(input: string | number): number | null {
	const str = String(input);
	const isValid = str.trim() !== '' && Number.isFinite(Number(str));
	if (isValid) {
		return Number(str);
	}
	return null;
}

// elements whose contents are code or form state rather than text someone meant to display
const nonTextTags = new Set(['script', 'style', 'textarea', 'option', 'xmp']);

function stripHtml(input: string): string {
	// most text has no markup or entities, and setting up a parser is the slowest part of sanitizing
	if (!/[&<]/.test(input)) {
		return input;
	}
	let text = '';
	let hiddenDepth = 0;
	const parser = new Parser({
		onopentag(name) {
			if (hiddenDepth > 0 || nonTextTags.has(name)) {
				hiddenDepth++;
			}
		},
		ontext(data) {
			if (hiddenDepth === 0) {
				text += data;
			}
		},
		onclosetag() {
			if (hiddenDepth > 0) {
				hiddenDepth--;
			}
		},
	});
	parser.end(input);
	return text;
}

// Returns plain text, not markup, so callers must escape it for wherever it ends up
export function sanitizeString(input: string | number): string {
	return stripHtml(String(input)).replaceAll('"', '');
}

export function sanitizeColor(input: string): string | null {
	const value = sanitizeString(input); // first remove any HTML
	const isValidColor = validateColor(value);
	if (isValidColor) {
		return value;
	}
	return null;
}

export function sanitizeStringForCss(input: string): string {
	return sanitizeString(input).replaceAll(/[:;<>]+/g, '');
}

// Negative sizes are invalid in SVG and render as a blank image
export function sanitizeDimension(input: string | number): number | null {
	const value = sanitizeNumber(input);
	if (value !== null && value < 0) {
		return null;
	}
	return value;
}

export function sanitizeFontWeight(input: string): string | number | null {
	const keyword = input.trim().toLowerCase();
	if (keyword === 'normal' || keyword === 'bold') {
		return keyword;
	}
	return sanitizeNumber(input);
}

export function sanitizeBoolean(input: string | number | boolean): boolean {
	const str = String(input);
	if (str.toLowerCase() === 'true') {
		return true;
	}
	if (str === '1') {
		return true;
	}
	return false;
}

// map each available option to its sanitizer, ensuring return types match Options
type SanitizersType = {
	[K in typeof availableImageOptions[number]]: (input: string) => NonNullable<Options[K]> | null;
};

export const sanitizers: SanitizersType = {
	width: sanitizeDimension,
	height: sanitizeDimension,
	text: sanitizeString,
	dy: sanitizeNumber,
	fontFamily: sanitizeStringForCss,
	fontWeight: sanitizeFontWeight,
	fontSize: sanitizeNumber,
	bgColor: sanitizeColor,
	textColor: sanitizeColor,
	darkBgColor: sanitizeColor,
	darkTextColor: sanitizeColor,
	textWrap: sanitizeBoolean,
};

// processes a single option with full type checking
export function processOption<K extends keyof Options>(
	options: Options,
	key: K,
	rawValue: string | null,
	sanitizer: (value: string) => NonNullable<Options[K]> | null,
): void {
	if (!rawValue) {
		return;
	}
	const value = sanitizer(rawValue);
	if (value !== null) {
		options[key] = value;
	}
}
