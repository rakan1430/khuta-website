// القائمة صريحة. عند إضافة أصل عام راجع محتواه ثم أضف مساره إلى public-files.txt.
// مجلد dist مخصّص للبناء، ولا يُستخدم مستودع المشروع نفسه مجلدًا للنشر.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'dist');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const files = read('tools/public-files.txt').trim().split(/\r?\n/);
const allowed = new Set(files);
if (allowed.size !== files.length) throw new Error('Duplicate public file');
// Fixed paths only. Never publish an entire dependency tree or traverse a symlink.
const vendors = new Set([
  'vendor/css/all.min.css', 'vendor/fontawesome-LICENSE.txt',
  'vendor/supabase-2.112.3.js', 'vendor/supabase-LICENSE.txt',
  ...['solid-900','regular-400','brands-400','v4compatibility'].map(name => 'vendor/webfonts/fa-' + name + '.woff2')
]);
const directories = ['js', 'vendor', 'vendor/css', 'vendor/webfonts'];
for (const dir of directories) {
  if (!fs.lstatSync(path.join(root, dir)).isDirectory()) throw new Error('Expected a real directory: ' + dir);
}
for (const file of files) {
  if (!vendors.has(file) && !/^(?:js\/[\w-]+\.js|[\w-]+\.(?:html|css|png|json)|sw\.js|robots\.txt|sitemap\.xml)$/.test(file))
    throw new Error('Invalid public path: ' + file);
  const info = fs.lstatSync(path.join(root, file));
  if (!info.isFile() || !info.size) throw new Error('Expected a nonempty regular file: ' + file);
}

// Include lazy-loaded modules and PWA icons as well as the initial page.
function requirePublic(file) {
  if (!allowed.has(file)) throw new Error('Missing public asset: ' + file);
}
['index.html', 'parent.html', 'styles.css', 'manifest.json', 'sw.js', 'robots.txt', 'sitemap.xml'].forEach(requirePublic);
for (const file of vendors) requirePublic(file);
for (const file of ['vendor/css/all.min.css', 'vendor/supabase-2.112.3.js']) {
  const tag = read('index.html').match(/<(?:script|link)\b[^>]*>/g).find(t => t.includes('"'+file+'"'));
  const hash = createHash('sha384').update(fs.readFileSync(path.join(root, file))).digest('base64');
  if (!tag || !tag.includes('integrity="sha384-' + hash + '"')) throw new Error('Integrity mismatch: ' + file);
}
for (const icon of JSON.parse(read('manifest.json')).icons) requirePublic(icon.src.replace(/^\.\//, ''));
for (const source of ['index.html', 'parent.html', 'sw.js']) {
  for (const match of read(source).matchAll(/["'](?:\.\/|\/)?(js\/[\w-]+\.js|[\w-]+\.(?:html|png|css|json|js))(?:[?#][^"']*)?["']/g))
    requirePublic(match[1]);
}

// Never copy directories recursively. A failed build must stop the deploy.
fs.rmSync(output, { recursive: true, force: true });
for (const dir of directories) fs.mkdirSync(path.join(output, dir), { recursive: true });
for (const file of files) fs.copyFileSync(path.join(root, file), path.join(output, file), fs.constants.COPYFILE_EXCL);
console.log('Public files ready:', files.length);
