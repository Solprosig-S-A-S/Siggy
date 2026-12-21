import { readBook } from "./technicalExcel";

self.onmessage=(e:MessageEvent<ArrayBuffer>)=>{
  try { self.postMessage({sheets:readBook(e.data)}); }
  catch { self.postMessage({error:"No se pudo leer el libro. Revisa el formato, el tamaño y la protección del archivo."}); }
};
