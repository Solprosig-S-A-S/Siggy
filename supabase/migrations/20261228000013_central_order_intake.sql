-- La recepción común permite enviar órdenes directas a cualquiera de las dos líneas.
alter table public.arl_intake drop constraint direct_ludic_origin;
alter table public.arl_intake add constraint direct_order_hours check (
  details->>'origin' is distinct from 'direct' or minutes is not null
);

