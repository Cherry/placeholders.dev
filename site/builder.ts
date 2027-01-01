// The homepage builder: pick a placeholder, then type on it, drag its corner, or fill in the sentence below

import { type PlaceholderOptions, buildUrl, describeUrl } from '../shared/placeholder-url';

// Local and staging deploys serve images from `/api` rather than the images subdomain.
export const imageBase = location.hostname === 'placeholders.dev' ? 'https://images.placeholders.dev' : `${location.origin}/api`;

const MAX_SIZE = 10000;
// Any smaller and the corner handle covers the whole placeholder.
const MIN_DRAG_SIZE = 16;
const ARROW_MOVES: Partial<Record<string, [number, number]>> = {
	ArrowRight: [1, 0],
	ArrowLeft: [-1, 0],
	ArrowUp: [0, 1],
	ArrowDown: [0, -1],
};

function find<T extends HTMLElement>(selector: string, root: ParentNode = document) {
	return root.querySelector(selector) as T;
}

const items = [...document.querySelectorAll<HTMLElement>('.sizes li')];
const handle = find('#resizeHandle');
const textField = find<HTMLInputElement>('#text');
const sayingField = find<HTMLInputElement>('#saying');
const sizeField = find<HTMLSelectElement>('#size');
const widthField = find<HTMLInputElement>('#width');
const heightField = find<HTMLInputElement>('#height');
const bgField = find<HTMLInputElement>('#bgColor');
const textColorField = find<HTMLInputElement>('#textColor');
const urlOutput = find('#url');
const note = find('#note');
const colorContext = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;

// Each placeholder keeps its own options, so picking another one doesn't lose your changes.
const optionsByItem = new Map<HTMLElement, PlaceholderOptions>(items.map((item) => {
	const { style } = find('.placeholder', item);
	return [item, {
		width: Number(style.getPropertyValue('--width')),
		height: Number(style.getPropertyValue('--height')),
	}];
}));
let picked = items[0];
let noteTimer: number | undefined;

// Color inputs only accept `#rrggbb`, so this flattens see-through colors onto the ones behind them.
function toHex(...layers: string[]) {
	for (const fill of ['#fff', ...layers]) {
		colorContext.fillStyle = fill;
		colorContext.fillRect(0, 0, 1, 1);
	}
	const [red, green, blue] = colorContext.getImageData(0, 0, 1, 1).data;
	return `#${[red, green, blue].map(channel => channel.toString(16).padStart(2, '0')).join('')}`;
}

function pickedOptions() {
	return optionsByItem.get(picked) ?? {};
}

function render() {
	const options = pickedOptions();
	const placeholder = find('.placeholder', picked);
	const { url, width, height } = describeUrl(buildUrl(options, imageBase), options);
	const dimensions = `${width}×${height}`;
	// These defaults match the ones the image API applies.
	const fontSize = options.fontSize ?? Math.floor(Math.min(width, height) * 0.2);
	const defaultDy = fontSize * 0.35;
	const bgColor = options.bgColor ?? '#ddd';
	const textColor = options.textColor ?? 'rgba(0,0,0,0.5)';

	const variables = {
		'--width': width,
		'--height': height,
		'--bg': options.bgColor,
		'--text': options.textColor,
		'--dark-bg': options.darkBgColor,
		'--dark-text': options.darkTextColor,
		'--font-family': options.fontFamily,
		'--font-weight': options.fontWeight,
		'--font-size': fontSize,
		'--shift': (options.dy ?? defaultDy) - defaultDy,
	};
	for (const [name, value] of Object.entries(variables)) {
		// An empty value removes the variable, which brings back the default in the stylesheet.
		placeholder.style.setProperty(name, String(value ?? ''));
	}
	placeholder.classList.toggle('wrap', options.textWrap === true);
	// The image API drops double quotes, so showing them here would promise something the image won't have.
	find('.label span', placeholder).textContent = (options.text ?? dimensions).replaceAll('"', '');

	const size = `${width}x${height}`;
	const isPreset = [...sizeField.options].some(option => option.value === size);
	sizeField.value = isPreset ? size : '';
	const [nameCaption, dimensionsCaption] = picked.querySelectorAll('.caption span');
	nameCaption.textContent = sizeField.selectedOptions[0].dataset.name ?? null;
	dimensionsCaption.textContent = dimensions;

	for (const [field, value] of [[widthField, width], [heightField, height]] as const) {
		// Leaves a half-typed number alone, so clearing the field to type a new size doesn't snap back.
		if (document.activeElement !== field) {
			field.value = String(value);
		}
	}
	for (const field of [textField, sayingField]) {
		// Assigning the same text again would still move the cursor to the end.
		if (field.value !== (options.text ?? '')) {
			field.value = options.text ?? '';
		}
	}
	sayingField.placeholder = dimensions;
	bgField.value = toHex(bgColor);
	textColorField.value = toHex(bgColor, textColor);
	urlOutput.textContent = url;
}

