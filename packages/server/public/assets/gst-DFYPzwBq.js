function r(e){const t=(e??"").trim().toUpperCase();return/^\d{2}[A-Z0-9]{13}$/.test(t)?t.slice(0,2):null}function s(e,t){const n=r(e),l=r(t);return n!==null&&l!==null&&n!==l}export{s as i};
