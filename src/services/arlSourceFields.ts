// Los campos complementarios también forman parte de la ficha que recibe cada línea.
export const sourceGroups:Record<string,Record<string,Record<string,string>>>={
  Colmena:{
    "Programación original":{durationText:"Duración indicada",scheduleText:"Horario indicado",unit:"Unidad solicitada",doneUnit:"Unidad ejecutada",remainingUnit:"Unidad pendiente"}
  },
  SURA:{
    "Emisión y prestador":{author:"Elaborado por",distributor:"Distribuidor",distributorNit:"NIT del distribuidor",providerId:"Identificación del prestador",affiliates:"Afiliados"},
    "Actividad y facturación":{planCode:"Código del plan",planDescription:"Descripción del plan",serviceCode:"Código del servicio",unit:"Unidad",lineTotal:"Valor de la actividad (COP)",publicResource:"Recurso público",priority:"Prioridad",targetPlace:"Lugar de destino",riskActivity:"Actividad del anexo"}
  },
  "Seguros Bolívar":{
    "Empresa y ubicación":{groupCode:"Código de grupo empresarial",groupName:"Grupo empresarial",companyCenterCode:"Centro de trabajo de empresa",companyCenterName:"Nombre del centro",fax:"Fax",departmentCode:"Código del departamento",department:"Departamento",cityCode:"Código de ciudad",mainRisk:"Riesgo principal",economicCode:"Código de actividad económica",economicActivity:"Actividad económica"},
    "Plan y pacto":{planCode:"Número de plan",planDescription:"Descripción del plan",advisorCode:"Código del asesor",pactDate:"Fecha del pacto",objective:"Objetivo",scope:"Nivel de aplicación",activityCompany:"Empresa de la actividad",activityDepartmentCode:"Código de departamento de la actividad",activityDepartment:"Departamento de la actividad",activityCityCode:"Código de ciudad de la actividad",activityCity:"Ciudad de la actividad"},
    "Ejecución y proveedor":{performer:"Desarrolla la actividad",kindCode:"Código de tipo de servicio",classCode:"Código de clase de servicio",serviceClass:"Clase de servicio",activityLead:"Responsable de la actividad",week:"Semana",plannedStaff:"Trabajadores programados",executed:"Cantidad ejecutada",cancelled:"Cantidad cancelada",rescheduled:"Cantidad reprogramada",deferred:"Cantidad aplazada",supplierCode:"Código del proveedor",supplierName:"Proveedor de la actividad",professionalCode:"Código del profesional",travelRequired:"Requiere desplazamiento",travelNote:"Observación de desplazamiento",materialNote:"Observación de material"}
  }
};

export function sourceLabels(format:string){
  return Object.assign({} as Record<string,string>,...Object.values(sourceGroups[format]||{}));
}

// Los dos bloques de ciudad y departamento de Bolívar pueden tener códigos distintos.
export function bolivarSource(text:string):Record<string,string>{
  const labels:Record<string,string>={
    "grupo empresarial":"groupCode","nombre grupo empresarial":"groupName",
    "cod centro trabajo":"companyCenterCode","nombre centro trabajo":"companyCenterName",
    "numero cronograma":"","direccion":"","telefono":"","fax":"fax","mail":"",
    "departamento":"departmentCode","nombre departamento":"department","ciudad":"cityCode","nombre ciudad":"city",
    "numero poliza":"","riesgo principal":"mainRisk","actividad economica":"economicCode",
    "plan":"planCode","descripcion plan":"planDescription","codigo asesor":"advisorCode","asesor":"",
    "responsable salud ocupacional":"","cargo":"","nro pacto":"","num centro trabajo":"",
    "numero trabajadores":"","fecha pacto":"pactDate","pacto desde":"","pacto hasta":"",
    "objetivo":"objective","nivel de aplicacion":"scope","codigo/nit":"activityNit","depto":"activityDepartmentCode",
    "nombre depto":"activityDepartment","programacion":"","desarrolla actividad":"performer",
    "programa":"","codigo actividad":"","tipo servicio":"kindCode","clase servicio":"classCode",
    "vlr costo unitario":"","responsable actividad":"activityLead","cantidad programada":"",
    "fecha programacion":"","hora":"","semana":"week","nro trabajadores programados":"plannedStaff",
    "cantidad ejecutada":"executed","cantidad cancelada":"cancelled","cantidad reprogramada":"rescheduled","cantidad aplazada":"deferred",
    "proveedor actividad":"supplierCode","profesional asignado":"professionalCode","requiere desplazamiento":"travelRequired",
    "vlr transporte":"","vlr alojamiento":"","vlr alimentacion":"","vlr tiempo muerto":"","vlr material complementario":"",
    "vlr total costo actividad":"","observacion desplazamiento":"travelNote","observacion actividad":"",
    "observacion material":"materialNote","estado actividad":"","secuencia":""
  };
  const source=text.replace(/\s*\/\s*/g,"/");
  const folded=source.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const pattern=Object.keys(labels).sort((a,b)=>b.length-a.length).join("|");
  const matches=[...folded.matchAll(new RegExp("\\b("+pattern+")\\b\\s*:*\\s*","g"))].filter(m=>!["plan","grupo empresarial"].includes(m[1])||/^\d+\b/.test(folded.slice(m.index!+m[0].length)));
  const result:Record<string,string>={};
  const pairs:Record<string,string>={economicCode:"economicActivity",activityNit:"activityCompany",supplierCode:"supplierName",classCode:"serviceClass"};
  let activity=false;
  for(const [i,m] of matches.entries()){
    let key=labels[m[1]];
    if(key==="activityNit"||key==="activityDepartmentCode")activity=true;
    if(activity&&key==="cityCode")key="activityCityCode";
    if(activity&&key==="city")key="activityCity";
    if(!key||result[key])continue;
    const value=source.slice(m.index!+m[0].length,matches[i+1]?.index).trim();
    if(!value)continue;
    if(key in pairs){
      const pair=value.match(/^(\d+)\s*(?:\.{3}\s*)?(.*)$/);
      if(pair){
        if(key!=="activityNit")result[key]=pair[1];
        result[pairs[key]]=pair[2];
      }
    }else if(key==="kindCode"||key==="professionalCode")result[key]=value.split(" ")[0];
    else if(key==="performer"||key==="travelRequired"){
      if(/^(?:arp|arl|empresa|s[ií]|no)$/i.test(value))result[key]=value;
    }else result[key]=value;
  }
  return result;
}
