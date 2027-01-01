// Usage: node bench/run.mjs [project root...]
// Pass a second checkout to compare it against this one. Rounds are interleaved so drift hits both equally.
import { execSync } from 'node:child_process';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

import { unstable_startWorker as startWorker } from 'wrangler';

const roots = process.argv.length > 2 ? process.argv.slice(2) : ['.'];
const cases = { path: 2000, typical: 1000, rgba: 1000, markup: 1000, wrapped: 500, landing: 30 };
const rounds = 15;

function quantile(values, fraction) {
	const sorted = values.toSorted((left, right) => left - right);
	return sorted[Math.floor((sorted.length - 1) * fraction)];
}

for (const root of roots) {
	execSync('npm run build --if-present', { cwd: root, stdio: 'ignore' });
}

const workers = await Promise.all(roots.map(root => startWorker({
	config: path.resolve(root, 'wrangler.toml'),
	entrypoint: path.resolve(root, 'bench/worker.ts'),
	// Wrangler would run the build in this checkout for every root, so it's done above instead
	build: { custom: { command: '' } },
	dev: { server: { port: 0 }, inspector: false, logLevel: 'error', watch: false },
})));

async function time(worker, name, iterations) {
	const start = performance.now();
	const response = await worker.fetch(`http://localhost/?case=${name}&n=${iterations}`);
	await response.text();
	if (!response.ok) {
		throw new Error(`${name} returned ${response.status}`);
	}
	return (performance.now() - start) * 1000 / iterations;
}

const results = [];
for (const [name, iterations] of Object.entries(cases)) {
	const samples = roots.map(() => []);
	for (let round = -3; round < rounds; round++) {
		for (const [index, worker] of workers.entries()) {
			const sample = await time(worker, name, iterations);
			// negative rounds warm up the JIT
			if (round >= 0) {
				samples[index].push(sample);
			}
		}
	}
	for (const [index, values] of samples.entries()) {
		results.push({
			'case': name,
			'root': roots[index],
			'median µs': Number(quantile(values, 0.5).toFixed(1)),
			'p10 µs': Number(quantile(values, 0.1).toFixed(1)),
			'p90 µs': Number(quantile(values, 0.9).toFixed(1)),
		});
	}
}
console.table(results);
await Promise.all(workers.map(worker => worker.dispose()));
