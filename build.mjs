// Package a portable offline edition. No transpiler, server or package install.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const png = name => 'data:image/png;base64,' + readFileSync(new URL(name, import.meta.url)).toString('base64');
const skies = [0, 1, 2].map(i => png('assets/sky' + i + '.png'));
const out = read('index.html')
  .replace('<link rel="stylesheet" href="style.css">', () => '<style>\n'+read('style.css')+'\n</style>')
  .replace('assets/cover.png', () => png('assets/cover.png'))
  .replace(' src="assets/sky0.png"', '')
  .replace(/<script src="([^"]+)"><\/script>/g, (_, name) => {
    let source = read(name);
    if (name === 'game.js') {
      source = source.replace("'assets/sky'+i+'.png'", () => 'embeddedSkies[i]')
        .replace('const skies=', () => 'const embeddedSkies='+JSON.stringify(skies)+';\n  const skies=');
    }
    if (name === 'vendor/three.min.js') {
      source = '/*\n' + read('vendor/three.LICENSE') + '\n*/\n' + source;
    }
    return '<script>\n' + source.replaceAll('</script', '<\\/script') + '\n</script>';
  });
mkdirSync(new URL('dist/', import.meta.url), {recursive:true});
writeFileSync(new URL('dist/NIGHTSHIFT.html', import.meta.url), out);
