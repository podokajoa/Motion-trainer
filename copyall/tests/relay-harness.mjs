import http from 'node:http';
import worker from '/home/user/motion-trainer/bus/relay/worker.js';
http.createServer(async (req,res)=>{
  const url='http://relay.local'+req.url;
  const r=await worker.fetch(new Request(url,{method:req.method,headers:req.headers}),{ALLOW_LOCAL:'1'});
  res.writeHead(r.status,Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(8003,()=>console.log('relay up'));
