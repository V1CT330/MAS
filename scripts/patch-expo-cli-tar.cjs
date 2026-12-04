const fs = require("node:fs");
const path = require("node:path");

const candidates = [
  path.resolve("node_modules/expo/node_modules/@expo/cli/build/src/utils/npm.js"),
  path.resolve("node_modules/@expo/cli/build/src/utils/npm.js"),
];

const target = candidates.find((candidate) => fs.existsSync(candidate));
if (!target) {
  throw new Error("Could not locate the installed Expo CLI npm extraction module.");
}

const source = fs.readFileSync(target, "utf8");
const legacy = `await pipeline(stream, transformStream, (0, _tar().extract)({
        cwd,
        filter,
        onentry: (0, _createFileTransform.createEntryResolver)(name),
        strip: strip ?? 1
    }, fileList));`;
const compatible = `await (0, _tar().extract)({
        input: stream.pipe(transformStream),
        cwd,
        filter,
        onEntry: (0, _createFileTransform.createEntryResolver)(name),
        strip: strip ?? 1
    }, fileList);`;

if (source.includes(compatible)) {
  console.log("Expo CLI tar v8 compatibility patch is already applied.");
  process.exit(0);
}

if (!source.includes(legacy)) {
  const pkgPath = path.resolve(path.dirname(target), "../../../package.json");
  let version = "unknown";
  try {
    version = JSON.parse(fs.readFileSync(pkgPath, "utf8")).version;
  } catch {}
  throw new Error(
    `Unexpected Expo CLI extraction implementation (version ${version}); refusing to patch an unknown source layout.`
  );
}

fs.writeFileSync(target, source.replace(legacy, compatible));
console.log("Applied tar v8 streaming compatibility patch to Expo CLI.");
