// القائمة صريحة. عند إضافة أصل عام راجع محتواه ثم أضف مساره إلى public-files.txt.
// مجلد dist مخصّص للبناء، ولا يُستخدم مستودع المشروع نفسه مجلدًا للنشر.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'dist');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const files = read('tools/public-files.txt').trim().split(/\r?\n/);
const allowed = new Set(files);
if (allowed.size !== files.length) throw new Error('Duplicate public file');
if (!fs.lstatSync(path.join(root, 'js')).isDirectory()) throw new Error('Expected a real js directory');
for (const file of files) {
  if (!/^(?:js\/[\w-]+\.js|[\w-]+\.(?:html|css|png|json)|sw\.js|robots\.txt|sitemap\.xml)$/.test(file))
    throw new Error('Invalid public path: ' + file);
  const info = fs.lstatSync(path.join(root, file));
  if (!info.isFile() || !info.size) throw new Error('Expected a nonempty regular file: ' + file);
}

// Include lazy-loaded modules and PWA icons as well as the initial page.
function requirePublic(file) {
  if (!allowed.has(file)) throw new Error('Missing public asset: ' + file);
}
['index.html', 'parent.html', 'styles.css', 'manifest.json', 'sw.js', 'robots.txt', 'sitemap.xml'].forEach(requirePublic);
for (const icon of JSON.parse(read('manifest.json')).icons) requirePublic(icon.src.replace(/^\.\//, ''));
for (const source of ['index.html', 'parent.html', 'sw.js']) {
  for (const match of read(source).matchAll(/["'](?:\.\/|\/)?(js\/[\w-]+\.js|[\w-]+\.(?:html|png|css|json|js))(?:[?#][^"']*)?["']/g))
    requirePublic(match[1]);
}

// Never copy directories recursively. A failed build must stop the deploy.
fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(path.join(output, 'js'), { recursive: true });
for (const file of files) fs.copyFileSync(path.join(root, file), path.join(output, file), fs.constants.COPYFILE_EXCL);
console.log('Public files ready:', files.length);
