// Build the Wasm CLI with the sibling tslim checkout and exercise it with pi's upstream tests.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = new URL("../", import.meta.url);
const source = new URL("src/cli.ts", root);
const output = new URL("dist/tslim/", root);
const wasm = new URL("cli.mjs", output);
const entry = process.argv[1] && pathToFileURL(process.argv[1]).href;

function run(command, args, options) {
	const result = spawnSync(command, args, { stdio: "inherit", ...options });
	if (result.error) throw result.error;
	if (result.status !== 0) throw new Error(`${command} exited with ${result.signal ?? result.status}`);
}

function compile(project, entries, out) {
	run("cargo", [
		"run", "--release", "--example", "compile-project", "--", "--js-heap", "--node-entry",
		"--tsconfig", project, "--out", out, ...entries.flatMap((file) => ["--entry", file]),
	], { cwd: new URL("../../../tslim/", root) });
}

function testTui() {
	const tui = new URL("../tui/", root);
	const dist = fileURLToPath(new URL("dist/", tui));
	mkdirSync(dist, { recursive: true });
	const temp = mkdtempSync(join(dist, "tslim-test-"));
	try {
		const tests = fileURLToPath(new URL("test/", tui));
		const files = readdirSync(tests).filter((file) => file.endsWith(".test.ts")).map((file) => join(tests, file));
		const project = join(temp, "tsconfig.json");
		writeFileSync(project, JSON.stringify({ extends: fileURLToPath(new URL("../../tsconfig.json", tui)), files, include: [] }));
		compile(project, files, temp);
		const entries = readdirSync(temp).filter((name) => name.endsWith(".mjs") && !name.endsWith(".glue.mjs") && name !== "tslim-runtime.mjs");
		if (entries.length !== files.length) throw new Error("Missing compiled TUI test entry");
		run(process.execPath, ["--test", ...entries.map((file) => join(temp, file))], { cwd: tui });
	} finally {
		rmSync(temp, { recursive: true, force: true });
	}
}

if (entry === source.href) {
	// Upstream tests invoke src/cli.ts from isolated project directories. Redirect only that entry.
	registerHooks({
		resolve(specifier, context, nextResolve) {
			return nextResolve(specifier === source.href ? wasm.href : specifier, context);
		},
	});
} else if (entry === import.meta.url && process.argv[2] === "build") {
	compile(fileURLToPath(new URL("tsconfig.tslim.json", root)), [fileURLToPath(source)], fileURLToPath(output));
} else if (entry === import.meta.url && process.argv[2] === "test") {
	if (!existsSync(wasm)) throw new Error("Build the CLI with npm run build:tslim first");
	const tests = new URL("test/", root);
	const files = readdirSync(tests).filter(
		(file) => file.endsWith(".test.ts") && readFileSync(new URL(file, tests), "utf8").includes("../src/cli.ts"),
	);
	if (!files.length) throw new Error("No upstream CLI subprocess tests found");
	const vitest = fileURLToPath(new URL("../../node_modules/vitest/dist/cli.js", root));
	run(process.execPath, [vitest, "--run", ...files.map((file) => `test/${file}`), ...process.argv.slice(3)], {
		cwd: root,
		env: { ...process.env, NODE_OPTIONS: [process.env.NODE_OPTIONS, `--import=${import.meta.url}`].filter(Boolean).join(" ") },
	});
	testTui();
}
