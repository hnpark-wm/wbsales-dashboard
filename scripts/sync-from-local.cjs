'use strict';
const fs=require('fs'),path=require('path');
const source=path.resolve(process.argv[2]||process.env.WB_LOCAL_APP||'C:/Users/WEAVERSMIND/Desktop/박하늘 자동화/WBSales/성과리뷰_웹');
const target=path.resolve(__dirname,'../site');
// Explicit allowlist: never add data/, source Excel, logs, credentials or archived raw files.
const files=['app.js','auth.js','auth.css','dashboard.css','dashboard.html','dashboard.js','downloads.css','downloads.html','downloads.js','format.js','holidays.js','index.html','shell.css','shell.js','style.css'];
const changes=[];
for(const name of files){const from=path.join(source,'public',name),to=path.join(target,name);if(!fs.existsSync(from))throw Error('Missing frontend source: '+from);const bytes=fs.readFileSync(from);if(!fs.existsSync(to)||!fs.readFileSync(to).equals(bytes)){fs.writeFileSync(to,bytes);changes.push(name);}}
console.log(changes.length?'Synced frontend files: '+changes.join(', '):'Frontend source already in sync.');
