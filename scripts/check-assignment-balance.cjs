const assert = require("node:assert/strict");
const React = require("react");
const {renderToStaticMarkup} = require("react-dom/server");
const {transformSync} = require("esbuild");
const fs = require("node:fs");
const source = fs.readFileSync("src/components/AssignmentReview.tsx","utf8");
const built = transformSync(source,{loader:"tsx",format:"cjs"}).code;
const component = {exports:{}};
new Function("module","require",built)(component,id=>{
  if(id==="./ProofDialog")return {};if(id==="react")return React;
  if(["../lib/supabase","../lib/accountStorage"].includes(id))return {};
  throw Error(id);
});
const {AssignmentReview}=component.exports;
const one={person:"1",ev:"1",activityId:"1",mins:60,rate:25000,docs:[]};
const two={...one,person:"2",mins:120,rate:35000};
const show=rows=>renderToStaticMarkup(React.createElement(AssignmentReview,{
  rows,budget:120000,travel:5000,total:180,count:2,dirty:false
}));
for(const rows of [[],[one],[one,{...two,rate:null}],[one,{...two,mins:null}],
    [one,{...two,mins:60}],[one,{...two,declined:true}]]){
  assert.match(show(rows),/Saldo pendiente/);
  assert.doesNotMatch(show(rows),/Saldo estimado/);
}
assert.match(show([one,two]),/Saldo estimado · \$20.000/);
assert.match(show([one,{...two,rate:50000}]),/Sobrecosto/);
console.log("Saldos parciales, rechazo, cierre del reparto y sobrecosto verificados.");
