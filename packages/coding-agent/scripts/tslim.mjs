// Build the coding-agent CLI with the sibling tslim checkout.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const source = new URL("src/cli.ts", root);
const output = new URL("dist/tslim/", root);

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

if (process.argv[2] === "build") {
	compile(fileURLToPath(new URL("tsconfig.tslim.json", root)), [fileURLToPath(source)], fileURLToPath(output));
}
