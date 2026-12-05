import { SOLPROSIG_BANCO_RAG } from "./solprosigBancoRag";

export const BANCO_RAG_SEED = import.meta.env?.MODE === "qa" ? [] : SOLPROSIG_BANCO_RAG;
