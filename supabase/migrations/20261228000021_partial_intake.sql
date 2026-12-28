-- La recepción admite información parcial. Sin línea solo existe en supervisión.
alter table public.arl_intake
 drop constraint arl_intake_company_check, drop constraint arl_intake_service_check,
 drop constraint arl_intake_issuer_check, drop constraint arl_intake_destination_check,
 drop constraint require_pact, drop constraint direct_order_hours,
 add constraint arl_intake_company_check check(length(company)<=200),
 add constraint arl_intake_service_check check(length(service)<=180),
 add constraint arl_intake_issuer_check check(length(issuer)<=150),
 add constraint arl_intake_destination_check check(destination in ('technical','ludic') or (destination='pending' and needs_review));

