// Apply only the reviewed files staged for the sibling calendar. No deletion,
// dependency installation or remote calls. Keep a first-version local backup.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const workspace = path.resolve(__dirname, ".."),
  root = path.resolve(workspace, "..", "02_CalendarioSolprosig"),
  staging = path.join(workspace, "tmp", "calendar-integration", "files"),
  backup = path.join(workspace, "tmp", "calendar-integration", "before");
const manifest = JSON.parse(
  fs.readFileSync(
    path.join(workspace, "tmp", "calendar-integration", "manifest.json"),
    "utf8",
  ),
);
const digest = (value) =>
  crypto.createHash("sha256").update(value).digest("hex");
const checked = Object.entries(manifest)
  .map(([relative, hashes]) => {
    const target = path.resolve(root, relative),
      source = path.resolve(staging, relative),
      copy = path.resolve(backup, relative);
    for (const [base, value] of [
      [root, target],
      [staging, source],
      [backup, copy],
    ])
      if (!value.toLowerCase().startsWith(base.toLowerCase() + path.sep))
        throw Error("Rejected path outside calendar scope");
    const original = fs.existsSync(target) ? fs.readFileSync(target) : null,
      content = fs.readFileSync(source);
    if (digest(content) !== hashes.after)
      throw Error(`Staging changed: ${relative}`);
    if (original && digest(original) === hashes.after) return null;
    if ((original ? digest(original) : null) !== hashes.before)
      throw Error(
        `Calendar file changed since review; reconcile first: ${relative}`,
      );
    return { relative, target, copy, content, original };
  })
  .filter(Boolean);
for (const item of checked) {
  if (item.original && !fs.existsSync(item.copy)) {
    fs.mkdirSync(path.dirname(item.copy), { recursive: true });
    fs.writeFileSync(item.copy, item.original);
  }
  fs.mkdirSync(path.dirname(item.target), { recursive: true });
  fs.writeFileSync(item.target, item.content);
}
console.log(
  `Applied ${checked.length} reviewed calendar files. Original versions retained under tmp/calendar-integration/before. No remote changes.`,
);
