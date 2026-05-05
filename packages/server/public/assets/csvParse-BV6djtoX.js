function c(o){const r=[];let n=[],i="",s=!1;for(let e=0;e<o.length;e++){const t=o[e],u=o[e+1];if(t==='"'&&s&&u==='"'){i+='"',e++;continue}if(t==='"'){s=!s;continue}if(t===","&&!s){n.push(i.trim()),i="";continue}if((t===`
`||t==="\r")&&!s){t==="\r"&&u===`
`&&e++,n.push(i.trim()),n.some(f=>f.length>0)&&r.push(n),n=[],i="";continue}i+=t}return n.push(i.trim()),n.some(e=>e.length>0)&&r.push(n),r}export{c as p};
