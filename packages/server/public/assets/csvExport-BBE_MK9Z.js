import{k as a}from"./index-DpAX3GBn.js";/**
 * @license lucide-react v0.460.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const p=a("Download",[["path",{d:"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4",key:"ih7n3h"}],["polyline",{points:"7 10 12 15 17 10",key:"2ggqvy"}],["line",{x1:"12",x2:"12",y1:"15",y2:"3",key:"1vk2je"}]]);function y(t,c){if(t.length===0)return;const s=Object.keys(t[0]),r=o=>{const e=o==null?"":String(o);return e.includes(",")||e.includes('"')||e.includes(`
`)?`"${e.replace(/"/g,'""')}"`:e},l=[s.join(","),...t.map(o=>s.map(e=>r(o[e])).join(","))],i=new Blob([l.join(`\r
`)],{type:"text/csv;charset=utf-8;"}),d=URL.createObjectURL(i),n=document.createElement("a");n.href=d,n.download=c.endsWith(".csv")?c:`${c}.csv`,document.body.appendChild(n),n.click(),document.body.removeChild(n),setTimeout(()=>URL.revokeObjectURL(d),200)}export{p as D,y as d};
