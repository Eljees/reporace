import assert from "node:assert/strict";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { displayCommand, interpolate, renderCommand, runCommand } from "../src/process.js";

test("interpolates known placeholders and preserves unknown ones", () => {
  assert.equal(interpolate("{{workspace}}/{{missing}}", { workspace: "/tmp/repo" }), "/tmp/repo/{{missing}}");
  assert.deepEqual(renderCommand(["agent", "--prompt", "{{prompt}}"], { prompt: "fix it" }), ["agent", "--prompt", "fix it"]);
});

test("quotes display arguments containing spaces", () => {
  assert.equal(displayCommand(["agent", "fix it"]), "agent \"fix it\"");
});

test("renders Windows backslashes and a .cmd launcher without splitting arguments", () => {
  const workspace = String.raw`R:\Test Projects\sample`;
  const launcher = String.raw`R:\Test Tools\agent.cmd`;
  const context = { workspace, launcher };
  const args = renderCommand(["{{launcher}}", "--dir", "{{workspace}}"], context);

  assert.deepEqual(args, [launcher, "--dir", workspace]);
  assert.equal(displayCommand(args), String.raw`"R:\\Test Tools\\agent.cmd" --dir "R:\\Test Projects\\sample"`);
  const shell = renderCommand('"{{launcher}}" --dir "{{workspace}}"', context);
  assert.equal(shell, `"${launcher}" --dir "${workspace}"`);
  assert.equal(displayCommand(shell), shell);
});

test("runs arrays and quoted shell commands in a workspace with spaces", async (t) => {
  const workspace = await mkdtemp(join(tmpdir(), "reporace test workspace "));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const context = { node: process.execPath, workspace };

  for (const [name, template] of [
    ["array", ["{{node}}", "-p", "process.argv[1]", "{{workspace}}"]],
    ["shell", '"{{node}}" -p "process.argv[1]" "{{workspace}}"']
  ]) {
    const result = await runCommand({
      command: renderCommand(template, context),
      cwd: workspace,
      stdoutPath: join(workspace, name + ".stdout"),
      stderrPath: join(workspace, name + ".stderr")
    });

    assert.equal(result.code, 0, await readFile(result.stderrPath, "utf8"));
    assert.equal((await readFile(result.stdoutPath, "utf8")).trimEnd(), workspace);
  }
});

test("flushes short child output before returning", async () => {
  const directory = await mkdtemp(join(tmpdir(), "reporace-process-"));

  try {
    for (let iteration = 0; iteration < 50; iteration += 1) {
      const stdoutPath = join(directory, `stdout-${iteration}.log`);
      const result = await runCommand({
        command: [process.execPath, "-e", "process.stdout.write('revision\\n')"],
        cwd: directory,
        stdoutPath,
        stderrPath: join(directory, `stderr-${iteration}.log`)
      });

      assert.equal(result.code, 0);
      assert.equal(await readFile(stdoutPath, "utf8"), "revision\n");
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
