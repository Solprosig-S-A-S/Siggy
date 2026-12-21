const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const esbuild=require("esbuild");
const X=require("xlsx");
const bundle=esbuild.buildSync({entryPoints:["src/services/technicalExcel.ts"],platform:"node",bundle:true,write:false,format:"cjs"});
const api={exports:{}};
new Function("require","module","exports",bundle.outputFiles[0].text)(require,api,api.exports);
const {readBook,pickSheet,convertSheets,exportBook}=api.exports;
function read(buffer){return readBook(buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength));}
const directory="Linea tecnica docs";
if(fs.existsSync(directory))for (const file of fs.readdirSync(directory).filter(f=>/\.xls[bx]?$/i.test(f))) {
  const sheets=read(fs.readFileSync(path.join(directory,file)));
  assert.ok(sheets.length>0);
  assert.ok(sheets.some(s=>s.header>0));
  console.log(file.slice(0,11),sheets.length,"hojas visibles, lectura correcta.");
}
const b=X.utils.book_new();
const table=X.utils.aoa_to_sheet([["Horas","Tarifa","Importe","Notas"],[2,10000,20000,"=1+1"],[3,15000,45000,""]]);
table.C2.f="A2*B2";table.C3.f="A3*B3";
X.utils.book_append_sheet(b,table,"Equipo");
const other=X.utils.aoa_to_sheet([["Suma"],[65000]]);
other.A2.f="SUM('Equipo'!C2:'Equipo'!C3)";
X.utils.book_append_sheet(b,other,"Costo");
const picks=read(X.write(b,{bookType:"xlsx",type:"buffer"})).map(s=>pickSheet(s,false));
const {models,warnings}=convertSheets(picks);
assert.deepEqual(warnings,[]);
const book=exportBook({activities:[],assignments:[],executions:[],periods:[],finance:[],orders:[],projectData:{modules:models}});
const opened=X.read(book,{type:"array"});
assert.equal(opened.Sheets.Equipo.C3.f,"A3*B3");
assert.equal(opened.Sheets.Equipo.C3.v,45000);
assert.equal(opened.Sheets.Equipo.D2.f,undefined);
assert.equal(opened.Sheets.Costo.A2.v,65000);
assert.ok(opened.Sheets.Costo.A2.f.includes("SUM("));
const again=convertSheets(readBook(book).slice(-2).map(s=>pickSheet(s,false)));
assert.deepEqual(again.warnings,[]);
assert.equal(again.models[1].rows[0].formulas[again.models[1].fields[0].id].refs[0].module,again.models[0].id);
console.log("Excel · importación, exportación, referencias entre cuadros y texto literal correctos.");
