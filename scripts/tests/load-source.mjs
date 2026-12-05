import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);

// Run the actual data helpers without adding a separate test framework.
export function createSourceLoader(mocks = new Map()) {
  const modules = new Map();
  function load(name) {
    if (mocks.has(name)) return mocks.get(name);
    if (modules.has(name)) return modules.get(name).exports;
    const filename = ["ts", "tsx"].map(extension => new URL(`../../${name}.${extension}`, import.meta.url)).find(existsSync);
    if (!filename) throw new Error(`Missing source: ${name}`);
    const source = readFileSync(filename, "utf8");
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
      fileName: filename.pathname,
    });
    const compiledModule = { exports: {} };
    modules.set(name, compiledModule);
    new Function("require", "module", "exports", outputText)(
      dependency => mocks.get(dependency) ?? (dependency.startsWith("@/") ? load(dependency.slice(2)) : require(dependency)),
      compiledModule, compiledModule.exports,
    );
    return compiledModule.exports;
  }
  return load;
}
