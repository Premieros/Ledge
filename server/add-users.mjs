import { createStore } from './store.mjs';
const chunks=[];let size=0;
for await(const chunk of process.stdin){size+=chunk.length;if(size>32_768)throw Error('Account input is too large.');chunks.push(chunk);}
const users=JSON.parse(Buffer.concat(chunks).toString('utf8'));
if(!Array.isArray(users)||!users.length||users.length>25)throw Error('Pass 1–25 account records on standard input.');
const connection=process.env.LEDGE_DATABASE_URL;
if(!connection&&process.env.LEDGE_LOCAL_SQLITE!=='1')throw Error('Configure the same Ledge database as the server.');
const store=createStore(process.env.LEDGE_DB||'./data/ledge-pilot.sqlite',{connection,caFile:process.env.LEDGE_DB_CA_FILE});
try{for(const user of users){const result=await store.addUser(user);process.stdout.write('Created '+result.role+' account '+result.login+'\n');}}
finally{await store.close();}
