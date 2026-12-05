import { useCallback, useState } from "react";
import { BANCO_RAG_SEED } from "../data/catalogSeed";
import {
  type AiTrainingDiffRecord,
  type DinamicaRagItem,
  FACILITADORES_PILA_SEED,
  type FacilitadorConPila,
  type FacilitatorAgendaItem,
  INSUMOS_CATALOGO_SEED,
  type InsumoHomologado,
  ZONAS_TRANSPORTE_SEED,
  type ZonaTransporte,
} from "../types/enterprise";
import type { AuthenticatedIdentity } from "../services/authService";
import {
  type BandejaCorreoOperacionesRecord,
  type CotizacionGuardadaRecord,
  type OrdenLogisticaRecord,
  type PaqueteAuditoriaSuraRecord,
  SupabaseEnterpriseRepository,
} from "../services/supabaseRepository";
import { LogisticaInsumosAiService } from "../services/logisticaInsumosAiService";

export function useEnterpriseState(identity: AuthenticatedIdentity) {
  const [enterpriseLoaded, setEnterpriseLoaded] = useState(false);
  const [bancoRag, setBancoRag] = useState<DinamicaRagItem[]>(BANCO_RAG_SEED);
  const [facilitadores, setFacilitadores] = useState<FacilitadorConPila[]>(
    FACILITADORES_PILA_SEED,
  );
  const [zonasTransporte, setZonasTransporte] = useState<ZonaTransporte[]>(
    ZONAS_TRANSPORTE_SEED,
  );
  const [catalogoInsumos, setCatalogoInsumos] = useState<InsumoHomologado[]>(
    INSUMOS_CATALOGO_SEED,
  );
  const [cotizacionesGuardadas, setCotizacionesGuardadas] = useState<
    CotizacionGuardadaRecord[]
  >([]);
  const [ordenesLogistica, setOrdenesLogistica] = useState<OrdenLogisticaRecord[]>([]);
  const [bandejaOperaciones, setBandejaOperaciones] = useState<
    BandejaCorreoOperacionesRecord[]
  >([]);
  const [paquetesRadicadosSura, setPaquetesRadicadosSura] = useState<
    PaqueteAuditoriaSuraRecord[]
  >([]);
  const [facilitatorAgenda, setFacilitatorAgenda] = useState<FacilitatorAgendaItem[]>([]);
  const [trainingDiffs, setTrainingDiffs] = useState<AiTrainingDiffRecord[]>([]);

  const refreshEnterpriseState = useCallback(async () => {
    const state = await SupabaseEnterpriseRepository.loadInitialEnterpriseState(identity);
    setFacilitatorAgenda(state.facilitatorAgenda || []);
    setBancoRag(state.bancoRag);
    setFacilitadores(state.facilitadores);
    setZonasTransporte(state.zonasTransporte);
    setCatalogoInsumos(state.catalogoInsumos);
    setCotizacionesGuardadas(state.cotizaciones);
    setOrdenesLogistica(state.ordenesLogistica);
    setBandejaOperaciones(state.bandejaOperaciones);
    setPaquetesRadicadosSura(state.paquetesSura);
    setTrainingDiffs(state.trainingDiffs);
    setEnterpriseLoaded(true);
    void LogisticaInsumosAiService.purgarPlanesDemo(
      state.cotizaciones.map((c) => c.codigo_consecutivo),
    );
  }, [identity]);

  return {
    enterpriseLoaded,
    bancoRag,
    setBancoRag,
    facilitadores,
    setFacilitadores,
    zonasTransporte,
    setZonasTransporte,
    catalogoInsumos,
    setCatalogoInsumos,
    cotizacionesGuardadas,
    setCotizacionesGuardadas,
    ordenesLogistica,
    setOrdenesLogistica,
    bandejaOperaciones,
    setBandejaOperaciones,
    paquetesRadicadosSura,
    setPaquetesRadicadosSura,
    facilitatorAgenda,
    setFacilitatorAgenda,
    trainingDiffs,
    setTrainingDiffs,
    refreshEnterpriseState,
  };
}
