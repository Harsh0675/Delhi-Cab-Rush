const fs = require('fs'), path = require('path');
const d = __dirname;
const t = fs.readFileSync(path.join(d, 'template.html'), 'utf8');
const three = fs.readFileSync(path.join(d, 'three.min.js'), 'utf8');
const game = fs.readFileSync(path.join(d, 'game.js'), 'utf8');
const out = t.replace('<script>/*THREE*/</script>', () => '<script>' + three.replace(/<\/script>/g, '<\\/script>') + '</script>')
             .replace('<script>/*GAME*/</script>', () => '<script>' + game.replace(/<\/script>/g, '<\\/script>') + '</script>');
fs.writeFileSync(path.join(d, 'index.html'), out);
console.log('built index.html', (out.length / 1024).toFixed(0) + ' KB');
