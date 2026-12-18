const fs = require('fs');
const path = require('path');

function walk(dir) {
  let results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results = results.concat(walk(full));
    else if (entry.name.endsWith('.js')) results.push(full);
  }
  return results;
}

const distDir = path.resolve(__dirname, '..', 'dist');
for (const p of walk(distDir)) {
  let s = fs.readFileSync(p, 'utf8');
  s = s.replace(/from (['"])(\.\/|\.\.\/)([^'"]+)(['"])/g, 'from $1$2$3.js$4');
  fs.writeFileSync(p, s);
}
