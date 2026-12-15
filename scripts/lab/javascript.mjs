import variant from "@jitl/quickjs-singlefile-browser-release-sync";
import { newQuickJSWASMModuleFromVariant, shouldInterruptAfterDeadline } from "quickjs-emscripten-core";

// Never evaluate candidate JavaScript in the host. Each case gets a fresh
// QuickJS runtime, without DOM, network, browser storage, or host bindings.
self.onmessage = async ({ data: { source, cases } }) => {
  let ready = false;
  try {
    const engine = await newQuickJSWASMModuleFromVariant(variant);
    ready = true;
    self.postMessage({ ready: true });
    const results = [];
    for (const { input, expected } of cases) {
      const program = '"use strict";\n' + source + '\n;JSON.stringify(solve(...' + JSON.stringify(input) + '))';
      const value = engine.evalCode(program, {
        memoryLimitBytes: 16 * 1024 * 1024, maxStackSizeBytes: 512 * 1024,
        shouldInterrupt: shouldInterruptAfterDeadline(Date.now() + 450),
      });
      const actual = String(value);
      results.push({ actual: actual.slice(0, 400), passed: actual === JSON.stringify(expected) });
    }
    self.postMessage({ results });
  } catch (error) {
    const message = String(error?.message ?? error).slice(0, 240);
    self.postMessage({ unavailable: !ready, error: message.includes("interrupted") ? "Time limit exceeded. Check your loops." : message });
  }
};
