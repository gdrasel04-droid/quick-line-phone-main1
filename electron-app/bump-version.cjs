const fs = require('fs');
const path = require('path');

const pkgPath = path.join(__dirname, 'package.json');
const cfgPath = path.join(__dirname, 'desktop-release.config.json');

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const rawArg = String(process.argv[2] || '').trim().replace(/^v/i, '');

if (!rawArg) {
  process.stdout.write(String(pkg.version || '1.0.1').trim());
  process.exit(0);
}

if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(rawArg)) {
  console.error(`[ERROR] Invalid version "${rawArg}". Use X.Y.Z format, for example 1.0.1`);
  process.exit(1);
}

pkg.version = rawArg;
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');

if (fs.existsSync(cfgPath)) {
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  cfg.version = rawArg;
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
}

process.stdout.write(rawArg);
