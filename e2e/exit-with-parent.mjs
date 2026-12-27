import { spawn } from "node:child_process";

const child = spawn(process.argv[2], { shell: true, stdio: ["ignore", "inherit", "inherit"] });
child.on("exit", (code) => process.exit(code ?? 1));
process.stdin.on("end", () => process.kill(0, "SIGTERM")).resume();
