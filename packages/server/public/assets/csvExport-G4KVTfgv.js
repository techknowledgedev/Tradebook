import{c as d}from"./index-DCuGavV1.js";/**
 * @license lucide-react v0.460.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const p=d("Download",[["path",{d:"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4",key:"ih7n3h"}],["polyline",{points:"7 10 12 15 17 10",key:"2ggqvy"}],["line",{x1:"12",x2:"12",y1:"15",y2:"3",key:"1vk2je"}]]);function y(o,c){if(o.length===0)return;const s=Object.keys(o[0]),l=n=>{const e=n==null?"":String(n);return e.includes(",")||e.includes('"')||e.includes(`
`)?`"${e.replace(/"/g,'""')}"`:e},a=[s.join(","),...o.map(n=>s.map(e=>l(n[e])).join(","))],i=new Blob([a.join(`\r
`)],{type:"text/csv;charset=utf-8;"}),r=URL.createObjectURL(i),t=document.createElement("a");t.href=r,t.download=c.endsWith(".csv")?c:`${c}.csv`,t.click(),URL.revokeObjectURL(r)}export{p as D,y as d};
