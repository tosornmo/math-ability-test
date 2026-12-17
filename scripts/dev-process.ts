import { spawn, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";

type Mode = "dev" | "build";
type Result = { code: number | null; signal: NodeJS.Signals | null; error?: Error };
type Running = { child: ChildProcess; done: Promise<Result>; stopping: boolean };
type Launcher = (mode: Mode) => ChildProcess;

const nextCli = createRequire(import.meta.url).resolve("next/dist/bin/next");

function launchNext(mode: Mode) {
  return spawn(process.execPath, [nextCli, mode], { stdio: ["ignore", "inherit", "inherit"] });
}

export class DevProcess {
  private current?: Running;
  private stopping?: Promise<void>;
  private closed = false;
  private readonly launch: Launcher;
  private readonly log: (message: string) => void;

  constructor(launch: Launcher = launchNext, log: (message: string) => void = console.log) {
    this.launch = launch;
    this.log = log;
  }

  private launchProcess(mode: Mode): Running {
    const child = this.launch(mode);
    let error: Error | undefined;
    const running: Running = {
      child,
      stopping: false,
      done: new Promise((resolve) => {
        child.once("error", (cause) => { error = cause; });
        child.once("close", (code, signal) => resolve({ code, signal, error }));
      }),
    };
    this.current = running;
    void running.done.then((result) => {
      if (this.current === running) this.current = undefined;
      if (mode === "dev" && !running.stopping) {
        this.log(result.error
          ? `Development server could not start: ${result.error.message}`
          : `Development server exited (${result.signal ?? result.code}).`);
      }
    });
    return running;
  }

  start() {
    if (this.closed) return;
    if (this.current) {
      this.log("A managed process is already running.");
      return;
    }
    this.log("Starting the development server...");
    this.launchProcess("dev");
  }

  async stop() {
    if (this.stopping) return this.stopping;
    const running = this.current;
    if (!running) {
      this.log("No managed process is running.");
      return;
    }
    running.stopping = true;
    this.log("Stopping the managed process...");
    this.stopping = (async () => {
      running.child.kill("SIGINT");
      const terminate = setTimeout(() => running.child.kill("SIGTERM"), 5000);
      const force = setTimeout(() => running.child.kill("SIGKILL"), 10000);
      try {
        const result = await running.done;
        if (result.error) throw result.error;
      } finally {
        clearTimeout(terminate);
        clearTimeout(force);
      }
      this.log("Managed process stopped.");
    })();
    try {
      await this.stopping;
    } finally {
      this.stopping = undefined;
    }
  }

  async rebuild() {
    if (this.closed) return;
    if (this.current) await this.stop();
    if (this.closed) return;
    this.log("Building the project...");
    const result = await this.launchProcess("build").done;
    if (this.closed) return;
    if (result.error || result.code !== 0) {
      this.log(`Build failed (${result.error?.message ?? result.signal ?? result.code}); development server remains stopped.`);
      return;
    }
    this.log("Build succeeded.");
    this.start();
  }

  async close() {
    this.closed = true;
    if (this.current) await this.stop();
  }
}
