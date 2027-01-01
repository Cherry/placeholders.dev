// WebMCP integration, exposing placeholder URL tools to visiting AI agents

import { type AgentTool, createGenerateTool, explainTool } from '../shared/placeholder-tools';
import { imageBase, showAgentPlaceholder } from './builder';

type ModelContext = { registerTool?: (tool: AgentTool) => Promise<void>; };
declare global {
	interface Document { modelContext?: ModelContext; }
	interface Navigator { modelContext?: ModelContext; }
}

const baseTool = createGenerateTool({
	isColor: value => CSS.supports('color', value),
	baseUrl: imageBase,
});
const generateTool: AgentTool = {
	...baseTool,
	description: `${baseTool.description} Also shows the result on the page.`,
	annotations: {
		// Only ever replaces the placeholder in the on-page builder, and touches nothing else.
		destructiveHint: false,
	},
	execute: async (input) => {
		const result = await baseTool.execute(input);
		showAgentPlaceholder(result.options);
		return result;
	},
};

async function init() {
	if (!window.isSecureContext) {
		return;
	}
	const modelContext = document.modelContext || navigator.modelContext;
	if (!modelContext || typeof modelContext.registerTool !== 'function') {
		return;
	}
	// `registerTool` rejects on validation or duplicate-name errors, so await it to keep
	// failures out of the unhandled-rejection path.
	try {
		await Promise.all([
			modelContext.registerTool(generateTool),
			modelContext.registerTool(explainTool),
		]);
	} catch (err) {
		console.error('WebMCP tool registration failed', err);
	}
}

init();
