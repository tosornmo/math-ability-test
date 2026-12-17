import { createInterface } from "node:readline";
import { DevProcess } from "./dev-process.ts";

const processManager = new DevProcess();
const menu = createInterface({ input: process.stdin, output: process.stdout });
let busy = false;
let closing = false;

function prompt() {
  console.log("\n[s] Start  [t] Stop  [r] Rebuild and restart  [q] Quit");
  menu.setPrompt("> ");
  menu.prompt();
}

async function shutdown() {
  if (closing) return;
  closing = true;
  try {
    await processManager.close();
  } catch (error) {
    console.error("Could not stop the managed process:", error);
    process.exitCode = 1;
  }
}

menu.on("line", (line) => {
  const command = line.trim().toLowerCase();
  if (command === "q" || command === "quit") {
    menu.close();
    return;
  }
  if (busy) {
    console.log("An operation is in progress. Enter q to stop it and quit.");
    return;
  }
  busy = true;
  void (async () => {
    if (command === "s" || command === "start") processManager.start();
    else if (command === "t" || command === "stop") await processManager.stop();
    else if (command === "r" || command === "rebuild") await processManager.rebuild();
    else console.log("Choose s, t, r or q.");
  })().catch((error: unknown) => {
    console.error("Operation failed:", error);
  }).finally(() => {
    busy = false;
    if (!closing) prompt();
  });
});
menu.on("close", () => {
  process.stdin.destroy();
  void shutdown();
});
menu.on("SIGINT", () => menu.close());
process.on("SIGINT", () => menu.close());
process.on("SIGTERM", () => menu.close());

prompt();
