// Bake the battle paintings into the offline page (v2.8.0 RC2 for M01, v2.9.0 for all 30). No browser or external art files needed.
import {crc32,deflateSync} from 'node:zlib';
import {MISSIONS,missionOf} from '../src/data/missions.js';
import {paintGround,battleGround,treeSprite,bushSprite,ruinSprite,houseSprite,cragSprite,bridgeSprite,wellSprite,outpostSprite} from '../src/render/hd-art.js';

function pngChunk(type,body){
 const name=Buffer.from(type),size=Buffer.alloc(4),crc=Buffer.alloc(4);
 size.writeUInt32BE(body.length);
 crc.writeUInt32BE(crc32(body,crc32(name)));
 return Buffer.concat([size,name,body,crc]);
}
function pngURL(pix){
 const header=Buffer.alloc(13);
 header.writeUInt32BE(pix.w);header.writeUInt32BE(pix.h,4);
 header[8]=8;header[9]=6; // RGBA, 8 bits per channel
 const stride=1+pix.w*4,rows=Buffer.alloc(stride*pix.h);
 for(let y=0;y<pix.h;y++)for(let x=0;x<pix.w;x++)
  rows.writeUInt32LE(pix.d[y*pix.w+x],y*stride+1+x*4);
 const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),pngChunk('IHDR',header),
  pngChunk('IDAT',deflateSync(rows,{level:9})),pngChunk('IEND',Buffer.alloc(0))]);
 return 'data:image/png;base64,'+png.toString('base64');
}
// v2.9.0: every battlefield (the 30 missions and the side battles), not only M01. A phone that drops the pixel upload of painted canvases still shows
// images, so the ground and its scenery ship as PNG (sprites shared between missions, each painted once).
export function battleArt(){
 const sprites={},maps={};
 function record(key,paint){
  if(sprites[key])return;
  const art=paint();sprites[key]={width:art.w,height:art.h,url:pngURL(art)};
 }
 for(const id of Object.keys(MISSIONS).map(Number)){
  const m=missionOf({missionId:id}),{map,theme}=battleGround(m),{pix,objects}=paintGround(map,{theme});
  for(const o of objects){
   if(o.kind==='tree')treeSprite(o.seed%9,Math.round(o.size*20)/20,record);
   else if(o.kind==='bush')bushSprite(o.seed%5,record);
   else if(o.kind==='ruin')ruinSprite(o.seed%4,record);
   else if(o.kind==='house')houseSprite(o.seed%6,o.w||1,o.h||1,o.state||'intact',record);
   else if(o.kind==='crag')cragSprite(o.seed%3,record);
   else if(o.kind==='bridge')bridgeSprite(o.map,o.tx,o.ty,record);
   else if(o.kind==='well')wellSprite(record);
   else if(o.kind==='outpost')outpostSprite(record);
   else throw Error(`M${id}: no baked sprite for ${o.kind}`);
  }
  maps['m'+id]={ground:pngURL(pix),objects};
 }
 return {sprites,maps};
}
