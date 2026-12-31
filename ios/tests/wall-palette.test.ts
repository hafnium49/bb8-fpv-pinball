import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WALL_BASE_COLOR, WALL_BASE_CSS, tunnelWallMaterial } from '../src/render/wall-palette';
import { combineMarketArtwork, marketColors, nightMarketInlayAtlas, nightMarketSky } from '../src/render/night-market-art';

function fakeCanvas() {
 const fills:{color:string;rect:number[]}[]=[],stops:{offset:number;color:string}[]=[];
 const target={fillStyle:'',fillRect(...rect:number[]){fills.push({color:this.fillStyle,rect});},createLinearGradient(){return {addColorStop(offset:number,color:string){stops.push({offset,color});}}}};
 const context=new Proxy(target,{get(t,k){return k in t?t[k as keyof typeof t]:()=>{};}});
 const canvas={width:0,height:0,getContext(){return context;}};
 return {canvas,fills,stops};
}

test('all wall-inlay tiles use lighter slate while neon palette is unchanged',()=>{
 const fake=fakeCanvas(),original=Object.getOwnPropertyDescriptor(globalThis,'document');
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement(){return fake.canvas;}}});
 try {
  const map=nightMarketInlayAtlas();
  const bases=fake.fills.filter(f=>f.rect.join(',')==='0,0,512,512');
  assert.equal(bases.length,16);assert.ok(bases.every(f=>f.color===WALL_BASE_CSS));map.dispose();
 } finally {if(original)Object.defineProperty(globalThis,'document',original);else Reflect.deleteProperty(globalThis,'document');}
 assert.equal(WALL_BASE_COLOR,parseInt(WALL_BASE_CSS.slice(1),16));
 assert.deepEqual(marketColors,[0xff4599,0x2ef5dc,0xffc15a,0x9082ff,0x64c5ff,0xd8fb81]);
 const channel=(n:number,s:number)=>(n>>s)&255;
 for(const old of [0x102632,0x29152c,0x172133,0x252319,0x344659])for(const shift of [0,8,16])assert.ok(channel(WALL_BASE_COLOR,shift)>channel(old,shift));
});

test('sky colors remain unchanged and shell uses the dedicated wall base',()=>{
 const fake=fakeCanvas(),original=Object.getOwnPropertyDescriptor(globalThis,'document');
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement(){return fake.canvas;}}});
 try{const map=nightMarketSky();map.dispose();assert.deepEqual(fake.stops,[{offset:0,color:'#030717'},{offset:.55,color:'#141935'},{offset:1,color:'#472843'}]);}
 finally{if(original)Object.defineProperty(globalThis,'document',original);else Reflect.deleteProperty(globalThis,'document');}
 const source=readFileSync(new URL('../src/render/night-market.ts',import.meta.url),'utf8');
 assert.match(source,/this\.enamel = .*color: WALL_BASE_COLOR/);
 assert.match(source,/color: 0x18273f, metalness/); // recessed windows remain dark
});


test('lower tunnel walls have a dedicated slate material and retain floor paving',()=>{
 const material=tunnelWallMaterial();
 try {
  assert.equal(material.color.getHex(),WALL_BASE_COLOR);
  assert.equal(material.emissive.getHex(),WALL_BASE_COLOR);
  assert.equal(material.emissiveIntensity,.35);
  assert.equal(material.map,null);assert.equal(material.emissiveMap,null);
  assert.equal(material.transparent,false);
 } finally {material.dispose();}
 const source=readFileSync(new URL('../src/render/reference-table.ts',import.meta.url),'utf8');
 assert.match(source,/const tunnelWall = this\.keep\(tunnelWallMaterial\(\)\)/);
 assert.match(source,/this\.routeSurface\(path, 'floor', tunnelPaint, group\)/);
 assert.match(source,/this\.routeSurface\(path, 'walls', tunnelWall, group\)/);
 assert.doesNotMatch(source,/this\.routeSurface\(path, 'walls', tunnelPaint, group\)/);
});

test('under-deck wall faces and soffit retain dedicated inlay coverage',()=>{
 const source=readFileSync(new URL('../src/render/night-market.ts',import.meta.url),'utf8');
 assert.match(source,/\[\.\.\.courseRails, \.\.\.deckRails\]\.forEach/);
 assert.match(source,/this\.mesh\(soffit, this\.inlay\)/);
 assert.match(source,/length \/ pieces \* \.96, \.035, \.02, this\.enamel/);
 // This request does not recolor the ramp riding surface, floor or sign recesses.
 assert.match(source,/color: 0x18273f, metalness/);
});


test('phone artwork fills both texture halves at the source resolution', () => {
  const draws: unknown[][] = [];
  const surface = {
    width: 0, height: 0,
    getContext: () => ({ drawImage: (...args: unknown[]) => draws.push(args) }),
  };
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: () => surface },
  });
  try {
    for (const size of [1024, 512]) {
      const signs = { width: size, height: size } as HTMLCanvasElement;
      const walls = { width: size, height: size } as HTMLCanvasElement;
      const map = combineMarketArtwork(signs, walls);
      assert.equal(map.image.width, size * 2);
      assert.equal(map.image.height, size);
      assert.deepEqual(draws.splice(0), [[signs, 0, 0, size, size], [walls, size, 0, size, size]]);
      map.dispose();
    }
  } finally {
    if (original) Object.defineProperty(globalThis, 'document', original);
    else Reflect.deleteProperty(globalThis, 'document');
  }
});
