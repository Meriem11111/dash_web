import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const modules = new Map();
function loadSource(name) {
  if (modules.has(name)) return modules.get(name).exports;
  const { outputText } = ts.transpileModule(readFileSync(new URL(`../../${name}.ts`, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 },
  });
  const compiledModule = { exports: {} };
  modules.set(name, compiledModule);
  new Function("require", "module", "exports", outputText)(name => name.startsWith("@/") ? loadSource(name.slice(2)) : require(name), compiledModule, compiledModule.exports);
  return compiledModule.exports;
}
const { createMapLevels, studyCountColor, isMapColor } = loadSource("lib/mapColorScale");
const { referencePalette } = loadSource("lib/referencePalette");

function luminance(hex) {
  const rgb = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255)
    .map(channel => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4);
  return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
}

test("the default and reset use reference teal and charcoal, retaining the neutral zero fill", () => {
  const levels = createMapLevels();
  assert.deepEqual(levels.map(level => level.color), ["#154e54", "#0e636b", "#077982", referencePalette.deepTeal, referencePalette.gray]);
  assert.deepEqual(createMapLevels(referencePalette.deepTeal), levels);
  createMapLevels("#ff3366");
  assert.deepEqual(createMapLevels(null), createMapLevels());
  for (const value of ["red", "#fff", "#zzzzzz", "", undefined]) {
    assert.equal(isMapColor(value), false);
    assert.deepEqual(createMapLevels(value), createMapLevels());
  }
});

test("study count boundaries match the same legend bins for every chosen color", () => {
  for (const color of [null, "#ff0000", "#4928ff"]) {
    const levels = createMapLevels(color);
    const expected = [[-1, 4], [0, 4], [1, 3], [2, 3], [3, 2], [9, 2], [10, 1], [24, 1], [25, 0], [1000, 0]];
    for (const [count, index] of expected) assert.equal(studyCountColor(count, levels), levels[index].color);
    assert.deepEqual(levels.map(level => level.min), [25, 10, 3, 1, 0]);
    assert.deepEqual(levels.map(level => level.label), ["25+", "10 – 24", "3 – 9", "1 – 2", "No studies"]);
    assert.equal(studyCountColor(0, levels), referencePalette.gray);
  }
});

test("default, reference hues and extreme colors keep positive counts distinct from zero", () => {
  for (const color of [null, ...Object.values(referencePalette), "#000000", "#ffffff", "#ffffee", "#010102"]) {
    const levels = createMapLevels(color);
    const shades = levels.slice(0, 4).map(level => level.color);
    assert.ok(shades.every(isMapColor), color);
    assert.equal(new Set(shades).size, 4, color);
    for (const shade of shades) {
      const contrast = (luminance(referencePalette.gray) + .05) / (luminance(shade) + .05);
      assert.ok(contrast >= 3, `${color}: ${shade} must contrast at least 3:1 with zero-study countries`);
    }
    for (let i = 1; i < shades.length; i++) {
      assert.ok(luminance(shades[i]) > luminance(shades[i - 1]), `${color}: lower counts must have lighter shades`);
    }
    assert.equal(levels[4].color, referencePalette.gray);
  }
});

test("changing the chosen hue changes all positive-count fills", () => {
  const teal = createMapLevels("#008e99");
  const violet = createMapLevels("#4928ff");
  for (const count of [1, 3, 10, 25]) assert.notEqual(studyCountColor(count, teal), studyCountColor(count, violet));
  assert.equal(studyCountColor(0, teal), studyCountColor(0, violet));
});
