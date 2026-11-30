import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import crypto from 'node:crypto';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const raw=process.env.WB_API_ORIGIN?.trim();
if(!raw)throw Error('WB_API_ORIGIN is required. Configure a working backend before publishing.');
const api=new URL(raw);
if(api.protocol!=='https:'||api.username||api.password||api.search||api.hash||api.pathname!=='/')throw Error('WB_API_ORIGIN must be an HTTPS origin, without path/credentials/query.');
const dist=path.join(root,'dist');fs.mkdirSync(dist,{recursive:true});
const apiConfig='window.WB_API_ORIGIN = '+JSON.stringify(api.origin)+';\n';
const assetVersion=name=>crypto.createHash('sha256').update(name==='api-config.js'?apiConfig:fs.readFileSync(path.join(root,'site',name))).digest('hex').slice(0,12);
for(const name of fs.readdirSync(path.join(root,'site'))){
  if(!/\.(html|css|js)$/.test(name))throw Error('Unexpected public file: '+name);
  let text=fs.readFileSync(path.join(root,'site',name),'utf8');
  if(name.endsWith('.html')){
    // Repository Pages lives below /repository-name/. Preserve API paths.
    text=text.replace(/\b(href|src)="\/(?!\/|api\/)([^"]*)"/g,(_,attr,rest)=>{
      const route=attr==='href'&&rest===''?'review.html':attr==='href'&&rest==='dashboard.html'?'':rest;
      return `${attr}="./${route}"`;
    });
    text=text.replace('</head>','<script src="./api-config.js"></script><script src="./api-bridge.js"></script>\n</head>');
    text=text.replace(/\b(href|src)="\.\/([^"?]+\.(?:js|css))(\?[^"\s]*)?"/g,(_,attr,name,query)=>`${attr}="./${name}${query?query+'&':'?'}wb=${assetVersion(name)}"`);
  }
  fs.writeFileSync(path.join(dist,name==='index.html'?'review.html':name),text);
  if(name==='dashboard.html')fs.writeFileSync(path.join(dist,'index.html'),text);
}
fs.writeFileSync(path.join(dist,'api-config.js'),apiConfig);
fs.writeFileSync(path.join(dist,'.nojekyll'),'');
console.log('Built Pages frontend for API '+api.origin);
