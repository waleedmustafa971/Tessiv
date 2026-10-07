import http from 'node:http';
import {createReadStream, existsSync, statSync} from 'node:fs';
import {resolve, extname, sep} from 'node:path';
const root = resolve(import.meta.dirname, 'dist');
const types = {'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.json':'application/json','.apk':'application/vnd.android.package-archive'};
http.createServer((req,res) => {
  let path;
  try { path = resolve(root, '.' + decodeURIComponent(new URL(req.url,'http://localhost').pathname)); } catch {res.writeHead(400).end();return;}
  if (path === root) path = resolve(root,'index.html');
  if (!path.startsWith(root + sep) || !existsSync(path) || !statSync(path).isFile()) {res.writeHead(404).end('Not found');return;}
  res.writeHead(200, {'Content-Type':types[extname(path)] || 'application/octet-stream','Content-Length':statSync(path).size,'X-Content-Type-Options':'nosniff'});
  createReadStream(path).pipe(res);
}).listen(4173,'127.0.0.1',() => console.log('Tessiv landing page: http://127.0.0.1:4173'));
