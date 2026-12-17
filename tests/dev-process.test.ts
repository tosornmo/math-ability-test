import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { describe, expect, it } from "vitest";
import { DevProcess } from "../scripts/dev-process";

function launcher(buildCode: number | "wait" = 0) {
  const children: { mode: string; child: ChildProcess }[] = [];
  return {
    children,
    launch(mode: "dev" | "build") {
      const code = mode === "dev" || buildCode === "wait"
        ? "setInterval(() => {}, 1000)"
        : `process.exit(${buildCode})`;
      const child = spawn(process.execPath, ["-e", code], { stdio: "ignore" });
      children.push({ mode, child });
      return child;
    },
  };
}

describe("development process control", () => {
  it("starts only one server and stops only the managed process", async () => {
    const fake = launcher();
    const messages: string[] = [];
    const manager = new DevProcess(fake.launch, (message) => messages.push(message));
    try {
      manager.start();
      await once(fake.children[0].child, "spawn");
      manager.start();
      expect(fake.children).toHaveLength(1);
      await manager.stop();
      expect(fake.children[0].child.exitCode !== null || fake.children[0].child.signalCode !== null).toBe(true);
      expect(messages).toContain("Managed process stopped.");
    } finally {
      await manager.close();
    }
  });

  it("rebuilds and restarts on success but stays stopped after a failed build", async () => {
    for (const code of [0, 1]) {
      const fake = launcher(code);
      const messages: string[] = [];
      const manager = new DevProcess(fake.launch, (message) => messages.push(message));
      try {
        manager.start();
        await once(fake.children[0].child, "spawn");
        await manager.rebuild();
        expect(fake.children.map((entry) => entry.mode)).toEqual(code === 0 ? ["dev", "build", "dev"] : ["dev", "build"]);
        expect(messages.some((message) => message.includes(code === 0 ? "Build succeeded" : "Build failed"))).toBe(true);
      } finally {
        await manager.close();
      }
    }
  });

  it("cancels a running build on quit without starting a server", async () => {
    const fake = launcher("wait");
    const manager = new DevProcess(fake.launch, () => {});
    const rebuild = manager.rebuild();
    await once(fake.children[0].child, "spawn");
    await manager.close();
    await rebuild;
    expect(fake.children.map((entry) => entry.mode)).toEqual(["build"]);
    expect(fake.children[0].child.signalCode).not.toBeNull();
  });

  it("quits the menu even when its input stream remains open", async () => {
    const child = spawn(process.execPath, ["scripts/dev-menu.ts"], { stdio: ["pipe", "ignore", "pipe"] });
    const exited = once(child, "close");
    const timeout = setTimeout(() => child.kill("SIGKILL"), 3000);
    try {
      child.stdin?.write("q\n");
      const [code] = await exited;
      expect(code).toBe(0);
    } finally {
      clearTimeout(timeout);
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    }
  });
});