function update(changes: PlaceholderOptions) {
	optionsByItem.set(picked, { ...pickedOptions(), ...changes });
	render();
}

function pick(item: HTMLElement) {
	picked = item;
	for (const other of items) {
		const isPicked = other === picked;
		other.classList.toggle('picked', isPicked);
		// The text field covers the picked one, so its button would only be a dead stop when tabbing.
		find('.label', other).inert = isPicked;
	}
	find('.placeholder', picked).append(textField, handle);
	render();
}

function showNote(message: string) {
	clearTimeout(noteTimer);
	note.textContent = message;
	noteTimer = setTimeout(() => {
		note.textContent = '';
	}, 4000);
}

function resizeTo(width: number, height: number) {
	const clamp = (value: number) => Math.min(MAX_SIZE, Math.max(MIN_DRAG_SIZE, Math.round(value)));
	update({ width: clamp(width), height: clamp(height) });
}

// Puts what the agent built in front of the person watching the page, so they can judge the
// result rather than take the agent's word for it.
export function showAgentPlaceholder(agentOptions: PlaceholderOptions) {
	optionsByItem.set(picked, { ...agentOptions });
	render();
	picked.scrollIntoView({ block: 'center', inline: 'nearest' });
	showNote('Made by your AI agent');
}

for (const item of items) {
	find('.label', item).addEventListener('click', (event) => {
		pick(item);
		item.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		// On a touchscreen this would open the keyboard over the page, even if you only want the URL.
		if (event.pointerType !== 'touch') {
			textField.focus({ preventScroll: true });
		}
	});
}

for (const field of [textField, sayingField]) {
	field.addEventListener('input', () => update({ text: field.value || undefined }));
}
bgField.addEventListener('input', () => update({ bgColor: bgField.value }));
textColorField.addEventListener('input', () => update({ textColor: textColorField.value }));

sizeField.addEventListener('change', () => {
	if (sizeField.value) {
		const [width, height] = sizeField.value.split('x').map(Number);
		update({ width, height });
	}
});

for (const [field, key] of [[widthField, 'width'], [heightField, 'height']] as const) {
	field.addEventListener('input', () => {
		const value = Number(field.value);
		if (Number.isSafeInteger(value) && value >= 1 && value <= MAX_SIZE) {
			update({ [key]: value });
		}
	});
	field.addEventListener('blur', render);
}

handle.addEventListener('pointerdown', (event) => {
	const { width, height } = describeUrl('', pickedOptions());
	const placeholder = handle.parentElement as HTMLElement;
	const list = picked.parentElement as HTMLElement;
	const stage = list.parentElement as HTMLElement;
	const box = placeholder.getBoundingClientRect();
	const scale = box.width / width;
	const ceiling = list.getBoundingClientRect().top + Number.parseFloat(getComputedStyle(list).paddingTop);
	// Past these edges the placeholder has no room to follow the pointer, and would rescale away from it instead.
	const maxWidth = (stage.clientWidth - 24) / scale;
	const maxHeight = (box.bottom - ceiling) / scale;

	// Holds the scale and the row still, so the corner stays under the pointer for the whole drag.
	placeholder.style.setProperty('--scale', `${scale}px`);
	picked.style.minHeight = `${picked.offsetHeight}px`;
	if (list.scrollLeft > 0) {
		// Without spare room at the end, shrinking a placeholder would scroll the row back under the pointer.
		list.style.paddingRight = '100cqw';
	}

	const drag = new AbortController();
	handle.setPointerCapture(event.pointerId);
	handle.addEventListener('pointermove', (move) => {
		resizeTo(
			Math.min(maxWidth, width + ((move.clientX - event.clientX) / scale)),
			Math.min(maxHeight, height - ((move.clientY - event.clientY) / scale)),
		);
	}, { signal: drag.signal });
	// Fires however the drag ends, including when the browser cancels it.
	handle.addEventListener('lostpointercapture', () => {
		drag.abort();
		placeholder.style.removeProperty('--scale');
		picked.style.minHeight = '';
		list.style.paddingRight = '';
	}, { signal: drag.signal });
});

handle.addEventListener('keydown', (event) => {
	const move = ARROW_MOVES[event.key];
	if (!move) {
		return;
	}
	event.preventDefault();
	const step = event.shiftKey ? 50 : 10;
	const { width, height } = describeUrl('', pickedOptions());
	resizeTo(width + (move[0] * step), height + (move[1] * step));
});

for (const button of document.querySelectorAll<HTMLElement>('[data-copy]')) {
	button.addEventListener('click', async () => {
		const options = pickedOptions();
		const result = describeUrl(buildUrl(options, imageBase), options);
		try {
			await navigator.clipboard.writeText(result[button.dataset.copy as 'url' | 'html' | 'markdown']);
			showNote('Copied');
		} catch {
			showNote('Your browser blocked the copy');
		}
	});
}

pick(picked);
