import http from 'node:http';
import {createReadStream, existsSync, statSync} from 'node:fs';
import {resolve, extname, sep} from 'node:path';
// Serves dist/ by default; `node landing/serve.mjs .site` previews the assembled deploy folder.
const root = resolve(import.meta.dirname, process.argv[2] ?? 'dist');
const types = {'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.json':'application/json','.apk':'application/vnd.android.package-archive','.mp4':'video/mp4','.vtt':'text/vtt; charset=utf-8','.jpg':'image/jpeg','.png':'image/png'};
http.createServer((req,res) => {
  let path;
  try { path = resolve(root, '.' + decodeURIComponent(new URL(req.url,'http://localhost').pathname)); } catch {res.writeHead(400).end();return;}
  if (path === root) path = resolve(root,'index.html');
  if (!path.startsWith(root + sep) || !existsSync(path) || !statSync(path).isFile()) {res.writeHead(404).end('Not found');return;}
  const size = statSync(path).size, headers = {'Content-Type':types[extname(path)] || 'application/octet-stream','Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff'};
  // Byte ranges let the browser seek in the film.
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(size - Number(range[2]), 0), end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end || start >= size) {res.writeHead(416, {'Content-Range':`bytes */${size}`}).end();return;}
    res.writeHead(206, {...headers, 'Content-Range':`bytes ${start}-${end}/${size}`, 'Content-Length':end - start + 1});
    createReadStream(path, {start, end}).pipe(res);
    return;
  }
  res.writeHead(200, {...headers, 'Content-Length':size});
  createReadStream(path).pipe(res);
}).listen(4173,'127.0.0.1',() => console.log('Tessiv landing page: http://127.0.0.1:4173'));
