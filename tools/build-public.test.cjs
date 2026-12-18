// node --test tools/build-public.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const files = fs.readFileSync(path.join(__dirname, 'public-files.txt'), 'utf8').trim().split(/\r?\n/);

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'khuta-public-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const at = name => path.join(dir, name);
  for (const file of [...files, 'tools/build-public.cjs', 'tools/public-files.txt']) {
    fs.mkdirSync(path.dirname(at(file)), {recursive:true});
    fs.copyFileSync(path.join(root, file), at(file));
  }
  const build = () => spawnSync(process.execPath, ['tools/build-public.cjs'], {cwd:dir, encoding:'utf8'});
  return {at, build};
}

test('publish only approved assets, byte for byte, even on a rebuild', t => {
  const {at, build} = fixture(t);
  for (const name of ['.env', 'internal.md', 'sql/draft.sql', 'tools/test.js', 'netlify/functions/example.js', 'js/unlisted.js', 'dist/stale.txt']) {
    fs.mkdirSync(path.dirname(at(name)), {recursive:true});
    fs.writeFileSync(at(name), 'test fixture');
  }
  const result = build();
  assert.equal(result.status, 0, result.stderr);
  const actual = fs.readdirSync(at('dist'), {recursive:true}).map(n => n.split(path.sep).join('/')).sort();
  assert.deepEqual(actual, [...files, 'js', 'vendor', 'vendor/css', 'vendor/webfonts'].sort());
  for (const file of files) assert.deepEqual(fs.readFileSync(at('dist/' + file)), fs.readFileSync(at(file)));
});

test('missing required file stops publication', t => {
  const {at, build} = fixture(t);
  fs.unlinkSync(at('styles.css'));
  assert.notEqual(build().status, 0);
  assert.equal(fs.existsSync(at('dist')), false);
});

test('a new lazy-loaded module needs approval', t => {
  const {at, build} = fixture(t);
  fs.appendFileSync(at('index.html'), '<script>khutaEager("js/extra.js")</script>');
  const result = build();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Missing public asset: js\/extra\.js/);
});

test('reject symlinks in approved paths', {skip:process.platform === 'win32'}, t => {
  const {at, build} = fixture(t);
  fs.renameSync(at('styles.css'), at('other.css'));
  fs.symlinkSync('other.css', at('styles.css'));
  assert.notEqual(build().status, 0);
});

test('reject paths outside the public layout', t => {
  const {at, build} = fixture(t);
  fs.appendFileSync(at('tools/public-files.txt'), 'js/../styles.css\n');
  const result = build();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Invalid public path/);
});

test('reject changes to the pinned libraries if their integrity tag is stale', t => {
  const {at, build} = fixture(t);
  fs.appendFileSync(at('vendor/css/all.min.css'), '/* changed */');
  assert.match(build().stderr, /Integrity mismatch/);
});

test('do not follow a symlink inside vendor', {skip:process.platform === 'win32'}, t => {
  const {at, build} = fixture(t);
  fs.renameSync(at('vendor/webfonts'), at('other'));
  fs.symlinkSync(at('other'), at('vendor/webfonts'), 'dir');
  assert.match(build().stderr, /Expected a real directory/);
});
