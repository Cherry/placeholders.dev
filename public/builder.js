// The homepage builder: type on the placeholder, drag its corner, or fill in the sentence below it

import { buildUrl, describeUrl } from './placeholder-url.js';

const MAX_SIZE = 10000;
// Any smaller and the corner handle covers the whole placeholder.
const MIN_DRAG_SIZE = 16;
const ARROW_MOVES = {
	ArrowRight: [1, 0],
	ArrowLeft: [-1, 0],
	ArrowDown: [0, 1],
	ArrowUp: [0, -1],
};

const placeholder = document.querySelector('#placeholder');
const label = document.querySelector('#placeholderLabel span');
const handle = document.querySelector('#resizeHandle');
const readout = document.querySelector('#readout');
const textField = document.querySelector('#text');
const sizeField = document.querySelector('#size');
const widthField = document.querySelector('#width');
const heightField = document.querySelector('#height');
const bgField = document.querySelector('#bgColor');
const textColorField = document.querySelector('#textColor');
const urlOutput = document.querySelector('#url');
const note = document.querySelector('#note');
const colorContext = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });

let options = {
	width: 1040,
	height: 480,
	bgColor: '#ffb3c7',
	textColor: '#8a1538',
};
let noteTimer;

// Color inputs only accept `#rrggbb`, but an agent can pick any CSS color.
function toHex(color) {
	for (const fill of ['#fff', color]) {
		colorContext.fillStyle = fill;
		colorContext.fillRect(0, 0, 1, 1);
	}
	const [red, green, blue] = colorContext.getImageData(0, 0, 1, 1).data;
	return `#${[red, green, blue].map(channel => channel.toString(16).padStart(2, '0')).join('')}`;
}

function setVariable(name, value) {
	if (value === undefined) {
		placeholder.style.removeProperty(name);
	} else {
		placeholder.style.setProperty(name, value);
	}
}

function currentSize() {
	const { width, height } = describeUrl('', options);
	return { width, height, scale: placeholder.getBoundingClientRect().width / width };
}

function updateReadout() {
	const { width, height, scale } = currentSize();
	const percent = Math.round(scale * 100);
	readout.textContent = `${width}×${height}`;
	if (percent < 100) {
		readout.textContent += ` at ${percent}%`;
	}
}

function render() {
	const { url, width, height } = describeUrl(buildUrl(options), options);
	// These defaults match the ones the image API applies.
	const fontSize = options.fontSize ?? Math.floor(Math.min(width, height) * 0.2);
	const defaultDy = fontSize * 0.35;

	setVariable('--width', width);
	setVariable('--height', height);
	setVariable('--bg', options.bgColor);
	setVariable('--text', options.textColor);
	setVariable('--dark-bg', options.darkBgColor);
	setVariable('--dark-text', options.darkTextColor);
	setVariable('--font-family', options.fontFamily);
	setVariable('--font-weight', options.fontWeight);
	setVariable('--font-size', fontSize);
	setVariable('--shift', (options.dy ?? defaultDy) - defaultDy);
	placeholder.classList.toggle('wrap', options.textWrap === true);
	// The image API drops double quotes, so showing them here would promise something the image won't have.
	label.textContent = (options.text ?? `${width}×${height}`).replaceAll('"', '');
	updateReadout();

	const size = `${width}x${height}`;
	const isPreset = [...sizeField.options].some(option => option.value === size);
	sizeField.value = isPreset ? size : '';
	for (const [field, value] of [[widthField, width], [heightField, height]]) {
		// Leaves a half-typed number alone, so clearing the field to type a new size doesn't snap back.
		if (document.activeElement !== field) {
			field.value = value;
		}
	}
	// Assigning the same text again would still move the cursor to the end.
	if (textField.value !== (options.text ?? '')) {
		textField.value = options.text ?? '';
	}
	bgField.value = toHex(options.bgColor ?? '#ddd');
	textColorField.value = toHex(options.textColor ?? 'rgba(0,0,0,0.5)');
	urlOutput.textContent = url;
}

function update(changes) {
	options = { ...options, ...changes };
	render();
}

function showNote(message) {
	clearTimeout(noteTimer);
	note.textContent = message;
	noteTimer = setTimeout(() => {
		note.textContent = '';
	}, 4000);
}

function resizeTo(width, height) {
	const clamp = value => Math.min(MAX_SIZE, Math.max(MIN_DRAG_SIZE, Math.round(value)));
	update({ width: clamp(width), height: clamp(height) });
}

// Puts what the agent built in front of the person watching the page, so they can judge the
// result rather than take the agent's word for it.
export function showAgentPlaceholder(agentOptions) {
	options = { ...agentOptions };
	render();
	placeholder.scrollIntoView({ block: 'center' });
	showNote('Made by your AI agent');
}

textField.addEventListener('input', () => update({ text: textField.value || undefined }));
bgField.addEventListener('input', () => update({ bgColor: bgField.value }));
textColorField.addEventListener('input', () => update({ textColor: textColorField.value }));

sizeField.addEventListener('change', () => {
	if (sizeField.value) {
		const [width, height] = sizeField.value.split('x').map(Number);
		update({ width, height });
	}
});

for (const [field, key] of [[widthField, 'width'], [heightField, 'height']]) {
	field.addEventListener('input', () => {
		const value = Number(field.value);
		if (Number.isSafeInteger(value) && value >= 1 && value <= MAX_SIZE) {
			update({ [key]: value });
		}
	});
	field.addEventListener('blur', render);
}

handle.addEventListener('pointerdown', (event) => {
	const { width, height, scale } = currentSize();
	const drag = new AbortController();
	handle.setPointerCapture(event.pointerId);
	handle.addEventListener('pointermove', (move) => {
		resizeTo(
			width + ((move.clientX - event.clientX) / scale),
			height + ((move.clientY - event.clientY) / scale),
		);
	}, { signal: drag.signal });
	// Fires however the drag ends, including when the browser cancels it.
	handle.addEventListener('lostpointercapture', () => drag.abort(), { signal: drag.signal });
});

handle.addEventListener('keydown', (event) => {
	const move = ARROW_MOVES[event.key];
	if (!move) {
		return;
	}
	event.preventDefault();
	const step = event.shiftKey ? 50 : 10;
	const { width, height } = currentSize();
	resizeTo(width + (move[0] * step), height + (move[1] * step));
});

for (const button of document.querySelectorAll('[data-copy]')) {
	button.addEventListener('click', async () => {
		const result = describeUrl(buildUrl(options), options);
		try {
			await navigator.clipboard.writeText(result[button.dataset.copy]);
			showNote('Copied');
		} catch {
			showNote('Your browser blocked the copy');
		}
	});
}

new ResizeObserver(updateReadout).observe(placeholder);
render();
